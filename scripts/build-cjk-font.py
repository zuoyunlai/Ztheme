#!/usr/bin/env python3
"""构建站内中文子集字体（Ztheme Han）。

来源：Windows 自带的 NotoSansSC-VF.ttf（SIL OFL 1.1，允许再分发/修改/商用）。
做法：按 wght 400/700 实例化 → 子集到「源码里实际出现的字形 + 常用标点/拉丁」→ woff2。

为什么子集：中文全量 17.7MB，首屏不可接受；站内实际只用 1500 左右字形，
子集后两个字重合计约 440KB。

子集外的字（用户输入、AI 新生成的生僻字）会自动回退到系统中文栈，不会出豆腐块；
新增中文文案如果引入新字形，check:cjk-font 会红并提示重跑本脚本。

用法：python scripts/build-cjk-font.py
"""
from __future__ import annotations

import json
from datetime import date
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

ROOT = Path(__file__).resolve().parent.parent
VF = Path(r"C:\Windows\Fonts\NotoSansSC-VF.ttf")
FAMILY = "Ztheme Han"
WEIGHTS = (400, 700)
FONT_DIR = ROOT / "public/fonts/local/zh-sans"
CSS_OUT = ROOT / "public/fonts/zh-sans.css"
MANIFEST = ROOT / "data/local-fonts.json"
COVERAGE = ROOT / "data/cjk-glyph-coverage.json"
LICENSE_OUT = FONT_DIR / "OFL.txt"
LICENSE_SOURCE = ROOT / "docs/legal/OFL-1.1-NotoSansSC.txt"

SCAN_DIRS = ("app", "components", "utils", "lib", "config", "data")
# 常用标点与拉丁：避免「，。！？（）」和数字英文在子集里缺字
EXTRA = (
    "，。！？、；：（）《》“”‘’【】—…·°%￥$()[]{}<>+-=/\\|_ 0123456789"
    "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ"
)


def collect_glyphs() -> str:
    text = ""
    for sub in SCAN_DIRS:
        for path in (ROOT / sub).rglob("*"):
            if path.suffix in {".ts", ".tsx", ".json"} and path.is_file():
                text += path.read_text(encoding="utf-8", errors="ignore")
    chars = {c for c in text if "\u3400" <= c <= "\u9fff" or "\uf900" <= c <= "\ufaff"}
    chars |= set(EXTRA)
    return "".join(sorted(chars))


def build_weight(glyphs: str, weight: int) -> Path:
    font = TTFont(VF)
    instance = instantiateVariableFont(font, {"wght": weight}, inplace=False)
    options = subset.Options()
    options.flavor = "woff2"
    options.layout_features = ["*"]
    subsetter = subset.Subsetter(options)
    subsetter.populate(text=glyphs)
    subsetter.subset(instance)
    target = FONT_DIR / f"{weight}.woff2"
    instance.flavor = "woff2"
    instance.save(target)
    return target


def main() -> None:
    if not VF.exists():
        raise SystemExit(f"找不到源字体：{VF}（需要 Windows 自带的 Noto Sans SC VF）")

    FONT_DIR.mkdir(parents=True, exist_ok=True)
    glyphs = collect_glyphs()
    sizes = {}
    for weight in WEIGHTS:
        target = build_weight(glyphs, weight)
        sizes[str(weight)] = target.stat().st_size

    # 清单：只登记事实（文件、许可、来源），字形集单独存，方便门禁比对
    manifest = json.loads(MANIFEST.read_text(encoding="utf-8"))
    manifest.setdefault("families", {})[FAMILY] = {
        "weights": [str(w) for w in WEIGHTS],
        "files": {str(w): f"/fonts/local/zh-sans/{w}.woff2" for w in WEIGHTS},
        "license": "OFL-1.1",
        "licenseSource": "https://fonts.google.com/noto/specimen/Noto+Sans+SC",
        "derivedFrom": "Noto Sans SC（Windows 自带 NotoSansSC-VF.ttf，子集化后改名）",
        "note": "仅含站内出现的字形 + 常用标点/拉丁；子集外字符回退系统中文栈。",
        "css": "/fonts/zh-sans.css",
    }
    with MANIFEST.open("w", encoding="utf-8", newline="\n") as handle:
        handle.write(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n")

    with COVERAGE.open("w", encoding="utf-8", newline="\n") as handle:
        handle.write(
            json.dumps(
                {
                    "builtAt": date.today().isoformat(),
                    "family": FAMILY,
                    "glyphCount": len(glyphs),
                    "glyphs": glyphs,
                },
                ensure_ascii=False,
            )
            + "\n"
        )

    faces = "\n\n".join(
        f'@font-face {{\n  font-family: "{FAMILY}";\n  font-style: normal;\n'
        f"  font-weight: {w};\n  font-display: swap;\n"
        f'  src: url("/fonts/local/zh-sans/{w}.woff2") format("woff2");\n}}'
        for w in WEIGHTS
    )
    with CSS_OUT.open("w", encoding="utf-8", newline="\n") as handle:
        handle.write("/* 自动生成：python scripts/build-cjk-font.py（勿手改） */\n" + faces + "\n")

    if LICENSE_SOURCE.exists():
        with LICENSE_OUT.open("w", encoding="utf-8", newline="\n") as handle:
            handle.write(LICENSE_SOURCE.read_text(encoding="utf-8"))
    else:
        print(f"警告：缺少 {LICENSE_SOURCE}，未写 OFL.txt")

    print(f"{FAMILY}: 字形 {len(glyphs)}，"
          + "、".join(f"{w}={sizes[str(w)]/1024:.0f}KB" for w in WEIGHTS))


if __name__ == "__main__":
    main()
