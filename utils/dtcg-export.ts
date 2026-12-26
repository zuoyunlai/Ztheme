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
 * - 默认（非严格）颜色值保留原始 CSS 字符串（hex / oklch / hsl），不强制转成 colorSpace 对象；
 * - 严格模式（`{ strict: true }`）按 DTCG 稳定版输出颜色对象与 `{value,unit}` 尺寸，
 *   并把未导出的令牌键列进 `$extensions["com.ztheme.unsupported"]`，不再静默丢弃；
 * - 主题名是元数据，放 $extensions。DTCG 没有 string 类型，写成
 *   `$type: "string"` 会被严格校验器判为非法令牌。
 */
import { parse } from "culori";
import { parseStack } from "@/utils/fonts/stack";

type TokenMap = Record<string, unknown>;

export type DtcgOptions = { strict?: boolean };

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
const fontStack = (v: string): string[] => parseStack(v);

const round = (n: number, digits = 6) => Number(n.toFixed(digits));

/** culori 的 mode → DTCG colorSpace 名称。未知 mode 返回 null（调用方回退字符串）。 */
const COLOR_SPACES: Record<string, string> = {
  rgb: "srgb",
  hsl: "hsl",
  hwb: "hwb",
  lab: "lab",
  lch: "lch",
  oklab: "oklab",
  oklch: "oklch",
  p3: "display-p3",
  rec2020: "rec2020",
  a98: "a98-rgb",
  prophoto: "prophoto-rgb",
};

type DtcgColor = { colorSpace: string; components: number[]; alpha?: number };

/** 严格模式：CSS 颜色 → DTCG 颜色对象；解析失败返回 null（保留原文）。 */
function toDtcgColor(value: string): DtcgColor | null {
  const parsed = parse(value);
  if (!parsed) return null;
  const colorSpace = COLOR_SPACES[parsed.mode];
  if (!colorSpace) return null;

  let components: number[];
  switch (parsed.mode) {
    case "rgb":
    case "p3":
    case "rec2020":
    case "a98":
    case "prophoto":
      components = [parsed.r, parsed.g, parsed.b];
      break;
    case "hsl":
      components = [parsed.h ?? 0, parsed.s, parsed.l];
      break;
    case "hwb":
      components = [parsed.h ?? 0, parsed.w, parsed.b];
      break;
    case "lab":
    case "oklab":
      components = [parsed.l, parsed.a, parsed.b];
      break;
    case "lch":
    case "oklch":
      components = [parsed.l, parsed.c, parsed.h ?? 0];
      break;
    default:
      return null;
  }
  if (components.some((c) => typeof c !== "number")) return null;

  const color: DtcgColor = { colorSpace, components: components.map((c) => round(c)) };
  if (typeof parsed.alpha === "number" && parsed.alpha < 1) color.alpha = round(parsed.alpha);
  return color;
}

type GroupResult = { node: DtcgNode; unsupported: string[] };

/** 令牌名 → 分组：color / radius / border-width / fontFamily，保证输出可预测。 */
function groupTokens(map: TokenMap, strict: boolean): GroupResult {
  const color: DtcgNode = {};
  const out: DtcgNode = {};
  const unsupported: string[] = [];

  for (const key of Object.keys(map).sort()) {
    const value = map[key];
    if (isColor(value)) {
      const strictValue = strict ? toDtcgColor(value.trim()) : null;
      color[key] = { $type: "color", $value: strictValue ?? value.trim() };
    } else if (key.startsWith("font-") && typeof value === "string" && value.trim()) {
      out.fontFamily = {
        ...(out.fontFamily as DtcgNode),
        [key.replace(/^font-/, "")]: { $type: "fontFamily", $value: fontStack(value) },
      };
    } else if (key === "radius" && isLength(value)) {
      if (strict) {
        const [, amount, unit] = value.trim().match(/^(-?[\d.]+)(rem|px|em)$/) ?? [];
        out.radius = { $type: "dimension", $value: { value: Number(amount), unit } };
      } else {
        out.radius = { $type: "dimension", $value: value.trim() };
      }
    } else if (key === "border-width" && isLength(value)) {
      if (strict) {
        const [, amount, unit] = value.trim().match(/^(-?[\d.]+)(rem|px|em)$/) ?? [];
        out["border-width"] = { $type: "dimension", $value: { value: Number(amount), unit } };
      } else {
        out["border-width"] = { $type: "dimension", $value: value.trim() };
      }
    } else {
      unsupported.push(key);
    }
  }

  if (Object.keys(color).length) out.color = color;
  return { node: out, unsupported };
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

export function themeToDtcg(input: DtcgInput, options: DtcgOptions = {}): DtcgNode {
  const strict = options.strict === true;
  const lightGroup = groupTokens(asMap(input.light), strict);
  const darkGroup = groupTokens(asMap(input.dark), strict);
  const colorLight = (lightGroup.node.color as DtcgNode) ?? {};
  const colorDark = (darkGroup.node.color as DtcgNode) ?? {};

  const color: DtcgNode = {
    light: colorLight,
    dark: colorDark,
  };
  const unsupported: string[] = [
    ...lightGroup.unsupported.map((key) => "light:" + key),
    ...darkGroup.unsupported.map((key) => "dark:" + key),
  ];

  if (input.brands && Object.keys(input.brands).length) {
    const brand: DtcgNode = {};
    for (const id of Object.keys(input.brands).sort()) {
      const b = input.brands[id];
      if (!b) continue;
      const brandLight = groupTokens(asMap(b.light), strict);
      const brandDark = groupTokens(asMap(b.dark), strict);
      brand[id] = {
        light: (brandLight.node.color as DtcgNode) ?? {},
        dark: (brandDark.node.color as DtcgNode) ?? {},
      };
      unsupported.push(
        ...brandLight.unsupported.map((key) => "brand:" + id + ":light:" + key),
        ...brandDark.unsupported.map((key) => "brand:" + id + ":dark:" + key)
      );
    }
    color.brand = brand;
  }

  const merged = merge(lightGroup.node, darkGroup.node);

  return {
    $description:
      "Ztheme 导出的 DTCG 令牌。颜色按 light/dark（以及 brand）显式分组；此文档不是完整设计系统，只包含主题里真实存在的令牌。",
    $extensions: {
      "com.ztheme.theme": { name: input.name },
      ...(strict && unsupported.length
        ? { "com.ztheme.unsupported": unsupported.sort() }
        : {}),
    },
    color,
    ...(merged.radius ? { radius: merged.radius } : {}),
    ...(merged["border-width"] ? { "border-width": merged["border-width"] } : {}),
    ...(merged.fontFamily ? { fontFamily: merged.fontFamily } : {}),
  };
}
