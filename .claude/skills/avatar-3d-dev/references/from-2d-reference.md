# From a 2D reference (or a description) to a 3D character

The goal is a character the user recognises as theirs from any angle. Fidelity comes from palette, silhouette and the face, in that order.

## 1. Read the reference properly

1. Render it and look: `python3 -c "import cairosvg; cairosvg.svg2png(url='in.svg', write_to='ref.png', output_width=512)"` (install with `pip install cairosvg --break-system-packages` if missing). PNG/JPG inputs can be viewed directly.
2. Run `scripts/extract_svg_palette.py in.svg`. It lists every colour with its use count, gradient stops and the drawing's comments (artists often label parts: "Shoes", "Jeans", "Head (tilts)"). Use the middle stop of each gradient as the base colour; toon shading supplies the light and dark.
3. Measure proportions in the drawing's units: head height (hair top to chin), torso, legs, and where the eyes, nose and mouth sit relative to the head centre. Convert feature positions to angles on the head: `pitch = asin(dy / headRadius)`, `yaw = asin(dx / headRadius)`.
4. Remember the mirror: the viewer's left in a front-facing drawing is the character's right. In the starter, character left is +X and forward is +Z.

For a written description, write the same notes yourself (palette with hex values, part list, proportions) before modelling, and confirm anything ambiguous that changes the silhouette (hair style, clothing length).

## 2. Proportions

Pick leg length first, because the gait is tuned to it (see locomotion.md, scaling). Then fit the rest around it. Cartoon kids read well with the head at 35 to 45% of total height; adults at 15 to 20%. Arms should end around mid-thigh. Keep the hoodie or shirt hem inside the hip ellipsoid's reach so hips never poke through when the pelvis rotates.

## 3. Construction recipes (all in the starter)

Build every part from rounded primitives with scale baked into the geometry (`geometry.scale(...)`, never `mesh.scale`), so outlines stay even. Helpers in the starter: `ellipsoid`, `capsule` (tapered, top at y=0 extending down), `puck` (rounded disc for soles), `ring`, `taperTube` (curve with a radius function: hair, brows, mouth, strings, laces), `surf` (any parametric patch: hair cap, eyelids), `part()` (mesh plus outline plus shadow).

**Head**: ellipsoid (0.255, 0.262, 0.238) with a jaw taper (x and z shrink by `1 - 0.2 * (y/ry)^2` below centre). Place features with `hp(yaw, pitch, lift)`, which returns a surface point and normal; orient features with `quaternion.setFromUnitVectors(Z, normal)`.

**Eyes**: sclera ellipsoid set slightly into the head. Put the iris where the head's forward ray meets the eyeball, not at the eyeball's own front, or the eyes look outward. Pupil and two highlights on top. Eyelid = a skin-coloured cap (`surf`, theta 0 to 1.12) around the eyeball centre; rotating it about local X closes it, so blinking is one rotation. Lash line is a thin dark `taperTube` along the lid edge, parented to the lid, with a flick at the outer corner.

**Brows, mouth**: `taperTube` through `hp()` points lifted 1 to 12 mm off the skin. A smile is a tube thicker in the middle (crescent). Blush is a flat ellipsoid with transparent basic material, no outline.

**Hair**: a shell slightly larger than the skull (x1.075), whose hairline is a function of the angle around the head: low at the back, higher at the forehead, plus pointed, swept bangs (asymmetric triangle bumps) and a little jaggedness. The last 20% of the shell blends onto the skin so the hairline edge is thin. Add flicks and tufts as `taperTube` spikes and flatten them about their base (for example scale y 0.55); round spikes read as horns. Two light streak tubes on top give the shine from the drawing.

**Torso and open jacket**: `LatheGeometry` profile (hem to neck), with `phiStart`/`phiLength` leaving a front gap, depth scaled about 0.69. A slightly smaller lathe fills the gap with the shirt colour. Tubes along both edges form the lapels and hide the seam. Hood: a tube bunched round the back of the neck plus a flattened ellipsoid on the upper back. Hem band and cuffs: thin lathes or capsules in the darker trim colour. Drawstrings: thin tubes in a group that counter-sways.

**Arms**: shoulder ball, upper-arm and forearm capsules, cuff band, mitten hand (ellipsoid plus thumb tube on the inner side). Hands at rest face the thighs.

**Legs**: thigh capsule; shin group with knee sphere, trouser capsule, rolled cuff (`ring`) and sock; all posed by IK.

**Shoes**: sole `puck`, thin contrasting outsole puck, upper ellipsoid, toe cap ellipsoid, high-top collar lathe with a dark inner ring, tongue, three lace tubes. Keep the ankle point (`S.ankle`) inside the collar so the sock meets it.

## 4. Check as you go

Render close-ups before moving on: front, three-quarter and back of the head, then the full body. Things to look for: eyes looking forward and level; brows above the hairline; hairline thin, not a thick lip; no horn-like spikes; no gaps at joints; jacket opening even; nothing poking through clothes. `gait_snapshots.py --pose` gives these idle views.
