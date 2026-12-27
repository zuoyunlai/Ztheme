# 渲染验收接入指南（alpha，M1/M2，2026-12-27）

> 面向参与 **M2 主题回归 CI 私有 alpha** 的伙伴。目标：**30 分钟内**让一个真实项目的 PR 跑上渲染检查，并基于基线看到「新增退化 / 已修复 / 持续失败 / 新增无法判定」。
> 规格：[`docs/specs/ztheme-cjk-render.md`](../specs/ztheme-cjk-render.md)；运行器包：[`render/README.md`](../../render/README.md)。
> 当前状态：alpha。**已发布 npm**：`ztheme-render@0.1.0`（`npm i -D ztheme-render@0.1.0`；也可用本仓 `node render/bin/ztheme-render.mjs` 或 `npm link ./render`）。判定站点已上线 `POST /r/render-check`（线上 https://www.ztheme.com.cn；自托管用 `--api-base` / `ZTHEME_BASE` 指定）。主 CLI `ztheme-cli@0.0.18` 新增 `ztheme render` 薄转发与 `ztheme passport`。

## 1. 一次性接入（约 20–30 分钟）

1. 装运行器与浏览器（一次）：`npm i -D ztheme-render@0.1.0`，然后 `npx playwright install chromium`（CI 里加 `--with-deps`）。
2. 生成配置并改：
   ```bash
   node render/bin/ztheme-render.mjs init --dir . --base-url http://127.0.0.1:3000
   ```
   编辑 `.ztheme/render.json`：把 `routes` 换成你真实的 2–3 个代表路由（首页 + 设置/表单页 + 列表或弹窗），把 `viewports` 保留 desktop + mobile，`colorSchemes` 保留 `light` + `dark`（CJK profile 缺任一配色会被判 unknown）。
3. 启动你的应用（运行器不负责启动应用；生产构建更稳定，dev 也可）。
4. 先跑 CJK 验收（不建立基线，只看当前状态）：
   ```bash
   node render/bin/ztheme-render.mjs --config .ztheme/render.json --profile cjk --api-base http://127.0.0.1:3101 --strict
   ```
   `--api-base` 指向已部署/自托管的判定站点；线上旧版本暂不支持。退出码：0 通过（非 strict 下 unknown 只报告）；1 有 fail，或 strict 下有 unknown/truncated/部分页面错误；2 配置/浏览器/网络/站点错误。
5. 确认当前结果可信后，**人工拍板**建立基线（入版本库）：
   ```bash
   node render/bin/ztheme-render.mjs --config .ztheme/render.json --profile theme --api-base http://127.0.0.1:3101 --update-baseline
   git add .ztheme/render.json .ztheme/render-baseline.json
   ```
6. 之后每次 PR 跑：
   ```bash
   node render/bin/ztheme-render.mjs --config .ztheme/render.json --profile theme --api-base http://127.0.0.1:3101 --strict
   ```
   报告写到 `.ztheme/render-report.json`（`--report` 可改）；建议把 `.ztheme/artifacts/` 加入 `.gitignore`，CI 里作为 artifact 上传。

> 不想装本地包时：`ZTHEME_RENDER_DIR=<本仓>/render node cli/ztheme.mjs render --config … --profile …`（主 CLI 薄转发，主 CLI 不含 Playwright）。

## 2. 配置字段（`.ztheme/render.json`）

| 字段 | 说明 | 默认 / 备注 |
|---|---|---|
| `baseUrl` | 被检查应用地址 | `--base-url` 可覆盖 |
| `routes` | `[{ id, path, states? }]` | 每个 route 至少在 `/` 这类路径 |
| `viewports` | `[{ name, width, height }]` | 默认 desktop 1440×900 + mobile 390×844 |
| `colorSchemes` | `["light","dark"]` | cjk profile 要求两种都跑到，否则 CJK-R4 unknown |
| `locale` / `timezone` | 固定渲染环境 | 默认 `zh-CN` / `Asia/Shanghai` |
| `includeSelectors` / `excludeSelectors` | 覆盖扫描范围 | 默认根 `main` → `body`；排除项默认 `[data-ztheme-ignore]` |
| `thresholds` | `textContrast` 4.5、`largeTextContrast` 3.0、可选 `overflowTolerancePx` | 判定在服务端，未判前不会通过 |
| `waitFor` | `{ selector, timeoutMs }` | 等页面就绪的稳定锚点 |
| `maxNodesPerPage` | 每页最多采集文本节点 | 300；超出 `truncated:true`，strict 下 exit 1 |
| `baseline` | 基线文件（入版本库） | 默认 `.ztheme/render-baseline.json` |
| `artifactsDir` | 截图证据目录（一般不提交） | 默认 `.ztheme/artifacts` |

**不想被检查的元素**：加 `data-ztheme-ignore` 属性，或写进 `excludeSelectors`。背景为渐变/图片/半透明/滤镜/混合模式时判定为 `unknown`（原因码 `background-unresolvable:*`），不会猜色、不会当通过。

## 3. 基线语义（M2）

- 基线只存 `signature → { 状态, 规则, 路由/状态/视口/配色, selector }`，**不存像素金图、不存度量数值**；签名稳定，同一问题跨运行保持一致。
- 对比结果写入报告 `baseline` 与 `summary`：
  - `newRegressions`：基线不是 fail、本次 fail（或无基线记录的新 fail）
  - `fixed`：基线 fail、本次 pass
  - `persisting`：基线 fail、本次仍 fail
  - `newUnknown`：基线不是 unknown、本次 unknown
  - `resolved`：基线 fail 但本次不再出现（可能节点被删，不冒充 fixed）
- **基线存在但引擎版本 major.minor 不匹配 → exit 2**，不自动对比，提示重新 `--update-baseline`（防规则变更造成假回归/假绿）。
- 有意改版后：人工看过报告 → `--update-baseline`（写入并 exit 0；报告落盘为 `updated`）。基线文件的 diff 应随 PR 一起被 review。

## 4. PR 输出

- 人类摘要（默认）：打印 pass/fail/unknown、基线差量、非通过项（最多 20 条）、截断/页面错误。
- `--json`：只输出报告 JSON（供脚本/agent 消费）。
- `--markdown`：输出适合 PR 评论的 Markdown 摘要。
- GitHub Actions：如果环境变量 `GITHUB_STEP_SUMMARY` 存在，会自动追加同一份 Markdown 摘要到步骤摘要（无需额外 flag）。

## 5. 源码审计接入（可选，`sourceAudit`）

复用现有 `ztheme audit --json`（规则不重写）：

```bash
# 方式 A：先产出 audit JSON，再传入（离线/自定义范围）
npx ztheme-cli@0.0.18 audit . --json > .ztheme/audit.json
node render/bin/ztheme-render.mjs --config .ztheme/render.json --profile theme --api-base … --audit-json .ztheme/audit.json

# 方式 B：运行器自己调同仓/已配置的 ztheme-cli（找不到可设 ZTHEME_CLI_BIN）
node render/bin/ztheme-render.mjs --config .ztheme/render.json --profile theme --api-base … --with-audit
```

- 报告新增 `sourceAudit: { summary: { files, errors, warnings, findings, byRule }, sample[] }`。
- 退出码：`sourceAudit.errors > 0` → exit 1；`--audit-strict` 时 `warnings > 0` 也 exit 1（默认只有 errors 阻断）。
- 注意：`--with-audit` 扫描当前工作目录（即项目根，findings 的 `file` 相对项目根）；`--audit-json` 的 `project` 语义取决于你扫描的目录。

## 6. GitHub Actions 示例

见 [`render/examples/github-actions.yml`](../../render/examples/github-actions.yml) 与 [`render/examples/render.json`](../../render/examples/render.json)。示例要点：
- 先 `npm ci && npm run build`，启动 preview/dev 并等待 `baseUrl` 可达；
- `npx playwright install --with-deps chromium`；
- 跑 `--profile theme --strict`（或 cjk）；步骤摘要会自动写入 `GITHUB_STEP_SUMMARY`；
- 上传 `.ztheme/render-report.json` 与 `.ztheme/artifacts/` 作为 artifact；
- **不要把基线文件放进 CI 临时目录**：基线必须入版本库，PR 才能与上一版对比。
- 示例中的启动命令（`npm run start -- -p 3000`）按你的项目替换；需要登录的页面请提供一个可访问的预览/测试会话（v1 不处理登录）。

## 7. alpha 伙伴要记录的反馈（每周 15 分钟）

1. **接入耗时**（分钟）与卡点（浏览器安装、路由选择、登录、超时…）；
2. **拦到的真实问题**（新增退化 / CJK 修复 / 源码硬编码）；
3. **误报**：确认为「不是问题」的 finding 数与原因（护栏 ≤5%）；
4. **unknown 原因分布**（渐变/图片/滤镜/超时…）；
5. **截断情况**（是否经常触碰 300 上限，需要调大还是改 includeSelectors）；
6. 本周是否愿意继续 + 一句话原因。

> 目标（Go）：5 家中 ≥2 家连续 4 周每周运行；接入 ≤30 分钟；负例（相对基线新增退化）能稳定拦截。
> 当前边界：不处理登录态、不做像素级截图门禁、字形覆盖 `unchecked`、行高/标点不在 v1 门禁。
