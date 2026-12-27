import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { LOCK_FILE, die, flags, positionals } from "../runtime.mjs";

/**
 * ztheme passport [slug] —— Theme Passport（M3，P1；Q6 已拍板：不做签名）。
 *
 * 从本地 `.ztheme/theme-lock.json`（ztheme init 产物）组装一份可机器读取、可复算的
 * `ztheme.passport/1` 档案：主题摘要、来源/许可（可显式给出，缺省 unknown）、锁定时点、
 * 当时锁定的验证结果（contrast.fails/unknown、rules.assertionFails、verifiedOk）。
 *
 * 边界（如实）：
 * - 只读本地锁文件，不联网、不夸大成「最新结论」；快照时间取自 lock.lockedAt/verifiedAt。
 * - 不包含交叉移植/端口保真（DSH 部分已收窄）。
 * - 无密码学签名（Q6）；`digest` 只是内容摘要，任何人可重算但不等同签发证明。
 * - AI 参与信息为自愿声明（--ai-model / --prompt-digest），站方未验证。
 */
const CLI_VERSION = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")).version;

function valueOf(flag) {
  const i = process.argv.indexOf(flag);
  return i >= 0 && i + 1 < process.argv.length ? process.argv[i + 1] : null;
}

function sha256Of(value) {
  return "sha256:" + createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

export const passportCommand = async () => {
  const slugArg = positionals[0] || null;
  const lockPath = resolve(process.cwd(), valueOf("--lock") || LOCK_FILE);
  if (!existsSync(lockPath)) {
    die("找不到锁文件 " + lockPath + "（先在项目里运行 ztheme init <slug>）");
  }
  let lock;
  try {
    lock = JSON.parse(readFileSync(lockPath, "utf8").replace(/^\uFEFF/, ""));
  } catch (error) {
    die("锁文件不是合法 JSON：" + lockPath + "：" + String((error && error.message) || error));
  }
  if (!lock || typeof lock !== "object" || typeof lock.slug !== "string") {
    die("锁文件缺少 slug：" + lockPath);
  }
  if (slugArg && slugArg !== lock.slug) {
    die("主题不匹配：命令行给了 " + slugArg + "，锁文件是 " + lock.slug);
  }

  const result = lock.result && typeof lock.result === "object" ? lock.result : {};
  const fails = Array.isArray(result.fails) ? result.fails : [];
  const unknown = Array.isArray(result.unknown) ? result.unknown : [];
  const assertionFails = Array.isArray(result.assertionFails) ? result.assertionFails : [];
  const contrastOk = fails.length === 0 && unknown.length === 0;
  const rulesOk = assertionFails.length === 0;
  const checkedAt = lock.verifiedAt || lock.lockedAt || null;

  const provenance = [];
  if (lock.lockedAt) {
    provenance.push({
      at: lock.lockedAt,
      tool: "ztheme-cli",
      action: "theme-lock",
      detail: "lock " + lock.slug + (lock.base ? " from " + lock.base : ""),
    });
  }
  const aiModel = valueOf("--ai-model");
  const promptDigest = valueOf("--prompt-digest");
  if (aiModel || promptDigest) {
    provenance.push({
      at: new Date().toISOString(),
      tool: "ztheme-cli",
      action: "ai-assisted",
      model: aiModel || "unspecified",
      promptDigest: promptDigest || null,
      note: "self-declared by user; not verified by ztheme",
    });
  }

  const body = {
    schema: "ztheme.passport/1",
    generatedAt: new Date().toISOString(),
    theme: {
      slug: lock.slug,
      label: lock.label || lock.slug,
      digest: lock.themeDigest || null,
      lockedAt: lock.lockedAt || null,
    },
    origin: {
      type: valueOf("--origin") || "site-registry",
      upstream: {
        license: valueOf("--license") || "unknown",
        attribution: valueOf("--attribution") || null,
      },
    },
    provenance,
    verification: {
      source: "theme-lock-snapshot",
      checkedAt,
      verifiedOk: typeof lock.verifiedOk === "boolean" ? lock.verifiedOk : null,
      contrast: { ok: contrastOk, fails, unknown },
      rules: { ok: rulesOk, assertionFails },
      note: "快照来自 .ztheme/theme-lock.json；要最新可复算结论请重新运行 ztheme verify <slug> / ztheme check --lock",
    },
    signed: false,
    reproduce: "npx ztheme-cli@" + CLI_VERSION + " verify " + lock.slug,
  };
  const passport = { ...body, digest: sha256Of(body) };

  const outPath = resolve(process.cwd(), valueOf("--out") || ".ztheme/passport.json");
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, JSON.stringify(passport, null, 2) + "\n", "utf8");

  if (flags.has("json")) {
    console.log(JSON.stringify(passport, null, 2));
  } else {
    console.log("Theme Passport " + passport.schema + "（无签名、可复算档案；Q6：签名不做）");
    console.log("  主题：" + passport.theme.slug + "（" + passport.theme.label + "）digest=" + passport.theme.digest);
    console.log("  来源：" + passport.origin.type + "；许可：" + passport.origin.upstream.license);
    console.log("  验证快照：" + (checkedAt || "无") + "；contrast.ok=" + contrastOk + "；rules.ok=" + rulesOk + "；verifiedOk=" + passport.verification.verifiedOk);
    console.log("  写入：" + outPath);
    console.log("  passport digest：" + passport.digest);
  }
};
