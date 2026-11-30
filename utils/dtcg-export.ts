/**
 * 导出为 DTCG（Design Tokens Community Group）格式的 JSON。
 *
 * 刻意做成零依赖纯函数：输入是 zod 层面的 light/dark/brands 原始令牌，
 * 输出是普通对象。这样它既能被路由直接 JSON.stringify，也能被测试脚本
 * 用 `node --experimental-strip-types` 跑，不必起 Next。
 *
 * 关于「模式」：DTCG 稳定版没有 mode 概念，只有 $type/$value。这里显式按
 * light / dark 分组（color.light.* / color.dark.*），而不是自造 $extensions——
 * 宁可多一层嵌套，也不要让消费方去猜私有字段。
 *
 * 兼容性取向（对 Style Dictionary / Tokens Studio 这类消费方）：
 * - 颜色值保留原始 CSS 字符串（hex / oklch / hsl），不强制转成 colorSpace 对象；
 * - 主题名是元数据，放 $extensions。DTCG 没有 string 类型，写成
 *   `$type: "string"` 会被严格校验器判为非法令牌。
 */

type TokenMap = Record<string, unknown>;

/**
 * 入参刻意用 object 而不是 Record<string, unknown>：调用方（路由）拿的是
 * zod 推出的具体结构类型，强转成索引签名会在路由里写出又长又易被静态扫描
 * 误判的多行类型；真正的收窄放在本文件内部一次完成。
 */
export type DtcgInput = {
  name: string;
  light: object;
  dark: object;
  brands?: Record<string, { light: object; dark: object }>;
};

type DtcgNode = Record<string, unknown>;

const COLOR_RE =
  /^(#[0-9a-f]{3,8}|oklch\(|rgba?\(|hsla?\(|oklab\(|lab\(|color\()/i;

const isColor = (v: unknown): v is string => typeof v === "string" && COLOR_RE.test(v.trim());
const isLength = (v: unknown): v is string => typeof v === "string" && /^-?[\d.]+(rem|px|em)$/.test(v.trim());

/** 把 font-family 字符串拆成 DTCG 的 fontFamily 数组（去掉引号与多余空白）。 */
const fontStack = (v: string): string[] =>
  v
    .split(",")
    .map((s) => s.trim().replace(/^["']|["']$/g, ""))
    .filter(Boolean);

/** 令牌名 → 分组：color / radius / fontFamily，保证输出可预测。 */
function groupTokens(map: TokenMap): DtcgNode {
  const color: DtcgNode = {};
  const out: DtcgNode = {};

  for (const key of Object.keys(map).sort()) {
    const value = map[key];
    if (isColor(value)) {
      color[key] = { $type: "color", $value: value.trim() };
    } else if (key.startsWith("font-") && typeof value === "string" && value.trim()) {
      out.fontFamily = {
        ...(out.fontFamily as DtcgNode),
        [key.replace(/^font-/, "")]: { $type: "fontFamily", $value: fontStack(value) },
      };
    } else if (key === "radius" && isLength(value)) {
      out.radius = { $type: "dimension", $value: value.trim() };
    }
  }

  if (Object.keys(color).length) out.color = color;
  return out;
}

/** 合并两个分组（后者只补前者缺的键；同名标量保留前者，不被 dark 覆盖）。 */
function merge(a: DtcgNode, b: DtcgNode): DtcgNode {
  const out: DtcgNode = { ...a };
  for (const [k, v] of Object.entries(b)) {
    const current = out[k];
    if (current && typeof current === "object" && v && typeof v === "object") {
      out[k] = merge(current as DtcgNode, v as DtcgNode);
    } else if (current === undefined) {
      out[k] = v;
    }
  }
  return out;
}

const asMap = (value: object): TokenMap => value as TokenMap;

export function themeToDtcg(input: DtcgInput): DtcgNode {
  const lightGroup = groupTokens(asMap(input.light));
  const darkGroup = groupTokens(asMap(input.dark));
  const colorLight = (lightGroup.color as DtcgNode) ?? {};
  const colorDark = (darkGroup.color as DtcgNode) ?? {};

  const color: DtcgNode = {
    light: colorLight,
    dark: colorDark,
  };

  if (input.brands && Object.keys(input.brands).length) {
    const brand: DtcgNode = {};
    for (const id of Object.keys(input.brands).sort()) {
      const b = input.brands[id];
      brand[id] = {
        light: (groupTokens(asMap(b.light)).color as DtcgNode) ?? {},
        dark: (groupTokens(asMap(b.dark)).color as DtcgNode) ?? {},
      };
    }
    color.brand = brand;
  }

  const merged = merge(groupTokens(asMap(input.light)), groupTokens(asMap(input.dark)));

  return {
    $description:
      "Ztheme 导出的 DTCG 令牌。颜色按 light/dark（以及 brand）显式分组；此文档不是完整设计系统，只包含主题里真实存在的令牌。",
    $extensions: { "com.ztheme.theme": { name: input.name } },
    color,
    ...(merged.radius ? { radius: merged.radius } : {}),
    ...(merged.fontFamily ? { fontFamily: merged.fontFamily } : {}),
  };
}
