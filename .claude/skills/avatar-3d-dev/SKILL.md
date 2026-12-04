---
name: avatar-3d-dev
description: Build, animate and test stylized 3D avatars in the browser with three.js. Turns a 2D drawing (SVG/PNG) or a written description into a 3D toon character with ink outlines, a joint hierarchy and procedural human locomotion (walk forward, backward, side-step, turn, stop) with planted feet, leg IK, heel-to-toe foot roll, hip sway and opposite arm swing, plus keyboard/touch controls and a follow camera. Use this skill whenever the user mentions a 3D avatar, character, mascot or player model, wants a 2D character made 3D, asks for walk cycles, gait, locomotion, foot sliding fixes, arm and leg coordination, IK, toon or cel shading or outlines in three.js, or wants to check how a character animation looks, even if they do not say three.js. For the induction app's own presenters (toon3d engine, characters, looks, emotions, gestures) use presenter-avatars instead.
---

# 3D avatar development

This skill packages a proven workflow for web avatars: a single self-contained HTML page (three.js r128, no build step) holding a toon-shaded character built from primitives and a procedural walk that behaves like a person. Start from the working starter in `assets/avatar-starter.html` instead of writing an engine from scratch; the locomotion code in it has already been debugged and tuned, and rewriting it is where most time gets lost.

## Modules (read only what the task needs)

| Task | Read |
|---|---|
| Turning a drawing or description into a 3D character | `references/from-2d-reference.md` |
| Scene graph, axes, rotation signs, body dimensions, adding parts | `references/rig-and-hierarchy.md` |
| Walk, back up, side-step, turn, stop, arm/leg coordination, IK, new gaits | `references/locomotion.md` |
| Cel shading, outlines, lights, shadows, floor, footprints | `references/toon-rendering.md` |
| Keyboard/touch input, movement modes, follow camera, UI, publishing | `references/controls-camera-ui.md` |
| Verifying the result, screenshots, known bugs and fixes | `references/qa-and-pitfalls.md` |

Scripts:
- `scripts/extract_svg_palette.py file.svg` lists colours, gradients and the drawing's part comments, so the 3D palette and part list match the art.
- `scripts/gait_snapshots.py page.html --out shots/` steps the animation frame by frame in headless Chromium and writes contact sheets for each direction plus a stop/settle check. Use it before calling any motion work done.

## Workflow

1. **Pin down the brief.** Source (drawing, photo, description), style (toon is the default; it suits primitives), motions needed (the starter does forward, backward, side-step, diagonal, turn in place, turn-to-face), and where it runs (published artifact, local file, or a project). If the user gave a drawing, render it to PNG and look at it before anything else.
2. **Copy the starter** to the output location. Change things in the order the header comment gives: palette, body dimensions, then the build section. Keep the group names (`rig`, `pelvis`, `spine`, `neck`, `head`, arm and leg objects) because the locomotion code drives them by name.
3. **Build the character** part by part (see `from-2d-reference.md`). Check front, three-quarter and back close-ups after the head and again after the body; faces go wrong in ways only a picture shows.
4. **Tune the motion** only through the parameters in `S` and the curves described in `locomotion.md`. If legs change length, rescale speeds and cadence as that file explains.
5. **Verify** with `gait_snapshots.py`: forward and backward from the side, side-steps from the front, and the settle check. Look at the sheets yourself and fix what you see before showing the user.
6. **Deliver** the page (publish it as an artifact where the environment supports it, otherwise as a file) and explain the controls in a few lines.

## Rules that make the walk read as human

These are the reasons the starter works; keep them when changing anything.

- **Feet are planted in world space.** A stance foot does not move until it lifts. Legs are posed by two-bone IK from hip to ankle, never by rotating thighs with a sine wave, because sine-driven legs always slide.
- **One gait clock drives everything.** Phase runs 0 to 1 per stride; each foot is in stance for the first 60% of its own phase (offset by half a cycle between feet). Cadence rises with speed.
- **Footsteps land ahead of where the body will be,** by velocity times remaining swing time plus half the stance time. This one rule makes forward, backward, sideways and diagonal walking all work without special cases.
- **Arms follow the opposite leg's actual position,** not the phase. That keeps left arm with right leg in every direction, including backward.
- **Hips and shoulders counter-rotate;** weight shifts over the stance foot; the swing-side hip drops slightly.
- **Feet roll heel to toe walking forward, toe to heel walking backward,** and stay flat side-stepping. Side-steps never cross the feet (a minimum lateral gap), so the trailing foot closes up instead.
- **Hips lower rather than over-stretch a leg.** This produces the natural dip at heel strike.
- **Stopping takes a settling step** so the feet end side by side; the clock only freezes when both feet are down and home.

## Tests first, then show

Never hand over motion work on the strength of the code alone. Run `gait_snapshots.py`, read the sheets, and check the numbers it prints (stance pattern, settle PASS). Most motion bugs are visible in one sheet and invisible in the code.

## In this repo (Windows, induction platform)

- **Python:** run scripts with `python`, not `python3` (on this machine `python3` is the Microsoft Store stub). Install deps once: `python -m pip install playwright pillow` then `python -m playwright install chromium`.
- **No network in headless Chromium:** if `gait_snapshots.py` reports `THREE is not defined`, download three r128 once (`curl -o three.min.js https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js`) and pass `--three three.min.js`.
- **Screenshot writes blocked:** endpoint security here can refuse PNG writes from Python scripts (`PermissionError` on `<case>_0.png`). Do not work around the policy; report it, and fall back to the printed stance table and settle result, or ask the user to run the script themselves.
- **What this skill is for:** standalone toon three.js pages and prototypes. The app's own 3D presenter is a different engine: `apps/web/src/character3d` (GLB models, Mixamo clips, `locomotion.logic.ts`/`posture.logic.ts`, dev lab `/dev/avatar3d`). The locomotion rules here can guide changes there, but follow that engine's conventions and tests (`testing` skill).
- **Characters must be fictional people.** No likenesses of real people; the founders (Module 2) and unit leaders (Module 6) appear only as generic cartoons, never realistic 3D.
- **The app's 3D cartoon presenters** (`apps/web/src/toon3d`) have their own skill, `presenter-avatars` (recipes, registry check, contact sheets from the real engine).

## Working within LevelShift policy

Do development work with this skill (project code, client deliverables) in the approved setup: VS Code with the approved Claude extension. If a claude.ai conversation turns into development work, say so and point the user there. Keep client data, personal data and credentials out of avatar assets, page text and test fixtures.
