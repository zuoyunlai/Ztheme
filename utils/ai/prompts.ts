import { QUICK_STYLES } from "./styles";

/**
 * 三个高频快捷风格。完整风格库在 `utils/ai/styles.ts`；
 * 这里保留原有 key，避免首页/编辑器 pill 的消费者跟着改。
 */
export const PROMPTS = {
  flatDesign: { label: QUICK_STYLES[0].label, prompt: QUICK_STYLES[0].prompt },
  minimalStyle: { label: QUICK_STYLES[1].label, prompt: QUICK_STYLES[1].prompt },
  brutalist: { label: QUICK_STYLES[2].label, prompt: QUICK_STYLES[2].prompt },
};

interface RemixPrompt {
  displayContent: string;
  prompt: string;
  basePreset: string;
}

interface Prompt {
  displayContent: string;
  prompt: string;
}

export const CREATE_PROMPTS: Prompt[] = [
  {
    displayContent: "JavaScript/TypeScript 版 Advent of Code 演练场",
    prompt:
      "做一个复古的 JavaScript Advent of Code 主题：灰色背景，主色用 JavaScript 黄、次色用 TypeScript 蓝，所有字体改为等宽，边框做成直角。",
  },
  {
    displayContent: "复古终端界面，绿色荧光",
    prompt:
      "Create a retro terminal theme with black background (dark mode) and grayish background (light mode), use phosphorescent pure green (#22FF22 and shades of it) for text and borders. Use monospace fonts and sharp borders.",
  },
  {
    displayContent: "黑白漫画风主题",
    prompt:
      "Create a Manga-inspired theme. Monochromatic palette only (black, off-white, grays), square corners, small contrast solid offset shadows, and high-contrast borders (black on light, off-white on dark). Use a playful font, like Architects daughter.",
  },
  {
    displayContent: "我想要吉卜力式的极简风格",
    prompt:
      "Generate a theme inspired by Studio Ghibli — soft pastels, natural greens, organic colors, and hand-drawn charm.",
  },
];

export const REMIX_PROMPTS: RemixPrompt[] = [
  {
    displayContent: "把 @Twitter 做成时髦的紫色",
    prompt: "Make @Twitter but in a slick purple",
    basePreset: "sky-blue",
  },
  {
    displayContent: "如果 @Supabase 是明亮的蓝色？",
    prompt: "Make @Supabase but in vibrant blue",
    basePreset: "lime-mint",
  },
  {
    displayContent: "我想要低饱和的 @Doom 64",
    prompt: "I want @Doom 64 with alternate colors",
    basePreset: "pixel-hellfire",
  },
];

export const VARIANT_PROMPTS: Prompt[] = [
  {
    displayContent: "把我当前的 @当前主题 改成极简风",
    prompt: PROMPTS.minimalStyle.prompt,
  },
  {
    displayContent: "把我当前 @当前主题 的配色压平",
    prompt: PROMPTS.flatDesign.prompt,
  },
  {
    displayContent: "给我当前的 @当前主题 做一个粗野风变体",
    prompt: PROMPTS.brutalist.prompt,
  },
];
