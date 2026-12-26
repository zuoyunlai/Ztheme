/**
 * AI 风格库。
 *
 * 风格是「给模型的完整约束」，不是缩略图。每套都写清表面色、圆角、边框、
 * 阴影、字体与色彩情绪；新增风格只加数据，不改 UI 与生成管线。
 * 内容为本仓中文版本，只参考 StyleKit 的分类与风格名，不复制其英文文案。
 */
export type AiStyleCategory = "minimal" | "modern" | "expressive" | "retro";

export type AiStyle = {
  id: string;
  label: string;
  category: AiStyleCategory;
  /** 一句话定位，风格库卡片上显示 */
  summary: string;
  /** 发给模型的完整约束 */
  prompt: string;
};

export const AI_STYLE_CATEGORIES: { id: AiStyleCategory; label: string; hint: string }[] = [
  { id: "minimal", label: "极简与留白", hint: "低饱和、干净、以排版和留白取胜" },
  { id: "modern", label: "现代界面", hint: "当代产品界面、材质与几何体系" },
  { id: "expressive", label: "表现与个性", hint: "高对比、强情绪、适合品牌与内容页" },
  { id: "retro", label: "复古与数字怀旧", hint: "终端、像素、蒸汽波与装饰艺术" },
];

export const AI_STYLES: AiStyle[] = [
  {
    id: "minimal",
    label: "极简风格",
    category: "minimal",
    summary: "同一底色上的细微层次，靠排版与留白建立秩序",
    prompt:
      "Generate a minimalist theme palette. All surface color tokens should use subtle variations of the same base color, with enough contrast to distinguish them when they are next to each other. For brand colors, keep the original color palette. Minimize borders and shadows; for borders, use a subtle grayscale color and set 'border-width' to '1px' (hairline). Typography should be clean, modern, and easy to read.",
  },
  {
    id: "editorial",
    label: "编辑杂志风",
    category: "minimal",
    summary: "暖白纸感、衬线标题、精细分割线与杂志式层级",
    prompt:
      "做一个编辑杂志风主题：background 用暖白纸色，card 与 popover 只比背景略亮，muted 用浅米灰；foreground 用近黑而不是纯黑。font-serif 用 Source Serif 4 这类有编辑感的衬线体，font-sans 用 Inter。radius 设为 0.25rem，border-width 设为 1px，border 用低对比暖灰，阴影几乎不用（shadow-opacity 0.06、shadow-blur 8px）。primary 用一个克制的深酒红或墨色，不要出现第三种强调色。",
  },
  {
    id: "japanese-fresh",
    label: "日系清新",
    category: "minimal",
    summary: "浅米白、低饱和鼠尾草绿、轻盈圆角与空气感",
    prompt:
      "做一个日系清新主题：background 用偏暖的浅米白，card 与 popover 用白色，muted 用很浅的灰绿；foreground 用深灰褐。primary 用低饱和的鼠尾草绿，secondary 用浅雾蓝，accent 用淡杏色。radius 设为 0.5rem，border-width 设为 1px，border 用极浅暖灰，shadow-blur 12px、shadow-opacity 0.08。font-sans 用 Quicksand 或 Noto Sans SC 这类圆润无衬线，font-serif 用 Lora；整体要轻、留白多，不要高对比撞色。",
  },
  {
    id: "scandinavian",
    label: "北欧极简",
    category: "minimal",
    summary: "白与浅灰、炭黑文字、克制的蓝灰强调",
    prompt:
      "做一个北欧极简主题：background 用接近纯白的冷白，card 与 popover 用白色，muted 用浅灰；foreground 用炭黑。primary 用克制的蓝灰或灰蓝，secondary 用浅灰，accent 用很淡的雾蓝。radius 设为 0.5rem，border-width 设为 1px，border 用浅冷灰，阴影极轻（shadow-opacity 0.06、shadow-blur 10px）。font-sans 用 Inter，font-serif 用 Source Serif 4；排版干净、层级靠字重和留白，不靠颜色。",
  },
  {
    id: "wabi-sabi",
    label: "侘寂",
    category: "minimal",
    summary: "陶土米色、低对比、粗糙而安静的东方留白",
    prompt:
      "做一个侘寂风主题：background 用带灰度的陶土米色，card 与 popover 用略浅的暖灰，muted 用浅陶土色；foreground 用深褐而不是黑。primary 用低饱和的苔绿或赤陶，secondary 用灰米色，accent 用淡赭石。radius 设为 0.25rem，border-width 设为 1px，border 用比背景深一档的暖灰，shadow-blur 14px、shadow-opacity 0.1、shadow-color 偏褐。font-serif 用 Lora，font-sans 用 Noto Sans SC；整体低对比、安静，不要出现冷色霓虹。",
  },
  {
    id: "flat",
    label: "扁平设计",
    category: "modern",
    summary: "所有表面同色、零阴影，只靠边框和色块分层",
    prompt:
      "我想要扁平设计。让 background、card、popover、muted 等所有表面色使用同一个颜色，最好与「背景」色一致。完全去掉阴影（shadow-opacity 设为 0）。默认的「边框」border 样式可以保留，border-width 设为 1px。",
  },
  {
    id: "glassmorphism",
    label: "玻璃拟态",
    category: "modern",
    summary: "深色墨蓝、冷调玻璃层、柔和受光边与模糊阴影",
    prompt:
      "做一个玻璃拟态主题：dark 模式用深墨蓝黑 background，card 与 popover 用略亮的冷灰蓝，muted 用深蓝灰；light 模式用浅雾蓝白。primary 用冷青蓝，secondary 用淡紫蓝，accent 用冰蓝。不要用半透明色，改用明度层次模拟玻璃：border-width 设为 1px，border 用比表面亮一档的冷色，shadow-color 用深蓝，shadow-blur 28px、shadow-opacity 0.22、shadow-offset-y 8px。font-sans 用 Inter；圆角 0.75rem，表面要干净、有受光感。",
  },
  {
    id: "neumorphism",
    label: "新拟物",
    category: "modern",
    summary: "同色系表面、柔和投影、内凹外凸的立体层次",
    prompt:
      "做一个新拟物主题：light 模式 background、card、popover 用同一组浅灰，靠极细微明度差区分；dark 模式用同一组深灰。primary 用低饱和蓝灰，secondary 用浅灰，accent 用非常淡的同色强调。radius 设为 0.75rem，border-width 设为 1px，border 用与表面几乎同色的灰，阴影要柔和：shadow-color 用中性灰、shadow-blur 18px、shadow-opacity 0.35、shadow-offset-y 4px，不要纯黑硬阴影。font-sans 用 Inter；整体低对比、精致、不要高饱和。",
  },
  {
    id: "bauhaus",
    label: "包豪斯",
    category: "modern",
    summary: "红黄蓝三原色、黑色粗边、零圆角的几何构成",
    prompt:
      "做一个包豪斯主题：background 用米白或浅灰，card 与 popover 用白色，foreground 用黑色。primary 用包豪斯红，secondary 用钴蓝，accent 用明黄。radius 设为 0px，border-width 设为 2px，border 用黑色并保持高对比，shadow-color 用黑色、shadow-blur 0px、shadow-opacity 1、shadow-offset-x/y 3px、shadow-spread 0px，形成硬边投影。font-sans 用几何感强的无衬线（如 Poppins）；只用红黄蓝与黑白，不要渐变和柔和阴影。",
  },
  {
    id: "swiss",
    label: "瑞士国际",
    category: "modern",
    summary: "白底黑字、红色强调、严格网格与零装饰",
    prompt:
      "做一个瑞士国际主义主题：background 用纯白，card 与 popover 用白色，muted 用浅灰；foreground 用纯黑。primary 用瑞士红，secondary 用中灰，accent 用黑色。radius 设为 0px，border-width 设为 1px，border 用浅灰，完全不要阴影（shadow-opacity 0）。font-sans 用 Inter 或 Helvetica 风格无衬线，font-serif 用 Source Serif 4；排版严格、字重对比强，不要圆角、装饰线或多余颜色。",
  },
  {
    id: "apple",
    label: "苹果风",
    category: "modern",
    summary: "浅灰白、克制蓝、较大圆角与轻薄的层次",
    prompt:
      "做一个 Apple 风格主题：background 用极浅冷灰白，card 与 popover 用白色，muted 用浅灰；foreground 用近黑。primary 用系统蓝，secondary 用浅灰蓝，accent 用淡青。radius 设为 0.75rem，border-width 设为 1px，border 用很浅的冷灰，阴影轻而扩散：shadow-color 用蓝灰、shadow-blur 24px、shadow-opacity 0.12、shadow-offset-y 6px。font-sans 用 Inter，font-serif 用 Source Serif 4；界面要干净、留白大、层级轻，不要高饱和撞色。",
  },
  {
    id: "brutalist",
    label: "粗野风格",
    category: "expressive",
    summary: "零圆角、粗黑边框、硬偏移阴影与高饱和撞色",
    prompt:
      "Make it brutalist style. Set 'radius' to '0px' and 'border-width' to '3px'. The 'border' color should strongly contrast with the 'background' color. For shadows, use a 'shadow-color' that also contrasts sharply with the 'background', set 'shadow-blur' to '0px', 'shadow-opacity' to '100%', and use 'shadow-offset', and 'shadow-spread' to create a hard offset shadow effect, do not exceed 4px. Keep original color palette, and make colors slightly more vibrant.",
  },
  {
    id: "cyberpunk",
    label: "赛博朋克霓虹",
    category: "expressive",
    summary: "近黑底、青色与品红霓虹、等宽字与发光边框",
    prompt:
      "做一个赛博朋克霓虹主题：background 用近黑蓝紫，card 与 popover 用深紫灰，muted 用暗紫；foreground 用冷白。primary 用霓虹青，secondary 用品红，accent 用酸性黄。radius 设为 0.25rem，border-width 设为 1px，border 用青色或品红并保持高对比，shadow-color 用 primary、shadow-blur 14px、shadow-opacity 0.8，形成发光感。font-mono 用 JetBrains Mono，font-sans 用 Oxanium 或 Inter；要高对比、深色底、霓虹强调，不要柔和粉彩。",
  },
  {
    id: "comic",
    label: "漫画风",
    category: "expressive",
    summary: "纸白底、黑色描边、硬阴影与手写感字体",
    prompt:
      "做一个黑白漫画风主题：background 用纸白或浅米色，card 与 popover 用白色，foreground 用黑色。primary 用漫画红，secondary 用亮黄，accent 用黑色。radius 设为 0px，border-width 设为 3px，border 用黑色并保持高对比，shadow-color 用黑色、shadow-blur 0px、shadow-opacity 1、shadow-offset-x/y 4px。font-sans 用 Architects Daughter 或 Comic 风格手写体，font-mono 用 Space Mono；只用黑、白、红、黄，不要渐变。",
  },
  {
    id: "ghibli",
    label: "吉卜力",
    category: "expressive",
    summary: "奶油天空、森林绿、手绘感的柔和自然色",
    prompt:
      "做一个吉卜力风格主题：background 用奶油米白或浅天空蓝，card 与 popover 用暖白，muted 用浅草绿；foreground 用深褐灰。primary 用森林绿，secondary 用天空蓝，accent 用暖杏色。radius 设为 0.5rem，border-width 设为 1px，border 用低对比暖灰，shadow-blur 16px、shadow-opacity 0.1、shadow-color 偏褐。font-serif 用 Lora，font-sans 用 Quicksand；整体柔和、自然、手绘感，不要赛博霓虹或纯黑硬边。",
  },
  {
    id: "pop-art",
    label: "波普艺术",
    category: "expressive",
    summary: "高饱和红黄蓝、黑色轮廓、硬阴影与粗体字",
    prompt:
      "做一个波普艺术主题：background 用白色或浅黄，card 与 popover 用纯白，foreground 用黑色。primary 用波普红，secondary 用钴蓝，accent 用明黄。radius 设为 0px，border-width 设为 3px，border 用黑色并保持高对比，shadow-color 用黑色、shadow-blur 0px、shadow-opacity 1、shadow-offset-x/y 5px。font-sans 用 Poppins 或粗几何无衬线；高饱和、强轮廓、硬阴影，不要低饱和或柔和渐变。",
  },
  {
    id: "terminal",
    label: "复古终端",
    category: "retro",
    summary: "黑底荧光绿、等宽字、零圆角与扫描线式边框",
    prompt:
      "做一个复古终端主题：background 用近黑，card 与 popover 用深墨绿黑，muted 用暗绿；foreground 用荧光绿。primary 用纯绿，secondary 用暗青绿，accent 用琥珀色。radius 设为 0px，border-width 设为 1px，border 用暗绿并保持可见，shadow-color 用绿色、shadow-blur 8px、shadow-opacity 0.5，做出轻微辉光。font-sans、font-mono 都用 JetBrains Mono 或 IBM Plex Mono；只用黑、绿、琥珀，不要现代粉彩。",
  },
  {
    id: "pixel-art",
    label: "像素艺术",
    category: "retro",
    summary: "深蓝黑底、明亮像素色、零圆角与硬边阴影",
    prompt:
      "做一个像素艺术主题：background 用深蓝黑，card 与 popover 用深靛蓝，muted 用暗紫蓝；foreground 用亮白。primary 用亮青，secondary 用像素紫，accent 用亮黄。radius 设为 0px，border-width 设为 3px，border 用高对比亮色，shadow-color 用黑色、shadow-blur 0px、shadow-opacity 1、shadow-offset-x/y 2px。font-sans 用 Space Mono，font-mono 用 Space Mono；高对比、方块感、不要渐变和柔和阴影。",
  },
  {
    id: "vaporwave",
    label: "蒸汽波",
    category: "retro",
    summary: "深紫夜色、粉色与青色霓虹、轻微辉光与几何字",
    prompt:
      "做一个蒸汽波主题：background 用深紫黑，card 与 popover 用暗紫蓝，muted 用深品红灰；foreground 用浅粉白。primary 用品红，secondary 用青色，accent 用淡紫。radius 设为 0.25rem，border-width 设为 1px，border 用品红或青色，shadow-color 用品红、shadow-blur 16px、shadow-opacity 0.55，做出霓虹辉光。font-sans 用 Oxanium 或 Poppins，font-mono 用 Space Mono；要高对比、深色底、粉青撞色，不要自然色。",
  },
  {
    id: "art-deco",
    label: "装饰艺术",
    category: "retro",
    summary: "黑与深绿底、金色细线、衬线字与几何奢华感",
    prompt:
      "做一个装饰艺术主题：background 用近黑或深墨绿，card 与 popover 用更深一档的同色，muted 用深灰绿；foreground 用香槟金或暖白。primary 用金色，secondary 用深翡翠绿，accent 用古铜。radius 设为 0px，border-width 设为 1px，border 用低饱和金色并保持清晰，shadow-color 用黑色、shadow-blur 10px、shadow-opacity 0.35。font-serif 用 Playfair Display 或 Source Serif 4，font-sans 用 Montserrat；对称、几何、奢华，不要霓虹或手绘感。",
  },
];

export const QUICK_STYLE_IDS = ["flat", "minimal", "brutalist"] as const;

function quickStyle(id: (typeof QUICK_STYLE_IDS)[number]): AiStyle {
  const style = AI_STYLES.find((item) => item.id === id);
  if (!style) throw new Error(`快捷风格缺失：${id}`);
  return style;
}

/** 固定三项的元组：prompts.ts 直接按下标取用，缺项在模块加载时即失败。 */
export const QUICK_STYLES = [
  quickStyle(QUICK_STYLE_IDS[0]),
  quickStyle(QUICK_STYLE_IDS[1]),
  quickStyle(QUICK_STYLE_IDS[2]),
] as const;
