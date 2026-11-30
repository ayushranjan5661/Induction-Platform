#!/usr/bin/env python3
"""
Deterministic gait snapshots for an avatar page that exposes window.__avatar (?debug).

Steps the simulation at a fixed 1/60 s in headless Chromium, captures one stride per
movement case as a contact sheet, prints phase / pelvis / stance per frame, and runs a
stop-and-settle check.

Usage:
  python3 gait_snapshots.py page.html --out shots/
  python3 gait_snapshots.py page.html --out shots/ --three ./three.min.js
  python3 gait_snapshots.py page.html --out shots/ --cases forward,backward --frames 10
  python3 gait_snapshots.py page.html --out shots/ --pose
Requires: playwright (with Chromium), pillow.
"""
import argparse, asyncio, json, os, pathlib, re, shutil, sys, tempfile

CASES = {
    #  name       keys                 camera azimuth offset (rad, relative to the character)
    "forward":  (["KeyW"],              -1.5708),   # side view from the character's right
    "backward": (["KeyS"],              -1.5708),
    "left":     (["KeyA"],               0.0),      # front view
    "right":    (["KeyD"],               0.0),
    "brisk":    (["KeyW", "ShiftLeft"], -1.2),
    "turn":     (["KeyQ"],              -0.62),
}
POSES = [("pose_front", 0.0, 1.0, 4.1), ("pose_three_quarter", -0.7, 1.0, 4.1), ("pose_back", 3.14, 1.0, 4.1),
         ("pose_face", 0.0, 1.32, 1.5), ("pose_face_three_quarter", -0.9, 1.32, 1.5)]


def prepare(page, three, hide):
    src = open(page, encoding="utf-8").read()
    if three:
        src = re.sub(r'<script src="[^"]*three[^"]*\.js"></script>',
                     '<script src="three.min.js"></script>', src, count=1)
    if hide:
        src = src.replace("</style>", f"{hide}{{display:none!important}}</style>", 1)
    tmp = tempfile.mkdtemp(prefix="avatar_snap_")
    out = os.path.join(tmp, "page.html")
    with open(out, "w", encoding="utf-8") as f:
        f.write(src)
    if three:
        shutil.copy(three, os.path.join(tmp, "three.min.js"))
    # as_uri() gives a valid file URL on Windows too (file:///C:/...), unlike "file://" + path.
    return pathlib.Path(out).as_uri() + "?debug", tmp


def sheet(paths, dest, cols=4, scale=0.6):
    from PIL import Image
    ims = [Image.open(p) for p in paths]
    w, h = ims[0].size
    sw, sh = int(w * scale), int(h * scale)
    rows = (len(ims) + cols - 1) // cols
    canvas = Image.new("RGB", (sw * cols, sh * rows), "white")
    for i, im in enumerate(ims):
        canvas.paste(im.resize((sw, sh)), ((i % cols) * sw, (i // cols) * sh))
    canvas.save(dest)


async def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("page")
    ap.add_argument("--out", default="shots")
    ap.add_argument("--three", help="local three.min.js to use instead of the CDN")
    ap.add_argument("--cases", default="forward,backward,left,right,turn")
    ap.add_argument("--frames", type=int, default=8, help="frames per sheet")
    ap.add_argument("--hide", default=".top,.legend,.pad", help="CSS selector for UI to hide")
    ap.add_argument("--pose", action="store_true", help="only capture idle close-ups")
    ap.add_argument("--size", default="900x700")
    a = ap.parse_args()

    from playwright.async_api import async_playwright
    os.makedirs(a.out, exist_ok=True)
    url, tmp_dir = prepare(a.page, a.three, a.hide)
    W, H = map(int, a.size.split("x"))
    clip = {"x": int(W * 0.25), "y": int(H * 0.06), "width": int(W * 0.5), "height": int(H * 0.86)}

    async with async_playwright() as p:
        browser = await p.chromium.launch(args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"])
        errors, failed = [], False

        async def fresh():
            pg = await browser.new_page(viewport={"width": W, "height": H})
            pg.on("pageerror", lambda e: errors.append(str(e)))
            await pg.goto(url)
            try:
                await pg.wait_for_function("window.__avatar !== undefined", timeout=15000)
            except Exception:
                print("window.__avatar never appeared (the page must expose it under ?debug).")
                for e in errors:
                    print("  page error:", e)
                if any("THREE is not defined" in e for e in errors):
                    print("  three.js did not load (no network from the headless browser?). "
                          "Re-run with --three path/to/three.min.js (r128).")
                await browser.close()
                shutil.rmtree(tmp_dir, ignore_errors=True)
                sys.exit(1)
            await pg.evaluate("""()=>{const a=window.__avatar; a.ctl.paused=true; a.stopDemo(); a.setMode('strafe');
                                     for(let i=0;i<90;i++) a.update(1/60);}""")
            return pg

        if a.pose:
            pg = await fresh()
            for name, az, y, dist in POSES:
                await pg.evaluate(f"""()=>{{const a=window.__avatar; a.cam.azOff={az}; a.cam.az=a.st.yaw+{az};
                    a.cam.y={y}; a.cam.dist={dist}; a.cam.el=0.08;
                    for(let i=0;i<120;i++) a.update(1/60); while(a.st.blinkT>=0) a.update(1/60); a.st.blinkAt=1e9;
                    a.cam.target.set(a.st.pos.x,{y},a.st.pos.z); a.update(1e-6); a.render();}}""")
                path = os.path.join(a.out, name + ".png")
                await pg.screenshot(path=path)
                print("wrote", path)
            await pg.close()
        else:
            for case in [c.strip() for c in a.cases.split(",") if c.strip()]:
                if case not in CASES:
                    print("unknown case", case); continue
                keys, az = CASES[case]
                pg = await fresh()
                await pg.evaluate(f"""()=>{{const a=window.__avatar; a.cam.azOff={az}; a.cam.az=a.st.yaw+{az};
                    a.cam.dist=3.0; a.cam.el=0.1; a.cam.y=0.84;
                    {json.dumps(keys)}.forEach(k=>a.keys.add(k));
                    for(let i=0;i<90;i++) a.update(1/60);
                    a.cam.target.set(a.st.pos.x+a.st.vel.x*0.22, a.cam.y, a.st.pos.z+a.st.vel.z*0.22); a.update(1e-6); a.render();}}""")
                # sample one stride evenly
                cad = await pg.evaluate("()=>window.__avatar.st.cad")
                step = max(1, round(60 / max(cad, 0.3) / a.frames))
                paths = []
                print(f"\n[{case}] cadence {cad:.2f} strides/s, {step} sim frames between shots")
                print(" i  phase  pelvisY  feet  status")
                for i in range(a.frames):
                    path = os.path.join(a.out, f"{case}_{i}.png")
                    await pg.screenshot(path=path, clip=clip)
                    paths.append(path)
                    info = await pg.evaluate(f"""()=>{{const a=window.__avatar, s=a.st;
                        const r=[s.phase.toFixed(2), s.pelvisY.toFixed(3), a.feet.map(f=>f.stance?'S':'w').join(''),
                                 (document.getElementById('status')||{{}}).textContent||''];
                        for(let j=0;j<{step};j++) a.update(1/60);
                        a.cam.target.set(s.pos.x+s.vel.x*0.22, a.cam.y, s.pos.z+s.vel.z*0.22); a.update(1e-6); a.render(); return r;}}""")
                    print(f"{i:2d}  {info[0]:>5}  {info[1]:>7}  {info[2]:>4}  {info[3]}")
                    if info[2] == "ww":
                        print("    !! both feet in the air during a walk"); failed = True
                dest = os.path.join(a.out, f"{case}_sheet.png")
                sheet(paths, dest)
                for pth in paths:
                    os.remove(pth)
                print("wrote", dest)
                # settle check
                res = await pg.evaluate("""()=>{const a=window.__avatar; a.keys.clear();
                    for(let i=0;i<240;i++) a.update(1/60);
                    const tmp=new a.st.pos.constructor(); let worst=0, stance=true;
                    for(const f of a.feet){ a.restPos(f, a.st.yaw, tmp); worst=Math.max(worst, f.plant.distanceTo(tmp)); stance=stance&&f.stance; }
                    const ph=a.st.phase; for(let i=0;i<30;i++) a.update(1/60);
                    return {worst, stance, frozen: Math.abs(a.st.phase-ph)<1e-6};}""")
                ok = res["stance"] and res["frozen"] and res["worst"] < 0.04
                failed = failed or not ok
                print(f"settle: {'PASS' if ok else 'FAIL'} (feet down={res['stance']}, clock stopped={res['frozen']}, "
                      f"max distance from rest={res['worst']:.3f} m)")
                await pg.close()
        await browser.close()
        shutil.rmtree(tmp_dir, ignore_errors=True)
        if errors:
            print("\npage errors:"); [print("  ", e) for e in errors]
        sys.exit(1 if (failed or errors) else 0)


if __name__ == "__main__":
    asyncio.run(main())
