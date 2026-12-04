#!/usr/bin/env python3
"""构建站内中文子集字体（Ztheme Han / Ztheme Han Serif）。

来源：Windows 自带的 NotoSansSC-VF.ttf 与 NotoSerifSC-VF.ttf（SIL OFL 1.1，
允许再分发/修改/商用）。做法：按 wght 400/700 实例化 → 子集到「源码里实际出现的
字形 + 常用标点/拉丁」→ woff2。

为什么子集：中文全量 17.7MB / 25MB，首屏不可接受；站内实际只用 1500 左右字形，
两个家族 × 两个字重合计约 0.9MB。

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

# (家族名, 源字体, 输出子目录) —— OFL 要求修改版改名，故不沿用 Noto 名字
FAMILIES = (
    ("Ztheme Han", Path(r"C:\Windows\Fonts\NotoSansSC-VF.ttf"), "zh-sans", "Noto Sans SC"),
    ("Ztheme Han Serif", Path(r"C:\Windows\Fonts\NotoSerifSC-VF.ttf"), "zh-serif", "Noto Serif SC"),
)
WEIGHTS = (400, 700)
CSS_OUT = ROOT / "public/fonts/zh-fonts.css"
MANIFEST = ROOT / "data/local-fonts.json"
COVERAGE = ROOT / "data/cjk-glyph-coverage.json"
LICENSE_DIR = ROOT / "docs/legal"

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


def build_weight(source: Path, glyphs: str, target: Path, weight: int) -> int:
    font = TTFont(source)
    instance = instantiateVariableFont(font, {"wght": weight}, inplace=False)
    options = subset.Options()
    options.flavor = "woff2"
    options.layout_features = ["*"]
    subsetter = subset.Subsetter(options)
    subsetter.populate(text=glyphs)
    subsetter.subset(instance)
    instance.flavor = "woff2"
    instance.save(target)
    return target.stat().st_size


def main() -> None:
    glyphs = collect_glyphs()
    manifest = json.loads(MANIFEST.read_text(encoding="utf-8"))
    manifest.setdefault("families", {})
    faces: list[str] = []
    report: list[str] = []

    for family, source, slug, upstream in FAMILIES:
        if not source.exists():
            raise SystemExit(f"找不到源字体：{source}")
        out_dir = ROOT / "public/fonts/local" / slug
        out_dir.mkdir(parents=True, exist_ok=True)
        sizes = {}
        for weight in WEIGHTS:
            target = out_dir / f"{weight}.woff2"
            sizes[weight] = build_weight(source, glyphs, target, weight)
            faces.append(
                f'@font-face {{\n  font-family: "{family}";\n  font-style: normal;\n'
                f"  font-weight: {weight};\n  font-display: swap;\n"
                f'  src: url("/fonts/local/{slug}/{weight}.woff2") format("woff2");\n}}'
            )
        manifest["families"][family] = {
            "weights": [str(w) for w in WEIGHTS],
            "files": {str(w): f"/fonts/local/{slug}/{w}.woff2" for w in WEIGHTS},
            "license": "OFL-1.1",
            "licenseSource": f"https://fonts.google.com/noto/specimen/{upstream.replace(' ', '+')}",
            "derivedFrom": f"{upstream}（Windows 自带 VF，子集化后改名）",
            "note": "仅含站内出现的字形 + 常用标点/拉丁；子集外字符回退系统中文栈。",
            "css": "/fonts/zh-fonts.css",
        }
        license_src = LICENSE_DIR / f"OFL-1.1-{upstream.replace(' ', '')}.txt"
        if license_src.exists():
            (out_dir / "OFL.txt").write_text(
                license_src.read_text(encoding="utf-8"), encoding="utf-8", newline="\n"
            )
        else:
            print(f"警告：缺少 {license_src}，未写 OFL.txt")
        report.append(f"{family}: " + "、".join(f"{w}={sizes[w]/1024:.0f}KB" for w in WEIGHTS))

    with MANIFEST.open("w", encoding="utf-8", newline="\n") as handle:
        handle.write(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n")

    with COVERAGE.open("w", encoding="utf-8", newline="\n") as handle:
        handle.write(
            json.dumps(
                {
                    "builtAt": date.today().isoformat(),
                    "families": [family for family, *_ in FAMILIES],
                    "glyphCount": len(glyphs),
                    "glyphs": glyphs,
                },
                ensure_ascii=False,
            )
            + "\n"
        )

    with CSS_OUT.open("w", encoding="utf-8", newline="\n") as handle:
        handle.write("/* 自动生成：python scripts/build-cjk-font.py（勿手改） */\n")
        handle.write("\n\n".join(faces) + "\n")

    print(f"字形 {len(glyphs)}：" + "；".join(report))


if __name__ == "__main__":
    main()
