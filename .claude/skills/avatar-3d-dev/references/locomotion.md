# Procedural human locomotion

How the starter makes a character walk like a person in any direction. Read sections 1 to 6 before changing gait code; jump to 9 and 10 when tuning or debugging.

## Contents
1. Model overview
2. Gait clock
3. Foot state machine and footstep targets
4. Swing path and foot roll
5. Pelvis: sway, roll, yaw, bob, reach clamp
6. Two-bone leg IK
7. Upper body: counter-rotation, lean, arm swing, head
8. Direction-specific behaviour
9. Starting, stopping and turning in place
10. Parameter table and scaling
11. Adding a new gait (jog, run, sneak)

## 1. Model overview

Order of work every frame, and why the order matters:

1. Input becomes a target velocity and turn rate; both are smoothed (`vel` rate 6.5/s, turn rate 10/s) so footsteps never see a jump.
2. The root (`rig`) moves and turns.
3. The gait clock advances; each foot updates (planted, or swinging toward a target). Feet are posed in world space.
4. The pelvis is placed (height, sway, roll, yaw), then lowered if a stance leg cannot reach.
5. Legs are solved with IK from the hip markers to each ankle.
6. Spine, arms and head are posed from what the legs actually did.
7. Camera, light and decals follow.

Legs and feet live in a world-space group (`legWorld`), not under the pelvis. Setting world transforms directly avoids converting between parent spaces every frame and makes planted feet exactly still.

## 2. Gait clock

- `phase` in [0, 1) is one full stride (two steps). Left foot offset 0, right foot offset 0.5.
- `p = (phase + offset) % 1`. Stance when `p < duty` (duty 0.6: humans spend about 60% of a walking stride on each foot, so there are two short double-support windows).
- Cadence (strides per second) rises with speed: `cad = 0.85 + 0.45 * clamp(speed / vF, 0, 1.7) + 0.12 * min(|turn|, 2)`, smoothed at 4/s. Short cartoon legs need a fairly high cadence or steps become lunges.
- The clock advances only while moving, turning, or not yet settled (section 9). It always runs forward, even when walking backward; direction is handled by footstep placement and foot roll, which keeps the stance/swing bookkeeping simple.

## 3. Foot state machine and footstep targets

Per foot: `stance` flag, `plant` (world position while down), `plantYaw`, `lift` (where the swing began), `target`, `targetYaw`, `G` (current ground point), `yaw`, `pitch`.

Transitions, driven by `p`:
- stance to swing: copy `plant` into `lift`.
- swing to stance: recompute the target with no swing time left and plant there. Drop a footprint if the step was longer than 5 cm.

Target, recomputed every frame of the swing so the foot steers smoothly when input changes:

```
tr     = (1 - p) / cad          // swing time left
ts     = duty / cad             // stance duration
ahead  = tr + ts * 0.5
predYaw = yaw + turnRate * ahead * 0.6
target = rootPos + vel * ahead + left(predYaw) * side * footHalf
```

Landing half a stance ahead means the body passes over the foot during stance, which is what makes the leg sweep under the body. Then two guards:
- **No crossing.** Measure the target's lateral distance from the other planted foot along `left(predYaw)`; if it is less than `minGap` (0.135), push it out. Side-steps then close up (step, together) instead of scissoring.
- **Reach.** Clamp the horizontal distance from the root to 0.38.

`targetYaw = predYaw + side * toeOut` (feet point slightly outward, as people's do).

## 4. Swing path and foot roll

Swing progress `s = (p - duty) / (1 - duty)`; eased `e = smoothstep(s)`.
- Horizontal: `G = lerp(lift, target, e)`; yaw lerps the same way.
- Lift height: `0.062 * clamp(stepDist / 0.13, 0.35, 1.1)`, so tiny settling steps barely lift.
- Arc shape depends on direction relative to the foot, `d = dot(moveDir, footForward)`:
  - forward weight `fw = max(d, 0)`: `sin(pi * s^0.8)` (heel lifts early, behind the body)
  - backward weight `bw = max(-d, 0)`: the same curve mirrored, `sin(pi * (1 - s)^0.8)`
  - sideways (the rest): plain `sin(pi * s)`

Foot pitch (positive = toes up), scaled by `amp = clamp(speed / vF, 0, 1.25)` so a standing or creeping character keeps flat feet:

```
STANCE_PITCH (u = p / duty): [0, 0.30] [0.13, 0] [0.6, 0] [0.8, -0.2] [1, -0.62]   // heel strike, flat, heel rise, toe-off
SWING_PITCH  (s):            [0, -0.62] [0.25, -0.46] [0.55, -0.04] [0.8, 0.2] [1, 0.3]
pitch = amp * (fw * curve(x) + bw * curve(1 - x))        // backward = time-reversed roll
```

Backward walking is close to forward walking played in reverse, which is why mirroring the curves gives toe-first landings and heel-last lift-off for free. Clamp pitch to [-0.72, 0.36].

Pivot: roll around the heel when toes are up, around the ball of the foot when the heel is up. Place the foot so the pivot point stays where it would be if the foot were flat:

```
pivotWorld = G + R(yaw) * pivotLocal  (+ arc height)
footPos    = pivotWorld - R(yaw, pitch) * pivotLocal
```

The ankle point (`S.ankle` in foot space) is then read from the foot's matrix and used as the IK target. Heel rise therefore raises the ankle, which lets the hips stay high at push-off, exactly as in a real gait.

## 5. Pelvis

All weighted by `w` (0 standing, 1 walking; smoothed at 5/s):
- **Sway** toward the stance foot: `x = 0.024 * w * sin(2pi(phase - 0.05))` (peaks at left mid-stance).
- **Roll** (swing-side hip drops): `0.05 * w * sin(2pi(phase - 0.05))` about Z.
- **Bob** (lowest at double support): `-0.01 * w * (0.5 + 0.5 cos(4pi(phase - 0.05)))`. Keep it small; the reach clamp below supplies most of the dip.
- **Yaw** from the feet, so the forward leg's hip leads: `spring(-0.36 * (fL - fR), clamp ±0.14)`, where `fL`, `fR` are each foot's forward offset from the root.
- **Height**: smooth toward `STAND_H + bob` (brisk pace sinks 1.2 cm). `STAND_H = ankleHeight + legLength * 0.993 + hipDrop`.
- **Reach clamp**: for each stance foot, `maxV = sqrt(REACH^2 - horiz^2)` with `REACH = legLength * 0.998`; if the hip is higher than `ankle.y + maxV`, lower the pelvis by the excess and store it, so the next frame starts from there.

## 6. Two-bone leg IK

```
u   = normalize(A - H); d = clamp(|A - H|, |Lt - Ls| + 0.01, Lt + Ls - 0.0005)
cos = (Lt^2 + d^2 - Ls^2) / (2 Lt d)
pole = normalize(0.7 * footForward + 0.3 * pelvisForward)     // knees follow the toes
pp  = normalize(pole - u * dot(pole, u))
K   = H + u * Lt * cos + pp * Lt * sin
```

Orient each bone with a basis: `y = normalize(top - bottom)` (meshes extend down local -Y), `z = pole made perpendicular to y`, `x = y cross z`, then `makeBasis(x, y, z)`. Knees always bend forward, also when walking backward.

## 7. Upper body

- **Spine**: yaw `-1.5 * pelvisYaw` (net shoulders opposite hips), pitch lean `0.075 * clamp(vForward / vF, -0.25, 1.4) + 0.02w` (a slight forward lean even walking backward), roll `-0.6 * pelvisRoll` plus a small lean into side-steps. Springs (omega 8, zeta 0.9) give follow-through.
- **Arms**: driven by the opposite leg's real position: `swing = clamp(1.35 * (fOpposite - fOwn), ±0.42)`, through a spring (omega 12, zeta 0.82) for a natural lag. Elbow `0.22 + 0.4 * max(flex, 0) + 0.08 * amp` (more bent on the forward swing). Abduction `0.17` plus a little when side-stepping, plus lateral foot offset, minus a bit on the forward swing so hands pass slightly in front of the body. Euler order `ZXY`; `rotation.x = -flex`, `rotation.z = side * abd`.
- **Head**: cancels most of the lean (`-0.8 * lean`), counter-rolls, nods slightly twice per stride, keeps half of the pelvis yaw, and looks toward where the body is turning (turn-to-face mode: half the remaining angle, up to 0.6 rad).
- **Breathing**: torso scale about 1%, shoulders up 3 mm, at about 2.1 rad/s.

## 8. Direction-specific behaviour

| Direction | What changes | Why it looks right |
|---|---|---|
| Forward | Nothing special | Heel strike, toe-off, opposite arm swing |
| Backward | `vB` lower than `vF`, mirrored roll and arc | Toe-first landing, shorter careful steps |
| Side-step | `vS` lowest, min-gap clamp, flat feet, arms abduct a bit | Step-together pattern, legs never cross |
| Diagonal | Blend of the above via `d` | No special case needed |
| Turn in place | Turn rate adds cadence; targets rotate with predicted yaw | Small stepping turn, not a spin on planted feet |
| Turn to face | Turn toward input direction (gain 7, max 6.5 rad/s); forward speed scales by `cos(angle)^2` | Turns first, then walks; head leads the turn |

## 9. Starting, stopping, turning in place

`settled` is true when both feet are in stance, each within 3.5 cm of its rest spot (root plus `side * footHalf` along `left`) and within 0.15 rad of its rest yaw. The clock keeps running while `!settled`, so after the input stops the feet take one or two short steps home, then the clock freezes in double support. Because targets use velocity, a settling step with zero velocity lands exactly at rest.

The rest-position helper must use its own scratch vector (see qa-and-pitfalls.md, "feet shuffle forever").

## 10. Parameter table and scaling

Kid-sized cartoon (thigh and shin 0.25 each, ankle height 0.085):

| Name | Value | Effect |
|---|---|---|
| `vF`, `vB`, `vS` | 0.78, 0.5, 0.45 m/s | Forward, backward, side speeds |
| `brisk` | x1.5 | Faster pace (Shift) |
| `turnRate` | 2.1 rad/s | Q/E turning |
| `duty` | 0.6 | Stance share of the stride |
| `footHalf`, `toeOut` | 0.092, 0.09 rad | Stance width, toe angle |
| `minGap` | 0.135 | Side-step closing distance |
| `hipHalf`, `hipDrop` | 0.085, 0.06 | Hip joints from the pelvis centre |
| `heelZ`, `ballZ` | -0.112, 0.07 | Roll pivots in foot space |
| Standing extension | 0.993 | Lower = crouched walk |
| Reach | 0.998 | Max leg extension in stance |

Scaling to other proportions: keep ratios to leg length `L`. Lengths and widths scale with `L`; speeds with `sqrt(L)`; cadence with `1 / sqrt(L)` (dynamic similarity, Froude number). An adult with legs twice as long walks about 1.4 times faster at about 0.7 times the cadence.

## 11. Adding a new gait

- **Jog/run**: duty below 0.5 (about 0.35) so there is a flight phase where neither foot is down; raise lift height, knee drive (shorter IK distance mid-swing) and arm swing with elbows near 90 degrees; add vertical bob that peaks during flight. The settle logic needs no change.
- **Sneak**: duty about 0.7, low speed, extra pelvis drop (bent knees), small arm swing, toes-first placement (negative stance pitch at contact).
- Blend gaits with one weight driving duty, cadence and the amplitudes, rather than cross-fading two poses; cross-fades break the planted-foot guarantee.
