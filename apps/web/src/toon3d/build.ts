/**
 * Builds the 3D cartoon presenter from primitives: cel-shaded parts with inked outlines,
 * a joint hierarchy (pelvis > spine > neck > head, shoulders > elbows > hands with
 * separate fingers) and legs posed in world space by IK. The look (hair, clothes,
 * colours) comes from a `ToonLook`. Group names and dimensions match `gait.logic.ts`.
 */
import * as THREE from 'three';
import { GAIT, lerp, sstep } from './gait.logic';
import type { ToonLook } from './looks';

const V3 = THREE.Vector3;
const INK = 0x2e1e16;
const ZAX = new V3(0, 0, 1);

export interface ArmRig {
  sd: number;
  sh: THREE.Group;
  el: THREE.Group;
  hand: THREE.Group;
  /** Index, middle, ring (pinky follows ring). */
  fingers: THREE.Group[];
  thumb: THREE.Group;
}
export interface LegRig {
  sd: number;
  thigh: THREE.Group;
  shin: THREE.Group;
  foot: THREE.Group;
}
export interface FaceRig {
  lids: THREE.Group[];
  gaze: THREE.Group[];
  brows: THREE.Group[];
  mouthLine: THREE.Mesh;
  cavity: THREE.Group;
  /** Rebuilds the mouth line for a smile amount (-1 frown to 1 big smile) and width. */
  shapeMouth(smile: number, wide: number): void;
}
export interface ToonRig {
  root: THREE.Group;
  pelvis: THREE.Group;
  spine: THREE.Group;
  torso: THREE.Group;
  neck: THREE.Group;
  headPivot: THREE.Group;
  head: THREE.Group;
  hips: THREE.Object3D[];
  arms: ArmRig[];
  legs: LegRig[];
  /** Holds the legs; posed in world space, so add it to the scene, not to `root`. */
  legWorld: THREE.Group;
  face: FaceRig;
  /** Parts that swing with movement (ponytail, braids, earrings, drawstrings). */
  danglers: THREE.Group[];
  shoulderY: number;
  dispose(): void;
}

/* ---------------- materials ---------------- */

function makeKit() {
  const disposables: { dispose(): void }[] = [];
  const grad = new THREE.DataTexture(new Uint8Array([150, 205, 255]), 3, 1, THREE.RedFormat);
  grad.minFilter = THREE.NearestFilter;
  grad.magFilter = THREE.NearestFilter;
  grad.generateMipmaps = false;
  grad.needsUpdate = true;
  disposables.push(grad);
  const cache = new Map<string, THREE.Material>();
  const keep = <M extends THREE.Material>(key: string, make: () => M): M => {
    let m = cache.get(key) as M | undefined;
    if (!m) {
      m = make();
      cache.set(key, m);
      disposables.push(m);
    }
    return m;
  };
  const toon = (hex: string | number, double = false) =>
    keep(`t${hex}${double ? 'd' : ''}`, () => {
      const m = new THREE.MeshToonMaterial({
        color: hex,
        gradientMap: grad,
        side: double ? THREE.DoubleSide : THREE.FrontSide,
      });
      return m;
    });
  const basic = (hex: string | number) =>
    keep(`b${hex}`, () => new THREE.MeshBasicMaterial({ color: hex }));
  const outline = (w: number) =>
    keep(
      `o${w}`,
      () =>
        new THREE.ShaderMaterial({
          uniforms: { color: { value: new THREE.Color(INK) }, width: { value: w } },
          vertexShader: `attribute vec3 smoothNormal; uniform float width;
            void main(){ vec4 mv = modelViewMatrix * vec4(position,1.0);
              vec3 n = normalize(normalMatrix * smoothNormal);
              mv.xyz += n * width * 0.01 * max(-mv.z, 0.6);
              gl_Position = projectionMatrix * mv; }`,
          fragmentShader: `uniform vec3 color; void main(){ gl_FragColor = vec4(color,1.0); }`,
          side: THREE.BackSide,
        }),
    );
  return { toon, basic, outline, disposables };
}

function addSmoothNormals(g: THREE.BufferGeometry): void {
  if (g.attributes.smoothNormal) return;
  if (!g.attributes.normal) g.computeVertexNormals();
  const p = g.attributes.position!;
  const n = g.attributes.normal!;
  const map = new Map<string, number[]>();
  const keys: string[] = new Array(p.count);
  for (let i = 0; i < p.count; i += 1) {
    const k = `${Math.round(p.getX(i) * 1e4)}|${Math.round(p.getY(i) * 1e4)}|${Math.round(p.getZ(i) * 1e4)}`;
    keys[i] = k;
    let a = map.get(k);
    if (!a) {
      a = [0, 0, 0];
      map.set(k, a);
    }
    a[0]! += n.getX(i);
    a[1]! += n.getY(i);
    a[2]! += n.getZ(i);
  }
  const out = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i += 1) {
    const a = map.get(keys[i]!)!;
    const l = Math.hypot(a[0]!, a[1]!, a[2]!) || 1;
    out[i * 3] = a[0]! / l;
    out[i * 3 + 1] = a[1]! / l;
    out[i * 3 + 2] = a[2]! / l;
  }
  g.setAttribute('smoothNormal', new THREE.BufferAttribute(out, 3));
}

interface PartOpts {
  mat?: THREE.Material;
  double?: boolean;
  /** Outline width; 0 for none. */
  outline?: number;
  shadow?: boolean;
  pos?: [number, number, number];
  rot?: [number, number, number];
}

/* ---------------- geometry ---------------- */

type P3 = [number, number, number] | THREE.Vector3;
const toV = (p: P3) => (p instanceof THREE.Vector3 ? p : new V3(p[0], p[1], p[2]));

function ellipsoid(rx: number, ry: number, rz: number, ws = 28, hs = 18) {
  const g = new THREE.SphereGeometry(1, ws, hs);
  g.scale(rx, ry, rz);
  return g;
}
/** Top centre at y=0, extends down to -len. */
function capsule(r1: number, r2: number, len: number, seg = 20, n = 8) {
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= n; i += 1) {
    const a = ((i / n) * Math.PI) / 2;
    pts.push(new THREE.Vector2(r2 * Math.sin(a) + 1e-4, -len - r2 * Math.cos(a)));
  }
  for (let i = n; i >= 0; i -= 1) {
    const a = ((i / n) * Math.PI) / 2;
    pts.push(new THREE.Vector2(r1 * Math.sin(a) + 1e-4, r1 * Math.cos(a)));
  }
  return new THREE.LatheGeometry(pts, seg);
}
function puck(rx: number, rz: number, h: number, seg = 32) {
  const rho = h * 0.42;
  const pts = [new THREE.Vector2(1e-4, 0)];
  for (let i = 0; i <= 5; i += 1) {
    const a = -Math.PI / 2 + ((i / 5) * Math.PI) / 2;
    pts.push(new THREE.Vector2(1 - rho + rho * Math.cos(a), rho + rho * Math.sin(a)));
  }
  for (let i = 0; i <= 5; i += 1) {
    const a = ((i / 5) * Math.PI) / 2;
    pts.push(new THREE.Vector2(1 - rho + rho * Math.cos(a), h - rho + rho * Math.sin(a)));
  }
  pts.push(new THREE.Vector2(1e-4, h));
  const g = new THREE.LatheGeometry(pts, seg);
  g.scale(rx, 1, rz);
  return g;
}
function ring(r: number, tube: number, seg = 28) {
  const g = new THREE.TorusGeometry(r, tube, 10, seg);
  g.rotateX(Math.PI / 2);
  return g;
}
function taperTube(pts: P3[], rf: (t: number) => number, tubular = 24, radial = 9) {
  const curve = new THREE.CatmullRomCurve3(pts.map(toV));
  const fr = curve.computeFrenetFrames(tubular, false);
  const pos: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= tubular; i += 1) {
    const t = i / tubular;
    const P = curve.getPointAt(t);
    const N = fr.normals[i]!;
    const B = fr.binormals[i]!;
    const r = Math.max(rf(t), 0.0006);
    for (let j = 0; j < radial; j += 1) {
      const a = (j / radial) * Math.PI * 2;
      const c = Math.cos(a);
      const s = Math.sin(a);
      pos.push(
        P.x + r * (c * N.x + s * B.x),
        P.y + r * (c * N.y + s * B.y),
        P.z + r * (c * N.z + s * B.z),
      );
    }
  }
  const sC = pos.length / 3;
  const P0 = curve.getPointAt(0);
  const P1 = curve.getPointAt(1);
  pos.push(P0.x, P0.y, P0.z, P1.x, P1.y, P1.z);
  const eC = sC + 1;
  for (let i = 0; i < tubular; i += 1)
    for (let j = 0; j < radial; j += 1) {
      const a = i * radial + j;
      const b = i * radial + ((j + 1) % radial);
      const c = (i + 1) * radial + j;
      const d = (i + 1) * radial + ((j + 1) % radial);
      idx.push(a, b, c, b, d, c);
    }
  for (let j = 0; j < radial; j += 1) {
    idx.push(sC, (j + 1) % radial, j);
    idx.push(eC, tubular * radial + j, tubular * radial + ((j + 1) % radial));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
/** A surface from fn(u, v) over a grid; `wrapU` welds the normals at the seam. */
function surf(
  fn: (u: number, v: number, out: THREE.Vector3) => void,
  us: number,
  vs: number,
  wrapU = false,
) {
  const pos: number[] = [];
  const idx: number[] = [];
  const P = new V3();
  const W = us + 1;
  for (let i = 0; i <= vs; i += 1)
    for (let j = 0; j <= us; j += 1) {
      fn(j / us, i / vs, P);
      pos.push(P.x, P.y, P.z);
    }
  for (let i = 0; i < vs; i += 1)
    for (let j = 0; j < us; j += 1) {
      const a = i * W + j;
      const b = a + 1;
      const c = a + W;
      const d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  if (wrapU) {
    const n = g.attributes.normal!;
    for (let i = 0; i <= vs; i += 1) {
      const a = i * W;
      const b = i * W + us;
      const x = n.getX(a) + n.getX(b);
      const y = n.getY(a) + n.getY(b);
      const z = n.getZ(a) + n.getZ(b);
      const l = Math.hypot(x, y, z) || 1;
      n.setXYZ(a, x / l, y / l, z / l);
      n.setXYZ(b, x / l, y / l, z / l);
    }
  }
  return g;
}

/* ---------------- head surface ---------------- */

const HEAD = { rx: 0.255, ry: 0.262, rz: 0.238, jaw: 0.2 };
function headSurface(dir: THREE.Vector3) {
  const s = 1 / Math.sqrt((dir.x / HEAD.rx) ** 2 + (dir.y / HEAD.ry) ** 2 + (dir.z / HEAD.rz) ** 2);
  const p = dir.clone().multiplyScalar(s);
  if (p.y < 0) {
    const f = 1 - HEAD.jaw * (p.y / HEAD.ry) ** 2;
    p.x *= f;
    p.z *= f;
  }
  const n = new V3(p.x / HEAD.rx ** 2, p.y / HEAD.ry ** 2, p.z / HEAD.rz ** 2).normalize();
  return { p, n };
}
/** A point on the head at a yaw (0 = front) and pitch, lifted along the normal. */
function hp(yaw: number, pitch: number, lift = 0) {
  const r = headSurface(
    new V3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)),
  );
  r.p.addScaledVector(r.n, lift);
  return r;
}
/** Direction from polar angle `th` (0 = top) and azimuth `ph` (0 = front). */
const polar = (ph: number, th: number) =>
  new V3(Math.sin(th) * Math.sin(ph), Math.cos(th), Math.sin(th) * Math.cos(ph));

/* ---------------- build ---------------- */

export function buildToon(look: ToonLook): ToonRig {
  const kit = makeKit();
  const geos: THREE.BufferGeometry[] = [];
  const part = (
    geo: THREE.BufferGeometry,
    color: string | number,
    parent: THREE.Object3D,
    o: PartOpts = {},
  ) => {
    geos.push(geo);
    const m = new THREE.Mesh(geo, o.mat ?? kit.toon(color, o.double));
    m.castShadow = o.shadow !== false;
    if (o.outline !== 0) {
      addSmoothNormals(geo);
      const ol = new THREE.Mesh(geo, kit.outline(o.outline ?? 0.26));
      ol.castShadow = false;
      m.add(ol);
    }
    if (o.pos) m.position.set(...o.pos);
    if (o.rot) m.rotation.set(...o.rot);
    parent.add(m);
    return m;
  };
  const flat = (color: string | number) => kit.basic(color);

  const fem = look.figure === 'feminine';
  const bw = look.build === 'slim' ? 0.93 : look.build === 'broad' ? 1.1 : 1;
  const tw = bw * (fem ? 0.95 : 1);
  const skinShade = new THREE.Color(look.skin).multiplyScalar(0.86).getHex();
  const danglers: THREE.Group[] = [];

  const root = new THREE.Group();
  const pelvis = new THREE.Group();
  root.add(pelvis);
  const legWorld = new THREE.Group();

  // hips / seat
  part(ellipsoid(0.158 * tw, 0.115, 0.102), look.pants, pelvis, { pos: [0, -0.04, 0] });
  const hips = [new THREE.Object3D(), new THREE.Object3D()];
  hips[0]!.position.set(GAIT.hipHalf, -GAIT.hipDrop, 0);
  hips[1]!.position.set(-GAIT.hipHalf, -GAIT.hipDrop, 0);
  pelvis.add(hips[0]!, hips[1]!);

  if (look.bottom === 'skirt') {
    const sk = new THREE.LatheGeometry(
      [
        [0.15, 0.03],
        [0.17, -0.04],
        [0.215, -0.15],
        [0.235, -0.2],
      ].map(([r, y]) => new THREE.Vector2(r! * tw, y!)),
      40,
    );
    sk.scale(1, 1, 0.8);
    part(sk, look.pants, pelvis, { double: true });
  }

  // spine & top
  const spine = new THREE.Group();
  spine.position.set(0, 0.02, 0);
  pelvis.add(spine);
  const torso = new THREE.Group();
  spine.add(torso);
  const TPROF: [number, number][] = [
    [0.172, -0.09],
    [0.184, -0.05],
    [fem ? 0.176 : 0.19, 0.05],
    [0.196, 0.16],
    [0.198, 0.25],
    [0.19, 0.31],
    [0.168, 0.355],
    [0.13, 0.388],
    [0.08, 0.41],
    [0.05, 0.418],
  ];
  const ZS = 0.69;
  const jacket = look.top === 'jacket';
  const OPEN = jacket ? 0.24 : 0;
  const lathe = (prof: [number, number][], seg: number, start: number, len: number) => {
    const g = new THREE.LatheGeometry(
      prof.map(([r, y]) => new THREE.Vector2(r * tw, y)),
      seg,
      start,
      len,
    );
    g.scale(1, 1, ZS);
    return g;
  };
  part(lathe(TPROF, 56, OPEN, Math.PI * 2 - OPEN * 2), look.outfit, torso, { double: true });
  if (jacket) {
    part(
      lathe(
        TPROF.map(([r, y]) => [r * 0.965, y + 0.004]),
        16,
        -OPEN - 0.06,
        OPEN * 2 + 0.12,
      ),
      look.inner,
      torso,
      { outline: 0 },
    );
    for (const sd of [1, -1]) {
      const pts = TPROF.slice(0, 8).map(([r, y]): P3 => [
        sd * r * tw * Math.sin(OPEN),
        y,
        r * Math.cos(OPEN) * ZS + 0.003,
      ]);
      part(
        taperTube(pts, () => 0.011, 30, 8),
        look.trim === look.outfit ? look.outfit : look.trim,
        torso,
        {
          outline: 0.2,
        },
      );
    }
  } else if (!look.hood) {
    // crew neck
    const collar = ring(0.085, 0.016, 28);
    collar.scale(1, 1, 0.85);
    part(collar, look.trim, torso, { pos: [0, 0.405, 0.008], outline: 0.18 });
  }
  part(
    lathe(
      [
        [0.18, -0.094],
        [0.19, -0.075],
        [0.193, -0.05],
        [0.19, -0.035],
      ],
      56,
      OPEN,
      Math.PI * 2 - OPEN * 2,
    ),
    look.trim,
    torso,
    { double: true, outline: 0.18 },
  );
  let strings: THREE.Group | null = null;
  if (look.hood) {
    const pts: P3[] = [];
    for (let i = 0; i <= 10; i += 1) {
      const b = -2.05 + (i / 10) * 4.1;
      pts.push([0.135 * Math.sin(b), 0.392 - 0.018 * (b / 2) ** 2, -0.118 * Math.cos(b) - 0.01]);
    }
    const hoodColor = new THREE.Color(look.outfit).multiplyScalar(0.88).getHex();
    part(
      taperTube(pts, (t) => 0.03 + 0.028 * Math.sin(Math.PI * t), 32, 12),
      hoodColor,
      torso,
    );
    part(ellipsoid(0.12, 0.085, 0.05), hoodColor, torso, {
      pos: [0, 0.315, -0.125],
      rot: [0.35, 0, 0],
    });
    strings = new THREE.Group();
    strings.position.set(0, 0.372, 0.104);
    torso.add(strings);
    for (const sd of [1, -1]) {
      const x = sd * 0.036;
      part(
        taperTube(
          [
            [x, 0, 0],
            [x + sd * 0.003, -0.05, 0.022],
            [x + sd * 0.005, -0.11, 0.036],
            [x + sd * 0.006, -0.155, 0.04],
          ],
          () => 0.0062,
          20,
          7,
        ),
        '#F2ECE2',
        strings,
        { outline: 0.14, shadow: false },
      );
    }
    danglers.push(strings);
    if (!jacket) {
      // kangaroo pocket
      const pk = new THREE.Group();
      torso.add(pk);
      const pg = new THREE.CylinderGeometry(0.1, 0.12, 0.09, 24, 1, false, -0.9, 1.8);
      part(pg, look.trim, pk, { pos: [0, 0.0, 0.03], outline: 0.14, double: true });
    }
  }

  // neck & head
  const neck = new THREE.Group();
  neck.position.set(0, 0.405, 0.005);
  spine.add(neck);
  part(capsule(0.058, 0.064, 0.1), look.skin, neck, { pos: [0, 0.055, 0] });
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.06, 0);
  neck.add(headPivot);
  const head = new THREE.Group();
  head.position.set(0, 0.215, 0.015);
  headPivot.add(head);
  {
    const g = new THREE.SphereGeometry(1, 48, 32);
    const p = g.attributes.position!;
    const v = new V3();
    for (let i = 0; i < p.count; i += 1) {
      v.set(p.getX(i), p.getY(i), p.getZ(i)).normalize();
      const r = headSurface(v).p;
      p.setXYZ(i, r.x, r.y, r.z);
    }
    g.computeVertexNormals();
    part(g, look.skin, head);
  }
  // ears
  for (const sd of [1, -1]) {
    const { p, n } = hp(sd * 1.5, -0.1, 0.006);
    const ear = new THREE.Group();
    ear.position.copy(p);
    ear.quaternion.setFromUnitVectors(ZAX, n);
    head.add(ear);
    part(ellipsoid(0.044, 0.058, 0.03, 20, 14), look.skin, ear);
    part(ellipsoid(0.024, 0.034, 0.01, 16, 10), skinShade, ear, {
      pos: [0, -0.004, 0.022],
      outline: 0,
    });
    if (look.earrings) {
      const e = new THREE.Group();
      e.position.set(0, -0.06, 0.01);
      ear.add(e);
      part(new THREE.SphereGeometry(0.013, 12, 8), look.earrings, e, {
        mat: kit.toon(look.earrings),
        pos: [0, -0.012, 0],
        outline: 0.1,
        shadow: false,
      });
      danglers.push(e);
    }
  }
  // eyes with lids and a movable gaze
  const lids: THREE.Group[] = [];
  const gaze: THREE.Group[] = [];
  const ER = { x: 0.058, y: 0.053, z: 0.028 };
  for (const sd of [1, -1]) {
    const { p, n } = hp(sd * 0.36, -0.07, -0.006);
    const eye = new THREE.Group();
    eye.position.copy(p);
    eye.quaternion.setFromUnitVectors(ZAX, n);
    head.add(eye);
    part(ellipsoid(ER.x, ER.y, ER.z, 28, 18), 0, eye, {
      mat: flat(0xfbfafd),
      outline: 0.18,
      shadow: false,
    });
    const fl = new V3(0, -0.12, 1).normalize().applyQuaternion(eye.quaternion.clone().invert());
    const s = 1 / Math.sqrt((fl.x / ER.x) ** 2 + (fl.y / ER.y) ** 2 + (fl.z / ER.z) ** 2);
    const ip = fl.clone().multiplyScalar(s);
    const q = new THREE.Quaternion().setFromUnitVectors(ZAX, fl);
    const g = new THREE.Group();
    eye.add(g);
    gaze.push(g);
    const iris = part(ellipsoid(0.034, 0.037, 0.012, 22, 14), 0, g, {
      mat: flat(look.eyes),
      outline: 0.1,
      shadow: false,
    });
    iris.position.copy(ip).addScaledVector(fl, -0.006);
    iris.quaternion.copy(q);
    const pupil = part(ellipsoid(0.018, 0.02, 0.008, 18, 12), 0, g, {
      mat: flat(0x1a0f09),
      outline: 0,
      shadow: false,
    });
    pupil.position.copy(ip).addScaledVector(fl, -0.0005);
    pupil.quaternion.copy(q);
    const hl = part(new THREE.SphereGeometry(0.0085, 12, 8), 0, g, {
      mat: flat(0xffffff),
      outline: 0,
      shadow: false,
    });
    hl.position.copy(ip).add(new V3(0.011, 0.012, 0.004));
    const lid = new THREE.Group();
    eye.add(lid);
    const LR = { x: ER.x * 1.07, y: ER.y * 1.07, z: ER.z * 1.18 };
    const TH = 1.12;
    part(
      surf(
        (u, v, o) => {
          const ph = -Math.PI + u * 2 * Math.PI;
          const th = v * TH;
          o.set(
            LR.x * Math.sin(th) * Math.sin(ph),
            LR.y * Math.cos(th),
            LR.z * Math.sin(th) * Math.cos(ph),
          );
        },
        32,
        10,
        true,
      ),
      look.skin,
      lid,
      { double: true, outline: 0, shadow: false },
    );
    const lash: P3[] = [];
    for (let i = 0; i <= 12; i += 1) {
      const ph = -1.35 + (i / 12) * 2.7;
      lash.push([
        LR.x * 1.02 * Math.sin(TH) * Math.sin(ph),
        LR.y * Math.cos(TH),
        LR.z * 1.05 * Math.sin(TH) * Math.cos(ph),
      ]);
    }
    part(
      taperTube(lash, (t) => (fem ? 0.0042 : 0.0032) + 0.0022 * Math.sin(Math.PI * t), 24, 6),
      0,
      lid,
      {
        mat: flat(INK),
        outline: 0,
        shadow: false,
      },
    );
    if (fem) {
      const oc = toV(sd > 0 ? lash[12]! : lash[0]!);
      part(
        taperTube(
          [
            oc,
            [oc.x + sd * 0.014, oc.y + 0.006, oc.z - 0.004],
            [oc.x + sd * 0.024, oc.y + 0.016, oc.z - 0.01],
          ],
          (t) => 0.0036 * (1 - t),
          10,
          6,
        ),
        0,
        lid,
        { mat: flat(INK), outline: 0, shadow: false },
      );
    }
    lid.rotation.x = 0.14;
    lids.push(lid);
    if (look.glasses) {
      const fr = ring(0.07, 0.007, 32);
      fr.rotateX(Math.PI / 2);
      const gl = part(fr, look.glasses, head, {
        mat: kit.toon(look.glasses),
        outline: 0.1,
        shadow: false,
      });
      const gp = hp(sd * 0.36, -0.07, 0.035).p;
      gl.position.copy(gp);
      gl.quaternion.setFromUnitVectors(ZAX, n);
      if (sd > 0) {
        const a = hp(0.18, -0.03, 0.05).p;
        const b = hp(-0.18, -0.03, 0.05).p;
        part(
          taperTube([a, hp(0, -0.01, 0.05).p, b], () => 0.006, 10, 6),
          look.glasses,
          head,
          {
            mat: kit.toon(look.glasses),
            outline: 0,
            shadow: false,
          },
        );
      }
      const t0 = hp(sd * 0.62, -0.04, 0.03).p;
      const t1 = hp(sd * 1.42, 0.02, 0.012).p;
      part(
        taperTube([t0, hp(sd * 1.0, 0.0, 0.025).p, t1], () => 0.005, 10, 6),
        look.glasses,
        head,
        {
          mat: kit.toon(look.glasses),
          outline: 0,
          shadow: false,
        },
      );
    }
  }
  // brows, each in a group pivoting at its middle
  const browColor = new THREE.Color(look.hairStyle === 'hijab' ? '#3A2418' : look.hair)
    .multiplyScalar(0.7)
    .getHex();
  const brows: THREE.Group[] = [];
  for (const sd of [1, -1]) {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 8; i += 1) {
      const t = i / 8;
      const yaw = sd * (0.6 - t * 0.43);
      pts.push(hp(yaw, 0.17 + 0.05 * Math.sin(Math.PI * (0.2 + 0.8 * t)), 0.012).p);
    }
    const c = pts[4]!.clone();
    const g = new THREE.Group();
    g.position.copy(c);
    head.add(g);
    part(
      taperTube(
        pts.map((p) => p.clone().sub(c)),
        (t) =>
          (fem ? 0.003 : 0.0035) +
          (fem ? 0.0075 : 0.009) * Math.pow(Math.sin(Math.PI * (0.08 + 0.85 * t)), 0.7),
        24,
        8,
      ),
      browColor,
      g,
      { outline: 0.12, shadow: false },
    );
    brows.push(g);
  }
  // nose, cheeks, freckles, beard
  {
    const { p } = hp(0, -0.31, 0.02);
    const nose = new THREE.Color(look.skin).lerp(new THREE.Color('#E8826E'), 0.35).getHex();
    part(new THREE.SphereGeometry(0.042, 24, 16), nose, head, {
      pos: [p.x, p.y, p.z],
      outline: 0.18,
      shadow: false,
    });
    for (const sd of [1, -1]) {
      const c = hp(sd * 0.62, -0.32, 0.0);
      const bl = new THREE.Mesh(
        ellipsoid(0.052, 0.03, 0.008, 20, 10),
        new THREE.MeshBasicMaterial({
          color: 0xf2867a,
          transparent: true,
          opacity: 0.35,
          depthWrite: false,
        }),
      );
      kit.disposables.push(bl.material, bl.geometry);
      bl.position.copy(c.p);
      bl.quaternion.setFromUnitVectors(ZAX, c.n);
      head.add(bl);
      if (look.freckles)
        for (const [dy, dp] of [
          [-0.05, -0.27],
          [0.02, -0.3],
          [-0.12, -0.31],
        ] as const) {
          const f = hp(sd * (0.55 + dy), dp, 0.003).p;
          part(new THREE.SphereGeometry(0.006, 8, 6), 0, head, {
            mat: flat(new THREE.Color(look.skin).multiplyScalar(0.7).getHex()),
            pos: [f.x, f.y, f.z],
            outline: 0,
            shadow: false,
          });
        }
    }
    if (look.beard) {
      part(
        surf(
          (u, v, o) => {
            const yaw = -1.45 + u * 2.9;
            const pitch = lerp(-0.25, -1.15, v);
            const r = hp(yaw, pitch, 0.012 + 0.012 * Math.sin(Math.PI * v));
            // keep the mouth area clear
            const keep = Math.abs(yaw) < 0.42 && pitch > -0.66 ? 1 : 0;
            o.copy(keep ? hp(yaw, pitch, -0.01).p : r.p);
          },
          40,
          10,
        ),
        look.hair,
        head,
        { double: true, outline: 0.12, shadow: false },
      );
    }
  }
  // mouth: a line rebuilt for the expression, plus an opening for speech
  const mouthMat = flat(0x6e2c1e);
  const mouthLine = new THREE.Mesh(new THREE.BufferGeometry(), mouthMat);
  head.add(mouthLine);
  let mouthKey = '';
  const shapeMouth = (smile: number, wide: number) => {
    const key = `${smile.toFixed(2)}|${wide.toFixed(2)}`;
    if (key === mouthKey) return;
    mouthKey = key;
    const half = 0.27 * (1 + 0.25 * wide);
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 12; i += 1) {
      const t = i / 12;
      const yaw = -half + 2 * half * t;
      pts.push(hp(yaw, -0.55 + 0.1 * smile * (yaw / half) ** 2, 0.001).p);
    }
    const g = taperTube(pts, (t) => 0.0045 + 0.0095 * Math.pow(Math.sin(Math.PI * t), 1.3), 30, 8);
    mouthLine.geometry.dispose();
    mouthLine.geometry = g;
  };
  shapeMouth(0.6, 0);
  kit.disposables.push({ dispose: () => mouthLine.geometry.dispose() });
  const cavity = new THREE.Group();
  {
    const m = hp(0, -0.57, -0.002);
    cavity.position.copy(m.p);
    cavity.quaternion.setFromUnitVectors(ZAX, m.n);
    head.add(cavity);
    part(ellipsoid(0.06, 0.05, 0.012, 24, 12), 0, cavity, {
      mat: flat(0x4a1a12),
      outline: 0.12,
      shadow: false,
    });
    part(ellipsoid(0.04, 0.012, 0.008, 16, 8), 0, cavity, {
      mat: flat(0xffffff),
      pos: [0, 0.034, 0.006],
      outline: 0,
      shadow: false,
    });
    part(ellipsoid(0.034, 0.02, 0.008, 16, 8), 0, cavity, {
      mat: flat(0xe0706a),
      pos: [0, -0.028, 0.006],
      outline: 0,
      shadow: false,
    });
    cavity.scale.set(1, 0.001, 1);
  }

  buildHair(look, head, part, danglers);

  // arms and hands
  const arms: ArmRig[] = [];
  const shoulderY = 0.312;
  for (const sd of [1, -1]) {
    const sh = new THREE.Group();
    sh.position.set(sd * 0.205 * tw, shoulderY, -0.006);
    sh.rotation.order = 'ZXY';
    spine.add(sh);
    const sleeve = look.sleeves ?? look.outfit;
    part(new THREE.SphereGeometry(0.07, 22, 16), sleeve, sh);
    part(capsule(0.062, 0.056, 0.2), sleeve, sh);
    const el = new THREE.Group();
    el.position.set(0, -0.2, 0);
    el.rotation.order = 'XZY';
    sh.add(el);
    part(capsule(0.056, 0.053, 0.155), sleeve, el);
    part(capsule(0.061, 0.061, 0.035, 22, 5), look.trim, el, { pos: [0, -0.145, 0] });
    const hand = new THREE.Group();
    hand.position.set(0, -0.19, 0);
    hand.rotation.order = 'YXZ';
    el.add(hand);
    part(ellipsoid(0.04, 0.05, 0.03, 20, 14), look.skin, hand, { pos: [0, -0.026, 0.002] });
    const fingers: THREE.Group[] = [];
    const zs = [0.02, 0.0, -0.019];
    for (let i = 0; i < 3; i += 1) {
      const f = new THREE.Group();
      f.position.set(0, -0.062, zs[i]!);
      hand.add(f);
      part(capsule(0.0115, 0.0105, i === 1 ? 0.05 : 0.044, 10, 4), look.skin, f, { outline: 0.14 });
      fingers.push(f);
    }
    {
      // pinky, follows the ring finger's curl
      const pinky = new THREE.Group();
      pinky.position.set(0, 0, -0.016);
      fingers[2]!.add(pinky);
      part(capsule(0.0095, 0.009, 0.034, 10, 4), look.skin, pinky, { outline: 0.14 });
    }
    const thumb = new THREE.Group();
    thumb.position.set(-sd * 0.02, -0.02, 0.022);
    thumb.rotation.order = 'XZY';
    hand.add(thumb);
    part(capsule(0.013, 0.0115, 0.04, 10, 4), look.skin, thumb, { outline: 0.14 });
    arms.push({ sd, sh, el, hand, fingers, thumb });
  }

  // legs (posed in world space by IK)
  const legs: LegRig[] = [1, -1].map((sd) => {
    const bare = look.bottom !== 'trousers';
    const legSkin = look.bottom === 'skirt' ? look.socks : look.skin;
    const thigh = new THREE.Group();
    legWorld.add(thigh);
    if (look.bottom === 'shorts') {
      part(capsule(0.08, 0.074, 0.13), look.pants, thigh);
      part(capsule(0.06, 0.056, GAIT.thigh - 0.02), look.skin, thigh, { outline: 0.2 });
    } else part(capsule(0.076, 0.066, GAIT.thigh), bare ? legSkin : look.pants, thigh);
    const shin = new THREE.Group();
    legWorld.add(shin);
    if (bare) {
      part(new THREE.SphereGeometry(0.056, 18, 12), legSkin, shin);
      part(capsule(0.055, 0.045, 0.2), legSkin, shin);
      part(capsule(0.047, 0.045, 0.07), look.socks, shin, { pos: [0, -0.18, 0] });
    } else {
      part(new THREE.SphereGeometry(0.066, 20, 14), look.pants, shin);
      part(capsule(0.065, 0.064, 0.125), look.pants, shin);
      part(ring(0.064, 0.017), new THREE.Color(look.pants).multiplyScalar(1.12).getHex(), shin, {
        pos: [0, -0.132, 0],
        outline: 0.2,
      });
      part(capsule(0.045, 0.044, 0.118), look.socks, shin, { pos: [0, -0.132, 0] });
    }
    const foot = new THREE.Group();
    legWorld.add(foot);
    foot.rotation.order = 'YXZ';
    part(puck(0.064, 0.132, 0.028), '#F6F1EA', foot, { pos: [0, 0.003, 0.012] });
    part(puck(0.066, 0.134, 0.009), '#CDBFAE', foot, { pos: [0, 0, 0.012], outline: 0.14 });
    part(ellipsoid(0.057, 0.056, 0.118), look.shoes, foot, { pos: [0, 0.042, 0.014] });
    part(ellipsoid(0.059, 0.042, 0.064), '#FCF9F4', foot, { pos: [0, 0.033, 0.074] });
    const col = new THREE.LatheGeometry(
      [
        [0.054, 0.03],
        [0.057, 0.08],
        [0.055, 0.13],
        [0.051, 0.15],
      ].map(([r, y]) => new THREE.Vector2(r!, y!)),
      24,
    );
    part(col, look.shoes, foot, { pos: [0, 0, -0.035], double: true });
    part(ring(0.05, 0.009, 20), 0x3a2a22, foot, { pos: [0, 0.15, -0.035], outline: 0.12 });
    for (let i = 0; i < 3; i += 1) {
      const y = 0.072 + i * 0.024;
      const z = 0.044 - i * 0.012;
      part(
        taperTube(
          [
            [-0.028, y, z],
            [0, y + 0.005, z + 0.008],
            [0.028, y, z],
          ],
          () => 0.0055,
          10,
          6,
        ),
        '#F6EEE3',
        foot,
        { outline: 0.1, shadow: false },
      );
    }
    return { sd, thigh, shin, foot };
  });

  return {
    root,
    pelvis,
    spine,
    torso,
    neck,
    headPivot,
    head,
    hips,
    arms,
    legs,
    legWorld,
    face: { lids, gaze, brows, mouthLine, cavity, shapeMouth },
    danglers,
    shoulderY,
    dispose() {
      for (const g of geos) g.dispose();
      for (const d of kit.disposables) d.dispose();
    },
  };
}

/* ---------------- hair ---------------- */

type PartFn = (
  geo: THREE.BufferGeometry,
  color: string | number,
  parent: THREE.Object3D,
  o?: PartOpts,
) => THREE.Mesh;

/**
 * A hair cap over the skull. `line(ph)` gives how far down (polar angle from the top) the
 * hair reaches at each azimuth; `puff` lifts it off the scalp; the edge tucks onto the skin.
 */
function cap(line: (ph: number) => number, puff: (ph: number, th: number) => number, us = 120) {
  return surf(
    (u, v, o) => {
      const ph = -Math.PI + u * 2 * Math.PI;
      const th = v * line(ph);
      const r = headSurface(polar(ph, th));
      const lift = puff(ph, th) * (1 - sstep((v - 0.78) / 0.22)) + 0.005;
      o.copy(r.p).addScaledVector(r.n, lift);
    },
    us,
    24,
    true,
  );
}
/** A soft rising curve between front (ph=0) and back (ph=PI). */
const around = (ph: number, front: number, back: number) =>
  lerp(front, back, (1 - Math.cos(ph)) / 2);
/** Front-ness: 1 within `w` of the front, fading over `f`. */
const frontness = (ph: number, w: number, f = 0.35) => 1 - sstep((Math.abs(ph) - w) / f);

/** Hair hanging below the cap round the sides and back (bob, long hair, hijab drape). */
function drape(from: number, bottom: (ph: number) => number, flare: number, top = 0.06) {
  return surf(
    (u, v, o) => {
      const ph = from + u * (2 * Math.PI - 2 * from);
      const y = lerp(top, bottom(ph), v);
      const s = 1.08 + flare * v * v;
      const r = headSurface(new V3(Math.sin(ph), Math.max(top, 0.02), Math.cos(ph)));
      o.set(r.p.x * s, y, r.p.z * s - 0.012);
    },
    64,
    14,
  );
}

function buildHair(look: ToonLook, head: THREE.Group, part: PartFn, danglers: THREE.Group[]): void {
  const H = look.hair;
  const accent = look.accent ?? H;
  const hi = new THREE.Color(H).lerp(new THREE.Color('#FFFFFF'), 0.25).getHex();
  const style = look.hairStyle;
  const shortLine = (ph: number) => around(ph, 1.05, 2.25);
  const shine = () => {
    part(
      taperTube(
        [hp(-0.3, 0.92, 0.03).p, hp(0.1, 0.86, 0.03).p, hp(0.5, 0.74, 0.028).p],
        (t) => 0.008 * Math.sin(Math.PI * (0.1 + 0.8 * t)),
        18,
        6,
      ),
      hi,
      head,
      { outline: 0, shadow: false },
    );
  };

  switch (style) {
    case 'bald':
      return;
    case 'buzz':
      part(
        cap(
          (ph) => around(ph, 1.1, 2.3),
          () => 0.004,
        ),
        H,
        head,
        { double: true, outline: 0.14 },
      );
      return;
    case 'short':
      part(
        cap(shortLine, () => 0.03),
        H,
        head,
        { double: true },
      );
      shine();
      return;
    case 'sidePart': {
      part(
        cap(
          (ph) => around(ph, 1.0, 2.25),
          (ph, th) => 0.035 + 0.02 * Math.cos(th) * (ph > 0 ? 1 : 0.4),
        ),
        H,
        head,
        {
          double: true,
        },
      );
      // swept fringe rising off the parting
      part(
        taperTube(
          [
            hp(0.45, 0.62, 0.03).p,
            hp(0.05, 0.72, 0.06).p,
            hp(-0.4, 0.78, 0.06).p,
            hp(-0.8, 0.66, 0.035).p,
          ],
          (t) => 0.05 * Math.pow(Math.sin(Math.PI * (0.15 + 0.85 * t)), 0.8),
          26,
          10,
        ),
        H,
        head,
      );
      shine();
      return;
    }
    case 'spikes': {
      const BANGS: [number, number, number, number][] = [
        [-1.05, 0.42, 0.5, 0.1],
        [-0.5, 0.26, 0.38, 0.08],
        [0.0, 0.2, 0.34, 0.08],
        [0.45, 0.28, 0.36, 0.08],
        [0.9, 0.2, 0.3, 0.08],
      ];
      const line = (ph: number) => {
        let b = 0;
        for (const [c, amp, wl, wr] of BANGS) {
          const x = ph - c;
          if (x > -wl && x <= 0) b = Math.max(b, amp * Math.pow((x + wl) / wl, 1.4));
          else if (x > 0 && x < wr) b = Math.max(b, amp * (1 - x / wr));
        }
        return lerp(1.1, 2.3, (1 - Math.cos(ph)) / 2) + b + 0.04 * Math.abs(Math.sin(ph * 7));
      };
      part(
        cap(line, () => 0.04, 140),
        H,
        head,
        { double: true },
      );
      const spikes: { p: P3[]; r: number; f: [number, number, number] }[] = [
        {
          p: [
            [-0.19, 0.1, -0.04],
            [-0.28, 0.13, -0.03],
            [-0.36, 0.155, -0.035],
            [-0.41, 0.175, -0.05],
          ],
          r: 0.06,
          f: [1, 0.55, 0.8],
        },
        {
          p: [
            [0.19, 0.11, -0.04],
            [0.29, 0.145, -0.03],
            [0.37, 0.17, -0.035],
            [0.42, 0.195, -0.05],
          ],
          r: 0.06,
          f: [1, 0.55, 0.8],
        },
        {
          p: [
            [0.02, 0.24, 0.0],
            [0.06, 0.3, 0.0],
            [0.11, 0.335, -0.005],
            [0.17, 0.34, -0.01],
          ],
          r: 0.05,
          f: [1, 1, 0.6],
        },
        {
          p: [
            [0.0, 0.16, -0.19],
            [0.0, 0.11, -0.27],
            [0.01, 0.05, -0.31],
          ],
          r: 0.05,
          f: [1, 1, 1],
        },
        {
          p: [
            [0.12, 0.13, -0.16],
            [0.19, 0.08, -0.23],
            [0.22, 0.02, -0.26],
          ],
          r: 0.045,
          f: [1, 1, 1],
        },
        {
          p: [
            [-0.12, 0.13, -0.16],
            [-0.19, 0.08, -0.23],
            [-0.22, 0.02, -0.26],
          ],
          r: 0.045,
          f: [1, 1, 1],
        },
      ];
      for (const s of spikes) {
        const g = taperTube(s.p, (t) => s.r * Math.pow(1 - t, 0.85), 22, 10);
        const b = toV(s.p[0]!);
        g.translate(-b.x, -b.y, -b.z);
        g.scale(...s.f);
        g.translate(b.x, b.y, b.z);
        part(g, H, head);
      }
      shine();
      return;
    }
    case 'bob':
    case 'long': {
      const long = style === 'long';
      const fringe = long ? 0.95 : 1.18;
      part(
        cap(
          (ph) => lerp(1.72, fringe, frontness(ph, 0.75)),
          (ph, th) => 0.04 + 0.012 * Math.cos(th),
        ),
        H,
        head,
        { double: true },
      );
      part(
        drape(
          0.95,
          (ph) => (long ? around(ph, -0.36, -0.66) : around(ph, -0.2, -0.16)),
          long ? 0.1 : 0.14,
        ),
        H,
        head,
        { double: true },
      );
      if (long) {
        // locks falling in front of the shoulders
        for (const sd of [1, -1]) {
          part(
            taperTube(
              [
                [sd * 0.24, 0.02, 0.0],
                [sd * 0.27, -0.16, 0.04],
                [sd * 0.25, -0.34, 0.08],
                [sd * 0.22, -0.44, 0.1],
              ],
              (t) => 0.055 * (1 - 0.55 * t),
              20,
              10,
            ),
            H,
            head,
          );
        }
      }
      shine();
      return;
    }
    case 'ponytail':
    case 'bun':
    case 'buns': {
      part(
        cap(
          (ph) => around(ph, 1.0, 2.3),
          () => 0.03,
        ),
        H,
        head,
        { double: true },
      );
      if (style === 'ponytail') {
        const g = new THREE.Group();
        g.position.set(0, 0.17, -0.25);
        head.add(g);
        part(ring(0.04, 0.012, 16), look.accent ?? '#4FB7A8', g, {
          rot: [1.2, 0, 0],
          outline: 0.12,
        });
        part(
          taperTube(
            [
              [0, 0, -0.01],
              [0, 0.04, -0.09],
              [0, -0.08, -0.16],
              [0, -0.26, -0.14],
              [0, -0.38, -0.1],
            ],
            (t) => 0.06 * Math.sin(Math.PI * (0.12 + 0.88 * t)) + 0.012,
            30,
            12,
          ),
          H,
          g,
        );
        danglers.push(g);
      } else if (style === 'bun') {
        part(new THREE.SphereGeometry(0.1, 22, 16), H, head, { pos: [0, 0.27, -0.12] });
      } else {
        for (const sd of [1, -1]) {
          part(new THREE.SphereGeometry(0.085, 22, 16), H, head, { pos: [sd * 0.17, 0.23, -0.03] });
          part(ring(0.05, 0.014, 18), hi, head, { pos: [sd * 0.17, 0.3, -0.03], outline: 0 });
        }
      }
      shine();
      return;
    }
    case 'braids': {
      part(
        cap(
          (ph) => around(ph, 1.0, 2.25),
          () => 0.025,
        ),
        H,
        head,
        { double: true },
      );
      part(
        taperTube([hp(0, 0.35, 0.03).p, hp(0, 0.9, 0.03).p], () => 0.004, 8, 6),
        new THREE.Color(H).multiplyScalar(0.6).getHex(),
        head,
        {
          outline: 0,
          shadow: false,
        },
      );
      for (const sd of [1, -1]) {
        const g = new THREE.Group();
        g.position.set(sd * 0.21, -0.02, -0.06);
        head.add(g);
        for (let i = 0; i < 8; i += 1) {
          const r = 0.042 - i * 0.0025;
          part(ellipsoid(r, r * 1.25, r), H, g, {
            pos: [sd * 0.02, -0.05 - i * 0.055, 0.02 + i * 0.012],
            outline: 0.16,
          });
        }
        part(new THREE.SphereGeometry(0.02, 12, 8), '#E0B43A', g, {
          pos: [sd * 0.02, -0.5, 0.12],
          outline: 0.12,
        });
        danglers.push(g);
      }
      return;
    }
    case 'afro':
    case 'curly': {
      const big = style === 'afro';
      const g = cap(
        (ph) => (big ? lerp(2.05, 1.0, frontness(ph, 0.95)) : around(ph, 1.0, 2.2)),
        (ph, th) => {
          const bump = 0.016 * Math.sin(ph * 9) * Math.sin(th * 11);
          return big
            ? 0.1 + 0.05 * Math.cos(th) + bump
            : 0.045 + 0.04 * Math.max(Math.cos(th), 0) + bump;
        },
        120,
      );
      part(g, H, head, { double: true });
      return;
    }
    case 'mohawk': {
      part(
        cap(
          (ph) => around(ph, 1.1, 2.3),
          () => 0.004,
        ),
        H,
        head,
        { double: true, outline: 0.14 },
      );
      for (let i = 0; i < 6; i += 1) {
        // along the middle of the scalp, from above the forehead to the back
        const a = 0.75 - i * 0.42;
        const base = headSurface(new V3(0, Math.cos(a), Math.sin(a)));
        const tip = base.p
          .clone()
          .addScaledVector(base.n, 0.15 - Math.abs(i - 2) * 0.012)
          .add(new V3(0, 0, -0.04));
        part(
          taperTube(
            [base.p, base.p.clone().lerp(tip, 0.5), tip],
            (t) => 0.04 * (1 - t) + 0.003,
            12,
            8,
          ),
          accent,
          head,
        );
      }
      return;
    }
    case 'hijab': {
      const face = (ph: number) => frontness(ph, 0.62, 0.25);
      part(
        surf(
          (u, v, o) => {
            const ph = -Math.PI + u * 2 * Math.PI;
            // the face opening: from the brow line down to the chin at the front
            const thMax = lerp(Math.PI * 0.92, 0.86, face(ph));
            const th = v * thMax;
            const d = polar(ph, th);
            const s =
              1 / Math.sqrt((d.x / HEAD.rx) ** 2 + (d.y / HEAD.ry) ** 2 + (d.z / HEAD.rz) ** 2);
            o.copy(d).multiplyScalar(s * 1.13);
            o.y += 0.012;
          },
          96,
          24,
          true,
        ),
        accent,
        head,
        { double: true },
      );
      // drape over the neck and shoulders
      const dr = new THREE.LatheGeometry(
        [
          [0.21, -0.12],
          [0.2, -0.24],
          [0.24, -0.38],
          [0.3, -0.48],
          [0.28, -0.52],
        ].map(([r, y]) => new THREE.Vector2(r!, y!)),
        48,
      );
      dr.scale(1, 1, 0.82);
      part(dr, accent, head, { double: true, pos: [0, 0, -0.01] });
      return;
    }
    case 'cap':
    case 'beanie': {
      part(
        cap(
          (ph) => around(ph, 1.25, 2.2),
          () => 0.02,
        ),
        H,
        head,
        { double: true },
      );
      const beanie = style === 'beanie';
      const dome = cap(
        (ph) => (beanie ? around(ph, 0.98, 1.35) : around(ph, 0.92, 1.25)),
        (ph, th) => (beanie ? 0.06 : 0.045) + 0.0 * th,
        64,
      );
      part(dome, accent, head, { double: true });
      if (beanie) {
        const band = ring(0.27, 0.035, 40);
        band.scale(1.0, 1, 0.94);
        part(band, accent, head, { pos: [0, 0.14, -0.04], rot: [-0.2, 0, 0] });
        part(new THREE.SphereGeometry(0.05, 18, 12), accent, head, { pos: [0, 0.36, -0.04] });
      } else {
        // brim turned to the back
        const brim = puck(0.13, 0.11, 0.014);
        part(brim, accent, head, { pos: [0, 0.18, -0.29], rot: [0.35, 0, 0] });
        part(new THREE.SphereGeometry(0.02, 12, 8), accent, head, { pos: [0, 0.335, -0.03] });
      }
      return;
    }
  }
}
