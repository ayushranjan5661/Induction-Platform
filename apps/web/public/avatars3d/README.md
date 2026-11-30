# Realistic 3D presenter assets

The realistic presenter (`apps/web/src/character3d`) draws nothing by itself. Put the
character models and animation clips in this folder and list them in `manifest.json`.
Everything is optional: missing files are reported in the dev lab
(`http://localhost:5173/dev/avatar3d`) and the app falls back to the 2D character.

## Files

```
avatars3d/
  manifest.json        copy manifest.example.json and edit
  female.glb           rigged character (default path when the manifest names none)
  male.glb
  anim/*.glb           one animation clip per file (Mixamo exports, converted to GLB)
```

## Character model requirements

- glTF binary (`.glb`), facing **+Z**, Y up, metres (centimetre exports are rescaled).
- Humanoid skeleton. Mixamo (`mixamorig:Hips`…), Character Creator (`CC_Base_*`) and
  Rigify (`DEF-*`) bone names are recognised.
- Facial blendshapes for lip-sync and expressions: Oculus visemes (`viseme_aa`,
  `viseme_PP`…) and/or ARKit's 52 shapes (`jawOpen`, `mouthSmileLeft`, `eyeBlinkLeft`…).
  Without them the jaw bone is used, or the mouth stays still.
- Eye bones (`LeftEye`/`RightEye`) for eye contact.
- Meshoptimizer compression is supported. Draco and KTX2 textures are not set up.
- Each model must be a made-up person: no scans or likenesses of employees or other real people.
  Check the licence allows use in a commercial web app.

Sources that meet this: Reallusion Character Creator (export GLB with ARKit/viseme
morphs), Avaturn, Microsoft Rocketbox (MIT; fewer facial shapes).

## Animation clips

Animations must use the same skeleton naming as the model (for Mixamo characters,
download clips from Mixamo for that character). Mixamo names every clip
"mixamo.com", so each clip is listed by file in the manifest.

Convert FBX to GLB with Blender (File > Import FBX, File > Export glTF, "Animation" on)
or `npx fbx2gltf`. Root motion is fine: travel and turning are measured and removed
automatically, and the playback speed is matched to the movement speed.

| Name in manifest                                                                                                                                          | Suggested Mixamo clip                    | Used for                                     |
| --------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- | -------------------------------------------- |
| `idle`                                                                                                                                                    | Happy Idle / Standing Idle               | standing                                     |
| `breathe`                                                                                                                                                 | Breathing Idle                           | "Breathing idle"                             |
| `walkForward`                                                                                                                                             | Walking                                  | walking                                      |
| `walkBackward`                                                                                                                                            | Walking Backward                         | backing up (otherwise forward walk reversed) |
| `walkLeft` / `walkRight`                                                                                                                                  | Left / Right Strafe Walking              | sideways steps facing forward                |
| `runForward`                                                                                                                                              | Running                                  | running                                      |
| `turnLeft` / `turnRight`                                                                                                                                  | Left Turn / Right Turn                   | turning on the spot                          |
| `turnAround`                                                                                                                                              | Standing Turn 180 / Turn Around          | turning around                               |
| `talk`                                                                                                                                                    | Talking                                  | upper body while speaking                    |
| `greet`, `wave`                                                                                                                                           | Standing Greeting, Waving                | greetings                                    |
| `sitDown`, `sitIdle`, `standUp`                                                                                                                           | Stand To Sit, Sitting Idle, Sit To Stand | sitting                                      |
| `nod`, `thumbsUp`, `clap`, `openArms`, `pointLeft`, `pointRight`, `present`, `think`, `handOnHeart`, `caution`, `cheer`, `laugh`, `listen`, `scratchHead` | Head Nod Yes, Thumbs Up, Clapping, …     | script gestures                              |

Download clips **with** "In Place" off for walks, runs and turns when available, so the
speed can be measured. In-place clips work too and use default speeds.

## Repository size

Model and clip files are ignored by git (see `.gitignore`); store them with Git LFS or
your asset store and copy them here when deploying.
