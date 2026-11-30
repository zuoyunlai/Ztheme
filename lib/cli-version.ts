/**
 * CLI 当前发布版本（站点侧的镜像）。
 *
 * 真源是 `cli/package.json` 的 `version`；这里是它在站点代码里的镜像，
 * 由 `scripts/check-cli-version.mjs` 强制两者相等，门禁不过即断。
 *
 * **不要在任何页面里硬写 `ztheme-cli@0.0.14`**：
 * CLI 一发版，硬写的版本号就会漂——照抄页面 CI 片段的用户会被钉在旧版本上，
 * 而旧版本可能正带着已修的缺陷（例如 0.0.12 的 CSS 导出会漏掉 chart、sidebar、shadow 等令牌）。
 */
export const CLI_VERSION = "0.0.14";
