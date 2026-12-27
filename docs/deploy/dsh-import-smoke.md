# DSH 主题导入冒烟（M0 兼容检查）

> 2026-12-27 起作为 ztheme 侧发布前检查；**仅兼容维护，不是产品功能**。DSH 与 ztheme 的联系仍然只有一条单向链路：把 ztheme 主题分享链接填进 `dsh-zhuoer-theme` 插件管理面板的输入框，DSH 使用该主题。没有登录、没有写回、没有往返。

## 什么时候跑

- ztheme 改动公开 registry（`/r/themes/<slug>` 字段、令牌结构、发布预设）之后、发版之前；
- 升级 `dsh-zhuoer-theme` 版本之后（确认新版本仍能转换当前 registry）；
- 发布记录里留一行结果（插件版本 + 链接 + 锚点数 + 退出码）。

## 版本口径

- 导入自插件 **0.7.34** 起可用；
- **当前要求 `dsh-zhuoer-theme ≥ 0.7.38`**：0.7.36 / 0.7.37 的 npm 包缺 `themes.mjs`，安装后插件无法加载（issue #9），0.7.38 补回并增加包内闭包对账门；
- 插件仓库的 tarball 闭包门由插件自己的发布流水线负责；ztheme 侧只登记口径与跑冒烟。

## 用法

```bash
# 默认：当前已安装插件 + 公开主题 modern-minimal
npm run check:dsh-import

# 指定分享链接（与用户粘贴到插件输入框的形态一致）
npm run check:dsh-import -- --url https://www.ztheme.com.cn/themes/<slug>

# 机器可读摘要 / 打印转换后的锚点 spec
npm run check:dsh-import -- --json
npm run check:dsh-import -- --print-spec

# 指定插件安装目录（默认自动找 $DSH_HOME/profiles/*/node_modules/dsh-zhuoer-theme）
DSH_ZHUOER_THEME_DIR=<path> npm run check:dsh-import
```

退出码：`0` 通过；`1` 导入失败/校验不通过（含插件版本过低、主题未发布、spec 形状不对）；`2` 配置错误（找不到插件）。
需要网络：抓取 `https://www.ztheme.com.cn/r/themes/<slug>` 与分享页标题；离线会明确报 fetch 失败，不算通过。

## 它检查什么（与插件宿主同路径、同转换函数）

1. 找到已安装的 `dsh-zhuoer-theme`，读 `package.json` 版本并断言 `≥ 0.7.38`；
2. 动态导入插件的 `ztheme-import.js`（`parseZthemeShareUrl / zthemeToSpec / ZTHEME_ORIGIN`）与 `themes.mjs`（`THEMES / THEME_IDS`），不复制转换逻辑；
3. `parseZthemeShareUrl(url)` 解析出 slug（只认 `https://(www.)ztheme.com.cn/themes/<slug>` 与 `/r/themes/<slug>`）；
4. 抓取公开 registry `/r/themes/<slug>` 与分享页 `<title>`（标题失败不阻断，与插件一致）；
5. 用 `zthemeToSpec(item, { title, slug, themes, themeIds })` 转换，断言产出的 custom spec 有 `id/label/base/font/radiusScale`，light/dark 锚点表非空、值全为 `#rrggbb`、含 `--dsw-alias-bg-base` 与 `--dsw-alias-label-primary`；
6. 输出摘要，例如 2026-12-27 实测：

```text
== DSH 主题导入冒烟：插件 0.7.38（要求 ≥ 0.7.38）
   分享链接：https://www.ztheme.com.cn/themes/modern-minimal → slug=modern-minimal
   registry：5698 bytes；分享页标题：留白 | Ztheme [ok]
   转换：留白（id=ztheme-modern-minimal，base=absolutely，font=Inter，radiusScale=0.38）
   锚点：light 12 / dark 13（其余 220+ token 由插件客户端派生）；dropped 47
OK 导入链路可用（单向只读；未启动宿主、未写配置）
```

## 它不检查什么（边界）

- **不启动 DSH 宿主**、不经过插件 HTTP 路由 `/dsh-zhuoer-theme/api/ztheme-import`，也不验证宿主里的真实渲染效果；
- 不写插件配置、不改任何文件、不回写 ztheme；
- 插件客户端 `sanitizeCustomSpec` 与 220+ token 派生不在本次 Node 脚本内执行（那是插件 `client.js` 的职责；本冒烟只校验传给它的锚点 spec 形状）；
- 不代表 `dsh-zhuoer-theme` 其他功能（内置主题、AI、底图）的验证；插件自身的发布门禁仍归插件仓库。
