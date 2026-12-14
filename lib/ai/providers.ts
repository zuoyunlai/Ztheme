import "server-only";

import { createGoogleGenerativeAI, GoogleGenerativeAIProviderOptions } from "@ai-sdk/google";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { customProvider, type JSONValue } from "ai";

/**
 * AI 服务商选择（env 驱动）：
 *
 *   AI_PROVIDER=google    沿用 Gemini（默认，保持原有行为）
 *   AI_PROVIDER=deepseek  DeepSeek      https://api.deepseek.com/v1
 *   AI_PROVIDER=qwen      阿里通义千问   dashscope 兼容模式
 *   AI_PROVIDER=kimi      Moonshot Kimi
 *   AI_PROVIDER=glm       智谱 GLM
 *   AI_PROVIDER=doubao    火山方舟豆包   （需要填 AI_MODEL 为推理接入点 ID）
 *   AI_PROVIDER=custom    任意 OpenAI 兼容服务，必须给 AI_BASE_URL + AI_MODEL
 *
 * 国产模型统一走 OpenAI 兼容协议，所以只用一个 createOpenAICompatible 实现。
 * 关键差异是「视觉」：从图片生成主题需要多模态模型，DeepSeek/Moonshot 文本模型不支持，
 * 因此 base / theme-generation 用 vision 模型，prompt-enhancement（纯文本）用普通模型。
 */

type DomesticProvider = "deepseek" | "qwen" | "kimi" | "glm" | "doubao" | "custom";

type Preset = {
  name: string;
  baseURL: string;
  /** 文本模型 */
  model: string;
  /** 多模态模型（能读图片）；缺省则沿用 model */
  visionModel?: string;
};

const PRESETS: Record<Exclude<DomesticProvider, "custom">, Preset> = {
  deepseek: {
    name: "deepseek",
    baseURL: "https://api.deepseek.com/v1",
    // DeepSeek-V4.1-Flash：文本 + 图像输入，1M 上下文（deepseek-v4-pro 只有文本）
    model: "deepseek-flash",
    visionModel: "deepseek-flash",
  },
  qwen: {
    name: "qwen",
    baseURL: "https://dashscope.aliyuncs.com/compatible-mode/v1",
    model: "qwen-plus",
    visionModel: "qwen-vl-max-latest",
  },
  kimi: {
    name: "kimi",
    baseURL: "https://api.moonshot.cn/v1",
    model: "moonshot-v1-32k",
    visionModel: "moonshot-v1-8k-vision-preview",
  },
  glm: {
    name: "glm",
    baseURL: "https://open.bigmodel.cn/api/paas/v4",
    model: "glm-4-plus",
    visionModel: "glm-4v-plus",
  },
  doubao: {
    name: "doubao",
    // 火山方舟要求 model 填「推理接入点 ID」（ep-xxxx），所以这里没有默认值
    baseURL: "https://ark.cn-beijing.volces.com/api/v3",
    model: process.env.AI_MODEL ?? "",
  },
};

const RAW_PROVIDER = (process.env.AI_PROVIDER ?? "google").toLowerCase();
const IS_GOOGLE = RAW_PROVIDER === "google";
/** providerOptions 的键必须与 createOpenAICompatible 的 name 一致 */
const PRESET_NAME =
  PRESETS[RAW_PROVIDER as Exclude<DomesticProvider, "custom">]?.name ?? RAW_PROVIDER;

const google = IS_GOOGLE ? createGoogleGenerativeAI({ apiKey: process.env.GOOGLE_API_KEY }) : null;

type ProviderOptions = Record<string, Record<string, JSONValue>>;

/** Google 专有的 thinkingConfig 只对 Gemini 生效；其它服务商传空对象。 */
/**
 * 国产服务商的思考开关：DeepSeek-V4.1-Flash 默认会输出 reasoning（思考）内容，
 * 对「生成主题」这种结构化工具调用来说是额外延迟与 token；默认关掉，需要时用 AI_THINKING=on 打开。
 */
export const baseProviderOptions: ProviderOptions = IS_GOOGLE
  ? {
      google: {
        thinkingConfig: {
          includeThoughts: false,
          thinkingBudget: 128,
        },
      } satisfies GoogleGenerativeAIProviderOptions as Record<string, JSONValue>,
    }
  : {
      [PRESET_NAME]: {
        thinking: { type: process.env.AI_THINKING === "on" ? "enabled" : "disabled" },
      },
    };

function buildDomesticModels() {
  const preset = PRESETS[RAW_PROVIDER as Exclude<DomesticProvider, "custom">];

  const baseURL = process.env.AI_BASE_URL ?? preset?.baseURL ?? "";
  const apiKey = process.env.AI_API_KEY;
  if (!baseURL) {
    throw new Error(
      `AI_PROVIDER="${RAW_PROVIDER}" 缺少 base URL：请设置 AI_BASE_URL（OpenAI 兼容地址）`
    );
  }
  if (!apiKey) {
    // 不在模块加载期抛错：保留原有「请求时才失败」的行为，避免构建被阻断
    console.warn(`[ai] AI_PROVIDER="${RAW_PROVIDER}" 未配置 AI_API_KEY，AI 请求将失败`);
  }

  const provider = createOpenAICompatible({
    name: preset?.name ?? RAW_PROVIDER,
    baseURL,
    apiKey: apiKey ?? "missing",
  });

  const textModel = process.env.AI_MODEL ?? preset?.model ?? "";
  const visionModel = process.env.AI_VISION_MODEL ?? preset?.visionModel ?? textModel;
  if (!textModel) {
    throw new Error(`AI_PROVIDER="${RAW_PROVIDER}" 缺少模型名：请设置 AI_MODEL（如 ep-xxxxxxxx）`);
  }

  return {
    // 生成主题要读图片，走多模态模型
    base: provider(visionModel),
    "theme-generation": provider(visionModel),
    // 提示词润色是纯文本
    "prompt-enhancement": provider(textModel),
  };
}

/**
 * 懒构造：配置缺失时只在**真正发起 AI 请求**时抛错，不阻断 next build / 进程加载。
 * 之前 `myProvider` 在模块顶层构造，`AI_PROVIDER=custom` 缺 baseURL 会让整个构建失败。
 */
let cachedProvider: ReturnType<typeof customProvider> | null = null;

export function getMyProvider(): ReturnType<typeof customProvider> {
  if (cachedProvider) return cachedProvider;

  cachedProvider =
    IS_GOOGLE && google
      ? customProvider({
          languageModels: {
            base: google("gemini-2.5-flash"),
            "theme-generation": google("gemini-3-flash-preview"),
            "prompt-enhancement": google("gemini-2.5-flash"),
          },
        })
      : customProvider({ languageModels: buildDomesticModels() });

  return cachedProvider;
}

/** 是否需要给结构化输出补一句「请用 JSON」——DeepSeek 的 json_object 模式硬性要求 prompt 里出现 json。 */
export const needsJsonHint = !IS_GOOGLE;

/** 当前生效的服务商与模型，供诊断/日志使用（不含密钥）。 */
export const aiRuntimeInfo = {
  provider: RAW_PROVIDER,
  baseURL:
    process.env.AI_BASE_URL ??
    (IS_GOOGLE
      ? "—"
      : (PRESETS[RAW_PROVIDER as Exclude<DomesticProvider, "custom">]?.baseURL ?? "")),
  textModel: IS_GOOGLE
    ? "gemini-2.5-flash"
    : (process.env.AI_MODEL ??
      PRESETS[RAW_PROVIDER as Exclude<DomesticProvider, "custom">]?.model ??
      ""),
  visionModel: IS_GOOGLE
    ? "gemini-2.5-flash"
    : (process.env.AI_VISION_MODEL ??
      PRESETS[RAW_PROVIDER as Exclude<DomesticProvider, "custom">]?.visionModel ??
      process.env.AI_MODEL ??
      ""),
  /**
   * 是否**显式**具备多模态能力。
   *
   * 注意和上一个字段的区别：visionModel 在缺省时会回落成文本模型（历史行为，保留），
   * 所以「有模型名」不等于「能读图」。图片类功能用它来判断是否必须拒绝请求，
   * 见 lib/ai/vision-guard.ts。
   */
  visionExplicit:
    IS_GOOGLE ||
    Boolean(process.env.AI_VISION_MODEL) ||
    Boolean(PRESETS[RAW_PROVIDER as Exclude<DomesticProvider, "custom">]?.visionModel),
};
