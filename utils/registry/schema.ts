import { z } from "zod";

/**
 * 本地版 registry item 校验。
 *
 * 原先直接引 shadcn 的 `registryItemSchema`，但那是个完整 CLI 包
 * （自带 MCP SDK、express 等)，只为拿一个 schema 不值当。这里只覆盖
 * 本站 `/r/themes/<id>` 实际产出的字段：name / type / css / cssVars。
 *
 * 生成结构变了要同步改这里；`tests/registry-item-schema.test.ts` 与
 * `npm run check:presets` 会兜底。顶层 passthrough 是为了将来多加字段时
 * 不会被 zod 静默裁掉（路由直接把 parse 结果当响应体）。
 */
// registry 的 css 是任意深度的选择器树：
//   {"@layer base": { body: { "letter-spacing": "..." } }}
//   {"[data-brand=\"x\"]": { "--primary": "..." }}
const cssTree: z.ZodType<unknown> = z.lazy(() =>
  z.union([z.string(), z.record(z.string(), cssTree)])
);

export const registryItemSchema = z
  .object({
    name: z.string().min(1),
    type: z.string().min(1),
    css: z.record(z.string(), cssTree),
    cssVars: z.object({
      theme: z.record(z.string(), z.string()),
      light: z.record(z.string(), z.string()),
      dark: z.record(z.string(), z.string()),
    }),
  })
  .passthrough();

export const registryBlockItemSchema = registryItemSchema.extend({
  type: z.literal("registry:block"),
  dependencies: z.array(z.string()),
  registryDependencies: z.array(z.string()),
  files: z
    .array(
      z.object({
        path: z.string().min(1),
        target: z.string().min(1),
        type: z.string().min(1),
        content: z.string(),
      })
    )
    .min(1),
});
