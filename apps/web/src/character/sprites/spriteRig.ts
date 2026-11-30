/**
 * Drives a ready-drawn character (sprites/svg) from the engine's `Pose`.
 *
 * The artwork has named parts: `upper` (everything above the hips), `head`, `eyes`, `look`
 * (pupils), `brows`, `smC`/`smO` (closed and open mouth), and the right arm as `shrug` >
 * `armU` > `armF` > `handR`/`handO`. The left arm is an unnamed mirror of the right one; it is
 * found by structure and given an open hand too, so both arms gesture. Legs and shoes are the
 * left ones plus mirrored copies.
 *
 * Arm angles come from the same skeleton solver the drawn characters use, so keyframe clips,
 * IK reaches (hand on heart, pointing) and lean all carry over. Each bone is rotated by how far
 * it has moved from the rest pose, so the rest pose looks exactly as the artist drew it.
 */
import { clamp, smoothstep } from '../../lib/math';
import { REST_POSE, type Pose, type Side } from '../pose';
import { proportions, solveSkeleton, type Skeleton } from '../rig/skeleton';
import type { Pivot } from './prepare';

const SVG_NS = 'http://www.w3.org/2000/svg';
/** Rig units to artwork units (the rig figure is about 700 tall, the artwork about 455). */
const S = 0.65;
/** Face features are drawn larger than life, so face motion is scaled up a little. */
const FACE = 0.9;
const FLOOR_Y = 494;
const HIP: Pivot = { x: 256, y: 350 };
/** Hip joint to floor in artwork units, for turning a foot offset into a leg angle. */
const LEG_LENGTH = FLOOR_Y - 360;
const DEFAULT_PIVOTS: Record<string, Pivot> = {
  head: { x: 256, y: 226 },
  armU: { x: 310, y: 250 },
  armF: { x: 322, y: 294 },
};
/** Where the wrist sits in the arm's own frame (rest pose). */
const WRIST: Pivot = { x: 322, y: 332 };

const P = proportions('feminine', 'regular');
const REST = solveSkeleton(REST_POSE, P);

interface ArmParts {
  shrug: SVGGElement[];
  upper: SVGGElement;
  fore: SVGGElement;
  rest: SVGGElement;
  open: SVGGElement;
}

interface Centred {
  el: SVGGraphicsElement;
  c: Pivot;
}

export interface SpriteParts {
  figure: SVGGElement;
  shadow: SVGGElement;
  upper: SVGGElement;
  head: SVGGElement;
  eyes: Centred | null;
  looks: SVGGElement[];
  brows: Centred[];
  mouthClosed: Centred | null;
  mouthOpen: (Centred & { top: number }) | null;
  blush: SVGElement[];
  arms: Partial<Record<Side, ArmParts>>;
  legs: Record<Side, SVGGElement[]>;
  /** Each side's shoe and leg in one group, so the near leg can be drawn over the far one. */
  legSides: Record<Side, SVGGElement> | null;
  /** Where each leg joins the body: legs swing around it. */
  hips: Record<Side, Pivot>;
  sways: { el: SVGGElement; c: Pivot; follow: 'head' | 'body' }[];
  pivots: Record<string, Pivot>;
  /** Parts that change when the character turns sideways to walk (see `applyProfile`). */
  profile: ProfileParts;
}

/**
 * Three-quarter view from front-view artwork, the way 2D cartoons turn a character to walk:
 * the face slides toward the direction of travel and the eye on that side narrows (it is
 * further round the head), the ear on that side goes behind the head, the other ear comes
 * forward, and the body narrows a little. Nothing is hidden on the face, so glasses, eyes and
 * accessories always read correctly.
 */
interface ProfileParts {
  /** Eyes, brows, nose, mouth and glasses, as one group that slides across the face. */
  face: SVGGElement | null;
  ears: Partial<Record<Side, SVGGElement>>;
  /** Earrings and other things hanging at the ears. */
  earAccessories: SVGGElement[];
  /** Each eye and paired face detail (a glasses lens), by side of the nose. */
  sided: Record<Side, SVGGElement[]>;
}

const g = (): SVGGElement => document.createElementNS(SVG_NS, 'g');

/** Puts `el` inside a new group in its place, so the group can move it. */
function wrap(el: Element): SVGGElement {
  const group = g();
  el.parentNode?.insertBefore(group, el);
  group.appendChild(el);
  return group;
}

/** Puts a run of siblings inside one new group. */
function wrapAll(els: Element[]): SVGGElement {
  const group = g();
  const first = els[0];
  first?.parentNode?.insertBefore(group, first);
  for (const el of els) group.appendChild(el);
  return group;
}

function centre(el: SVGGraphicsElement, fallback: Pivot): Pivot {
  try {
    const b = el.getBBox();
    if (b.width > 0 || b.height > 0) return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  } catch {
    // Not rendered yet (hidden container): the fallback is close enough.
  }
  return fallback;
}

/** The top centre of a leg (and its shoe): where it joins the hips. */
function hipOf(els: SVGGElement[], fallback: Pivot): Pivot {
  let left = Infinity;
  let right = -Infinity;
  let top = Infinity;
  for (const el of els) {
    try {
      const b = el.getBBox();
      if (b.width <= 0 && b.height <= 0) continue;
      left = Math.min(left, b.x);
      right = Math.max(right, b.x + b.width);
      top = Math.min(top, b.y);
    } catch {
      // Not rendered yet: use the fallback.
    }
  }
  if (!Number.isFinite(top)) return fallback;
  return { x: (left + right) / 2, y: top + 4 };
}

const parentG = (el: Element | null): SVGGElement | null => {
  let p = el?.parentElement ?? null;
  while (p && p.tagName.toLowerCase() !== 'g') p = p.parentElement;
  return p as SVGGElement | null;
};

/** Finds and prepares the moving parts. Call once, after the SVG is in the document. */
export function findParts(svg: SVGSVGElement, pivots: Record<string, Pivot>): SpriteParts | null {
  const q = <T extends Element>(sel: string): T | null => svg.querySelector<T>(sel);
  const upper = q<SVGGElement>('g.upper');
  const head = q<SVGGElement>('g.head');
  if (!upper || !head) return null;

  // Floor shadows, then the whole figure, as two groups we can move.
  const top = [...svg.children].filter(
    (el) => !['defs', 'style', 'title', 'desc'].includes(el.tagName.toLowerCase()),
  );
  const shadows = top.filter(
    (el) => el.tagName.toLowerCase() === 'ellipse' && el.getAttribute('cy') === String(FLOOR_Y),
  );
  const shadow = wrapAll(shadows);
  const figure = wrapAll(top.filter((el) => !shadows.includes(el)));

  // Legs and shoes: the drawn left ones and their mirrored copies.
  const legs: Record<Side, SVGGElement[]> = { L: [], R: [] };
  for (const el of [...figure.children]) {
    const tag = el.tagName.toLowerCase();
    const id = el.getAttribute('id') ?? '';
    const href = el.getAttribute('href') ?? el.getAttribute('xlink:href') ?? '';
    if (tag === 'g' && /-(shoeL|legL)$/.test(id)) legs.L.push(wrap(el));
    else if (tag === 'use' && /-(shoeL|legL)$/.test(href)) legs.R.push(wrap(el));
  }
  const hips: Record<Side, Pivot> = {
    L: hipOf(legs.L, { x: 236, y: 360 }),
    R: hipOf(legs.R, { x: 276, y: 360 }),
  };
  // One group per side (shoe, then leg), in place of the first leg part. Walking needs the
  // legs to pass each other, with the near leg in front.
  let legSides: Record<Side, SVGGElement> | null = null;
  const allLegParts = [...legs.L, ...legs.R];
  const anchor = [...figure.children].find((el) => allLegParts.includes(el as SVGGElement));
  if (anchor && legs.L.length && legs.R.length) {
    legSides = { L: g(), R: g() };
    anchor.before(legSides.L, legSides.R);
    for (const side of ['L', 'R'] as const)
      for (const el of legs[side]) legSides[side].appendChild(el);
  }

  // Right arm (viewer's right): named parts.
  const arms: Partial<Record<Side, ArmParts>> = {};
  const armU = q<SVGGElement>('g.armU');
  const armF = q<SVGGElement>('g.armF');
  const handR = q<SVGGElement>('g.handR');
  const handO = q<SVGGElement>('g.handO');
  if (armU && armF && handR && handO) {
    arms.R = {
      shrug: [...svg.querySelectorAll<SVGGElement>('g.shrug')],
      upper: armU,
      fore: armF,
      rest: handR,
      open: handO,
    };
    // Left arm: the mirrored copy holds the resting hand; its groups nest the same way.
    const leftUse = [...upper.querySelectorAll('use')].find(
      (u) =>
        !u.closest('g.armU') &&
        /handRest$/.test(u.getAttribute('href') ?? u.getAttribute('xlink:href') ?? ''),
    );
    const foreL = parentG(leftUse ?? null);
    const upperL = parentG(foreL);
    const shrugL = parentG(upperL);
    if (leftUse && foreL && upperL && shrugL) {
      const rest = wrap(leftUse);
      const open = handO.cloneNode(true) as SVGGElement;
      open.removeAttribute('class');
      rest.after(open);
      arms.L = { shrug: [shrugL], upper: upperL, fore: foreL, rest, open };
    }
  }

  const eyesEl = q<SVGGElement>('g.eyes');
  const brows = [...(q<SVGGElement>('g.brows')?.children ?? [])]
    .filter((el): el is SVGGraphicsElement => el instanceof SVGGraphicsElement)
    .map((el, i) => ({ el, c: centre(el, { x: i === 0 ? 230 : 284, y: 115 }) }));
  const smC = q<SVGGElement>('g.smC');
  const smO = q<SVGGElement>('g.smO');
  let mouthOpen: SpriteParts['mouthOpen'] = null;
  if (smO) {
    let box = { x: 238, y: 184, width: 42, height: 26 };
    try {
      const b = smO.getBBox();
      if (b.width > 0) box = b;
    } catch {
      // keep the fallback
    }
    mouthOpen = {
      el: smO,
      c: { x: box.x + box.width / 2, y: box.y + box.height / 2 },
      top: box.y + 2,
    };
  }

  const sways: SpriteParts['sways'] = [];
  for (const name of ['tail', 'tuft', 'str1', 'str2']) {
    const el = q<SVGGElement>(`g.${name}`);
    const c = pivots[name];
    if (el && c) sways.push({ el, c, follow: name.startsWith('str') ? 'body' : 'head' });
  }

  return {
    figure,
    shadow,
    upper,
    head,
    eyes: eyesEl ? { el: eyesEl, c: centre(eyesEl, { x: 257, y: 142 }) } : null,
    looks: [...svg.querySelectorAll<SVGGElement>('g.look')],
    brows,
    mouthClosed: smC ? { el: smC, c: centre(smC, { x: 258, y: 190 }) } : null,
    mouthOpen,
    blush: [...svg.querySelectorAll<SVGElement>('[fill$="-blush)"]')],
    arms,
    legs,
    legSides,
    hips,
    sways,
    pivots: { ...DEFAULT_PIVOTS, ...pivots },
    profile: findProfileParts(head),
  };
}

/**
 * Every character's head is laid out the same way: back hair, the two ears (a skin ellipse and
 * its inner line) with any earrings, the face, its shading (clipped to the face), then the eyes,
 * brows, nose and mouth, then the front hair.
 */
function findProfileParts(head: SVGGElement): ProfileParts {
  const kids = [...head.children];
  const tag = (el: Element) => el.tagName.toLowerCase();

  // Ears: the skin-coloured ellipses well to either side of the face, with the line after each.
  const ears: ProfileParts['ears'] = {};
  for (const el of kids) {
    if (tag(el) !== 'ellipse' || !/-skinF\)$/.test(el.getAttribute('fill') ?? '')) continue;
    const cx = Number(el.getAttribute('cx'));
    if (!Number.isFinite(cx) || Math.abs(cx - 256) < 40) continue;
    const next = el.nextElementSibling;
    const pair =
      next && tag(next) === 'path' && next.getAttribute('fill') === 'none' ? [el, next] : [el];
    ears[cx < 256 ? 'L' : 'R'] = wrapAll(pair);
  }

  // Earrings: groups between the ears and the face.
  const facePath = kids.find(
    (el) => tag(el) === 'path' && /-skinF\)$/.test(el.getAttribute('fill') ?? ''),
  );
  const earAccessories: SVGGElement[] = [];
  const lastEar = ears.R ?? ears.L;
  if (lastEar && facePath) {
    for (let el = lastEar.nextElementSibling; el && el !== facePath; el = el.nextElementSibling) {
      if (tag(el) === 'g') earAccessories.push(el as SVGGElement);
    }
  }

  // Face features: after the face shading, up to and including the open mouth.
  const shading = kids.find((el) => /faceClip/.test(el.getAttribute('clip-path') ?? ''));
  const eyesEl = head.querySelector<SVGGElement>(':scope > g.eyes');
  const smO = head.querySelector<SVGGElement>(':scope > g.smO');
  let face: SVGGElement | null = null;
  const start = shading?.nextElementSibling ?? eyesEl;
  if (start && smO) {
    const run: Element[] = [];
    for (let el: Element | null = start; el; el = el.nextElementSibling) {
      run.push(el);
      if (el === smO) break;
    }
    if (run.at(-1) === smO) face = wrapAll(run);
  }

  // Each eye (a clipped iris group and its outline) and each paired detail (glasses lenses,
  // freckles), by side, each in its own new group so it can be narrowed without touching the
  // artwork's own transforms. Centred things (nose, mouth, glasses bridge) stay as they are.
  const sided: ProfileParts['sided'] = { L: [], R: [] };
  const items: SVGGraphicsElement[] = [];
  for (const el of eyesEl?.children ?? []) if (el instanceof SVGGraphicsElement) items.push(el);
  const named = new Set(['eyes', 'brows', 'smC', 'smO']);
  for (const el of face?.children ?? []) {
    if (!(el instanceof SVGGraphicsElement) || named.has(el.getAttribute('class') ?? '')) continue;
    for (const item of tag(el) === 'g' ? [...el.children] : [el]) {
      if (item instanceof SVGGraphicsElement) items.push(item);
    }
  }
  for (const item of items) {
    const c = centre(item, { x: 256, y: 0 });
    if (Math.abs(c.x - 256) > 14) sided[c.x < 256 ? 'L' : 'R'].push(wrap(item));
  }

  return { face, ears, earAccessories, sided };
}

/** 0 = facing front, 1 = full side view; `dir` 1 = facing the viewer's right. */
function profileOf(pose: Pose): { p: number; dir: 1 | -1 } {
  return { p: clamp(Math.abs(pose.turn) / 0.7, 0, 1), dir: pose.turn >= 0 ? 1 : -1 };
}

/** While walking, how much of the stride is dropped from the front-view legs (see the legs). */
const WALK_STEP_NARROW = 0.7;
/** Body narrowing in three-quarter view. */
const PROFILE_SQUASH = 0.14;
/** Where the eyes sit, by side: the pivots the eyes and lenses narrow around. */
const EYE_X: Record<Side, number> = { L: 230, R: 284 };

function applyProfile(parts: SpriteParts, pose: Pose): void {
  const { p, dir } = profileOf(pose);
  const pr = parts.profile;
  // Leading: the side the character is turning toward (further round the head).
  const lead: Side = dir > 0 ? 'R' : 'L';
  const trail: Side = lead === 'R' ? 'L' : 'R';

  if (pr.face) {
    set(
      pr.face,
      'transform',
      `translate(${f(dir * 12 * p)} 0) ${scaleAt(1 - 0.1 * p, 1, { x: 256, y: 165 })}`,
    );
  }
  for (const side of ['L', 'R'] as const) {
    const narrow = side === lead ? 1 - 0.3 * p : 1;
    for (const el of pr.sided[side]) {
      set(el, 'transform', scaleAt(narrow, 1, { x: EYE_X[side], y: 142 }));
    }
  }
  // The leading ear turns behind the head; the trailing ear comes forward a little.
  const leadEar = pr.ears[lead];
  if (leadEar) {
    set(leadEar, 'transform', `translate(${f(-dir * 10 * p)} 0)`);
    set(leadEar, 'opacity', f(1 - smoothstep(0.35, 0.85, p)));
  }
  const trailEar = pr.ears[trail];
  if (trailEar) set(trailEar, 'transform', `translate(${f(dir * 12 * p)} 0)`);
  for (const el of pr.earAccessories) set(el, 'opacity', f(1 - 0.6 * smoothstep(0.35, 0.85, p)));
}

const f = (n: number): string => (Math.abs(n) < 1e-4 ? '0' : n.toFixed(2));
const rot = (a: number, c: Pivot): string => `rotate(${f(a)} ${f(c.x)} ${f(c.y)})`;
const scaleAt = (sx: number, sy: number, c: Pivot): string =>
  `translate(${f(c.x)} ${f(c.y)}) scale(${sx.toFixed(4)} ${sy.toFixed(4)}) translate(${f(-c.x)} ${f(-c.y)})`;

/** Writes an attribute only when it changes, to keep each frame cheap. */
function set(el: Element, name: string, value: string): void {
  if (el.getAttribute(name) !== value) el.setAttribute(name, value);
}

function armAngles(skel: Skeleton, side: Side): { upper: number; fore: number; hand: number } {
  const a = skel.arms[side];
  const r = REST.arms[side];
  const upper = a.upperAngle - skel.lean - (r.upperAngle - REST.lean);
  const fore = a.foreAngle - a.upperAngle - (r.foreAngle - r.upperAngle);
  const hand = a.handAngle - a.foreAngle;
  // The left arm is drawn in a mirrored frame, so its turns are mirrored too.
  return side === 'R' ? { upper, fore, hand } : { upper: -upper, fore: -fore, hand: -hand };
}

/** Open hand for waves, presenting and counting; the drawn resting hand otherwise. */
function handIsOpen(pose: Pose, side: Side): boolean {
  const k = (name: string) => pose[`hand${side}.${name}` as keyof Pose];
  const curl = (k('index') + k('middle') + k('ring') + k('little')) / 4;
  // Pointing shows the open hand too: a flat hand directs attention better than a fist.
  const pointing = k('index') < 0.2 && curl > 0.5;
  return k('palm') >= 0.5 || curl < 0.18 || pointing;
}

export function applyPose(parts: SpriteParts, pose: Pose): void {
  const skel = solveSkeleton(pose, P);
  const pv = parts.pivots;

  // Whole figure: walk in and out, jump, squash and stretch from the feet.
  const x = pose['root.x'] * S;
  const air = Math.max(0, -pose['root.y']) * S;
  const crouch = Math.max(0, pose['root.y']);
  const sy = (pose['root.sy'] || 1) * (1 - Math.min(0.14, crouch * 0.0016));
  const sx = 1 / Math.sqrt(sy);
  const side = profileOf(pose);
  // Torso narrows in side view; the head keeps its width (it is counter-scaled below).
  const bodyWidth = 1 - PROFILE_SQUASH * side.p;
  const bodyPivot = { x: 256, y: HIP.y };
  set(
    parts.figure,
    'transform',
    `translate(${f(x)} ${f(-air)}) ${scaleAt(sx, sy, { x: 256, y: FLOOR_Y })}`,
  );
  const shadowScale = Math.max(0.55, 1 - air * 0.004);
  set(
    parts.shadow,
    'transform',
    `translate(${f(x)} 0) ${scaleAt(shadowScale, 1, { x: 256, y: FLOOR_Y })}`,
  );
  set(parts.shadow, 'opacity', f(Math.max(0.35, 1 - air * 0.006)));

  // Upper body: weight shift, breathing, lean around the hips.
  set(
    parts.upper,
    'transform',
    `translate(${f(pose.hip * S)} ${f(-pose.breath * 1.6)}) ${rot(pose.lean, HIP)} ${scaleAt(bodyWidth, 1, bodyPivot)}`,
  );

  // Head: tilt and neck follow the solver; nod moves it down, turn slides it sideways.
  const headAngle = skel.headAngle - skel.lean;
  set(
    parts.head,
    'transform',
    `${scaleAt(1 / bodyWidth, 1, bodyPivot)} ${rot(headAngle, pv.head ?? DEFAULT_PIVOTS.head!)} translate(${f(pose['head.turn'] * 5)} ${f(pose['head.nod'] * 0.55)})`,
  );
  applyProfile(parts, pose);

  // Eyes: blink, squint and the happy squeeze; pupils follow the gaze.
  if (parts.eyes) {
    const open = clamp(
      ((pose['eyeL.open'] + pose['eyeR.open']) / 2) *
        (1 - 0.6 * pose['eye.happy']) *
        (1 - 0.35 * pose['eye.squint']),
      0.07,
      1.15,
    );
    set(parts.eyes.el, 'transform', scaleAt(1, open, parts.eyes.c));
  }
  const look = `translate(${f(pose['gaze.x'] * 4.5 + pose['head.turn'] * 2)} ${f(pose['gaze.y'] * 3.5)})`;
  for (const el of parts.looks) set(el, 'transform', look);

  // Brows: up and down, and tilted (mirrored for the two sides).
  parts.brows.forEach((b, i) => {
    const side = i === 0 ? 'L' : 'R';
    const y = pose[`brow${side}.y`] * FACE * 1.4;
    const tilt = pose[`brow${side}.tilt`] * 2.5 * (side === 'R' ? 1 : -1);
    set(b.el, 'transform', `translate(0 ${f(y)}) ${rot(tilt, b.c)}`);
  });

  // Mouth: the open shape for speech (sized by the viseme), the closed smile otherwise,
  // flipped into a frown for sad moods.
  const open = clamp(Math.max(pose['mouth.open'], pose.jaw * 0.9), 0, 1);
  const width = clamp(1 + pose['mouth.wide'] * 0.25 - pose['mouth.round'] * 0.3, 0.6, 1.3);
  const smile = pose['mouth.smile'];
  if (parts.mouthOpen && parts.mouthClosed) {
    const talking = open > 0.16;
    set(parts.mouthOpen.el, 'opacity', talking ? '1' : '0');
    set(parts.mouthClosed.el, 'opacity', talking ? '0' : '1');
    if (talking) {
      const h = clamp(0.35 + open * 0.95, 0.35, 1.25);
      set(
        parts.mouthOpen.el,
        'transform',
        scaleAt(width, h, { x: parts.mouthOpen.c.x, y: parts.mouthOpen.top }),
      );
    } else {
      const curve =
        smile >= -0.25
          ? clamp(0.3 + smile * 1.2, 0.3, 1.15)
          : -clamp(0.3 + (-smile - 0.25) * 1.2, 0.3, 0.9);
      set(parts.mouthClosed.el, 'transform', scaleAt(width, curve, parts.mouthClosed.c));
    }
  }
  const blush = clamp(0.75 + pose.blush * 0.8, 0.5, 1.3);
  for (const el of parts.blush) set(el, 'opacity', f(Math.min(1, blush)));

  // Leg swing: the angle that puts each foot where the pose wants it.
  // The artwork's legs and shoes are drawn from the front only. Swung sideways like a side-view
  // stride they cross like scissors and the lifted shoe lands on top of the other one, so while
  // walking each leg stays under its own hip and the step reads from the alternating lift (knee
  // bend, below), with only a small step toward the direction of travel. Both feet move the
  // same way, so neither leg shuffles, and they never cross.
  /** The gait tucks each foot 12 units toward the middle; undone while walking (turned). */
  const rawFootX = (s: Side): number =>
    clamp((pose[`leg${s}.x`] - (s === 'L' ? 12 : -12) * side.p) * S, -60, 60);
  const legAngle = (s: Side): number => {
    let footX = rawFootX(s) * (1 - WALK_STEP_NARROW * side.p);
    const footAt = parts.hips[s].x + footX;
    if (s === 'L' && footAt > 250) footX += 250 - footAt;
    if (s === 'R' && footAt < 262) footX += 262 - footAt;
    return (-Math.atan2(footX, LEG_LENGTH) * 180) / Math.PI;
  };
  /** The full stride's leg angle: drives the arm swing, so the arms keep their natural swing. */
  const strideAngle = (s: Side): number => (-Math.atan2(rawFootX(s), LEG_LENGTH) * 180) / Math.PI;
  if (parts.legSides) {
    // Turned toward the viewer's right, the viewer's-left leg is the nearer one.
    const near = side.p > 0.05 ? parts.legSides[side.dir > 0 ? 'L' : 'R'] : parts.legSides.R;
    const far = near === parts.legSides.L ? parts.legSides.R : parts.legSides.L;
    if (far.nextElementSibling !== near) far.after(near);
  }

  // Arms: shoulder shrug, upper arm and forearm turns, wrist, open or resting hand. While
  // walking (three-quarter view) each arm swings forward and back against the leg on its side,
  // relaxed, with the elbow a little bent toward the direction of travel.
  for (const s of ['L', 'R'] as const) {
    const arm = parts.arms[s];
    if (!arm) continue;
    const a = armAngles(skel, s);
    // The left arm is drawn mirrored, so screen angles flip in its frame.
    const local = (world: number) => (s === 'R' ? world : -world);
    let upperAngle = a.upper;
    let foreAngle = a.fore;
    if (side.p > 0) {
      upperAngle += (local(-0.6 * strideAngle(s)) - a.upper) * side.p;
      foreAngle += (local(-side.dir * 10) - a.fore) * side.p;
    }
    const shrug = `translate(0 ${f(-pose[`arm${s}.shrug`] * S)})`;
    for (const el of arm.shrug) set(el, 'transform', shrug);
    set(arm.upper, 'transform', rot(upperAngle, pv.armU ?? DEFAULT_PIVOTS.armU!));
    set(arm.fore, 'transform', rot(foreAngle, pv.armF ?? DEFAULT_PIVOTS.armF!));
    const isOpen = handIsOpen(pose, s);
    const wrist = rot(clamp(a.hand, -40, 40), WRIST);
    set(arm.open, 'opacity', isOpen ? '1' : '0');
    set(arm.rest, 'opacity', isOpen ? '0' : '1');
    set(arm.open, 'transform', wrist);
    set(arm.rest, 'transform', wrist);
  }

  // Legs swing from the hip toward where the foot is. A lifted foot rises and the leg shortens
  // (the knee coming forward, seen from the front), so each step clearly lifts off the floor.
  for (const s of ['L', 'R'] as const) {
    const hip = parts.hips[s];
    const liftPx = pose[`leg${s}.lift`] * S;
    const knee = 1 - Math.min(0.16, liftPx * 0.008);
    const t = `translate(0 ${f(-Math.min(18, liftPx * 0.5))}) ${rot(legAngle(s), hip)} ${scaleAt(1, knee, hip)}`;
    for (const el of parts.legs[s]) set(el, 'transform', t);
  }

  // Hair and hoodie strings swing against the movement.
  for (const s of parts.sways) {
    const a =
      s.follow === 'head' ? -headAngle * 0.7 + pose.breath * 3 : -pose.lean * 0.8 + pose.breath * 2;
    set(s.el, 'transform', rot(clamp(a, -14, 14), s.c));
  }
}
