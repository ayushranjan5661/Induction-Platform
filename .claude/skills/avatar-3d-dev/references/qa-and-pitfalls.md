# QA and known pitfalls

## Debug API contract

`gait_snapshots.py` expects the page, when opened with `?debug`, to expose:

```js
window.__avatar = {
  ctl,        // { paused } — true stops the requestAnimationFrame loop from updating/rendering
  st,         // state: pos, yaw, vel, turn, phase, pelvisY ...
  feet,       // [left, right]: stance, plant, G, pitch ...
  update(dt), render(), keys /* Set of e.code strings */,
  setMode(m), stopDemo(), startDemo(), cam, S, restPos(foot, yaw, out)
};
```

The starter already does this. For a custom page, expose the same names and the script works unchanged.

## Running the snapshots

```bash
pip install playwright pillow --break-system-packages   # if missing; browsers may already be installed
python3 scripts/gait_snapshots.py page.html --out shots/
python3 scripts/gait_snapshots.py page.html --out shots/ --three ./three.min.js   # when the CDN is unreachable
python3 scripts/gait_snapshots.py page.html --out shots/ --cases forward,left --frames 10
python3 scripts/gait_snapshots.py page.html --out shots/ --pose      # idle close-ups: front, 3/4, back, face
```

Get a local three.js with `npm pack three@0.128.0 && tar xzf three-0.128.0.tgz` (file at `package/build/three.min.js`). The script steps the simulation at 60 Hz itself, so slow software rendering does not change the motion. It hides `.top, .legend, .pad` (change with `--hide`).

Output: `<case>_sheet.png` per case (one stride across 8 frames), a printed table of phase, pelvis height and stance pattern (`S` stance, `w` swing; expect `SS` only briefly, never `ww` in a walk), and a settle check that must print `PASS`.

## What to look at in the sheets

- **forward (side view)**: heel strike with toes up on the front foot; heel lifted on the back foot before it leaves; stance leg nearly straight at mid-stance; each arm forward with the opposite leg; slight forward lean.
- **backward (side view)**: back foot lands toes first; front foot lifts heel last; arms still opposite to legs.
- **left/right (front view)**: lead foot steps out, trailing foot closes up, feet never cross, feet stay flat, arms slightly out.
- **turn**: small steps while turning, no spin on planted feet.
- **settle**: after release, both feet end side by side and the clock stops.

## Known pitfalls

| Symptom | Cause | Fix |
|---|---|---|
| Feet keep shuffling after stopping; settle never passes | A helper wrote its scratch vector into the same temp it was asked to fill (`out.copy(pos).add(leftOf(yaw, out))`) | Give each helper its own scratch vector; never pass a shared temp as both input and output |
| Feet slide | Legs animated by joint angles, or feet parented to the moving body | Plant feet in world space, solve legs with IK |
| Arm swings with the same-side leg (often only when walking backward) | Arms driven from phase | Drive each arm from the opposite foot's actual forward offset |
| Crouched, bent-knee walk | Standing extension too low, bob too big | Extension about 0.993 of leg length, bob about 1 cm; let the reach clamp make the dip |
| Legs cross or scissor when side-stepping | No lateral gap check | Push the swing target out to `minGap` from the planted foot |
| Backward walk looks like a forward walk in reverse with odd feet | Forward foot roll used for both | Mirror pitch and arc curves by direction (`curve(1 - x)`) |
| Trousers poke through the jacket | Pelvis and spine twist against each other | Shrink hip depth, reduce chest counter-rotation (about -1.5x) |
| Outline thick in places, thin in others | Mesh scaled non-uniformly | Bake scale into geometry |
| Outline breaks at seams and corners | Split normals | Use the averaged `smoothNormal` attribute |
| Faces inside out (dark or missing) on a lathe | Profile points ordered top to bottom | Order lathe points bottom to top |
| Eyes look outward | Iris centred on eyeball front | Place the iris on the head's forward ray |
| Hair spikes look like horns | Round tubes pointing up | Flatten spikes about their base, keep flicks near horizontal |
| Character drifts off screen while walking | Camera lag | Lead the camera target by velocity |
| Colours washed out | sRGB output in r128 without palette conversion | Keep default output encoding for toon hex colours |
| Motion differs between fast and slow machines | Variable or huge `dt` | Clamp `dt`; tests step at a fixed 1/60 s |

## Final checklist

- Snapshot sheets reviewed for all four directions plus turning; settle PASS.
- Close-ups of face from front, three-quarter and back look like the reference.
- No console errors (the font request failing offline is expected).
- Keyboard, pad, mode switch, Demo and Brisk all work; reduced motion stops autoplay.
- Light and dark theme both readable; small phone layout keeps the pad clear of the character's feet.
