# Rig and hierarchy

## Scene graph

```
scene
├── rig                      root: world position, yaw only
│   └── pelvis               height, sway (x), yaw, roll; order YXZ
│       ├── hips mesh
│       ├── hipMark[0], hipMark[1]   (+-hipHalf, -hipDrop, 0): IK roots
│       └── spine            lean (x), counter-yaw (y), roll (z); order YXZ
│           ├── torso        hoodie, shirt, hem, lapels, hood, strings (breathing scale)
│           ├── shoulder L/R (+-0.205, 0.312, -0.006); order ZXY
│           │   └── elbow    (0, -0.2, 0)
│           │       └── hand (0, -0.19, 0)
│           └── neck (0, 0.405, 0.005)
│               └── headPivot (0, 0.06, 0)   stabilises gaze, looks, nods
│                   └── head (0, 0.215, 0.015)   skull, face, hair
└── legWorld                 world space, posed every frame
    ├── thigh L/R            positioned at the hip, oriented to the knee
    ├── shin L/R             positioned at the knee, oriented to the ankle
    └── foot L/R             positioned from the pivot rule; order YXZ
```

Legs and feet are deliberately outside the pelvis: they are solved in world space so planted feet stay exactly still. Anything attached to a leg (knee pads, socks, shoe laces) goes under that leg's `thigh`, `shin` or `foot` group in that group's local space.

## Axes and signs

Character space: forward +Z, up +Y, character's left +X.

| Quantity | Formula or sign |
|---|---|
| Forward from yaw | `(sin y, 0, cos y)` |
| Left from yaw | `(cos y, 0, -sin y)` |
| Turn left | yaw increases |
| Spine lean forward | `rotation.x > 0` |
| Pelvis roll, right hip drops | `rotation.z > 0` |
| Pelvis yaw, left hip forward | `rotation.y < 0` |
| Arm swing forward | `rotation.x = -flex` |
| Arm away from body | `rotation.z = side * abd` (side +1 left, -1 right) |
| Elbow bend | `rotation.x = -bend` |
| Foot | `rotation.set(-pitch, yaw, 0, 'YXZ')`, pitch > 0 = toes up |
| Lathe angle | phi 0 is +Z (front), increasing toward +X |

Limbs and bones extend down local -Y from their joint; bone orientation uses `makeBasis(x, y, z)` with `y` pointing from the lower joint up to the upper one and `z` toward the knee pole.

## Default dimensions (kid cartoon, total height about 1.75)

| Part | Size |
|---|---|
| Thigh, shin | 0.25, 0.25 |
| Ankle height | 0.085 |
| Standing pelvis height | about 0.64 |
| Hip ellipsoid | 0.158 x 0.115 x 0.102 |
| Torso lathe | radius 0.17 to 0.198, hem -0.09 to neck 0.418, depth x0.69 |
| Upper arm, forearm, hand | 0.2, 0.155, about 0.08 |
| Head | 0.255 x 0.262 x 0.238 (centre about 1.36 high) |
| Shoe | about 0.26 long, 0.13 wide |

## Changing proportions safely

- Change `S.Lt`, `S.Ls`, `S.ankle` and `S.hipDrop` together; `STAND_H` and `REACH` derive from them.
- Move shoulder and neck offsets with the torso profile so the arms stay just outside the torso (rest abduction about 0.17 rad keeps hands off the hips).
- Keep the hip ellipsoid inside the jacket's depth: the spine counter-rotates against the pelvis, so their relative twist reaches about 0.35 rad. If clothing shows the trousers through it, shrink the hips' depth or reduce counter-rotation, not the other way round.
- After any change, rerun `gait_snapshots.py`; proportions change how steps look more than any parameter.
