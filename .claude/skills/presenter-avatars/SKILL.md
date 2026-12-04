---
name: presenter-avatars
description: Create, change and verify the induction platform's own presenters (the avatars that narrate modules) - add a new character to the 20-character cast, change a character's 3D look or clothes, add an emotion, gesture or segment action, add an admin look option, and check the result with a registry consistency check and rendered contact sheets from the app's own 3D engine. Use whenever the user wants a new presenter or avatar in the app, a different look, outfit, hair or face for a presenter, a new expression, emotion, gesture or motion, says a presenter looks wrong, moves wrong or does not do a gesture, or asks to check or screenshot presenters, even if they never say "skill". For standalone three.js prototypes use avatar-3d-dev; for 2D artwork generation use toon-avatars.
---

# Presenter avatars (in this app)

The induction's presenters are **3D cartoons** built and animated in the browser by `apps/web/src/toon3d` (no asset files). Each presenter points at one of 20 **characters** (`appearance.character`); the character gives a 3D look (`CHARACTER_LOOKS`) and a 2D SVG used only without WebGL. Admins can override parts of the look per presenter (`appearance.look`). An optional realistic engine (`character3d`, GLB files not shipped) exists but is not used for founders or unit leaders.

Read `docs/SPEC.md` Section 7.1 (emotions and motions) and the latest change notes before changing behaviour.

## Which tool for which job

| Request | Do this |
|---|---|
| New presenter using an existing character, new name/voice/colours | No code: Admin > Presenters (`/admin/avatars`). Look tweaks go in the dialog's look editor. |
| New character in the cast (21st) | Recipe A in [references/recipes.md](references/recipes.md) (2D art from `toon-avatars`, 3D look here). |
| Change a character's default 3D look | Edit its entry in `CHARACTER_LOOKS` (`toon3d/looks.ts`), then shots before/after. |
| New emotion / gesture / segment action | Recipes B, C, D. |
| New option in the admin look editor | Recipe E. |
| Body, face, hair, clothing geometry | `toon3d/build.ts`, `face.logic.ts`, `figure.logic.ts`; rules in CLAUDE.md "3D cartoon presenter". |
| Walk, gestures, timing | `toon3d/gait.logic.ts`, `poses.logic.ts`, `ToonPresenter.ts`; locomotion principles in the `avatar-3d-dev` skill. |

## Where things must be registered

Several of these are `Record<string, ...>` or Prisma enums, so TypeScript will not catch a gap; the presenter silently falls back. `scripts/check_presenters.mjs` checks them all.

| Thing | Source of truth | Must also appear in |
|---|---|---|
| Emotion | `EMOTIONS` (`packages/shared/src/base.ts`) | Prisma `enum Emotion` (+ migration), `EMOTION_TO_EXPRESSION` + expression (`character/anim/clips/expressions.ts`), `EMOTION_VOICE` (`speech/narrator.ts`), `EMOTION_FACE` (`toon3d/poses.logic.ts`) |
| Gesture | `GESTURES` (base.ts) | Prisma `enum Gesture` (+ migration), `GESTURE_TO_CLIP` + clip (`character/anim/clips/gestures.ts`), `GESTURES_3D` (`toon3d/poses.logic.ts`) |
| Segment action | `SEGMENT_ACTIONS` (base.ts) | `ACTION_TO_CLIPS` (`speech/conversation.ts`) and the clips it names |
| Character | `CHARACTERS` (`packages/shared/src/contracts.ts`) | `apps/web/src/character/sprites/svg/<id>.svg`, `CHARACTER_LOOKS` (`toon3d/looks.ts`); source renders in `assets/characters/` |
| Look option | `AvatarLookSchema` (contracts.ts) | a line in `customise` (`toon3d/looks.ts`), a control in `LookEditor` (`admin/AvatarsPage.tsx`) |

## Workflow

1. **Brief.** What changes, for which presenters/characters, and how it should look or move. If the user has a reference picture, look at it first.
2. **Baseline.** With `npm run dev` running, render the affected characters before changing anything:
   `python .claude/skills/presenter-avatars/scripts/presenter_shots.py --chars <ids> --shots front,wave,talk,walk --stdout > before.b64`
3. **Change** following the recipe. Keep pure rules in `*.logic.ts` and add a test for any new rule (see the `testing` skill's `references/writing-tests.md`).
4. **Check registries:** `node .claude/skills/presenter-avatars/scripts/check_presenters.mjs` (exit 0).
5. **Gate:** `node .claude/skills/testing/scripts/check.mjs --changed`. `toon3d.test.ts` already requires a look for every character id.
6. **Look at it.** Render the same shots again and compare with the baseline yourself (use the image viewer). For look changes across the cast, render all 20 (`--chars all --shots front`). Check: clipping, grey or streaky hair, hems (a woman's top hem wider than her seat; skirt waist inside the top), hands, face features on the face, clothes still varied across the cast.
7. **In the app:** `python .claude/skills/testing/scripts/ui_smoke.py --only=LAB,LEARNER`, and for timing and lip-sync `http://localhost:5174/induction?speed=20` (or normal speed with sound) by hand; scripts can't judge audio.
8. **Report** what changed, the before/after sheets, and what was only checked by eye.

## Scripts

| Script | What it does |
|---|---|
| `scripts/check_presenters.mjs` | Compares every registry above against the shared lists; lists missing and stray entries. Reads files only. |
| `scripts/presenter_shots.py` | Contact sheet (rows = characters, columns = shots) rendered by the real engine via `/dev/toon3d?c=<id>&bare&...`. Presets: `front`, `wave`, `talk`, `point`, `walk`, `medium`, or any lab query such as `"act=CAUTION&t=0.8&emotion=SERIOUS"`. `--stdout` prints base64 when file writes are refused. |

Decode a `--stdout` sheet with: `python -c "import base64,sys; open(sys.argv[2],'wb').write(base64.b64decode(open(sys.argv[1]).read()))" before.b64 before.png`.

Dev lab by hand: `http://localhost:5173/dev/toon3d` (pick a character, walk, every gesture and emotion, talk with lip-sync); `?bare&still` shows the thumbnail stills; `window.__toon` is the presenter (camera, `step`, `play`, `setEmotion`).

## Ground rules

- **Fictional people only.** No likeness of a real person. The founders (Module 2) and unit leaders/representatives (Module 6, e.g. Gana for AI COE) are generic cartoons, never realistic 3D.
- Represent people respectfully; hijab, braids, afro, beards and every skin tone are normal options, never costumes.
- Keep the cast's clothes varied (few hoodies or jackets); hooded jackets are zip-ups.
- Hair shades come from `srgbShade`; never `Color.lerp` toward white (dark hair turns grey).
- Walking reads three-quarter: the face turns 3/4, legs stay under their own hips, alternate lifts, never scissor.
- `Step.script` is derived from segments; never edit it alone. Content changes go through submit/approve/publish, or learners get 403 (SP4 manifest check).
- No `window.confirm/prompt/alert` in admin UI; use `askConfirm`/`askText`.

## This machine (Windows)

- Python is `python`; setup once: `python -m pip install playwright pillow` and `python -m playwright install chromium`.
- Python script files can't resolve `localhost` for plain HTTP calls (use `127.0.0.1`); Chromium is fine with `localhost`.
- PNG writes from Python scripts may be refused by endpoint security: use `--stdout` and decode with `python -c` as above. Don't try to get around the policy in other ways.
- Prisma migrations: generate SQL with `prisma migrate diff --from-schema-datasource ... --script` into a new folder, then `prisma migrate deploy` (see CLAUDE.md).

## Working within LevelShift policy

Development happens in VS Code with the approved Claude extension. Keep client data, personal data and credentials out of presenter names, scripts, artwork and fixtures; seed and test data stay synthetic (`@example.com`).
