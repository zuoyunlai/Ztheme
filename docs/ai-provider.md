# AI 服务商（国产大模型）

主题生成与提示词润色都走 AI SDK，服务商由环境变量决定，切换不需要改代码。

## 一句话切换

```bash
# 默认：Gemini（保持原有行为）
# GOOGLE_API_KEY=...

# DeepSeek
AI_PROVIDER=deepseek
AI_API_KEY=sk-...

# 阿里通义千问（dashscope 兼容模式）
AI_PROVIDER=qwen
AI_API_KEY=sk-...

# 月之暗面 Kimi
AI_PROVIDER=kimi
AI_API_KEY=sk-...

# 智谱 GLM
AI_PROVIDER=glm
AI_API_KEY=...

# 火山方舟豆包（模型名必须填推理接入点 ID）
AI_PROVIDER=doubao
AI_API_KEY=...
AI_MODEL=ep-2024xxxx

# 任意 OpenAI 兼容服务
AI_PROVIDER=custom
AI_BASE_URL=https://your-endpoint/v1
AI_MODEL=your-model
AI_API_KEY=sk-...
```

## 三个可覆盖项

| 变量 | 作用 | 缺省 |
| --- | --- | --- |
| `AI_BASE_URL` | OpenAI 兼容的 base URL | 按 provider 预设 |
| `AI_MODEL` | 文本模型名 | 按 provider 预设 |
| `AI_VISION_MODEL` | 多模态模型名（**从图片生成主题要用**） | 优先预设的 vision 模型，否则同 `AI_MODEL` |

## 为什么区分 vision 与 text

- `base` / `theme-generation`：**要读图片**（用户上传参考图生成主题），必须支持图像输入
- `prompt-enhancement`：纯文本，用便宜的文本模型即可

对照表：

| 服务商 | 文本模型（默认） | 视觉模型（默认） |
| --- | --- | --- |
| deepseek | `deepseek-flash` | `deepseek-flash`（V4.1-Flash 本身就支持图像） |
| qwen | `qwen-plus` | `qwen-vl-max-latest` |
| kimi | `moonshot-v1-32k` | `moonshot-v1-8k-vision-preview` |
| glm | `glm-4-plus` | `glm-4v-plus` |
| doubao | 需填 `AI_MODEL`（接入点 ID） | 同 `AI_MODEL`，或单独填 `AI_VISION_MODEL` |

> **DeepSeek 模型选择**（实测 2026-11-25）：
> `deepseek-flash` = DeepSeek-V4.1-Flash，`input_modalities: [text, image]`，1M 上下文，**图片生成主题可用**；
> `deepseek-v4-pro` 只有文本。别用老的 `deepseek-chat` 别名。

## 思考（reasoning）开关

DeepSeek-V4.1-Flash 默认会先输出思考内容，对「生成主题」这种结构化工具调用是额外延迟与 token。
默认关闭；需要更强推理时：

```bash
AI_THINKING=on
```

实测：关掉后流里不再有 `reasoning-delta` 事件，直接进工具调用与正文。

## 结构化输出（重要）

主题生成用 `streamObject` 拿 JSON。默认会发 `response_format: json_object`，而 DeepSeek 要求
prompt 里必须出现 "json" 字样，否则 400：

```
Prompt must contain the word 'json' in some form to use 'response_format' of type 'json_object'
```

解法：用国产服务商时，给 `streamObject` 补一句 system（`needsJsonHint`），让它明确出现 "JSON"
字样；实测带上该提示后同样的 `response_format: json_object` 请求返回 200。

```
// lib/ai/generate-theme/tools.ts
...(needsJsonHint ? { system: "严格以 JSON 对象输出主题样式…" } : {})
```

（试过 `supportsStructuredOutputs: false` 让 AI SDK 退回工具模式取 JSON，但该路径与国产模型配合
不稳定，最终采用「保留 response_format + 补 JSON 提示」的方案。）

## 启动期与运行期的失败方式

- 缺 `AI_API_KEY`：**不阻断构建**，只在启动时打一条 `console.warn`，请求时由服务商返回 401
- `AI_PROVIDER=doubao` 但没给 `AI_MODEL`：模块加载时抛错（宁可启动失败，也不要发一个空模型名出去）

## 诊断

`lib/ai/providers.ts` 导出了 `aiRuntimeInfo`（provider / baseURL / textModel / visionModel，**不含密钥**），
排查「到底调的哪家、哪个模型」时打印它即可。
