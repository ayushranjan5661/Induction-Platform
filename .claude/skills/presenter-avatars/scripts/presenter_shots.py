"""Contact sheet of 3D cartoon presenters, rendered by the app's own engine through the dev lab.

    python .claude/skills/presenter-avatars/scripts/presenter_shots.py --out sheet.png
    python .claude/skills/presenter-avatars/scripts/presenter_shots.py --chars 01-maya,14-omar --shots front,wave,talk,point,walk
    python .claude/skills/presenter-avatars/scripts/presenter_shots.py --shots "front,act=POINT_LEFT&t=0.7&emotion=SERIOUS"
    python .claude/skills/presenter-avatars/scripts/presenter_shots.py --stdout > sheet.b64   # when file writes are refused

Needs `npm run dev` (the lab exists in dev only: http://localhost:5173/dev/toon3d) and Python
Playwright + Pillow. Rows are characters, columns are shots. Each shot is a frozen frame of
`/dev/toon3d?c=<id>&bare&<shot query>`; the lab steps the animation `t` seconds at 60 fps.

Shot presets (or pass a raw query string):
  front     standing, FRIENDLY
  wave      WAVE gesture mid-motion, CHEERFUL
  talk      mouth open on "aa", EXCITED (lip-sync shape)
  point     POINT_RIGHT, SERIOUS
  walk      walkIn clip half way (walk cycle, feet and arm swing)
  medium    the player's medium framing turned toward the content
Lab query keys: c, bare, emotion=<EMOTION>, act=<clip or GESTURE>[,more], t=<seconds>,
talk=<viseme word>, frame=medium, face=<yaw radians>.
Thumbnails (head-and-shoulders stills) are not covered here: open /dev/toon3d?bare&still.
"""
from __future__ import annotations

import argparse
import base64
import io
import json
import re
import sys
from pathlib import Path

PRESETS = {
    "front": "emotion=FRIENDLY&t=0.3",
    "wave": "act=WAVE&t=0.8&emotion=CHEERFUL",
    "talk": "talk=aa&emotion=EXCITED&t=0.3",
    "point": "act=POINT_RIGHT&t=0.7&emotion=SERIOUS",
    "walk": "act=walkIn&t=1.6",
    "medium": "frame=medium&face=0.26&emotion=FRIENDLY&t=0.3",
}
ROOT = Path(__file__).resolve().parents[4]


def all_characters() -> list[str]:
    src = (ROOT / "packages/shared/src/contracts.ts").read_text(encoding="utf8")
    body = src[src.index("export const CHARACTERS"):]
    body = body[: body.index("] as const")] if "] as const" in body else body[:6000]
    return re.findall(r"id:\s*'([^']+)'", body)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--chars", default="all", help="comma list of ids (01-maya,...) or 'all'")
    ap.add_argument("--shots", default="front,wave,talk")
    ap.add_argument("--staff", default="http://localhost:5173")
    ap.add_argument("--tile", default="260x380", help="tile size WxH")
    ap.add_argument("--out", default="presenters-sheet.png")
    ap.add_argument("--stdout", action="store_true", help="print the PNG as base64 instead of writing it")
    a = ap.parse_args()

    try:
        from PIL import Image, ImageDraw
        from playwright.sync_api import sync_playwright
    except ImportError:
        print("Needs: python -m pip install playwright pillow && python -m playwright install chromium", file=sys.stderr)
        return 2

    chars = all_characters() if a.chars == "all" else [c.strip() for c in a.chars.split(",") if c.strip()]
    shots = [s.strip() for s in a.shots.split(",") if s.strip()] if "&" not in a.shots else a.shots.split(",")
    tw, th = (int(v) for v in a.tile.split("x"))
    label_h = 22
    sheet = Image.new("RGB", (tw * len(shots), (th + label_h) * len(chars) + label_h), (30, 34, 44))
    draw = ImageDraw.Draw(sheet)
    for j, s in enumerate(shots):
        draw.text((j * tw + 8, 5), s if s in PRESETS else s[:36], fill=(230, 230, 230))

    errors: list[str] = []
    with sync_playwright() as pw:
        browser = pw.chromium.launch(args=["--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"])
        page = browser.new_page(viewport={"width": tw * 2, "height": th * 2})
        page.on("pageerror", lambda e: errors.append(str(e).splitlines()[0]))
        for i, cid in enumerate(chars):
            y = label_h + i * (th + label_h)
            draw.text((8, y + 4), cid, fill=(230, 230, 230))
            for j, s in enumerate(shots):
                q = PRESETS.get(s, s)
                try:
                    page.goto(f"{a.staff}/dev/toon3d?c={cid}&bare&{q}", wait_until="load", timeout=30000)
                    page.wait_for_function("() => !!window.__toon", timeout=20000)
                    page.wait_for_timeout(300)
                    png = page.screenshot()
                except Exception as e:  # noqa: BLE001
                    errors.append(f"{cid} {s}: {type(e).__name__}")
                    continue
                tile = Image.open(io.BytesIO(png)).convert("RGB").resize((tw, th))
                sheet.paste(tile, (j * tw, y + label_h))
        browser.close()

    buf = io.BytesIO()
    sheet.save(buf, "PNG")
    if a.stdout:
        sys.stdout.write(base64.b64encode(buf.getvalue()).decode())
    else:
        try:
            Path(a.out).write_bytes(buf.getvalue())
            print(f"wrote {Path(a.out).resolve()} ({len(chars)} characters x {len(shots)} shots)", file=sys.stderr)
        except PermissionError:
            print("PermissionError writing the sheet; re-run with --stdout and decode the base64.", file=sys.stderr)
            return 1
    if errors:
        print(json.dumps({"errors": errors[:10]}), file=sys.stderr)
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())
