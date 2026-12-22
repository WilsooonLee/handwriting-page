#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""给手写引擎补缺字的笔画中线。

engine/glyphs.js 只收了手写样本里出现过的字，其余汉字靠笔画中线现场合成
（engine/medians.js）。本脚本从 hanzi-writer-data 取缺字的笔画中线，
按同一套换算写出 engine/medians-custom.js，页面里按
glyphs.js → medians.js → medians-extra.js → medians-custom.js 的顺序引入即可。

用法：
    python3 scripts/build_medians.py 永和很你
    python3 scripts/build_medians.py --scan examples/content-sample.js
    python3 scripts/build_medians.py --scan content.js --out engine/medians-custom.js

要联网（jsDelivr，不通则退回 unpkg）。拉丁字母、数字、符号不在 hanzi-writer-data 里，
缺了会退回系统字体，见 SKILL.md「已知限制」。
"""
import argparse
import json
import os
import re
import sys
import urllib.parse
import urllib.request

KX = 0.001199488   # 源 x（1024 网格）→ em
KY = 0.001394729   # 源 y（1024 网格）→ em
BASE_Y = -0.083678  # 源 y=0 落在基线下方多少 em
ADV = 0.86         # 汉字步进（em）
SOURCES = (
    "https://cdn.jsdelivr.net/npm/hanzi-writer-data@2.0/{}.json",
    "https://unpkg.com/hanzi-writer-data@2.0/{}.json",
)
KEY_GLYPH = re.compile(r'"([^"]+)":\[\[\d')
KEY_MEDIAN = re.compile(r'"([^"]+)":\{"adv"')


def w_of(length):
    """笔锋粗细系数：笔画总长越长（字越密）笔画越细，避免糊成一片。"""
    return min(1.0, max(0.6, 0.0429 * length * length - 0.5567 * length + 2.3801))


def convert(medians):
    """hanzi-writer-data 的中线 → 引擎格式（em，y 向上，基线 y=0）。

    返回 (条目, 粗细系数)。
    """
    xs = [p[0] for s in medians for p in s]
    bx = ADV / 2 - (min(xs) + max(xs)) / 2 * KX      # 墨迹在步进宽度里居中
    out = [[[round(p[0] * KX + bx, 4), round(p[1] * KY + BASE_Y, 4)] for p in s]
           for s in medians]
    length = sum(
        ((s[i][0] - s[i - 1][0]) ** 2 + (s[i][1] - s[i - 1][1]) ** 2) ** 0.5
        for s in out for i in range(1, len(s))
    )
    return {"adv": ADV, "m": out}, round(w_of(length), 2)


def fetch(ch):
    """取一个字的笔画中线；取不到返回 None。"""
    q = urllib.parse.quote(ch)
    for tpl in SOURCES:
        try:
            with urllib.request.urlopen(tpl.format(q), timeout=20) as r:
                return json.loads(r.read().decode("utf-8"))
        except Exception:
            continue
    return None


def covered(paths):
    """已收录的字：字形库 + 各笔画文件。"""
    have = set()
    for p in paths:
        if not os.path.exists(p):
            continue
        with open(p, encoding="utf-8") as f:
            src = f.read()
        have |= set(KEY_GLYPH.findall(src)) | set(KEY_MEDIAN.findall(src))
    return have


def load_custom(path):
    """读回已有的 custom 文件，保住之前补过的字。"""
    if not os.path.exists(path):
        return {}, {}

    def grab(name):
        m = re.search(r"var %s = (\{.*?\});\n" % name, open(path, encoding="utf-8").read(), re.S)
        return json.loads(m.group(1)) if m else {}

    return grab("NEW"), grab("W")


def scan_content(path):
    """从内容文件里取全部汉字（只看 HW_CONTENT 里的字符串，行内标记先剥掉）。"""
    with open(path, encoding="utf-8") as f:
        src = f.read()
    src = re.sub(r"/\*.*?\*/", "", src, flags=re.S)      # 先去注释，免得把注释里的字也补了
    i = src.find("HW_CONTENT")
    if i >= 0:
        src = src[i:]
    src = re.sub(r"\[\[([^\]]*)\]\]", lambda m: m.group(1).replace("|", ""), src)
    src = re.sub(r"[\^_]\{([^}]*)\}", r"\1", src)
    src = re.sub(r"\{u:([^}]*)\}", r"\1", src)
    return {c for c in src if "\u4e00" <= c <= "\u9fff"}


def write(path, new, w):
    with open(path, "w", encoding="utf-8") as f:
        f.write(
            "/* 补笔画中线：由 scripts/build_medians.py 生成，请勿手改。\n"
            "   汉字中线取自 hanzi-writer-data@2.0（Arphic PL 授权），坐标换算与 engine/medians.js 一致。\n"
            "   2026-12-22 整理发布：经缩放、y 轴翻转、基线平移和墨迹居中。 */\n"
            "(function () {\n"
            "  var M = window.HW_MEDIANS || {};\n"
            "  var NEW = " + json.dumps(new, ensure_ascii=False, separators=(",", ":")) + ";\n"
            "  var W = " + json.dumps(w, ensure_ascii=False, separators=(",", ":")) + ";\n"
            "  Object.keys(NEW).forEach(function (k) { M[k] = NEW[k]; });\n"
            "  Object.keys(W).forEach(function (k) { if (M[k]) M[k].w = W[k]; });\n"
            "})();\n"
        )


def main():
    ap = argparse.ArgumentParser(description="给手写引擎补缺字的笔画中线")
    ap.add_argument("chars", nargs="*", help="要补的汉字")
    ap.add_argument("--scan", help="从内容文件里扫出全部汉字")
    ap.add_argument("--engine", default="engine", help="引擎目录（默认 engine）")
    ap.add_argument("--out", help="输出文件（默认 <engine>/medians-custom.js）")
    args = ap.parse_args()

    out = args.out or os.path.join(args.engine, "medians-custom.js")
    want = set(args.chars)
    if args.scan:
        want |= scan_content(args.scan)
    want = {c for c in want if "\u4e00" <= c <= "\u9fff"}
    if not want:
        sys.exit("没有要补的汉字。")

    have = covered([os.path.join(args.engine, n)
                    for n in ("glyphs.js", "medians.js", "medians-extra.js")])
    new, w = load_custom(out)
    have |= set(new)

    todo = sorted(want - have)
    if not todo:
        print("这些字都有笔迹了，不用补。")
        return

    failed = []
    for ch in todo:
        data = fetch(ch)
        if not data or "medians" not in data:
            failed.append(ch)
            continue
        new[ch], w[ch] = convert(data["medians"])
        print("补 %s  笔画 %d  粗细系数 %s" % (ch, len(new[ch]["m"]), w[ch]))

    write(out, new, w)
    print("写入 %s（共 %d 字）" % (out, len(new)))
    if failed:
        print("取不到：%s（hanzi-writer-data 里没有这些字）" % "".join(failed))


if __name__ == "__main__":
    main()
