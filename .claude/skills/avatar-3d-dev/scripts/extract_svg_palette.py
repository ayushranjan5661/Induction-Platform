#!/usr/bin/env python3
"""
List what a 2D character SVG is made of, as a starting point for the 3D palette and part list.

Prints: viewBox, part comments (artists often label layers), named groups/classes,
every solid colour with its use count, and each gradient's stops with a suggested
base colour (the middle stop) for toon materials.

Usage: python3 extract_svg_palette.py character.svg [--json]
"""
import json, re, sys
import xml.etree.ElementTree as ET
from collections import Counter

HEX = re.compile(r"#(?:[0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b")


def norm(c):
    c = c.upper()
    return "#" + "".join(ch * 2 for ch in c[1:]) if len(c) == 4 else c


def strip_ns(tag):
    return tag.split("}", 1)[-1]


def main():
    if len(sys.argv) < 2:
        print(__doc__); sys.exit(1)
    path, as_json = sys.argv[1], "--json" in sys.argv
    raw = open(path, encoding="utf-8").read()
    raw_no_meta = re.sub(r"<metadata>.*?</metadata>", "", raw, flags=re.S)
    root = ET.fromstring(raw_no_meta)

    comments = [c.strip() for c in re.findall(r"<!--(.*?)-->", raw_no_meta, flags=re.S) if c.strip()]
    title = next((el.text for el in root.iter() if strip_ns(el.tag) == "title" and el.text), "")

    solids, gradients, groups = Counter(), {}, Counter()
    for el in root.iter():
        tag = strip_ns(el.tag)
        if tag in ("linearGradient", "radialGradient"):
            stops = [norm(m.group(0)) for s in el if strip_ns(s.tag) == "stop"
                     for m in [HEX.search(s.get("stop-color", "") + " " + s.get("style", ""))] if m]
            gradients[el.get("id", "?")] = stops
            continue
        if tag == "stop":
            continue
        for attr in ("fill", "stroke"):
            m = HEX.search(el.get(attr, ""))
            if m:
                solids[(norm(m.group(0)), attr)] += 1
        for m in HEX.finditer(el.get("style", "")):
            solids[(norm(m.group(0)), "style")] += 1
        if tag == "g":
            for key in ("id", "class"):
                if el.get(key):
                    groups[f"{key}={el.get(key)}"] += 1

    used_grads = Counter(re.findall(r"url\(#([^)]+)\)", raw_no_meta))
    result = {
        "title": title,
        "viewBox": root.get("viewBox"),
        "part_comments": comments,
        "groups": [g for g, _ in groups.most_common(40)],
        "solid_colours": [{"hex": h, "as": a, "count": n} for (h, a), n in solids.most_common()],
        "gradients": [{"id": gid, "stops": st, "base": st[len(st) // 2] if st else None, "uses": used_grads.get(gid, 0)}
                      for gid, st in gradients.items()],
    }
    if as_json:
        print(json.dumps(result, indent=2)); return

    print(f"Title: {title or '(none)'}\nviewBox: {result['viewBox']}")
    if comments:
        print("\nPart comments (layer order, back to front):")
        for c in comments:
            print("  -", c)
    if result["groups"]:
        print("\nNamed groups:", ", ".join(result["groups"]))
    print("\nGradients (base = middle stop, a good toon colour):")
    for g in sorted(result["gradients"], key=lambda g: -g["uses"]):
        print(f"  {g['id']:<14} uses {g['uses']:<3} base {g['base']}  stops {' '.join(g['stops'])}")
    print("\nSolid colours:")
    for s in result["solid_colours"][:40]:
        print(f"  {s['hex']}  {s['as']:<6} x{s['count']}")
    print("\nTip: the most-used dark stroke is usually the ink outline colour for the 3D outline shader.")


if __name__ == "__main__":
    main()
