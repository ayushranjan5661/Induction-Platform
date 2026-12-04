"""Browser smoke test of both web apps (needs `npm run dev`, seeded DB, AUTH_PROVIDER=dev).

    python .claude/skills/testing/scripts/ui_smoke.py
    python .claude/skills/testing/scripts/ui_smoke.py --out <dir> --headed
    python .claude/skills/testing/scripts/ui_smoke.py --only=ADMIN,LEARNER

For each role it opens a real Chromium tab, signs in through the dev sign-in (same request the
API smoke uses, sent from the page with the tab's own x-session id), then visits every screen
that role can use and checks:
  - the page did not bounce to a sign-in page (route guards, RequireRole)
  - no uncaught JavaScript error (pageerror) and no API response >= 500
  - the page rendered something (non-empty body text)
  - 3D presenter pages draw a <canvas> (player, dev lab)
Console errors are listed as warnings (React dev warnings land there too).
Screenshots go to --out (one PNG per screen) when the folder is writable.

Read-only: visits pages only (the player is opened but not played). Never prints cookies.
Exit code: 0 pass, 1 a check failed, 2 apps/API not running or Playwright missing.
"""
from __future__ import annotations

import argparse
import json
import sys
import urllib.request
from pathlib import Path

ROUTES = {
    "ADMIN": [
        "/admin", "/admin/content", "/admin/review", "/admin/governance", "/admin/avatars",
        "/admin/ai", "/admin/users", "/admin/business-units", "/admin/agents",
        "/admin/candidates", "/admin/employees", "/admin/feedback", "/admin/audit",
        "/induction", "/policy-chat",
    ],
    "HR_ADMIN": ["/hr", "/hr/candidates", "/hr/employees", "/hr/feedback", "/hr/audit"],
    "LEGAL_REVIEWER": ["/admin/review", "/admin/governance", "/admin/content"],
    "LEARNER": ["/welcome", "/policy-chat", "/induction"],
}
CANVAS_PAGES = ("/induction", "/dev/toon3d")
SIGN_IN_PATHS = ("/login", "/candidate")


def get_json(url: str):
    with urllib.request.urlopen(url, timeout=5) as r:  # noqa: S310 (localhost only)
        return json.loads(r.read().decode())


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--staff", default="http://localhost:5173")
    ap.add_argument("--candidate", default="http://localhost:5174")
    # 127.0.0.1, not localhost: Python script files here cannot resolve "localhost" (getaddrinfo
    # fails); Chromium resolves localhost itself, so the web app URLs keep it.
    ap.add_argument("--api", default="http://127.0.0.1:3000/api/v1")
    ap.add_argument("--out", default="")
    ap.add_argument("--only", default="")
    ap.add_argument("--headed", action="store_true")
    a = ap.parse_args()

    try:
        from playwright.sync_api import sync_playwright
    except ImportError:
        print("Playwright missing: python -m pip install playwright && python -m playwright install chromium")
        return 2
    try:
        users = get_json(f"{a.api}/auth/dev-users")
    except Exception as e:  # noqa: BLE001
        print(f"API not reachable or dev sign-in off ({type(e).__name__}: {e}).")
        print("Start `npm run dev` (AUTH_PROVIDER=dev) and retry.")
        return 2

    by_role: dict[str, str] = {}
    for u in users:
        by_role.setdefault(u["role"], u["email"])
    roles = [r for r in ROUTES if not a.only or r in a.only.split(",")]
    out = Path(a.out) if a.out else None
    shots_ok = True
    if out:
        out.mkdir(parents=True, exist_ok=True)

    failures = 0

    def ok(msg: str) -> None:
        print(f"  pass  {msg}")

    def bad(msg: str) -> None:
        nonlocal failures
        failures += 1
        print(f"  FAIL  {msg}")

    def shoot(page, name: str) -> None:
        nonlocal shots_ok
        if not out or not shots_ok:
            return
        try:
            page.screenshot(path=str(out / f"{name}.png"))
        except Exception as e:  # noqa: BLE001  endpoint security can refuse writes here
            shots_ok = False
            print(f"  note  screenshots off: {type(e).__name__} writing to {out}")

    with sync_playwright() as pw:
        browser = pw.chromium.launch(headless=not a.headed, args=["--use-gl=swiftshader", "--enable-webgl"])

        # Sign-in pages, signed out.
        print("\nSigned out")
        for base, path in ((a.staff, "/login"), (a.candidate, "/candidate")):
            ctx = browser.new_context(viewport={"width": 1366, "height": 800})
            page = ctx.new_page()
            errors: list[str] = []
            page.on("pageerror", lambda e, errors=errors: errors.append(str(e)))
            try:
                page.goto(base + path, wait_until="networkidle", timeout=30000)
            except Exception as e:  # noqa: BLE001
                print(f"  {base} not reachable ({type(e).__name__}). Start `npm run dev`.")
                return 2
            text = page.inner_text("body").strip()
            (ok if text and not errors else bad)(f"{base}{path} renders{' - ' + errors[0] if errors else ''}")
            shoot(page, f"signed-out{path.replace('/', '-')}")
            ctx.close()

        for role in roles:
            email = by_role.get(role)
            print(f"\n{role}")
            if not email:
                bad(f"no demo account for {role} (npm run db:seed)")
                continue
            base = a.candidate if role == "LEARNER" else a.staff
            portal = "candidate" if role == "LEARNER" else "staff"
            ctx = browser.new_context(viewport={"width": 1366, "height": 800})
            page = ctx.new_page()
            errors, console, server = [], [], []
            page.on("pageerror", lambda e: errors.append(str(e).splitlines()[0]))
            page.on("console", lambda m: console.append(m.text[:160]) if m.type == "error" else None)
            missing: list[str] = []
            page.on("response", lambda r: server.append(f"{r.status} {r.url}") if r.status >= 500 else None)
            page.on("response", lambda r: missing.append(r.url.split("?")[0]) if r.status == 404 else None)

            page.goto(base + ("/candidate" if role == "LEARNER" else "/login"), wait_until="networkidle")
            status = page.evaluate(
                """async ([email, portal]) => {
                    const sid = sessionStorage.getItem('induction.tab-session');
                    const r = await fetch('/api/v1/auth/dev-login', {
                      method: 'POST', credentials: 'include',
                      headers: {'content-type': 'application/json', 'x-portal': portal, 'x-session': sid},
                      body: JSON.stringify({ email }) });
                    return r.status; }""",
                [email, portal],
            )
            if status != 200:
                bad(f"dev sign-in from the page -> {status}")
                ctx.close()
                continue
            ok("dev sign-in from the page -> 200")

            for path in ROUTES[role]:
                errors.clear(), console.clear(), server.clear(), missing.clear()
                try:
                    page.goto(base + path, wait_until="networkidle", timeout=30000)
                except Exception:  # noqa: BLE001  pages with animation loops may never go idle
                    pass
                page.wait_for_timeout(1500 if path in CANVAS_PAGES else 400)
                landed = page.url.split(base, 1)[-1].split("?")[0]
                problems = []
                if any(landed.startswith(p) for p in SIGN_IN_PATHS):
                    problems.append(f"bounced to {landed}")
                if errors:
                    problems.append(f"JS error: {errors[0]}")
                if server:
                    problems.append(f"server error: {server[0]}")
                if not page.inner_text("body").strip():
                    problems.append("blank page")
                if path in CANVAS_PAGES and page.locator("canvas").count() == 0:
                    problems.append("no <canvas> (3D presenter not drawn)")
                (bad if problems else ok)(f"{path}{' -> ' + landed if landed != path else ''}{': ' + '; '.join(problems) if problems else ''}")
                for c in [c for c in console if "404" not in c][:2]:
                    print(f"  warn    console: {c}")
                for m in sorted(set(missing))[:3]:
                    # public/avatars3d (realistic models) is optional and not shipped: expected 404s.
                    print(f"  warn    404 {m.split('5173', 1)[-1].split('5174', 1)[-1]}")
                shoot(page, f"{role.lower()}{path.replace('/', '-')}")
            ctx.close()

        if not a.only or "LAB" in a.only:
            print("\nDev lab")
            ctx = browser.new_context(viewport={"width": 900, "height": 900})
            page = ctx.new_page()
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e).splitlines()[0]))
            page.goto(a.staff + "/dev/toon3d?c=01-maya&bare&emotion=CHEERFUL&act=WAVE&t=0.8", wait_until="load")
            page.wait_for_timeout(2500)
            has_canvas = page.locator("canvas").count() > 0
            (ok if has_canvas and not errors else bad)(
                f"/dev/toon3d draws the presenter{' - ' + errors[0] if errors else ''}{'' if has_canvas else ' (no canvas)'}"
            )
            shoot(page, "dev-toon3d")
            ctx.close()
        browser.close()

    if out and shots_ok:
        print(f"\nScreenshots: {out.resolve()}")
    print(f"\n{failures} check(s) FAILED." if failures else "\nUI smoke passed.")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
