# Controls, camera and UI

## Input to motion

Inputs collapse to `{x, z, turn, brisk}` from three sources: keyboard, on-screen pad, demo script. `x` is +1 for the character's left, `z` is +1 forward.

Two movement modes, offered as a two-option radio group:
- **Keep facing** (default, shows the human gaits): W/S walk forward and back, A/D side-step, Q/E turn. Target velocity = `forward * (z > 0 ? z*vF : z*vB) + left * x*vS`, input normalised on diagonals.
- **Turn to face** (game style): input is camera-relative. `camFwd` = flattened camera-to-target direction, `camRight = (-camFwd.z, 0, camFwd.x)`, direction = `camFwd*z - camRight*x`. Turn toward it (gain 7, max 6.5 rad/s) and walk forward at `vF * cos(angle)^2`.

Smooth velocity (rate 6.5/s) and turn rate (10/s). Clamp frame `dt` to 0.05 s so a background tab never teleports the character.

Key handling: use `e.code`, prevent default on arrow keys, ignore keys with modifiers, clear all held keys on window `blur`. Let Space and Enter reach focused buttons.

## On-screen pad

A 3 x 2 grid matching the arrow-key cluster: turn-left, forward, turn-right / left, back, right. Hold-to-move with `pointerdown` + `setPointerCapture`, release on `pointerup`, `pointercancel` and `lostpointercapture`; `touch-action: none`; suppress the context menu. Hide the turn buttons (`visibility: hidden`, keeps the grid) in turn-to-face mode and update the other buttons' `aria-label`s. Put the pad bottom-right for thumbs; hide the keyboard legend on touch devices and narrow screens.

## Demo loop

Auto-play on load (unless `prefers-reduced-motion`): pause, forward, pause, side-step right, pause, back, pause, side-step left, pause, quarter turn. Any movement key or pad press hands control to the user; a Demo toggle restarts it. A live status line ("Walking backward", "Side-stepping left", "Turning on the spot") with `aria-live="polite"` confirms what the user sees.

## Camera

- Orbit around a target at body height (0.7 m), distance about 4.1, elevation 0.17 rad; drag to orbit, wheel to zoom (2.2 to 8). On tall narrow screens pull back 25%.
- Target follows the character with a velocity lead (`pos + vel * 0.22`, rate 4/s), so a walking character stays centred instead of drifting to the edge.
- Keep facing: azimuth = character yaw + user offset, smoothed (rate 3/s), so a turn is visible before the camera catches up. Turn to face: azimuth is world-fixed, otherwise camera-relative input would chase itself. Convert between the two when the mode changes so the view does not jump.
- Default azimuth about -0.62 rad from the character's front, toward its right: a three-quarter view shows the face and the arm and leg swing at once.

## Page and publishing

- One self-contained HTML file. Load three r128 as a pinned UMD script: `https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js`. r128 has no `CapsuleGeometry` (use the lathe `capsule` helper) and no core OrbitControls (the starter has its own orbit).
- No remote images or other hosts; generate textures on canvases.
- Theme-aware UI: colour tokens on `:root`, redefined for dark mode; viewport meta with `viewport-fit=cover` and safe-area padding.
- Accessibility: visible focus rings, labelled controls, keyboard operable radio group (arrow keys switch mode), no auto motion under reduced-motion.
