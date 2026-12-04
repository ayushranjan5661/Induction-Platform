# Presenter recipes

Each recipe ends with the same verification: `check_presenters.mjs`, `check.mjs --changed`, before/after `presenter_shots.py`, and a look in the dev lab or player. Paths are from the repo root.

## A. Add a character to the cast

1. **2D artwork** (fallback without WebGL, and the source of the character's palette). Generate it with the `toon-avatars` skill: add the character to a spec next to `assets/characters/`, generate the SVG, and keep the source render under `assets/characters/`. The file must keep the rig's named parts (`upper`, `head`, `armU`, `armF`, `handR`, `handO`, `eyes`, `look`, `brows`, `smC`, `smO`) because `spriteRig.ts` drives them; the generator produces them, hand-drawn SVGs usually don't.
2. Copy it to `apps/web/src/character/sprites/svg/<NN-name>.svg` (next free number, lower-case name). `prepare.ts` loads it lazily by id; nothing else to wire.
3. **Register it** in `CHARACTERS` (`packages/shared/src/contracts.ts`): `{ id, name, figure: 'masculine' | 'feminine', look: 'hair · top · bottom' }`. `CharacterIdSchema` and `CHARACTER_IDS` follow automatically.
4. **3D look:** add `CHARACTER_LOOKS['<id>']` in `apps/web/src/toon3d/looks.ts` (spread `...base`). Take skin, hair and clothing colours from the SVG (`python .claude/skills/avatar-3d-dev/scripts/extract_svg_palette.py <file>.svg`). Pick a `top` that keeps the cast varied; check `SHORT_SLEEVES`, `HOODED`, `TIED`, `LAYERED`, `ACCENTED` for what each choice implies (`inner`, `tie`, `accent`).
5. Optional: use it for a built-in presenter in `apps/api/src/content/seed-content.ts` (`character: '<id>'`). Existing databases need a migration like `20261126170000_presenter_characters`, or the admin picks it on the Presenters page.
6. Verify: `presenter_shots.py --chars <id> --shots front,wave,talk,walk`, then `--chars all --shots front` to see it next to the cast.

## B. Add an emotion

1. `EMOTIONS` in `packages/shared/src/base.ts` and `enum Emotion` in `apps/api/prisma/schema.prisma` (same name, same place in the list).
2. Migration: `ALTER TYPE "Emotion" ADD VALUE '<NAME>';` generated with `prisma migrate diff ... --script` into a new folder, then `prisma migrate deploy`.
3. 2D face: an expression in `apps/web/src/character/anim/clips/expressions.ts` and its entry in `EMOTION_TO_EXPRESSION`.
4. Voice: `EMOTION_VOICE` in `apps/web/src/speech/narrator.ts` (`pitch`, `rate`; stay close to the neighbours).
5. 3D face: `EMOTION_FACE` in `apps/web/src/toon3d/poses.logic.ts` (`smile`, `brow`, `tilt`, `lid`, `open`, `headRoll`, `headPitch`).
6. If quiz feedback should use it, `FEEDBACK_EXPRESSION` in base.ts. The admin "Direct with AI" list comes from the shared enum.
7. Verify: `presenter_shots.py --shots "emotion=<NAME>&t=0.3,emotion=NEUTRAL&t=0.3"` for two or three characters (one masculine, one feminine, one with a beard).

## C. Add a gesture

1. `GESTURES` (base.ts) and `enum Gesture` (schema.prisma) + migration as in B.
2. 2D: a clip in `apps/web/src/character/anim/clips/gestures.ts` and `GESTURE_TO_CLIP`.
3. 3D: a `GestureDef` in `GESTURES_3D` (`toon3d/poses.logic.ts`): `duration` and `pose(t)` returning arm/head targets; reuse helpers (`osc`, `blendArm`, `REST`). Ease in and out so it starts and ends at rest, and keep the other arm relaxed.
4. Test: a case in `toon3d/toon3d.test.ts` that the pose starts and ends near `REST` and stays within joint limits.
5. Verify: shots at three moments, e.g. `--shots "act=<NAME>&t=0.2,act=<NAME>&t=0.6,act=<NAME>&t=1.2"`.

## D. Add a segment action (whole-body cue)

1. `SEGMENT_ACTIONS` in base.ts (stored inside script JSON; no Prisma enum).
2. `ACTION_TO_CLIPS` in `apps/web/src/speech/conversation.ts`, naming clips that exist in both engines (`play(name)` on the 3D presenter; aliases such as `applaud`, `think` live in `GESTURES_3D`).
3. Test in `speech/conversation.test.ts`.

## E. Add an admin look option

1. Field in `AvatarLookSchema` (`packages/shared/src/contracts.ts`; it is `.partial()`, so the field is optional). New enum values for hair or tops go in `LOOK_HAIR_STYLES` / `LOOK_TOPS`, which feed `ToonHair` / `ToonTop`.
2. One line in `customise` (`apps/web/src/toon3d/looks.ts`) mapping it onto `ToonLook`, and the build code that draws it if it is new geometry.
3. A control in `LookEditor` (`apps/web/src/admin/AvatarsPage.tsx`).
4. Test in `toon3d/toon3d.test.ts`: `customise(CHARACTER_LOOKS[id], { field })` changes only what it should.
5. Verify in the Presenters dialog by hand (the UI smoke only checks the page loads).

## Troubleshooting

| Symptom | Likely cause |
|---|---|
| Presenter does nothing on a gesture | Missing `GESTURES_3D` entry (run `check_presenters.mjs`). |
| Neutral face for a new emotion in 3D | Missing `EMOTION_FACE` entry. |
| Saving a script fails with an enum error | Prisma enum or migration missing. |
| 2D art shows but arms don't move | SVG lacks the rig's named parts (see A.1). |
| Learners get 403 after a content change | Content edited without submit/approve/publish (SP4 manifest check). |
| Dark hair looks grey | `Color.lerp` toward white; use `srgbShade`. |
| Contact sheet is blank or tiles missing | Dev server not running, WebGL off in headless Chromium, or the lab route is missing (dev only). |
