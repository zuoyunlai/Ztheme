#!/usr/bin/env node
/**
 * ztheme —— 不依赖 shadcn 的主题 CLI。
 *
 * 只做四件事：读索引、看单套、落到本地 CSS、扫仓库漂移。
 * 前 3 件全部走 HTTP；audit 在本地静态扫描，不复制服务端的判定算法。
 * 不用 shadcn CLI、不用 MCP、不需要登录，只要求 Node 18+（用内置 fetch）。
 *
 *   node cli/ztheme.mjs list
 *   node cli/ztheme.mjs show modern-minimal
 *   node cli/ztheme.mjs add modern-minimal [--out ztheme] [--print]
 *   node cli/ztheme.mjs check modern-minimal [--strict] [--a11y]
 *   node cli/ztheme.mjs audit [path] [--json]
 *
 * 默认站点取 ZTHEME_BASE 环境变量，否则线上 https://www.ztheme.com.cn。
 */
import { auditTheme } from "./commands/audit.mjs";
import { checkTheme } from "./commands/check.mjs";
import { initTheme } from "./commands/init.mjs";
import { passportCommand } from "./commands/passport.mjs";
import { renderCommand } from "./commands/render.mjs";
import { addTheme, listThemes, showTheme } from "./commands/themes.mjs";
import { upgradeTheme } from "./commands/upgrade.mjs";
import { verifyThemeCommand } from "./commands/verify.mjs";
import { BASE, cmd, die, flags, validateCli } from "./runtime.mjs";

validateCli();

const COMMANDS = {
  list: listThemes,
  show: showTheme,
  add: addTheme,
  init: initTheme,
  upgrade: upgradeTheme,
  check: checkTheme,
  verify: verifyThemeCommand,
  audit: auditTheme,
  render: renderCommand,
  passport: passportCommand,
};

const main = async () => {
  if (!cmd || cmd === "help" || (flags.has("help") && cmd !== "render")) {
    console.log(`ztheme CLI（不依赖 shadcn）
用法：
  ztheme list                       列出全部主题
  ztheme show <slug>                打印单套主题的 JSON
  ztheme add <slug> [--out dir] [--print]
                                    生成 <dir>/<slug>.css（默认 ztheme/），--print 直接输出
  ztheme add <slug> --patch globals.css [--dry-run]
                                    把主题写进 globals.css 的标记块（幂等）；
                                    --dry-run 只报告会改什么，不落盘
  ztheme check <slug> [--strict]    检查亮暗成对与对比度；--strict 时有不达标即 exit 1
  ztheme check --file globals.css [--strict]
                                    校验你自己的 globals.css（也接受目录，CI 里当门禁用）;
                                    判定走站点 POST /r/check，无法判定的配色 --strict 也算失败；
                                    声明了字体令牌时一并判 CJK 回退
  ztheme check --file globals.css --rules <slug>
  ztheme check --a11y <slug>         打印该主题的真机审计结果；--strict 下「未审计」也算失败
                                    同时校验该主题的规则断言（圆角档位/字距/底色明暗）
  ztheme init <slug> [--dir .]      生成 ztheme/<slug>.css + AGENTS.md 片段 + .ztheme/theme-lock.json
  ztheme check --lock [--file x.css]
                                    与锁文件比对：本地 CSS 变差、或站点主题已更新时报警（--strict 判失败）
  ztheme upgrade --check [--lock x.json] [--strict]
                                    与锁文件比对站点当前主题：列出令牌增删改与对比度影响（--strict 判失败）
  ztheme upgrade --pr [--write] [--force]
                                    按站点当前版本生成本地升级分支（默认 dry-run；不 push、不合入）
  ztheme verify <slug> [--allow-missing] [--allow-unknown]
                                    拉站点已发布验证结论并本地复算比对；两者一致才 PASS。
                                    --allow-missing 无结论时跳过；--allow-unknown 容忍无法判定的配对
  ztheme audit [path] [--json] [--theme <slug>] [--max-warnings <n>] [--quiet]
  ztheme audit [path] --fix [--write]    打印可审阅的 patch；--write 才落盘
  ztheme audit [path] --explain [--token <PAT>]  让站点 AI 解释发现（只读，不写盘）
                                    扫描 TSX/JSX/TS/JS 里的硬编码颜色与任意值；
                                    --json 只输出 JSON；默认只告警，不阻断
  ztheme render <init|--profile cjk|theme ...>
                                    渲染验收（薄转发到独立包 ztheme-render）：
                                    真实页面采集 + 站点 /r/render-check 判定；需要
                                    Playwright，不在主 CLI 依赖里（未安装时提示 npx 命令并 exit 2）
  ztheme passport [slug] [--json] [--out FILE] [--origin preset|user|import|ai-assisted]
                       [--license Apache-2.0] [--ai-model NAME] [--prompt-digest SHA]
                                    从 .ztheme/theme-lock.json 生成主题护照 ztheme.passport/1
                                    （可复算快照；无签名，Q6）
环境变量：
  ZTHEME_BASE            站点地址，默认 ${BASE}
  ZTHEME_THEME           audit 的对照主题（等价 --theme）
  ZTHEME_TOKEN           audit --explain 的站点令牌（等价 --token）
  ZTHEME_MAX_WARNINGS    audit 的告警阈值（等价 --max-warnings）`);
    return;
  }

  const command = COMMANDS[cmd];
  if (command) {
    await command();
    return;
  }

  die("未知命令 " + cmd + "（用 --help 看用法）");
};

main().catch((e) => die(String(e?.message ?? e)));
