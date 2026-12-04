/**
 * Builds the 3D cartoon presenter from primitives: cel-shaded parts with inked outlines,
 * a joint hierarchy (pelvis > spine > neck > head, shoulders > elbows > hands with
 * separate fingers) and legs posed in world space by IK. The look (hair, clothes,
 * colours) comes from a `ToonLook`. Group names and dimensions match `gait.logic.ts`.
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import {
  CLOSED_MOUTH,
  jawDrop,
  LIDS,
  lipHeights,
  MOUTH_PITCH,
  mouthRows,
  type MouthState,
} from './face.logic';
import { chestAt, FIGURE_BODY, profileAt } from './figure.logic';
import { BRASS, finishFor, type Finish } from './finish.logic';
import { GAIT, lerp, sstep } from './gait.logic';
import { SHORT_SLEEVES, type ToonLook } from './looks';

const V3 = THREE.Vector3;
const INK = 0x2e1e16;
const ZAX = new V3(0, 0, 1);
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

export interface ArmRig {
  sd: number;
  sh: THREE.Group;
  el: THREE.Group;
  hand: THREE.Group;
  /** Index, middle, ring (pinky follows ring). */
  fingers: THREE.Group[];
  /** Middle joints of index, middle, ring and pinky: curl spreads across both joints. */
  tips: THREE.Group[];
  thumb: THREE.Group;
  thumbTip: THREE.Group;
}
export interface LegRig {
  sd: number;
  thigh: THREE.Group;
  shin: THREE.Group;
  foot: THREE.Group;
}
export interface FaceRig {
  lids: THREE.Group[];
  /** Lower lids; rotate negative x to lift them (smiling cheeks). */
  lowLids: THREE.Group[];
  gaze: THREE.Group[];
  brows: THREE.Group[];
  /** Rebuilds the mouth (lips, opening, teeth, tongue) and drops the chin to match. */
  shapeMouth(s: MouthState): void;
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
  /** The spine's rest position on the pelvis. */
  spineRest: THREE.Vector3;
  /**
   * Height on the spine the upper body leans and turns about: down at the hips, so the top's
   * hem stays over the skirt or trousers instead of swinging into them.
   */
  spinePivot: number;
  dispose(): void;
}

/* ---------------- materials ---------------- */

/**
 * Polished animated-film finish (spec v1.21): physically shaded materials lit by a studio
 * environment, with no ink outlines (set above 0 to bring back the thin silhouette lines of
 * spec v1.12). Each surface has a finish: matte woven cloth with a soft sheen, ribbed knit,
 * silk ties, glossy hair, polished leather, metal fittings, and skin with a warm glow.
 */
const OUTLINE_K = 0;
/** Eyes a little larger than life, as animated-film faces have them (spec v1.21). */
const EYE_FILM = 1.12;

/**
 * Fabric relief drawn in the shader from the surface position (the generated geometry has no
 * UVs): `weave` is a fine twill with a heathered mottle (suiting, trousers, blazers), `knit` a
 * vertical rib. The relief fades out where a thread would be smaller than a pixel, so it never
 * shimmers; the mottle stays as a soft tone change.
 */
const FABRIC_GLSL = {
  weave: { period: 0.0055, amp: 0.00035, mottle: 0.03, rib: 0 },
  knit: { period: 0.007, amp: 0.0007, mottle: 0.04, rib: 1 },
} as const;

function fabricPatch(m: THREE.MeshPhysicalMaterial, kind: keyof typeof FABRIC_GLSL): void {
  const k = FABRIC_GLSL[kind];
  const f = ((Math.PI * 2) / k.period).toFixed(2);
  m.customProgramCacheKey = () => `fabric-${kind}`;
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vFabP;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFabP = position;');
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vFabP;
float fabHash(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float fabNoise(vec3 p){
  vec3 i = floor(p); vec3 u = fract(p); u = u * u * (3.0 - 2.0 * u);
  return mix(mix(mix(fabHash(i), fabHash(i + vec3(1,0,0)), u.x),
                 mix(fabHash(i + vec3(0,1,0)), fabHash(i + vec3(1,1,0)), u.x), u.y),
             mix(mix(fabHash(i + vec3(0,0,1)), fabHash(i + vec3(1,0,1)), u.x),
                 mix(fabHash(i + vec3(0,1,1)), fabHash(i + vec3(1,1,1)), u.x), u.y), u.z);
}
float fabHeight(vec3 p){
  ${
    k.rib
      ? `return 0.5 + 0.5 * cos((p.x + 0.35 * p.z) * ${f});`
      : `float a = sin((p.x + p.y + 0.6 * p.z) * ${f});
  float b = sin((p.x - p.y - 0.6 * p.z) * ${f} * 0.5);
  return 0.5 + 0.35 * a + 0.15 * b;`
  }
}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
diffuseColor.rgb *= 1.0 - ${k.mottle.toFixed(3)} + ${(2 * k.mottle).toFixed(3)} * fabNoise(vFabP * 90.0) * 0.6
  + ${(k.mottle * 0.8).toFixed(3)} * fabNoise(vFabP * 380.0);`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
{
  float px = length(fwidth(vFabP)) * ${f};
  float fade = 1.0 - smoothstep(0.5, 1.6, px);
  float h = fabHeight(vFabP) * ${k.amp.toFixed(5)} * fade;
  vec3 sx = dFdx(-vViewPosition);
  vec3 sy = dFdy(-vViewPosition);
  vec3 r1 = cross(sy, normal);
  vec3 r2 = cross(normal, sx);
  float det = dot(sx, r1);
  vec3 grad = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
  normal = normalize(abs(det) * normal - grad);
}`,
      );
  };
}

function makeKit() {
  const disposables: { dispose(): void }[] = [];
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
  /** A surface of the given colour and finish (see `Finish`). */
  const toon = (hex: string | number, double = false, finish: Finish = 'cloth') =>
    keep(`t${hex}${double ? 'd' : ''}${finish}`, () => {
      const c = new THREE.Color(hex);
      const lift = c.clone().lerp(new THREE.Color(0xffffff), 0.35);
      const m = new THREE.MeshPhysicalMaterial({
        color: hex,
        side: double ? THREE.DoubleSide : THREE.FrontSide,
        roughness: 0.82,
        metalness: 0,
        specularIntensity: 0.35,
      });
      switch (finish) {
        case 'cloth':
        case 'weave':
        case 'knit':
          // matte cloth: a soft velvety sheen where the fabric turns away from the eye
          m.roughness = finish === 'knit' ? 0.92 : finish === 'weave' ? 0.86 : 0.8;
          m.sheen = finish === 'cloth' ? 0.55 : 0.3;
          m.sheenRoughness = 0.6;
          m.sheenColor = lift;
          // cloth barely mirrors anything: keeps the studio floor from glinting under the seat
          m.specularIntensity = 0.12;
          if (finish !== 'cloth') fabricPatch(m, finish);
          break;
        case 'silk':
          m.roughness = 0.42;
          m.specularIntensity = 0.6;
          m.sheen = 1;
          m.sheenRoughness = 0.3;
          m.sheenColor = lift;
          break;
        case 'hair':
          // sculpted film hair: a broad soft highlight over the locks and a glossy top coat
          m.roughness = 0.5;
          m.specularIntensity = 0.6;
          m.sheen = 0.5;
          m.sheenRoughness = 0.4;
          m.sheenColor = new THREE.Color(srgbShade(cssHex(c.getHex()), 1.5, 0.12));
          m.clearcoat = 0.2;
          m.clearcoatRoughness = 0.38;
          break;
        case 'leather':
          m.roughness = 0.38;
          m.specularIntensity = 0.6;
          m.clearcoat = 1;
          m.clearcoatRoughness = 0.14;
          break;
        case 'metal':
          m.metalness = 1;
          m.roughness = 0.26;
          break;
        case 'gloss':
          m.roughness = 0.3;
          m.specularIntensity = 0.7;
          m.clearcoat = 0.6;
          m.clearcoatRoughness = 0.2;
          break;
      }
      return m;
    });
  /**
   * Skin: soft and slightly satin, with a little warm light kept in the shadows (light scatters
   * under real skin, so its shadows are never grey) and a peach sheen at the edges. `paint`
   * multiplies in per-vertex tints (flushed cheeks, shaded sockets and jaw); only use it on
   * geometry that has colours.
   */
  const skin = (hex: string | number, double = false, paint = false) =>
    keep(`s${hex}${double ? 'd' : ''}${paint ? 'p' : ''}`, () => {
      const c = new THREE.Color(hex);
      return new THREE.MeshPhysicalMaterial({
        color: hex,
        side: double ? THREE.DoubleSide : THREE.FrontSide,
        vertexColors: paint,
        roughness: 0.56,
        specularIntensity: 0.32,
        sheen: 0.45,
        sheenRoughness: 0.5,
        sheenColor: new THREE.Color(1, 0.78, 0.68),
        emissive: new THREE.Color(c.r, c.g * 0.42, c.b * 0.3),
        emissiveIntensity: 0.2,
      });
    });
  const basic = (hex: string | number) =>
    keep(`b${hex}`, () => new THREE.MeshBasicMaterial({ color: hex }));
  /** A flat colour seen through: soft shadows and tints laid over the surface. */
  const glaze = (hex: string | number, opacity: number, paint = false) =>
    keep(
      `g${hex}|${opacity}${paint ? 'p' : ''}`,
      () =>
        new THREE.MeshBasicMaterial({
          color: hex,
          transparent: true,
          opacity,
          depthWrite: false,
          vertexColors: paint,
        }),
    );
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
  return { toon, skin, basic, glaze, outline, disposables };
}

const cssHex = (n: number) => `#${n.toString(16).padStart(6, '0')}`;

/**
 * The iris as a picture: a dark limbal ring, fibres running out from the pupil, a lighter ring
 * round it and the pupil itself. Null where there is no canvas (the iris is then one colour).
 */
function irisTexture(hex: string): THREE.Texture | null {
  if (typeof document === 'undefined') return null;
  const S = 128;
  const cv = document.createElement('canvas');
  cv.width = S;
  cv.height = S;
  const ctx = cv.getContext('2d');
  if (!ctx) return null;
  const c = S / 2;
  const R = c - 2;
  const tone = (k: number, w = 0) => cssHex(srgbShade(hex, k, w));
  const g = ctx.createRadialGradient(c, c, R * 0.3, c, c, R);
  g.addColorStop(0, tone(1.4, 0.16));
  g.addColorStop(0.4, tone(1.12, 0.04));
  g.addColorStop(0.78, tone(0.82));
  g.addColorStop(0.92, tone(0.42));
  g.addColorStop(1, tone(0.26));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(c, c, R, 0, Math.PI * 2);
  ctx.fill();
  // fibres: fine light and dark lines from the pupil toward the rim
  ctx.lineWidth = 1.1;
  for (let i = 0; i < 110; i += 1) {
    const a = (i / 110) * Math.PI * 2 + 0.03 * Math.sin(i * 12.9898);
    const r1 = R * (0.7 + 0.2 * Math.abs(Math.sin(i * 78.233)));
    ctx.strokeStyle = i % 2 ? 'rgba(255,255,255,0.14)' : 'rgba(0,0,0,0.17)';
    ctx.beginPath();
    ctx.moveTo(c + Math.cos(a) * R * 0.36, c + Math.sin(a) * R * 0.36);
    ctx.lineTo(c + Math.cos(a) * r1, c + Math.sin(a) * r1);
    ctx.stroke();
  }
  const pg = ctx.createRadialGradient(c, c, R * 0.34, c, c, R * 0.42);
  pg.addColorStop(0, 'rgba(10,6,5,1)');
  pg.addColorStop(1, 'rgba(10,6,5,0)');
  ctx.fillStyle = pg;
  ctx.beginPath();
  ctx.arc(c, c, R * 0.42, 0, Math.PI * 2);
  ctx.fill();
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** A shallow dome facing +z (the iris under the cornea), mapped so a picture fills its disc. */
function dome(r: number, h: number, seg = 30, rings = 5) {
  const pos = [0, 0, h];
  const uv = [0.5, 0.5];
  const idx: number[] = [];
  for (let i = 1; i <= rings; i += 1) {
    const k = i / rings;
    for (let j = 0; j < seg; j += 1) {
      const a = (j / seg) * Math.PI * 2;
      pos.push(r * k * Math.cos(a), r * k * Math.sin(a), h * (1 - k * k));
      uv.push(0.5 + 0.5 * k * Math.cos(a), 0.5 + 0.5 * k * Math.sin(a));
    }
  }
  for (let j = 0; j < seg; j += 1) idx.push(0, 1 + j, 1 + ((j + 1) % seg));
  for (let i = 1; i < rings; i += 1)
    for (let j = 0; j < seg; j += 1) {
      const a = 1 + (i - 1) * seg + j;
      const b = 1 + (i - 1) * seg + ((j + 1) % seg);
      idx.push(a, a + seg, b + seg, a, b + seg, b);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function addSmoothNormals(g: THREE.BufferGeometry): void {
  if (g.attributes.smoothNormal) return;
  if (!g.attributes.normal) g.computeVertexNormals();
  g.setAttribute('smoothNormal', new THREE.BufferAttribute(averagedNormals(g), 3));
}

/** Recomputes normals after reshaping, averaged across seams so they leave no crease. */
function weldNormals(g: THREE.BufferGeometry): void {
  g.computeVertexNormals();
  g.setAttribute('normal', new THREE.BufferAttribute(averagedNormals(g), 3));
}

/** The geometry's normals averaged over vertices that share a position. */
function averagedNormals(g: THREE.BufferGeometry): Float32Array {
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
  return out;
}

interface PartOpts {
  mat?: THREE.Material;
  double?: boolean;
  /** Outline width; 0 for none. */
  outline?: number;
  shadow?: boolean;
  pos?: [number, number, number];
  rot?: [number, number, number];
  /** Surface finish; by default worked out from which of the look's colours the part uses. */
  finish?: Finish;
}

/* ---------------- geometry ---------------- */

type P3 = [number, number, number] | THREE.Vector3;
const toV = (p: P3) => (p instanceof THREE.Vector3 ? p : new V3(p[0], p[1], p[2]));

function ellipsoid(rx: number, ry: number, rz: number, ws = 28, hs = 18) {
  const g = new THREE.SphereGeometry(1, ws, hs);
  g.scale(rx, ry, rz);
  return g;
}
/**
 * An upper arm (or the sleeve over it) hanging from the shoulder joint at y=0 to the elbow at
 * -len. The top is a tall rounded deltoid cap: widest a little below the joint and curving
 * gently over to a low crown, so the shoulder reads round from the side and the front instead
 * of as a flattened lid with a hard rim. Below the cap the arm tapers to the elbow (`rBot`,
 * matching the forearm) with a slight biceps swell.
 */
function upperArmGeo(rTop: number, rBot: number, len: number, del = 0.12, seg = 22) {
  const r0 = rTop * (1 + del);
  // widest point below the joint, and the crown only a little above it (the shoulder line)
  const h1 = r0 * 0.9;
  const H = h1 + r0 * 0.42;
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= 10; i += 1) {
    const a = (i / 10) * (Math.PI / 2);
    pts.push(new THREE.Vector2(r0 * Math.sin(a) + 1e-4, -h1 + H * Math.cos(a)));
  }
  for (let i = 1; i <= 18; i += 1) {
    const t = i / 18;
    const bic = 0.035 * rTop * Math.exp(-(((t - 0.55) / 0.18) ** 2));
    pts.push(new THREE.Vector2(rBot + (r0 - rBot) * (1 - t) ** 1.4 + bic, lerp(-h1, -len, t)));
  }
  for (let i = 1; i <= 8; i += 1) {
    const a = (i / 8) * (Math.PI / 2);
    pts.push(new THREE.Vector2(rBot * Math.cos(a) + 1e-4, -len - rBot * Math.sin(a)));
  }
  // the lathe winds bottom to top (as `capsule` does) so the faces point outward
  const g = new THREE.LatheGeometry(pts.reverse(), seg);
  weldNormals(g);
  return g;
}
/** Top centre at y=0, extends down to -len. `cap` flattens the rounded top (1 = a hemisphere). */
function capsule(r1: number, r2: number, len: number, seg = 20, n = 8, cap = 1) {
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= n; i += 1) {
    const a = ((i / n) * Math.PI) / 2;
    pts.push(new THREE.Vector2(r2 * Math.sin(a) + 1e-4, -len - r2 * Math.cos(a)));
  }
  for (let i = n; i >= 0; i -= 1) {
    const a = ((i / n) * Math.PI) / 2;
    pts.push(new THREE.Vector2(r1 * Math.sin(a) + 1e-4, r1 * Math.cos(a) * cap));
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
/**
 * A hair lock (clump): a tube flattened against the surface it lies on, so a head of hair reads
 * as overlapping locks instead of one shell. `ups` are the surface normals along the path; the
 * lock is `w(t)` wide across the surface and `th(t)` thick off it, and both ends close to a point.
 */
function lockGeo(
  pts: THREE.Vector3[],
  ups: THREE.Vector3[],
  w: (t: number) => number,
  th: (t: number) => number,
  tubular = 16,
  radial = 8,
) {
  const curve = new THREE.CatmullRomCurve3(pts);
  const upCurve = new THREE.CatmullRomCurve3(ups);
  const pos: number[] = [];
  const idx: number[] = [];
  const T = new V3();
  const S = new V3();
  const U = new V3();
  for (let i = 0; i <= tubular; i += 1) {
    const t = i / tubular;
    const P = curve.getPoint(t);
    curve.getTangent(t, T);
    upCurve.getPoint(t, U);
    S.crossVectors(T, U).normalize();
    U.crossVectors(S, T).normalize();
    const a = Math.max(w(t), 0.0004);
    const b = Math.max(th(t), 0.0003);
    for (let j = 0; j < radial; j += 1) {
      const ang = (j / radial) * Math.PI * 2;
      const c = Math.cos(ang);
      const s = Math.sin(ang);
      // flat underside, rounded top: the lock sits on the surface instead of sinking into it
      const lift = s > 0 ? s * b : s * b * 0.35;
      pos.push(
        P.x + S.x * c * a + U.x * lift,
        P.y + S.y * c * a + U.y * lift,
        P.z + S.z * c * a + U.z * lift,
      );
    }
  }
  for (let i = 0; i < tubular; i += 1)
    for (let j = 0; j < radial; j += 1) {
      const a = i * radial + j;
      const b = i * radial + ((j + 1) % radial);
      const c = (i + 1) * radial + j;
      const d = (i + 1) * radial + ((j + 1) % radial);
      // S = T x U turns the ring clockwise about T, so wind the other way to face outward
      idx.push(a, c, b, b, c, d);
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

/**
 * The head in head units (crown +0.262, chin -0.262); the head group is scaled to adult size
 * (about 1/7 of the figure). Landmarks follow classic proportions: eyes on the middle line,
 * brows at +0.05, nose base at -0.105, mouth at -0.148, so the face divides into thirds.
 */
const HEAD = { rx: 0.186, ry: 0.262, rzF: 0.2, rzB: 0.222 };
const HEAD_SCALE = 0.47;
const MOUTH_Y = -0.148;
const MOUTH_HALF = 0.062;
/** The top's profile is drawn short and stretched to adult height (neck base at 0.476). */
const TORSO_Y = 1.22;
/** The top is drawn 7% narrower than its profile, for a trimmer, less boxy upper body. */
const TOP_SLIM = 0.93;
const NECK_Y = 0.358 * TORSO_Y;
const SHOULDER_Y = 0.3 * TORSO_Y;
/** Upper arm and forearm (metres); the hand adds about 0.17. */
const UPPER_ARM = 0.27;
/** How much of the chest's swell pushes sideways (the rest pushes forward). */
const CHEST_SIDE = 0.4;
const FOREARM = 0.24;
const NOSE_TIP_Y = -0.09;
const g2 = (x: number, s: number) => Math.exp(-(x * x) / (s * s));
/** 0 (feminine) to 1 (masculine): heavier brow, jaw and cheek planes. Set per build. */
let sculptMasc = 1;
/** Width of the nose relative to a man's (a woman's is narrower). */
const noseWidth = () => 1 - 0.14 * (1 - sculptMasc);

function skull(d: THREE.Vector3): THREE.Vector3 {
  const rz = d.z > 0 ? HEAD.rzF : HEAD.rzB;
  // squarer jaw and chin at the front and bottom, a rounder cranium elsewhere
  const low = clamp01(-d.y * 1.8) * clamp01(d.z * 2 + 0.7);
  const e = 2 + 0.9 * low;
  const s = Math.pow(
    Math.abs(d.x / HEAD.rx) ** e + Math.abs(d.y / HEAD.ry) ** e + Math.abs(d.z / rz) ** e,
    -1 / e,
  );
  const p = d.clone().multiplyScalar(s);
  if (p.y < 0) {
    const t = Math.min(1, -p.y / HEAD.ry);
    // the jaw narrows to the chin; behind the jaw the head tucks in to the neck
    // (a woman's jaw tapers more, to a softer, narrower chin)
    p.x *= 1 - (0.29 - 0.13 * sculptMasc) * t - 0.24 * t ** 4;
    if (p.z < 0) p.z *= 1 - 0.45 * t * t;
    // the lower face stays forward under the lips instead of rounding away like an egg, so
    // the chin stands in front of the neck in profile (stronger on a man)
    else p.z *= 1 + (0.17 + 0.06 * sculptMasc) * t * t;
  }
  return p;
}

/** Face relief along the normal: brow ridge, eye sockets, cheekbones, nose, lips, chin. */
function relief(p: THREE.Vector3): number {
  const x = p.x;
  const y = p.y;
  const ax = Math.abs(x);
  const m = sculptMasc;
  const front = sstep((p.z / HEAD.rzF - 0.3) / 0.45);
  let d = 0;
  d += (0.009 + 0.008 * m) * g2(y - 0.056, 0.024) * g2(ax - 0.055, 0.085); // brow ridge
  d -= 0.022 * g2(ax - 0.072, 0.036) * g2(y - 0.004, 0.03); // eye sockets
  d += (0.012 + 0.004 * m) * g2(ax - 0.112, 0.04) * g2(y + 0.042, 0.038); // cheekbones
  d -= 0.008 * m * g2(ax - 0.12, 0.035) * g2(y + 0.118, 0.034); // hollow under the cheekbone
  d -= 0.006 * g2(ax - 0.158, 0.03) * g2(y - 0.07, 0.04); // temples
  // nose: a narrow bridge from between the brows to a rounded tip, wings either side
  // (smaller, narrower and less bulbous on a woman)
  const f = 1 - m;
  const nw = noseWidth();
  const top = 0.04;
  const k = clamp01((top - y) / (top - NOSE_TIP_Y));
  const nh = 0.047 - 0.008 * f;
  // the dorsum runs straight from between the eyes toward the tip; the tip itself is a soft
  // ball, and under it the columella turns back to the lip
  const ramp = y >= NOSE_TIP_Y ? Math.pow(k, 1.1) : g2(y - NOSE_TIP_Y, 0.014);
  const ball = (0.019 - 0.004 * f) * g2(y - NOSE_TIP_Y - 0.003, 0.021);
  // a slim bridge widening to a rounded tip
  const w = (y >= NOSE_TIP_Y ? 0.0085 + 0.0145 * Math.pow(k, 1.7) : 0.023) * nw;
  d += (nh * ramp + ball) * g2(x, w);
  d -= 0.003 * g2(x, 0.02) * g2(y - 0.036, 0.014); // the dip between the eyes, under the brow
  d += (0.013 - 0.004 * f) * g2(ax - 0.0245 * nw, 0.0105 * nw) * g2(y - NOSE_TIP_Y + 0.008, 0.012); // nostril wings
  d -= 0.006 * g2(ax - 0.013 * nw, 0.006) * g2(y - NOSE_TIP_Y + 0.019, 0.005); // nostril hollows
  d -= 0.004 * g2(x, 0.009) * g2(y - NOSE_TIP_Y + 0.04, 0.012); // philtrum groove
  // muzzle and lips round forward over the teeth (fuller lips on a woman)
  d += 0.013 * g2(x, 0.07) * g2(y - MOUTH_Y, 0.05);
  d += (0.006 + 0.003 * f) * g2(x, 0.045) * g2(y - MOUTH_Y - 0.012, 0.01); // upper lip
  d += (0.008 + 0.004 * f) * g2(x, 0.04) * g2(y - MOUTH_Y + 0.018, 0.012); // lower lip
  d -= 0.005 * g2(x, 0.05) * g2(y + 0.19, 0.011); // the fold between lower lip and chin
  d += (0.013 + 0.005 * m) * g2(x, 0.036 + 0.012 * m) * g2(y + 0.228, 0.024); // chin
  d *= front;
  d += 0.01 * m * g2(ax - 0.13, 0.03) * g2(y + 0.17, 0.03); // jaw angle
  return d;
}

/**
 * Skin tints at a point on the head, as multipliers of the skin colour: blood near the surface
 * (cheeks, nose tip), and soft shade where light does not reach (eye sockets, beside and under
 * the nose, under the lower lip, under the jaw). Real faces are never one flat colour.
 */
function skinPaint(p: THREE.Vector3, fem: boolean): [number, number, number] {
  const ax = Math.abs(p.x);
  const y = p.y;
  const front = sstep((p.z / HEAD.rzF - 0.15) / 0.5);
  const c: [number, number, number] = [1, 1, 1];
  const tint = (w: number, r: number, g: number, b: number) => {
    c[0] *= 1 + (r - 1) * w;
    c[1] *= 1 + (g - 1) * w;
    c[2] *= 1 + (b - 1) * w;
  };
  tint((fem ? 0.95 : 0.5) * front * g2(ax - 0.1, 0.05) * g2(y + 0.066, 0.04), 1.03, 0.89, 0.89);
  tint(0.55 * front * g2(p.x, 0.03) * g2(y - NOSE_TIP_Y, 0.024), 1.02, 0.92, 0.91);
  tint(front * g2(ax - 0.07, 0.042) * g2(y - 0.02, 0.026), 0.87, 0.83, 0.84); // eye sockets
  tint(0.55 * front * g2(ax - 0.031, 0.011) * g2(y + 0.035, 0.045), 0.9, 0.86, 0.86);
  tint(front * g2(p.x, 0.026) * g2(y + 0.113, 0.008), 0.78, 0.71, 0.71); // under the nose
  tint(0.75 * front * g2(p.x, 0.04) * g2(y + 0.19, 0.011), 0.86, 0.81, 0.81); // under the lip
  tint(sstep((-0.19 - y) / 0.05) * (1 - sstep((p.z - 0.05) / 0.09)), 0.78, 0.73, 0.73); // jaw
  tint(0.6 * front * g2(p.x, 0.07) * g2(y - 0.15, 0.06), 1.04, 1.04, 1.03); // forehead
  return c;
}

function skullNormal(p: THREE.Vector3) {
  const rz = p.z > 0 ? HEAD.rzF : HEAD.rzB;
  return new V3(p.x / HEAD.rx ** 2, p.y / HEAD.ry ** 2, p.z / rz ** 2).normalize();
}
const sculpted = (d: THREE.Vector3) => {
  const p = skull(d);
  return p.addScaledVector(skullNormal(p), relief(p));
};
const T1 = new V3();
const T2 = new V3();
function headSurface(dir: THREE.Vector3) {
  const d = dir.clone().normalize();
  const p = sculpted(d);
  // normal from the sculpted surface itself, so features sit flush on the relief
  T1.set(0, 1, 0);
  if (Math.abs(d.y) > 0.9) T1.set(1, 0, 0);
  const a = T1.cross(d).normalize();
  const b = T2.crossVectors(d, a).normalize();
  const e = 0.004;
  const pa = sculpted(d.clone().addScaledVector(a, e).normalize());
  const pb = sculpted(d.clone().addScaledVector(b, e).normalize());
  const n = pa.sub(p).cross(pb.sub(p)).normalize();
  if (n.dot(d) < 0) n.negate();
  return { p, n };
}
/** A point on the front of the face at a given x and y (head units), lifted along the normal. */
function fp(x: number, y: number, lift = 0) {
  let dx = x;
  let dy = y;
  let r = headSurface(new V3(dx, dy, 0.21));
  for (let i = 0; i < 6; i += 1) {
    dx += x - r.p.x;
    dy += y - r.p.y;
    r = headSurface(new V3(dx, dy, 0.21));
  }
  r.p.addScaledVector(r.n, lift);
  return r;
}
/** A point on the head at a yaw (0 = front) and pitch, lifted along the normal. */
function hp(yaw: number, pitch: number, lift = 0) {
  const r = headSurface(
    new V3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)),
  );
  r.p.addScaledVector(r.n, lift);
  return r;
}
/**
 * How much of a beard (or stubble) covers a point on the head, 0 to 1, with soft edges: up the
 * sideburns to meet the hair, along a cheek line falling from the sideburn to the corner of the
 * mouth, over the upper lip as a mustache, and never on the lips themselves.
 */
function beardCover(yaw: number, p: THREE.Vector3, full: boolean): number {
  const ay = Math.abs(yaw);
  // top edge of the beard by yaw: sideburn (high) to the mouth corner (low), then mustache
  const top =
    ay > 1.2
      ? lerp(0.0, 0.05, sstep((ay - 1.2) / 0.25))
      : ay > 0.32
        ? lerp(-0.112, 0.0, sstep((ay - 0.32) / 0.88))
        : -0.108 - 0.006 * Math.cos((ay / 0.32) * Math.PI * 0.5);
  const below = sstep((top - p.y) / (full ? 0.022 : 0.03));
  // the lips stay clear (an ellipse round the mouth), and so does the nose
  const e = (p.x / (MOUTH_HALF + 0.014)) ** 2 + ((p.y - MOUTH_Y) / 0.021) ** 2;
  const lips = 1 - sstep((e - 1) / 0.5);
  const nose = g2(p.x, 0.035) * sstep((p.y + 0.1) / 0.01);
  // fade out behind the sideburn, in front of the ear
  const back = 1 - sstep((ay - 1.42) / 0.12);
  // stubble stops at the jaw line; a beard carries on under the chin
  const under = full ? 1 : 1 - sstep((-0.235 - p.y) / 0.03);
  return Math.max(0, below * (1 - lips) * (1 - nose) * back * under);
}

/** Direction from polar angle `th` (0 = top) and azimuth `ph` (0 = front). */
const polar = (ph: number, th: number) =>
  new V3(Math.sin(th) * Math.sin(ph), Math.cos(th), Math.sin(th) * Math.cos(ph));

/* ---------------- build ---------------- */

export function buildToon(look: ToonLook): ToonRig {
  const kit = makeKit();
  const geos: THREE.BufferGeometry[] = [];
  const finishOf = (color: string | number) => finishFor(look, color);
  const part = (
    geo: THREE.BufferGeometry,
    color: string | number,
    parent: THREE.Object3D,
    o: PartOpts = {},
  ) => {
    geos.push(geo);
    const m = new THREE.Mesh(
      geo,
      o.mat ??
        (color === look.skin
          ? kit.skin(color, o.double, !!geo.attributes.color)
          : kit.toon(color, o.double, o.finish ?? finishOf(color))),
    );
    m.castShadow = o.shadow !== false;
    if (o.outline !== 0 && OUTLINE_K > 0) {
      addSmoothNormals(geo);
      const ol = new THREE.Mesh(geo, kit.outline((o.outline ?? 0.26) * OUTLINE_K));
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
  // body measurements for the figure: V-taper and flat chest, or waist, hips and bust
  const F = FIGURE_BODY[look.figure];
  sculptMasc = fem ? 0 : 1;
  const bw = look.build === 'slim' ? 0.93 : look.build === 'broad' ? 1.1 : 1;
  const tw = bw;
  // women's garments button on the other side
  const bs = fem ? 1 : -1;
  const danglers: THREE.Group[] = [];

  const root = new THREE.Group();
  const pelvis = new THREE.Group();
  root.add(pelvis);
  const legWorld = new THREE.Group();

  // hips / seat
  // Trousers have no pouch: below the waist the front falls flat behind the thighs' fronts
  // and the crotch is a narrow seam where the inseams meet, so the seat's lower front is
  // pulled back and its bottom narrowed (`seatFront`). Same cloth colour as the legs; the
  // thighs' own shadow darkens the crotch.
  const SEAT_RY = 0.115;
  /** Depth factor of the seat's front at `yl` (height from the seat's centre). */
  const seatFront = (yl: number) => 1 - 0.34 * sstep(-yl / SEAT_RY / 0.75);
  {
    const g = ellipsoid(F.seat[0] * tw, SEAT_RY, F.seat[1], 32, 22);
    const p = g.attributes.position!;
    for (let i = 0; i < p.count; i += 1) {
      const y = p.getY(i);
      const low = sstep(-y / SEAT_RY / 0.75);
      if (p.getZ(i) > 0) p.setZ(i, p.getZ(i) * seatFront(y));
      // narrow toward the crotch so it tucks between the thighs instead of a round bulb
      p.setX(i, p.getX(i) * (1 - 0.18 * low));
    }
    g.computeVertexNormals();
    part(g, look.pants, pelvis, { pos: [0, -0.04, 0], finish: 'weave' });
  }
  // Tailored front: one flat panel across both thighs' tops, flush with their fronts, so
  // the legs only part below a short crotch instead of the round thigh tops leaving a V.
  // Its top sits inside the seat and its sides tuck inside the thighs.
  const PANEL_X = GAIT.hipHalf + F.thigh[0] * 0.82;
  const PANEL_TOP = 0.0;
  /** Bottom edge: the crotch at the centre, dropping under the thighs at the sides. */
  // the centre reaches below the seat's bottom (-0.155), so the seat never peeks out under it
  const panelBot = (x: number) => -GAIT.hipDrop - 0.102 - 0.04 * (Math.abs(x) / PANEL_X) ** 1.5;
  /** Depth of the panel's front at (x, y), pelvis space. */
  const panelZ = (x: number, y: number) => {
    const e = Math.min(1, Math.abs(x) / (PANEL_X * 1.01));
    const across = Math.sqrt(Math.max(0, 1 - e ** 6));
    const flat = (F.thigh[0] + 0.004) * across;
    // Toward its bottom the panel sinks just inside the thigh's front, so it ends with no
    // visible edge; between the legs it rolls back into a short crotch fold.
    const off = Math.abs(Math.abs(x) - GAIT.hipHalf);
    const r = F.thigh[0] - 0.004;
    const inner = off < r ? Math.sqrt(r * r - off * off) - 0.016 : 0.02;
    // a steep sink, so it crosses the thigh's surface along a clean line, not a ragged band
    const t = sstep((panelBot(x) + 0.022 - y) / 0.022);
    return lerp(flat, Math.min(flat, Math.max(0.02, inner)), t);
  };
  if (look.bottom !== 'skirt')
    part(
      surf(
        (u, v, o) => {
          // the top stays inside the seat's width (slim builds have a narrower seat), so a
          // twisting torso never shows its corners through the top's hem
          const wTop = Math.min(PANEL_X, F.seat[0] * tw * 0.86);
          const x = (u * 2 - 1) * lerp(wTop, PANEL_X, sstep(v / 0.6));
          const y = lerp(PANEL_TOP, panelBot(x), v);
          o.set(x, y, panelZ(x, y));
        },
        40,
        16,
      ),
      look.pants,
      pelvis,
      // no cast shadow: its sunk edge would draw a ragged shadow line on the thighs
      { double: true, finish: 'weave', outline: 0, shadow: false },
    );
  const hips = [new THREE.Object3D(), new THREE.Object3D()];
  hips[0]!.position.set(GAIT.hipHalf, -GAIT.hipDrop, 0);
  hips[1]!.position.set(-GAIT.hipHalf, -GAIT.hipDrop, 0);
  pelvis.add(hips[0]!, hips[1]!);

  if (look.bottom === 'skirt') {
    // The waist sits inside the top's hem (narrower and flatter than it), so the top always
    // covers it; below the hem the skirt flares out in knife pleats.
    const SKP: [number, number][] = [
      [0.13, 0.02],
      [0.148, -0.04],
      [0.157, -0.09],
      [0.172, -0.13],
      [0.212, -0.24],
      [0.234, -0.35],
    ];
    const PLEATS = 22;
    const sk = surf(
      (u, v, o) => {
        const f = v * (SKP.length - 1);
        const i = Math.min(SKP.length - 2, Math.floor(f));
        const [r0, y0] = SKP[i]!;
        const [r1, y1] = SKP[i + 1]!;
        const k = f - i;
        const y = lerp(y0, y1, k);
        // a sawtooth round the skirt: each pleat folds over the next, deepening toward the hem
        const saw = (u * PLEATS) % 1;
        const depth = 0.045 * sstep((-0.1 - y) / 0.12);
        const r = lerp(r0, r1, k) * tw * (1 + depth * (saw - 0.5));
        const a = u * Math.PI * 2;
        o.set(r * Math.sin(a), y, r * Math.cos(a) * 0.76);
      },
      PLEATS * 6,
      20,
      true,
    );
    part(sk, look.pants, pelvis, { double: true, outline: 0.18 });
  }

  // spine & top
  const spine = new THREE.Group();
  spine.position.set(0, 0.02, 0);
  pelvis.add(spine);
  const torso = new THREE.Group();
  spine.add(torso);
  // Adult torso: the top's profile is drawn in short units and stretched to height here.
  const body = new THREE.Group();
  body.scale.set(TOP_SLIM, TORSO_Y, 1);
  torso.add(body);
  // the figure's profile: full shoulders sloping to the neck (trapezius), so the deltoids sit
  // flush with the top; a man's chest wider than his hem, a woman's waist narrower than both
  const TPROF = F.torso;
  const ZS = 0.69;
  /** Radius the chest (bust or chest plane) adds at an angle and height. */
  const chestR = (a: number, y: number) => chestAt(F.chest, a, y) * tw;
  const jacket = look.top === 'jacket';
  // an open short shirt worn over a tee (rolled sleeves, camp collar)
  const shirt = look.top === 'shirt';
  const cardigan = look.top === 'cardigan';
  const open = jacket || shirt || cardigan;
  // a zip-up hooded jacket closes further than a blazer-style one with lapels
  const zip = jacket && look.hood;
  const OPEN = jacket ? (zip ? 0.2 : 0.3) : shirt ? 0.2 : cardigan ? 0.24 : 0;
  const lathe = (
    prof: readonly (readonly [number, number])[],
    seg: number,
    start: number,
    len: number,
  ) => {
    const g = new THREE.LatheGeometry(
      prof.map(([r, y]) => new THREE.Vector2(r * tw, y)),
      seg,
      start,
      len,
    );
    // shape the chest: the cloth swells over it (layers inside follow in proportion), forward
    // more than sideways, so the side of the chest under the arm stays flat
    const p = g.attributes.position!;
    for (let i = 0; i < p.count; i += 1) {
      const x = p.getX(i);
      const y = p.getY(i);
      const z = p.getZ(i);
      const r = Math.hypot(x, z);
      if (r < 1e-5) continue;
      const k = chestR(Math.atan2(x, z), y) / Math.max(rAt(y), 1e-5);
      p.setXYZ(i, x * (1 + k * CHEST_SIDE), y, z * (1 + k));
    }
    g.scale(1, 1, ZS);
    weldNormals(g);
    return g;
  };
  /** Torso radius at a height, from the profile (without the chest). */
  const rAt = (y: number) => profileAt(TPROF, y) * tw;
  /** A point on the torso at an angle (0 = front) and height, lifted off the cloth. */
  const tp = (a: number, y: number, lift = 0.004) => {
    const r = rAt(y);
    const c = chestR(a, y);
    const n = new V3(Math.sin(a), 0, Math.cos(a) / ZS).normalize();
    return new V3((r + c * CHEST_SIDE) * Math.sin(a), y, (r + c) * Math.cos(a) * ZS).addScaledVector(
      n,
      lift,
    );
  };
  /** A drawn line (seam, crease, pocket) in a flat colour. */
  const stroke = (pts: P3[], r: number, color: number, parent: THREE.Object3D = body) =>
    part(
      taperTube(
        pts,
        (t) => r * (0.55 + 0.45 * Math.sin(Math.PI * t)),
        Math.max(8, pts.length * 5),
        6,
      ),
      color,
      parent,
      { mat: flat(color), outline: 0, shadow: false },
    );
  const shade = (hex: string, k: number) => new THREE.Color(hex).multiplyScalar(k).getHex();
  /** A polished brass belt buckle: a bevelled frame with the belt showing through it. */
  const buckle = (at: THREE.Vector3, w: number, h: number, belt: number) => {
    const g = new THREE.Group();
    g.position.copy(at);
    body.add(g);
    part(new RoundedBoxGeometry(w, h, 0.007, 2, 0.0025), BRASS, g, {
      finish: 'metal',
      outline: 0,
      shadow: false,
    });
    part(new THREE.BoxGeometry(w * 0.62, h * 0.52, 0.002), belt, g, {
      pos: [0, 0, 0.0034],
      finish: 'leather',
      outline: 0,
      shadow: false,
    });
    part(new THREE.CylinderGeometry(0.0014, 0.0014, w * 0.5, 8), BRASS, g, {
      pos: [0, 0, 0.0048],
      rot: [0, 0, Math.PI / 2],
      finish: 'metal',
      outline: 0,
      shadow: false,
    });
  };
  part(lathe(TPROF, 56, OPEN, Math.PI * 2 - OPEN * 2), look.outfit, body, { double: true });
  if (open) {
    part(
      lathe(
        TPROF.map(([r, y]) => [r * 0.965, y + 0.004] as const),
        16,
        -OPEN - 0.06,
        OPEN * 2 + 0.12,
      ),
      look.inner,
      body,
      { outline: 0 },
    );
    for (const sd of [1, -1]) {
      // the front edge: a folded facing in a shade of the cloth (contrast trim on varsity
      // jackets only), so the opening reads as a cloth edge rather than a stripe
      const pts = TPROF.filter(([, y]) => y <= 0.345).map(([, y]) => {
        const q = tp(sd * OPEN, y, 0);
        q.z += 0.002;
        return q;
      });
      part(
        taperTube(pts, () => (shirt ? 0.006 : zip ? 0.0085 : cardigan ? 0.0095 : 0.007), 30, 8),
        look.sleeves || cardigan ? look.trim : shade(look.outfit, 0.82),
        body,
        { outline: 0.14 },
      );
    }
  } else if (
    !look.hood &&
    (look.top === 'pullover' || look.top === 'sweater' || look.top === 'tee')
  ) {
    // crew neck (a tee's is a thinner band)
    const collar = look.top === 'tee' ? ring(0.068, 0.009, 28) : ring(0.07, 0.014, 28);
    collar.scale(1, 1, 0.9);
    part(collar, look.trim, body, { pos: [0, 0.352, 0.006], outline: 0.18 });
  }
  // how the garment is cut: knits end in ribbed bands; a blazer, polo, tee or open shirt has a
  // plain stitched hem; a dress shirt is tucked in under a belt (or a skirt's waistband)
  const blazer = jacket && !zip && !look.sleeves;
  const tucked = look.top === 'buttonUp';
  const knit = !blazer && !tucked && !shirt && look.top !== 'polo' && look.top !== 'tee';
  // leather matches the shoes when they are leather-coloured (dark, or brown); with bright or
  // pale trainers the belt is plain dark brown
  const leather = (() => {
    const hsl = { h: 0, s: 0, l: 0 };
    new THREE.Color(look.shoes).getHSL(hsl, THREE.SRGBColorSpace);
    const brown = hsl.h > 0.03 && hsl.h < 0.13;
    return hsl.l < 0.5 && (hsl.s < 0.35 || brown) ? shade(look.shoes, 0.8) : 0x3b2a20;
  })();
  if (tucked) {
    const skirted = look.bottom === 'skirt';
    part(
      lathe(
        (
          [
            [-0.096, 0.004],
            [-0.09, 0.0075],
            [-0.068, 0.0075],
            [-0.062, 0.004],
          ] as const
        ).map(([y, d]) => [profileAt(TPROF, y) + d, y] as const),
        56,
        0,
        Math.PI * 2,
      ),
      skirted ? shade(look.pants, 0.86) : leather,
      body,
      { double: true, outline: 0.14, finish: skirted ? 'weave' : 'leather' },
    );
    if (!skirted) {
      buckle(tp(0, -0.079, 0.012), 0.036, 0.03, leather);
      // belt loops in the trouser cloth
      for (const a of [0.55, -0.55, 1.45, -1.45, 2.6, -2.6])
        stroke(
          [tp(a, -0.06, 0.0105), tp(a, -0.079, 0.0115), tp(a, -0.098, 0.0105)],
          0.0042,
          shade(look.pants, 0.92),
        );
    }
  } else if (!knit) {
    // the hem turned up inside: a narrow fold, and a line of stitching just above it
    part(
      lathe(
        (
          [
            [-0.095, 0.003],
            [-0.088, 0.0055],
            [-0.076, 0.0055],
            [-0.07, 0.002],
          ] as const
        ).map(([y, d]) => [profileAt(TPROF, y) + d, y] as const),
        56,
        OPEN,
        Math.PI * 2 - OPEN * 2,
      ),
      shade(look.outfit, 0.94),
      body,
      { double: true, outline: 0.14 },
    );
    stroke(
      Array.from({ length: 25 }, (_, i) => {
        const a = OPEN + 0.03 + (i / 24) * (Math.PI * 2 - 2 * OPEN - 0.06);
        return tp(a, -0.066, 0.0012);
      }),
      0.0016,
      shade(look.outfit, 0.8),
    );
  }
  if (knit)
    part(
      lathe(
        (
          [
            [-0.094, 0.009],
            [-0.075, 0.013],
            [-0.05, 0.009],
            [-0.035, 0.004],
          ] as const
        ).map(([y, d]) => [profileAt(TPROF, y) + d, y] as const),
        56,
        OPEN,
        Math.PI * 2 - OPEN * 2,
      ),
      look.trim,
      body,
      { double: true, outline: 0.18 },
    );
  let strings: THREE.Group | null = null;
  if (look.hood) {
    const pts: P3[] = [];
    for (let i = 0; i <= 10; i += 1) {
      const b = -2.05 + (i / 10) * 4.1;
      pts.push([0.135 * Math.sin(b), 0.345 - 0.018 * (b / 2) ** 2, -0.118 * Math.cos(b) - 0.01]);
    }
    const hoodColor = new THREE.Color(look.outfit).multiplyScalar(0.88).getHex();
    // the rim rolled round the back of the neck
    part(
      taperTube(pts, (t) => 0.022 + 0.022 * Math.sin(Math.PI * t), 32, 12),
      hoodColor,
      body,
    );
    // the hood itself lying down the upper back: a soft pouch, widest under the rim and
    // narrowing to a rounded point, thin at its edges
    const hoodAt = (u: number, v: number, extra = 0) => {
      const s = u * 2 - 1;
      const y = lerp(0.335, 0.14, v);
      const half = 0.13 * (1 - Math.pow(v, 1.7)) + 0.012;
      const a = Math.PI + (s * half) / rAt(y);
      const puff = (0.006 + 0.034 * Math.sin(Math.PI * Math.min(1, 0.2 + v))) * (1 - 0.75 * s * s);
      return tp(a, y, 0.01 + puff + extra);
    };
    part(
      surf((u, v, o) => o.copy(hoodAt(u, v)), 20, 16),
      hoodColor,
      body,
      { double: true, outline: 0.18 },
    );
    stroke(
      [0.08, 0.3, 0.55, 0.8, 0.95].map((v) => hoodAt(0.5, v, 0.002)),
      0.0022,
      shade(look.outfit, 0.7),
    );
    // drawstrings: out of the hood's front ends and hanging on the cloth beside the opening
    const anchor = tp(0, 0.34, 0);
    strings = new THREE.Group();
    strings.position.copy(anchor);
    body.add(strings);
    for (const sd of [1, -1]) {
      const a = sd * (OPEN + 0.1);
      const pts = [
        tp(sd * (OPEN + 0.06), 0.345, 0.012),
        tp(a, 0.3, 0.011),
        tp(a * 1.03, 0.23, 0.01),
        tp(a * 1.05, 0.16, 0.01),
      ].map((p) => p.sub(anchor));
      part(
        taperTube(pts, () => 0.0055, 20, 7),
        '#F2ECE2',
        strings,
        {
          outline: 0.12,
          shadow: false,
        },
      );
      // aglet at the end
      part(capsule(0.0068, 0.0068, 0.016, 10, 4), '#D9D4CA', strings, {
        pos: pts[3]!.toArray() as [number, number, number],
        outline: 0.1,
        shadow: false,
      });
    }
    danglers.push(strings);
    if (!open) {
      // kangaroo pocket
      const pk = new THREE.Group();
      body.add(pk);
      const pg = new THREE.CylinderGeometry(0.1, 0.12, 0.09, 24, 1, false, -0.9, 1.8);
      part(pg, look.trim, pk, { pos: [0, 0.0, 0.03], outline: 0.14, double: true });
    }
  }

  // clothing details: lapels, collar, buttons, pockets, seams, belt
  /** Shirt collar points folded down from the stand. */
  const collarPoints = (color: string, lift = 0, reach = 1) => {
    for (const sd of [1, -1]) {
      // A leaf between the fold (round the neck, v = 0) and its outer edge (v = 1); u runs from
      // the front, where the fold meets the top button and the edge comes to a sharp point, back
      // to the shoulder, where the leaf narrows under the stand. `reach` < 1 keeps it inside
      // a jacket's lapels.
      const at = (u: number, v: number) => {
        const fold = { a: lerp(0.03, 0.44 * reach, u), y: 0.356 - 0.003 * u };
        // the outer edge: from the point it runs out almost level, then rises to the shoulder
        const edge = {
          a: lerp(0.15 * reach, 0.45 * reach, u),
          y: lerp(0.356 - 0.05 * reach, 0.352, Math.pow(u, 1.3)),
        };
        const a = sd * lerp(fold.a, edge.a, v);
        // the leaf rolls over the fold and lies flat on the chest toward its edge
        const roll = 0.006 * Math.sin(Math.PI * Math.min(1, v * 1.6)) * (1 - u);
        // a pressed collar stands a little proud of the chest toward its point, so it catches
        // the light and casts a soft shadow instead of reading as a line drawn on the shirt
        const stand = 0.0045 * v * (1 - 0.6 * u);
        return tp(a, lerp(fold.y, edge.y, v), 0.009 + lift + roll + 0.002 * (1 - v) + stand);
      };
      part(
        surf((u, v, o) => o.copy(at(u, v)), 14, 8),
        color,
        body,
        { double: true, outline: 0.14 },
      );
      // the leaf's edge: down the front to the point, then back along its outer edge
      stroke(
        [at(0, 0.05), at(0, 0.5), at(0, 1), at(0.15, 1), at(0.4, 1), at(0.7, 1)].map((q) => {
          q.z += 0.0012;
          return q;
        }),
        0.0017,
        shade(color, 0.74),
      );
    }
  };
  /**
   * A collar's stand: a band of cloth standing round the neck (on the spine, so it does not
   * stretch with the top). `gap` leaves it open at the throat (polo, open collars).
   */
  const collarStand = (color: string, gap = 0) => {
    const r0 = F.neck[1] + 0.0035;
    const sg = new THREE.CylinderGeometry(
      r0 - 0.003,
      r0 + 0.003,
      0.026,
      32,
      1,
      true,
      gap,
      Math.PI * 2 - gap * 2,
    );
    sg.scale(1, 1, 0.9);
    part(sg, color, spine, { pos: [0, NECK_Y + 0.003, -0.008], double: true, outline: 0.14 });
  };
  /** A button placket down the centre front. */
  const placket = (cloth: string, ys: number[], top = 0.335, bottom = -0.06) => {
    stroke(
      [tp(0.012, top, 0.005), tp(0.012, (top + bottom) / 2, 0.005), tp(0.012, bottom, 0.005)],
      0.003,
      shade(cloth, 0.8),
    );
    for (const y of ys)
      part(new THREE.SphereGeometry(0.0062, 12, 8), shade(cloth, 0.72), body, {
        finish: 'gloss',
        pos: tp(0, y, 0.008).toArray() as [number, number, number],
        outline: 0,
        shadow: false,
      });
  };
  /** A tie from a knot under the collar down to `bottom`. */
  const tie = (color: string, bottom: number) => {
    part(
      surf(
        (u, v, o) => {
          const y = lerp(0.325, bottom, v);
          const half = v < 0.88 ? lerp(0.06, 0.15, v / 0.88) : 0.15 * (1 - (v - 0.88) / 0.12);
          const x = u * 2 - 1;
          // the blade is rounded across (a lined silk tie), so the light rolls over it
          o.copy(tp(x * Math.max(half, 0.004), y, 0.012 + 0.004 * v + 0.0035 * (1 - x * x)));
        },
        10,
        20,
      ),
      color,
      body,
      { double: true, outline: 0.12, finish: 'silk' },
    );
    // the knot: a small wedge, wider at the top, sitting between the collar points
    part(
      surf(
        (u, v, o) => {
          const x = u * 2 - 1;
          o.copy(
            tp(
              x * lerp(0.105, 0.064, v),
              lerp(0.35, 0.318, v),
              0.0135 + 0.008 * (1 - x * x) * Math.sin(Math.PI * (0.15 + 0.7 * v)),
            ),
          );
        },
        12,
        8,
      ),
      shade(color, 0.92),
      body,
      { double: true, outline: 0.12, shadow: false, finish: 'silk' },
    );
    // the dimple under the knot
    stroke([tp(0, 0.314, 0.0175), tp(0, 0.285, 0.0165)], 0.0016, shade(color, 0.7));
  };
  /** Knit ribbing on the hem band. */
  const ribbedHem = (from = -1.3, to = 1.31) => {
    for (let a = from; a <= to; a += 0.2)
      stroke(
        [tp(a, -0.084, 0.016), tp(a, -0.063, 0.013), tp(a, -0.044, 0.01)],
        0.0018,
        shade(look.trim, 0.8),
      );
  };
  if (look.top === 'buttonUp') {
    // a closed dress shirt: collar, placket, chest pocket, an optional tie
    collarStand(look.outfit);
    collarPoints(look.outfit);
    placket(look.outfit, look.tie ? [0.03, -0.04] : [0.27, 0.15, 0.03, -0.04]);
    if (!fem)
      stroke(
        [tp(-bs * 0.58, 0.205), tp(-bs * 0.58, 0.14), tp(-bs * 0.9, 0.14), tp(-bs * 0.9, 0.205)],
        0.0022,
        shade(look.outfit, 0.74),
      );
    if (look.tie) tie(look.tie, -0.02);
  } else if (look.top === 'vest') {
    // V-neck sweater vest over a long-sleeve shirt: the shirt shows in the V
    part(
      surf(
        (u, v, o) => {
          const y = lerp(0.35, 0.13, v);
          o.copy(tp((u * 2 - 1) * lerp(0.6, 0.004, v), y, 0.003));
        },
        10,
        10,
      ),
      look.inner,
      body,
      { outline: 0, shadow: false },
    );
    for (const sd of [1, -1])
      stroke(
        [tp(sd * 0.62, 0.352, 0.006), tp(sd * 0.3, 0.24, 0.006), tp(0, 0.125, 0.006)],
        0.0075,
        shade(look.trim, 1),
      );
    collarStand(look.inner);
    collarPoints(look.inner);
    placket(look.inner, [0.27, 0.19], 0.335, 0.15);
    if (look.tie) tie(look.tie, 0.14);
    ribbedHem();
  } else if (look.top === 'polo') {
    // flat knit collar and a short buttoned placket
    collarStand(look.trim, 0.55);
    collarPoints(look.trim, 0.002);
    stroke(
      [
        tp(0.075, 0.335, 0.005),
        tp(0.075, 0.2, 0.005),
        tp(-0.075, 0.2, 0.005),
        tp(-0.075, 0.335, 0.005),
      ],
      0.0025,
      shade(look.outfit, 0.74),
    );
    for (const y of [0.3, 0.245])
      part(new THREE.SphereGeometry(0.0062, 10, 6), 0, body, {
        mat: flat(shade(look.outfit, 0.6)),
        pos: tp(0, y, 0.008).toArray() as [number, number, number],
        outline: 0,
        shadow: false,
      });
  } else if (look.top === 'tee') {
    // soft folds at the sides
    for (const sd of [1, -1])
      stroke(
        [tp(sd * 0.95, 0.02), tp(sd * 1.1, -0.02), tp(sd * 1.25, -0.04)],
        0.0022,
        shade(look.outfit, 0.8),
      );
  } else if (look.top === 'sweater') {
    // the shirt collar out over the crew neck, ribbed hem
    collarPoints(look.inner, 0.012);
    ribbedHem();
  } else if (look.top === 'turtleneck') {
    // rolled high neck round the throat (on the spine, so it does not stretch with the top)
    const r0 = F.neck[1] + 0.02;
    const tn = new THREE.CylinderGeometry(r0 - 0.003, r0 + 0.006, 0.07, 32, 1, true);
    tn.scale(1, 1, 0.95);
    part(tn, look.outfit, spine, { pos: [0, NECK_Y + 0.01, 0.002], double: true, outline: 0.16 });
    const roll = ring(r0 + 0.002, 0.01, 32);
    roll.scale(1, 1, 0.95);
    part(roll, look.outfit, spine, { pos: [0, NECK_Y + 0.043, 0.002], outline: 0.14 });
    for (const y of [-0.01, 0.012])
      stroke(
        Array.from({ length: 13 }, (_, i): P3 => {
          const a = -1.4 + (i / 12) * 2.8;
          return [
            (r0 + 0.002) * Math.sin(a),
            NECK_Y + y,
            (r0 + 0.002) * 0.95 * Math.cos(a) + 0.002,
          ];
        }),
        0.0018,
        shade(look.outfit, 0.72),
        spine,
      );
    ribbedHem();
  } else if (cardigan) {
    // knit cardigan open over a tee: buttons down the band, patch pockets, ribbed hem
    const tee = ring(0.066, 0.009, 28);
    tee.scale(1, 1, 0.9);
    part(tee, shade(look.inner, 0.92), body, { pos: [0, 0.348, 0.008], outline: 0.12 });
    for (const y of [0.24, 0.16, 0.08, 0.0])
      part(new THREE.SphereGeometry(0.008, 10, 6), shade(look.trim, 0.7), body, {
        pos: tp(bs * (OPEN + 0.03), y, 0.008).toArray() as [number, number, number],
        outline: 0.08,
        shadow: false,
      });
    for (const sd of [1, -1])
      stroke(
        [tp(sd * 0.55, 0.06), tp(sd * 0.55, -0.03), tp(sd * 0.95, -0.03), tp(sd * 0.95, 0.06)],
        0.0025,
        shade(look.outfit, 0.74),
      );
    ribbedHem(-1.3, -OPEN - 0.02);
    ribbedHem(OPEN + 0.08, 1.31);
  } else if (zip) {
    // a zip-up hooded jacket open over a tee: no lapels or shirt collar
    const tee = ring(0.064, 0.009, 28);
    tee.scale(1, 1, 0.9);
    part(tee, shade(look.inner, 0.92), body, { pos: [0, 0.35, 0.008], outline: 0.12 });
    const metal = 0xb9b4ac;
    for (const sd of [1, -1]) {
      // zip teeth along each front edge
      stroke(
        [0.33, 0.2, 0.05, -0.08].map((y) => tp(sd * (OPEN - 0.012), y, 0.006)),
        0.0026,
        shade(look.outfit, 0.55),
      );
      // slanted welt pockets
      stroke(
        [tp(sd * 0.62, 0.07), tp(sd * 0.72, 0.02), tp(sd * 0.82, -0.035)],
        0.0034,
        shade(look.outfit, 0.66),
      );
    }
    // the zip pull, at the chest on the button side
    part(new THREE.BoxGeometry(0.012, 0.03, 0.005), metal, body, {
      pos: tp(bs * (OPEN - 0.012), 0.27, 0.014).toArray() as [number, number, number],
      outline: 0.1,
      shadow: false,
    });
    // seams from the shoulders down the front
    for (const sd of [1, -1])
      stroke(
        [tp(sd * 0.62, 0.335), tp(sd * 0.66, 0.2), tp(sd * 0.68, 0.1)],
        0.0018,
        shade(look.outfit, 0.8),
      );
  } else if (jacket) {
    const lapel = shade(look.outfit, 0.9);
    for (const sd of [1, -1]) {
      part(
        surf(
          (u, v, o) => {
            const y = lerp(0.338, 0.11, v);
            const w =
              0.36 *
              Math.pow(1 - v, 1.1) *
              (v < 0.16 ? 1 - 0.45 * sstep((0.16 - v) / 0.08) * u : 1);
            o.copy(tp(sd * (OPEN + w * u), y, 0.007 + 0.004 * (1 - v)));
          },
          6,
          14,
        ),
        lapel,
        body,
        { double: true, outline: 0.14 },
      );
      // lower pocket flaps
      stroke(
        [tp(sd * 0.55, -0.015), tp(sd * 0.8, -0.018), tp(sd * 1.05, -0.015)],
        0.0045,
        shade(look.outfit, 0.68),
      );
    }
    // the shirt collar (folded down, lying inside the lapels) and its stand
    collarPoints(look.inner, 0, 0.75);
    collarStand(look.inner, 0.42);
    // breast pocket
    stroke([tp(0.58, 0.205), tp(0.78, 0.21), tp(0.98, 0.205)], 0.004, shade(look.outfit, 0.68));
    // buttons on the jacket edge
    for (const y of [0.04, -0.035])
      part(new THREE.SphereGeometry(0.011, 16, 10), shade(look.trim, 0.7), body, {
        pos: tp(bs * (OPEN + 0.045), y, 0.006).toArray() as [number, number, number],
        finish: 'gloss',
        outline: 0.1,
        shadow: false,
      });
    // shirt placket and buttons
    placket(look.inner, [0.27, 0.15, 0.03]);
  } else if (shirt) {
    // the tee's crew neck inside the open collar
    const tee = ring(0.066, 0.009, 28);
    tee.scale(1, 1, 0.9);
    part(tee, shade(look.inner, 0.92), body, { pos: [0, 0.348, 0.008], outline: 0.12 });
    // camp collar lying open over the shoulders
    for (const sd of [1, -1]) {
      part(
        surf(
          (u, v, o) => {
            const y = lerp(0.352, 0.25, v);
            const w = lerp(0.55, 0.12, v) * (v < 0.2 ? 1 - 0.35 * sstep((0.2 - v) / 0.1) * u : 1);
            o.copy(tp(sd * (OPEN + w * u), y, 0.006 + 0.004 * (1 - v)));
          },
          6,
          12,
        ),
        shade(look.outfit, 0.95),
        body,
        { double: true, outline: 0.12 },
      );
    }
    // buttons down the edge, a breast pocket, a soft fold at the waist
    for (const y of [0.2, 0.12, 0.04, -0.04])
      part(new THREE.SphereGeometry(0.0065, 10, 6), 0, body, {
        mat: flat(shade(look.outfit, 0.7)),
        pos: tp(bs * (OPEN + 0.035), y, 0.006).toArray() as [number, number, number],
        outline: 0,
        shadow: false,
      });
    stroke(
      [tp(0.55, 0.22), tp(0.55, 0.15), tp(0.85, 0.15), tp(0.85, 0.22)],
      0.0022,
      shade(look.outfit, 0.72),
    );
    for (const sd of [1, -1])
      stroke(
        [tp(sd * 0.9, 0.0), tp(sd * 1.05, -0.03), tp(sd * 1.25, -0.05)],
        0.0022,
        shade(look.outfit, 0.8),
      );
  } else {
    // raglan seams from the collar to the armpits, and a ribbed hem
    for (const sd of [1, -1])
      stroke(
        [tp(sd * 0.6, 0.35), tp(sd * 1.0, 0.31), tp(sd * 1.38, 0.255)],
        0.0028,
        shade(look.outfit, 0.78),
      );
    ribbedHem();
  }

  if (jacket && !zip && look.bottom === 'trousers') {
    // belt across the opening, with a buckle
    part(
      taperTube(
        [-1, -0.5, 0, 0.5, 1].map((k) => tp(k * (OPEN + 0.04), -0.078, 0.006)),
        (t) => 0.012 * (0.55 + 0.45 * Math.sin(Math.PI * t)),
        25,
        6,
      ),
      leather,
      body,
      { finish: 'leather', outline: 0, shadow: false },
    );
    buckle(tp(0, -0.078, 0.016), 0.034, 0.026, leather);
  }

  if (look.bottom !== 'skirt') {
    // fly and front pockets, below the top's hem
    const ep = (x: number, y: number, front = true): P3 => {
      const yl = y + 0.04;
      const low = sstep(-yl / SEAT_RY / 0.75);
      const dx = x / (F.seat[0] * tw * (1 - 0.18 * low));
      const dy = yl / SEAT_RY;
      const z = F.seat[1] * Math.sqrt(Math.max(0, 1 - dx * dx - dy * dy));
      if (!front) return [x, y, z + 0.0025];
      // on the front the stitching lies on whichever is outermost: seat or front panel
      const onPanel = Math.abs(x) < PANEL_X && y < PANEL_TOP && y > panelBot(x);
      return [x, y, Math.max(z * seatFront(yl), onPanel ? panelZ(x, y) : 0) + 0.0025];
    };
    const ink = shade(look.pants, 0.72);
    // fly: a short J-stitch that ends above the crotch seam
    stroke([ep(0.014, -0.075), ep(0.014, -0.105), ep(0.005, -0.12)], 0.0022, ink, pelvis);
    for (const sd of [1, -1]) {
      stroke(
        [ep(sd * 0.075, -0.078), ep(sd * 0.1, -0.1), ep(sd * 0.128, -0.118)],
        0.0024,
        ink,
        pelvis,
      );
      // back pockets on the seat
      const bp = (x: number, y: number): P3 => {
        const q = ep(sd * x, y, false) as [number, number, number];
        return [q[0], q[1], -q[2]];
      };
      stroke(
        [
          bp(0.03, -0.085),
          bp(0.03, -0.125),
          bp(0.062, -0.134),
          bp(0.094, -0.125),
          bp(0.094, -0.085),
        ],
        0.002,
        ink,
        pelvis,
      );
    }
  }

  // neck & head
  const neck = new THREE.Group();
  neck.position.set(0, NECK_Y, 0.004);
  spine.add(neck);
  /** Paints the shade under the chin onto neck geometry whose origin is `y0` up the neck. */
  const throatShade = (g: THREE.BufferGeometry, y0: number) => {
    const p = g.attributes.position!;
    const rgb = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i += 1) {
      const up = sstep((p.getY(i) + y0 - 0.008) / 0.06);
      const front = sstep((p.getZ(i) / F.neck[0] + 0.5) / 1.2);
      const k = 1 - 0.3 * up * front;
      rgb.set([k, k * 0.97, k * 0.96], i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
    return g;
  };
  // short neck: the chin sits close above the collar. It is a little flatter front to back
  // than wide and set back, so the jaw overhangs it; the throat under the chin is in shade.
  {
    const ng = capsule(F.neck[0], F.neck[1], 0.07, 28);
    ng.scale(1, 1, 0.9);
    throatShade(ng, 0.058);
    part(ng, look.skin, neck, { pos: [0, 0.058, -0.012] });
  }
  // neck muscles, from behind the ear to the notch between the collarbones
  for (const sd of [1, -1])
    part(
      throatShade(
        taperTube(
          [
            [sd * (fem ? 0.036 : 0.042), 0.075, -0.016],
            [sd * (fem ? 0.027 : 0.032), 0.04, fem ? 0.014 : 0.018],
            [sd * 0.014, 0.012, fem ? 0.026 : 0.032],
          ],
          (t) => (fem ? 0.009 : 0.014) - 0.004 * t,
          16,
          8,
        ),
        0,
      ),
      look.skin,
      neck,
      { outline: 0, shadow: false },
    );
  if (!fem)
    part(throatShade(ellipsoid(0.008, 0.013, 0.008, 14, 10), 0.03), look.skin, neck, {
      pos: [0, 0.03, 0.04],
      outline: 0,
      shadow: false,
    });
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.036, 0);
  neck.add(headPivot);
  const head = new THREE.Group();
  // a woman's head a little smaller (hair and face are built inside it, so they follow)
  head.position.set(0, HEAD.ry * HEAD_SCALE * F.head - 0.004, 0.012);
  head.scale.setScalar(HEAD_SCALE * F.head);
  headPivot.add(head);
  /** Geometries that follow the jaw (the head, a beard, stubble). */
  const jawGeos: THREE.BufferGeometry[] = [];
  {
    // fine enough for the nose, lips and lids to hold their shape
    const g = new THREE.SphereGeometry(1, 168, 120);
    const p = g.attributes.position!;
    const v = new V3();
    const rgb = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i += 1) {
      v.set(p.getX(i), p.getY(i), p.getZ(i)).normalize();
      const r = sculpted(v);
      p.setXYZ(i, r.x, r.y, r.z);
      rgb.set(skinPaint(r, fem), i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
    weldNormals(g);
    part(g, look.skin, head);
    jawGeos.push(g);
  }
  const skinTone = (k: number) => new THREE.Color(look.skin).multiplyScalar(k).getHex();
  // ears: flat to the head, top level with the brows and lobe level with the nose base
  for (const sd of look.hairStyle === 'hijab' ? [] : [1, -1]) {
    const { p, n } = hp(sd * 1.66, -0.13, 0.002);
    const ear = new THREE.Group();
    ear.position.copy(p);
    ear.quaternion.setFromUnitVectors(ZAX, n);
    ear.rotateZ(-sd * 0.2);
    head.add(ear);
    // on this side the ear's local +x points to the back of the head
    const bk = sd;
    part(ellipsoid(0.03, 0.05, 0.011, 20, 14), look.skin, ear, {
      pos: [0, 0.01, 0.006],
      outline: 0.14,
    });
    part(ellipsoid(0.017, 0.02, 0.009, 14, 10), look.skin, ear, {
      pos: [-bk * 0.004, -0.036, 0.006],
      outline: 0.12,
    });
    // helix: the rolled outer rim, from the top front round the back down to the lobe
    const rim: P3[] = [];
    for (let i = 0; i <= 12; i += 1) {
      const a = lerp(1.9, -1.35, i / 12);
      rim.push([bk * 0.027 * Math.cos(a), 0.01 + 0.047 * Math.sin(a), 0.015]);
    }
    part(
      taperTube(rim, (t) => 0.0055 * Math.sin(Math.PI * (0.08 + 0.84 * t)) + 0.002, 24, 7),
      look.skin,
      ear,
      { outline: 0, shadow: false },
    );
    // the bowl of the ear, in shade
    part(ellipsoid(0.014, 0.024, 0.004, 14, 10), 0, ear, {
      mat: flat(skinTone(0.8)),
      pos: [-bk * 0.003, -0.004, 0.015],
      outline: 0,
      shadow: false,
    });
    if (look.earrings) {
      const e = new THREE.Group();
      e.position.set(-bk * 0.004, -0.056, 0.01);
      ear.add(e);
      part(new THREE.SphereGeometry(0.009, 12, 8), look.earrings, e, {
        mat: kit.toon(look.earrings, false, 'metal'),
        pos: [0, -0.01, 0],
        outline: 0.1,
        shadow: false,
      });
      danglers.push(e);
    }
  }
  // eyes: set in their sockets under the brow ridge, almond-shaped by the lids
  const lids: THREE.Group[] = [];
  const lowLids: THREE.Group[] = [];
  const gaze: THREE.Group[] = [];
  const ER = { x: 0.036, y: 0.03, z: 0.022 };
  const EYE = { x: 0.07, y: 0.004 };
  const irisTex = irisTexture(look.eyes);
  if (irisTex) kit.disposables.push(irisTex);
  // wet, glossy eyes: the studio lights show as reflections; a glow keeps the colours clear
  const irisMat = irisTex
    ? new THREE.MeshPhysicalMaterial({
        map: irisTex,
        transparent: true,
        roughness: 0.25,
        clearcoat: 1,
        clearcoatRoughness: 0.04,
        emissive: 0xffffff,
        emissiveMap: irisTex,
        emissiveIntensity: 0.55,
      })
    : flat(look.eyes);
  if (irisTex) kit.disposables.push(irisMat);
  const scleraMat = new THREE.MeshPhysicalMaterial({
    color: 0xf2eeea,
    roughness: 0.3,
    clearcoat: 1,
    clearcoatRoughness: 0.05,
    emissive: 0xf2eeea,
    emissiveIntensity: 0.55,
  });
  kit.disposables.push(scleraMat);
  for (const sd of [1, -1]) {
    const { p } = fp(sd * EYE.x, EYE.y, -0.004);
    const n = new V3(sd * 0.12, -0.03, 1).normalize();
    const eye = new THREE.Group();
    eye.position.copy(p);
    eye.quaternion.setFromUnitVectors(ZAX, n);
    // the outer corner sits a little higher than the inner one (more so on a woman)
    eye.rotateZ(sd * (fem ? 0.1 : 0.05));
    // slightly larger eyes on a woman, slightly smaller under a man's heavier brow
    eye.scale.setScalar(F.eye * EYE_FILM);
    head.add(eye);
    part(ellipsoid(ER.x, ER.y, ER.z, 28, 18), 0, eye, {
      mat: scleraMat,
      outline: 0,
      shadow: false,
    });
    {
      // the upper lid's shadow across the top of the eyeball, fading downward
      const sg = surf(
        (u, v, o) => {
          const ph = -Math.PI + u * 2 * Math.PI;
          const th = v * 1.5;
          o.set(
            ER.x * 1.02 * Math.sin(th) * Math.sin(ph),
            ER.y * 1.02 * Math.cos(th),
            ER.z * 1.15 * Math.sin(th) * Math.cos(ph),
          );
        },
        24,
        10,
        true,
      );
      const rgba = new Float32Array(25 * 11 * 4);
      for (let i = 0; i <= 10; i += 1)
        for (let j = 0; j <= 24; j += 1)
          rgba.set([1, 1, 1, 1 - sstep(((i / 10) * 1.5 - 0.9) / 0.42)], (i * 25 + j) * 4);
      sg.setAttribute('color', new THREE.BufferAttribute(rgba, 4));
      part(sg, 0, eye, { mat: kit.glaze(0x2a1712, 0.26, true), outline: 0, shadow: false });
      // the pink inner corner
      part(ellipsoid(0.0058, 0.0048, 0.004, 10, 8), 0, eye, {
        mat: flat(new THREE.Color(look.skin).lerp(new THREE.Color(0xd9857c), 0.55).getHex()),
        pos: [-sd * ER.x * 0.87, -0.003, ER.z * 0.52],
        outline: 0,
        shadow: false,
      });
    }
    const fl = new V3(0, -0.12, 1).normalize().applyQuaternion(eye.quaternion.clone().invert());
    const s = 1 / Math.sqrt((fl.x / ER.x) ** 2 + (fl.y / ER.y) ** 2 + (fl.z / ER.z) ** 2);
    const ip = fl.clone().multiplyScalar(s);
    const q = new THREE.Quaternion().setFromUnitVectors(ZAX, fl);
    const g = new THREE.Group();
    eye.add(g);
    gaze.push(g);
    // the iris: a shallow dome (the cornea's bulge) carrying a painted iris and pupil
    const iris = part(dome(0.0172, 0.0044), 0, g, {
      mat: irisMat,
      outline: 0,
      shadow: false,
    });
    iris.position.copy(ip).addScaledVector(fl, -0.0026);
    iris.quaternion.copy(q);
    // catch-lights on the cornea: the key light, and a fainter bounce opposite it
    const hl = part(new THREE.SphereGeometry(0.0027, 12, 8), 0, g, {
      mat: flat(0xffffff),
      outline: 0,
      shadow: false,
    });
    hl.position.copy(ip).add(new V3(0.0048, 0.0052, 0.0024));
    const hl2 = part(new THREE.SphereGeometry(0.0013, 10, 6), 0, g, {
      mat: kit.glaze(0xffffff, 0.7),
      outline: 0,
      shadow: false,
    });
    hl2.position.copy(ip).add(new V3(-0.0045, -0.005, 0.002));
    // lower lid: a skin cap under the eye that the cheeks push up on a smile
    // Lids are built on a unit sphere inside a group scaled to the eye, so rotating them keeps
    // them on the eye's surface (a rotated flattened cap would leave the eye's edges showing).
    const low = new THREE.Group();
    {
      const LL = { x: ER.x * 1.06, y: ER.y * 1.06, z: ER.z * 1.5 };
      const box = new THREE.Group();
      box.scale.set(LL.x, LL.y, LL.z);
      eye.add(box);
      box.add(low);
      const TL = 0.9;
      part(
        surf(
          (u, v, o) => {
            const ph = -Math.PI + u * 2 * Math.PI;
            const th = Math.PI - v * TL;
            o.set(Math.sin(th) * Math.sin(ph), Math.cos(th), Math.sin(th) * Math.cos(ph));
          },
          32,
          8,
          true,
        ),
        look.skin,
        low,
        { double: true, outline: 0, shadow: false },
      );
      const edge: P3[] = [];
      for (let i = 0; i <= 10; i += 1) {
        const ph = -1.1 + (i / 10) * 2.2;
        const th = Math.PI - TL;
        edge.push([
          1.01 * Math.sin(th) * Math.sin(ph),
          Math.cos(th),
          1.03 * Math.sin(th) * Math.cos(ph),
        ]);
      }
      part(
        taperTube(edge, (t) => (0.0004 + 0.0006 * Math.sin(Math.PI * t)) / LL.y, 16, 5),
        0,
        low,
        { mat: flat(skinTone(fem ? 0.6 : 0.7)), outline: 0, shadow: false },
      );
    }
    low.rotation.x = LIDS.low;
    lowLids.push(low);
    const lid = new THREE.Group();
    const LR = { x: ER.x * 1.1, y: ER.y * 1.1, z: ER.z * 1.55 };
    {
      const box = new THREE.Group();
      box.scale.set(LR.x, LR.y, LR.z);
      eye.add(box);
      box.add(lid);
    }
    // the upper lid rests over the top of the iris, as in a relaxed adult eye
    const TH = 1.45;
    part(
      surf(
        (u, v, o) => {
          const ph = -Math.PI + u * 2 * Math.PI;
          const th = v * TH;
          o.set(Math.sin(th) * Math.sin(ph), Math.cos(th), Math.sin(th) * Math.cos(ph));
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
        1.02 * Math.sin(TH) * Math.sin(ph),
        Math.cos(TH),
        1.05 * Math.sin(TH) * Math.cos(ph),
      ]);
    }
    part(
      taperTube(
        lash,
        (t) => ((fem ? 0.0022 : 0.001) + (fem ? 0.0012 : 0.0008) * Math.sin(Math.PI * t)) / LR.y,
        24,
        6,
      ),
      0,
      lid,
      { mat: flat(0x1c120c), outline: 0, shadow: false },
    );
    if (fem) {
      const oc = toV(sd > 0 ? lash[12]! : lash[0]!);
      part(
        taperTube(
          [
            oc,
            [oc.x + (sd * 0.008) / LR.x, oc.y + 0.003 / LR.y, oc.z - 0.002 / LR.z],
            [oc.x + (sd * 0.013) / LR.x, oc.y + 0.008 / LR.y, oc.z - 0.005 / LR.z],
          ],
          (t) => (0.002 * (1 - t)) / LR.y,
          10,
          6,
        ),
        0,
        lid,
        { mat: flat(0x1c120c), outline: 0, shadow: false },
      );
    }
    lid.rotation.x = LIDS.open;
    lids.push(lid);
    // crease of the upper lid, in the socket under the brow
    part(
      taperTube(
        [0, 0.25, 0.5, 0.75, 1].map(
          (t) =>
            fp(
              sd * (EYE.x - 0.033 + 0.068 * t),
              EYE.y + 0.03 + 0.008 * Math.sin(Math.PI * t) - 0.004 * t,
              0.002,
            ).p,
        ),
        (t) => 0.0017 * Math.sin(Math.PI * t),
        16,
        5,
      ),
      0,
      head,
      { mat: flat(skinTone(0.74)), outline: 0, shadow: false },
    );
    if (look.glasses) {
      const fr = ring(0.043, 0.0045, 32);
      fr.rotateX(Math.PI / 2);
      const gl = part(fr, look.glasses, head, {
        mat: kit.toon(look.glasses, false, 'gloss'),
        outline: 0,
        shadow: false,
      });
      gl.position.copy(fp(sd * EYE.x, EYE.y, 0.032).p);
      gl.quaternion.setFromUnitVectors(ZAX, n);
      if (sd > 0)
        part(
          taperTube(
            [fp(0.028, 0.012, 0.036).p, fp(0, 0.018, 0.03).p, fp(-0.028, 0.012, 0.036).p],
            () => 0.0035,
            10,
            6,
          ),
          look.glasses,
          head,
          { mat: kit.toon(look.glasses, false, 'gloss'), outline: 0, shadow: false },
        );
      part(
        taperTube(
          [
            fp(sd * 0.112, 0.01, 0.028).p,
            hp(sd * 1.0, 0.01, 0.022).p,
            hp(sd * 1.45, -0.02, 0.01).p,
          ],
          () => 0.0035,
          10,
          6,
        ),
        look.glasses,
        head,
        { mat: kit.toon(look.glasses, false, 'gloss'), outline: 0, shadow: false },
      );
    }
  }
  // brows lie on the brow ridge, full at the inner end and tapering outward
  const browColor = new THREE.Color(look.hairStyle === 'hijab' ? '#3A2418' : look.hair)
    .multiplyScalar(0.7)
    .getHex();
  const brows: THREE.Group[] = [];
  for (const sd of [1, -1]) {
    const pts: THREE.Vector3[] = [];
    const ups: THREE.Vector3[] = [];
    for (let i = 0; i <= 8; i += 1) {
      const t = i / 8;
      // a woman's brow is finer and arches higher toward the outer third
      const r = fp(
        sd * (0.026 + 0.1 * t),
        0.05 + (fem ? 0.017 : 0.01) * Math.sin(Math.PI * (0.15 + 0.85 * t)) - 0.006 * t,
        0.0012,
      );
      pts.push(r.p);
      ups.push(r.n);
    }
    const c = pts[4]!.clone();
    const g = new THREE.Group();
    g.position.copy(c);
    head.add(g);
    // lying flat on the brow ridge like hair, not a round rod
    part(
      lockGeo(
        pts.map((p) => p.clone().sub(c)),
        ups,
        (t) =>
          (fem ? 0.0018 : 0.0028) +
          (fem ? 0.004 : 0.005) * Math.pow(1 - t, 0.7) * Math.min(1, t * 6 + 0.35),
        () => 0.0022,
        24,
        8,
      ),
      browColor,
      g,
      { outline: 0, shadow: false },
    );
    brows.push(g);
  }
  // nose detailing: alar creases around each wing, a soft highlight on the bridge and tip
  const nw = noseWidth();
  {
    // the crease where each wing meets the cheek: short and faint, the shading does the rest
    for (const sd of [1, -1])
      part(
        taperTube(
          [
            fp(sd * 0.033 * nw, NOSE_TIP_Y + 0.004, 0.0006).p,
            fp(sd * 0.0365 * nw, NOSE_TIP_Y - 0.007, 0.0006).p,
            fp(sd * 0.029 * nw, NOSE_TIP_Y - 0.016, 0.0006).p,
          ],
          (t) => 0.0011 * Math.sin(Math.PI * (0.1 + 0.9 * t)),
          12,
          5,
        ),
        0,
        head,
        { mat: flat(skinTone(0.78)), outline: 0, shadow: false },
      );
    // a soft sheen on the tip of the nose
    const tip = fp(0.003, NOSE_TIP_Y + 0.006, 0.001);
    const tipM = new THREE.Mesh(
      ellipsoid(0.006, 0.0045, 0.0012, 12, 6),
      kit.glaze(new THREE.Color(look.skin).lerp(new THREE.Color(0xffffff), 0.35).getHex(), 0.3),
    );
    geos.push(tipM.geometry);
    tipM.position.copy(tip.p);
    tipM.lookAt(tip.p.clone().add(tip.n));
    head.add(tipM);
  }
  // nostrils, smile lines, a touch of colour on the cheeks, freckles
  {
    for (const sd of [1, -1]) {
      // nostrils: tucked under the wings, so they show from below more than from the front
      const r = fp(sd * 0.0135 * nw, NOSE_TIP_Y - 0.021, 0.0003);
      const no = part(ellipsoid(0.0056 * nw, 0.0034, 0.0012, 10, 6), 0, head, {
        mat: flat(skinTone(0.42)),
        outline: 0,
        shadow: false,
      });
      no.position.copy(r.p);
      no.quaternion.setFromUnitVectors(ZAX, r.n);
      no.rotateZ(sd * 0.4);
      // a faint fold from the nose toward the mouth corner, on men only
      if (!fem)
        part(
          taperTube(
            [
              fp(sd * 0.04, -0.1, 0.0008).p,
              fp(sd * 0.052, -0.122, 0.0008).p,
              fp(sd * 0.06, -0.142, 0.0008).p,
            ],
            (t) => 0.0011 * Math.sin(Math.PI * t),
            12,
            5,
          ),
          0,
          head,
          { mat: flat(skinTone(0.88)), outline: 0, shadow: false },
        );
      if (look.freckles)
        for (let j = 0; j < 4; j += 1) {
          const f = fp(sd * (0.07 + 0.022 * j), -0.04 - 0.012 * (j % 2) - 0.006 * j, 0.002).p;
          part(new THREE.SphereGeometry(0.0032, 8, 6), 0, head, {
            mat: flat(skinTone(0.72)),
            pos: [f.x, f.y, f.z],
            outline: 0,
            shadow: false,
          });
        }
    }
    // A beard, or on men a shadow of stubble: a shell over the jaw whose coverage fades smoothly
    // at its edges (sideburns, the cheek line, round the lips), so it has no hard cut-outs.
    if (look.beard || !fem) {
      const full = !!look.beard;
      const yawRange = 1.56;
      const cover = (yaw: number, p: THREE.Vector3) => beardCover(yaw, p, full);
      /** Coverage at each vertex of the last shell, in vertex order. */
      let coverage: number[] = [];
      const shell = (thick: (m: number, p: THREE.Vector3) => number, us: number, vs: number) => {
        coverage = [];
        return surf(
          (u, v, o) => {
            const yaw = (u * 2 - 1) * yawRange;
            const pitch = lerp(0.2, -1.2, v);
            const b = hp(yaw, pitch);
            const m = cover(yaw, b.p);
            coverage.push(m);
            // uncovered skin: tuck the shell just under the surface, so its edge is a clean curve
            o.copy(b.p).addScaledVector(b.n, m > 0.01 ? thick(m, b.p) : -0.004);
          },
          us,
          vs,
        );
      };
      if (full) {
        const beardThick = (m: number, p: THREE.Vector3) => {
          // fuller over the chin and along the jaw, thin on the cheeks and upper lip
          const chin = g2(p.x, 0.1) * sstep((-0.16 - p.y) / 0.07);
          const jaw = sstep((-0.08 - p.y) / 0.08);
          return m * (0.006 + 0.008 * jaw + 0.016 * chin) - 0.003 * (1 - m);
        };
        const beard = part(shell(beardThick, 120, 56), look.hair, head, {
          double: true,
          outline: 0.08,
          shadow: false,
        });
        jawGeos.push(beard.geometry);
        // strands combed down the beard, in a darker and a lighter shade, for texture
        let seed = 7;
        const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
        const dark: THREE.BufferGeometry[] = [];
        const light: THREE.BufferGeometry[] = [];
        for (let i = 0; i < 260 && dark.length + light.length < 150; i += 1) {
          const yaw = (rnd() * 2 - 1) * 1.45;
          const pitch = lerp(0.1, -1.05, rnd());
          const start = hp(yaw, pitch);
          if (cover(yaw, start.p) < 0.85) continue;
          const pts: THREE.Vector3[] = [];
          for (let k = 0; k <= 4; k += 1) {
            // down and a little toward the chin
            const yw = yaw * (1 - 0.06 * k);
            const pt = pitch - 0.055 * k;
            const r = hp(yw, pt);
            if (cover(yw, r.p) < 0.6) break;
            pts.push(r.p.addScaledVector(r.n, beardThick(1, r.p) + 0.0008));
          }
          if (pts.length < 3) continue;
          (rnd() < 0.6 ? dark : light).push(
            taperTube(pts, (t) => 0.0022 * Math.sin(Math.PI * (0.08 + 0.84 * t)), 10, 4),
          );
        }
        const bLo = srgbShade(look.hair, 0.75);
        const bHi = srgbShade(look.hair, 1.25, 0.05);
        for (const [set, color] of [
          [dark, bLo],
          [light, bHi],
        ] as const)
          if (set.length) {
            const m = part(mergeTubes(set), color, head, { outline: 0, shadow: false });
            jawGeos.push(m.geometry);
          }
        // mustache: two locks over the upper lip, parted under the nose, ends curving down
        for (const sd of [1, -1]) {
          const path = [0.004, 0.025, 0.045, 0.062, 0.072].map((x, i) =>
            fp(sd * x, -0.121 - (i >= 3 ? (i - 2) * 0.008 : 0), 0.004),
          );
          part(
            lockGeo(
              path.map((r) => r.p),
              path.map((r) => r.n),
              (t) => 0.011 * Math.sin(Math.PI * (0.18 + 0.8 * t)) + 0.002,
              (t) => 0.0055 * Math.sin(Math.PI * (0.12 + 0.86 * t)) + 0.001,
              18,
              8,
            ),
            look.hair,
            head,
            { outline: 0.08, shadow: false },
          );
        }
      } else {
        // stubble fades in from its edges: the coverage is the vertex alpha
        const mat = new THREE.MeshToonMaterial({
          color: new THREE.Color(look.hair).lerp(new THREE.Color(look.skin), 0.4),
          transparent: true,
          opacity: 0.22,
          depthWrite: false,
          vertexColors: true,
        });
        kit.disposables.push(mat);
        const sg = shell((m) => 0.0012 + 0.0004 * m, 96, 40);
        const rgba = new Float32Array(coverage.length * 4);
        coverage.forEach((m, i) => rgba.set([1, 1, 1, m], i * 4));
        sg.setAttribute('color', new THREE.BufferAttribute(rgba, 4));
        const stubble = part(sg, 0, head, { mat, outline: 0, shadow: false });
        stubble.renderOrder = 1;
        jawGeos.push(stubble.geometry);
      }
    }
  }
  // mouth: rebuilt for every expression and mouth shape (see face.logic.ts)
  // face.logic lays the mouth out by yaw and pitch; `mp` moves that layout onto this face so the
  // closed mouth sits at MOUTH_Y and its corners at MOUTH_HALF.
  const pitchAt = (yaw: number, y: number) => {
    let lo = -1.4;
    let hi = 0.4;
    for (let i = 0; i < 40; i += 1) {
      const mid = (lo + hi) / 2;
      if (hp(yaw, mid).p.y > y) hi = mid;
      else lo = mid;
    }
    return (lo + hi) / 2;
  };
  const mouthShift = pitchAt(0, MOUTH_Y) - MOUTH_PITCH;
  let cornerYaw = 0.25;
  {
    let lo = 0.05;
    let hi = 1.2;
    for (let i = 0; i < 40; i += 1) {
      const mid = (lo + hi) / 2;
      if (hp(mid, MOUTH_PITCH + mouthShift).p.x > MOUTH_HALF) hi = mid;
      else lo = mid;
    }
    cornerYaw = (lo + hi) / 2;
  }
  const mouthYaw = cornerYaw / 0.25;
  const mp = (yaw: number, pitch: number, lift = 0) => hp(yaw * mouthYaw, pitch + mouthShift, lift);
  const lipInk = new THREE.Color(look.skin)
    .multiplyScalar(0.42)
    .lerp(new THREE.Color(0x5a2420), 0.4);
  const mouthParts = {
    hole: flat(0x4a1610),
    teeth: flat(0xfbf8f2),
    tongue: flat(0xd9645e),
    line: flat(lipInk.getHex()),
    hint: flat(new THREE.Color(look.skin).multiplyScalar(0.78).getHex()),
  };
  // lip colour: the skin, redder and a little deeper (men), or a soft rose (women)
  const lipColor = mixHex(look.skin, fem ? '#C4525E' : '#A8564C', fem ? 0.58 : 0.4);
  const lipMat = kit.toon(lipColor, true, 'silk');
  const mouthMeshes = {} as Record<
    'hole' | 'teeth' | 'tongue' | 'lipU' | 'lipL' | 'upper' | 'dimpleL' | 'dimpleR',
    THREE.Mesh
  >;
  for (const k of [
    'hole',
    'teeth',
    'tongue',
    'lipU',
    'lipL',
    'upper',
    'dimpleL',
    'dimpleR',
  ] as const) {
    const mat =
      k === 'hole' || k === 'teeth' || k === 'tongue'
        ? mouthParts[k]
        : k === 'lipU' || k === 'lipL'
          ? lipMat
          : k.startsWith('dimple')
            ? mouthParts.hint
            : mouthParts.line;
    const m = new THREE.Mesh(new THREE.BufferGeometry(), mat);
    // the opening draws first, then teeth and tongue, then the lips on top; each layer is also
    // nudged toward the camera so they never fight over the same depth
    const layer = k === 'hole' ? 1 : k === 'teeth' || k === 'tongue' ? 2 : k === 'upper' ? 4 : 3;
    m.renderOrder = layer;
    mat.polygonOffset = true;
    mat.polygonOffsetFactor = -2 * layer;
    mat.polygonOffsetUnits = -2 * layer;
    head.add(m);
    mouthMeshes[k] = m;
  }
  kit.disposables.push({
    dispose: () => {
      for (const m of Object.values(mouthMeshes)) m.geometry.dispose();
    },
  });
  const setGeo = (m: THREE.Mesh, g: THREE.BufferGeometry | null) => {
    m.geometry.dispose();
    m.geometry = g ?? new THREE.BufferGeometry();
    m.visible = !!g;
  };
  /** A strip between two pitch curves across the mouth, lifted off the skin. */
  const strip = (
    rows: { yaw: number; a: number; b: number }[],
    lift: number,
  ): THREE.BufferGeometry | null => {
    if (!rows.some((r) => r.a - r.b > 0.002)) return null;
    // several steps between the two curves, each on the face's surface, so the lips' relief
    // underneath never pokes through the opening
    const NV = 4;
    const pos: number[] = [];
    const idx: number[] = [];
    rows.forEach((r, i) => {
      const b = Math.min(r.a, r.b);
      for (let k = 0; k <= NV; k += 1) {
        const q = mp(r.yaw, lerp(r.a, b, k / NV), lift).p;
        pos.push(q.x, q.y, q.z);
      }
      if (i > 0)
        for (let k = 0; k < NV; k += 1) {
          const a = (i - 1) * (NV + 1) + k;
          const c = a + NV + 1;
          idx.push(a, a + 1, c, a + 1, c + 1, c);
        }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    return g;
  };
  // chin: vertices below the lower lip move down as the jaw opens
  const jawBase = jawGeos.map((g) => (g.attributes.position!.array as Float32Array).slice());
  let jawOpen = 0;
  const moveJaw = (open: number, lowerPitch: number) => {
    if (Math.abs(open - jawOpen) < 0.01 && open > 0) return;
    if (open === 0 && jawOpen === 0) return;
    jawOpen = open;
    const drop = jawDrop(open);
    const yLow = mp(0, lowerPitch).p.y;
    jawGeos.forEach((g, gi) => {
      const base = jawBase[gi]!;
      const p = g.attributes.position!;
      const arr = p.array as Float32Array;
      for (let i = 0; i < p.count; i += 1) {
        const y = base[i * 3 + 1]!;
        const z = base[i * 3 + 2]!;
        const w = drop > 0 ? sstep((yLow - 0.004 - y) / 0.05) * sstep((z + 0.02) / 0.14) : 0;
        arr[i * 3 + 1] = y - drop * w;
      }
      p.needsUpdate = true;
    });
  };
  let mouthKey = '';
  const shapeMouth = (s: MouthState) => {
    const key = [s.open, s.wide, s.round, s.smile, s.teeth, s.tongue, s.tuck]
      .map((v) => v.toFixed(2))
      .join('|');
    if (key === mouthKey) return;
    mouthKey = key;
    const { rows } = mouthRows(s);
    const open = rows.some((r) => r.upper - r.lower > 0.006);
    setGeo(
      mouthMeshes.hole,
      strip(
        rows.map((r) => ({ yaw: r.yaw, a: r.upper, b: r.lower })),
        0.0015,
      ),
    );
    setGeo(
      mouthMeshes.teeth,
      strip(
        rows.slice(2, -2).map((r) => ({ yaw: r.yaw, a: r.upper, b: r.teethBottom })),
        0.003,
      ),
    );
    setGeo(
      mouthMeshes.tongue,
      strip(
        rows.slice(3, -3).map((r) => ({ yaw: r.yaw, a: r.tongueTop, b: r.lower })),
        0.0022,
      ),
    );
    // lips: two shaded bodies of lip colour (fuller on a woman), the upper with a cupid's bow,
    // rounded proud of the skin and tapering to the corners; they thin as the mouth opens
    const lip = (up: boolean) => {
      const NV = 4;
      const pos: number[] = [];
      const idx: number[] = [];
      rows.forEach((r, i) => {
        const x = -1 + (2 * i) / (rows.length - 1);
        const h = lipHeights(x, s, F.lips);
        const edge = up ? r.upper : r.lower;
        const hh = up ? h.upper : -h.lower;
        const body = Math.sqrt(Math.max(0, 1 - x * x));
        for (let k = 0; k <= NV; k += 1) {
          const v = k / NV;
          // an open jaw carries the lower lip down and forward with it
          const lift =
            0.002 +
            (up ? 0 : 0.004 * clamp01(s.open)) +
            (up ? 0.0034 : 0.005) * F.lips * body * Math.sin(Math.PI * (0.2 + 0.8 * v));
          const q = mp(r.yaw, edge + hh * v, lift).p;
          pos.push(q.x, q.y, q.z);
        }
        if (i > 0)
          for (let k = 0; k < NV; k += 1) {
            const a = (i - 1) * (NV + 1) + k;
            const b = a + NV + 1;
            if (up) idx.push(a, b, a + 1, b, b + 1, a + 1);
            else idx.push(a, a + 1, b, b, a + 1, b + 1);
          }
      });
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setIndex(idx);
      g.computeVertexNormals();
      return g;
    };
    setGeo(mouthMeshes.lipU, lip(true));
    setGeo(mouthMeshes.lipL, lip(false));
    // the line where closed lips meet, a little deeper at the corners
    setGeo(
      mouthMeshes.upper,
      open
        ? null
        : taperTube(
            rows.map((r) => mp(r.yaw, r.upper, 0.0042).p),
            (t) => 0.0011 + 0.0007 * Math.abs(2 * t - 1) ** 3,
            30,
            6,
          ),
    );
    const mid = rows[rows.length >> 1]!;
    // smile dimples at the corners
    const first = rows[0]!;
    const last = rows[rows.length - 1]!;
    for (const [k, r, sd] of [
      ['dimpleL', last, 1],
      ['dimpleR', first, -1],
    ] as const) {
      setGeo(
        mouthMeshes[k],
        s.smile > 0.55 && s.round < 0.3
          ? taperTube(
              [
                mp(r.yaw + sd * 0.025, r.upper + 0.03, 0.002).p,
                mp(r.yaw + sd * 0.05, r.upper + 0.005, 0.002).p,
                mp(r.yaw + sd * 0.035, r.upper - 0.025, 0.002).p,
              ],
              (t) => 0.0022 * Math.sin(Math.PI * t),
              12,
              6,
            )
          : null,
      );
    }
    moveJaw(Math.max(0, s.open), mid.lower);
  };
  shapeMouth(CLOSED_MOUTH);

  // hair is glossy; headwear (hijab, cap, beanie) in the accent colour is cloth
  const hairPart: PartFn = (g, c, p, o = {}) =>
    part(g, c, p, {
      finish:
        look.accent && c === look.accent && c !== look.hair && look.hairStyle !== 'mohawk'
          ? 'cloth'
          : 'hair',
      ...o,
    });
  buildHair(look, head, hairPart, danglers);

  // arms and hands
  const arms: ArmRig[] = [];
  const shoulderY = SHOULDER_Y;
  // an open shirt has its sleeves rolled to the elbow
  /**
   * A bare forearm from the elbow (radius `r0`, rounded so it blends with the upper arm)
   * swelling a little below the elbow, then slimming to an oval wrist that ends inside the
   * palm instead of as a round stump on top of it.
   */
  const bareForearm = (r0: number) => {
    const rw = 0.027 * F.hand;
    const end = FOREARM + 0.012;
    const pts: THREE.Vector2[] = [];
    for (let i = 0; i <= 6; i += 1) {
      const a = (i / 6) * (Math.PI / 2);
      pts.push(new THREE.Vector2(r0 * Math.sin(a) + 1e-4, r0 * Math.cos(a)));
    }
    for (let i = 1; i <= 16; i += 1) {
      const t = i / 16;
      const swell = 1 + 0.07 * Math.sin(Math.PI * Math.min(1, t / 0.55));
      const r = lerp(r0, rw, sstep((t - 0.12) / 0.88)) * swell;
      pts.push(new THREE.Vector2(r, -end * t));
    }
    pts.push(
      new THREE.Vector2(rw * 0.6, -end - rw * 0.4),
      new THREE.Vector2(1e-4, -end - rw * 0.5),
    );
    // the lathe winds bottom to top (as `capsule` does) so the faces point outward
    const g = new THREE.LatheGeometry(pts.reverse(), 22);
    // round at the elbow, flattened front to back (x) toward the wrist like the palm
    const p = g.attributes.position!;
    for (let i = 0; i < p.count; i += 1) {
      const t = clamp01(-p.getY(i) / end);
      p.setX(i, p.getX(i) * lerp(1, 0.74, sstep((t - 0.3) / 0.7)));
      p.setZ(i, p.getZ(i) * lerp(1, 1.08, sstep((t - 0.3) / 0.7)));
    }
    weldNormals(g);
    return g;
  };
  const rolled = look.top === 'shirt';
  // polos and tees: the sleeve ends half way down the upper arm
  const short = SHORT_SLEEVES.has(look.top);
  for (const sd of [1, -1]) {
    const sh = new THREE.Group();
    sh.position.set(sd * F.shoulderX * bw * TOP_SLIM, shoulderY, -0.012);
    sh.rotation.order = 'ZXY';
    spine.add(sh);
    // a vest's arms are the shirt's sleeves
    const sleeve = look.top === 'vest' ? look.inner : (look.sleeves ?? look.outfit);
    // deltoid, then the upper arm tapering to the elbow
    // set a little low and inward so its top meets the shoulder line instead of a bump above it
    const dr = F.deltoid * bw;
    part(ellipsoid(dr * 0.96, dr * 1.0, dr, 22, 16), sleeve, sh, {
      pos: [-sd * 0.008, -0.027, 0],
    });
    if (look.top !== 'pullover' && look.top !== 'turtleneck')
      // the armhole seam of a set-in sleeve, over the shoulder and down front and back
      stroke(
        Array.from({ length: 11 }, (_, i): P3 => {
          const a = -2.1 + (i / 10) * 4.2;
          return [
            -sd * (0.014 + 0.012 * Math.abs(Math.sin(a))),
            -0.027 + (dr + 0.0012) * Math.cos(a),
            (dr + 0.0012) * Math.sin(a),
          ];
        }),
        0.0017,
        shade(sleeve, 0.8),
        sh,
      );
    if (short) {
      const sl = UPPER_ARM * 0.42;
      const r1 = F.upperArm[0] * bw;
      const r2 = lerp(F.upperArm[0], F.upperArm[1], 0.42) + 0.006;
      part(upperArmGeo(r1 * 0.9, F.upperArm[1] * 0.9, UPPER_ARM, 0.12, 20), look.skin, sh);
      part(upperArmGeo(r1, r2, sl, 0.1), sleeve, sh);
      // hem band in the trim colour
      part(capsule(r2 + 0.001, r2 + 0.001, 0.012, 22, 3), look.trim, sh, {
        pos: [0, -sl + 0.006, 0],
        outline: 0.12,
      });
    } else part(upperArmGeo(F.upperArm[0] * bw, F.upperArm[1], UPPER_ARM), sleeve, sh);
    const el = new THREE.Group();
    el.position.set(0, -UPPER_ARM, 0);
    el.rotation.order = 'XZY';
    sh.add(el);
    if (short) {
      // starts at the upper arm's end radius so the elbow is one smooth joint
      part(bareForearm(F.upperArm[1] * 0.9), look.skin, el);
    } else if (rolled) {
      part(bareForearm(F.bareForearm[0]), look.skin, el);
      // the rolled cuff just below the elbow
      const cr = F.upperArm[1] + 0.006;
      part(capsule(cr, cr - 0.002, 0.05, 22, 5), sleeve, el, { pos: [0, 0.005, 0] });
      stroke(
        [0, 0.6, 1.2, 1.8, 2.4, 3.0, 3.6, 4.2, 4.8, 5.4, 6.0, 6.3].map((a): P3 => [
          (cr + 0.0005) * Math.sin(a),
          -0.022,
          (cr + 0.0005) * Math.cos(a),
        ]),
        0.0022,
        shade(sleeve, 0.74),
        el,
      );
    } else {
      part(capsule(F.forearm[0], F.forearm[1], FOREARM - 0.05), sleeve, el);
      // folds in the crook of the elbow
      const fr = F.forearm[0] + 0.0005;
      for (const [y, w] of [
        [-0.018, 0.026],
        [-0.036, 0.019],
      ] as const)
        stroke(
          [
            [-w, y, Math.sqrt(fr ** 2 - w * w)],
            [0, y - 0.007, fr],
            [w, y, Math.sqrt(fr ** 2 - w * w)],
          ],
          0.0022,
          shade(sleeve, 0.74),
          el,
        );
      // the cuff: an open band round the wrist, not a ball on the end of the sleeve
      const cr = F.forearm[1] + 0.0035;
      const band = (r: number, y0: number, y1: number, color: string | number) =>
        part(new THREE.CylinderGeometry(r, r * 0.97, y0 - y1, 22, 1, true), color, el, {
          pos: [0, (y0 + y1) / 2, 0],
          double: true,
          outline: 0.14,
        });
      if (blazer) {
        // the jacket sleeve ends plain, with a finger's width of shirt cuff showing below it
        band(cr, -(FOREARM - 0.05), -(FOREARM - 0.014), shade(sleeve, 0.96));
        band(cr - 0.004, -(FOREARM - 0.02), -(FOREARM + 0.002), look.inner);
        for (const y of [0.03, 0.019])
          part(new THREE.SphereGeometry(0.0038, 8, 6), shade(look.trim, 0.7), el, {
            pos: [sd * (cr + 0.0008) * 0.5, -(FOREARM - y), -(cr + 0.0008) * 0.87],
            outline: 0,
            shadow: false,
          });
      } else if (look.top === 'vest' || tucked) {
        const cloth = look.top === 'vest' ? look.inner : look.outfit;
        band(cr, -(FOREARM - 0.045), -(FOREARM - 0.004), shade(cloth, 0.95));
        stroke(
          Array.from({ length: 13 }, (_, i): P3 => {
            const a = (i / 12) * Math.PI * 2;
            return [(cr + 0.0006) * Math.sin(a), -(FOREARM - 0.043), (cr + 0.0006) * Math.cos(a)];
          }),
          0.0015,
          shade(cloth, 0.78),
          el,
        );
        part(new THREE.SphereGeometry(0.0036, 8, 6), shade(cloth, 0.66), el, {
          pos: [sd * (cr + 0.0008), -(FOREARM - 0.024), 0],
          outline: 0,
          shadow: false,
        });
      } else {
        // a knit cuff, gathered a little tighter than the sleeve, with ribs
        band(cr - 0.001, -(FOREARM - 0.05), -(FOREARM - 0.006), look.trim);
        for (let i = 0; i < 10; i += 1) {
          const a = (i / 10) * Math.PI * 2;
          const x = cr * Math.sin(a);
          const z = cr * Math.cos(a);
          stroke(
            [
              [x, -(FOREARM - 0.047), z],
              [x, -(FOREARM - 0.028), z],
              [x * 0.97, -(FOREARM - 0.009), z * 0.97],
            ],
            0.0014,
            shade(look.trim, 0.8),
            el,
          );
        }
      }
    }
    if (sd > 0 && (short || rolled)) {
      // a wristwatch on the left wrist (a slimmer one on a woman): strap, case and dial
      const rw = 0.027 * F.hand;
      const wy = -(FOREARM - 0.022);
      const strap = ring(rw * 1.08, fem ? 0.0032 : 0.0045, 24);
      strap.scale(0.82, fem ? 1.6 : 2, 1.12);
      part(strap, leather, el, { pos: [0, wy, 0], outline: 0.1 });
      const cs = fem ? 0.0085 : 0.011;
      const face = new THREE.CylinderGeometry(cs, cs, 0.005, 20);
      face.rotateZ(Math.PI / 2);
      part(face, '#C9CED6', el, { pos: [rw * 0.9, wy, 0], outline: 0.1, shadow: false });
      const dial = new THREE.CylinderGeometry(cs * 0.78, cs * 0.78, 0.0054, 20);
      dial.rotateZ(Math.PI / 2);
      part(dial, 0, el, {
        mat: flat(0x1d2430),
        pos: [rw * 0.9 + 0.0004, wy, 0],
        outline: 0,
        shadow: false,
      });
    }
    const hand = new THREE.Group();
    hand.position.set(0, -FOREARM, 0);
    hand.rotation.order = 'YXZ';
    // a man's hand larger and squarer, a woman's smaller with slender fingers
    hand.scale.setScalar(F.hand);
    el.add(hand);
    // palm: thin front to back (x), wide across (z), squarish, narrower at the wrist than
    // across the knuckles
    {
      const pg = new THREE.SphereGeometry(1, 26, 18);
      const p = pg.attributes.position!;
      const sq = (v: number) => Math.sign(v) * Math.pow(Math.abs(v), 0.72);
      for (let i = 0; i < p.count; i += 1) {
        const x = p.getX(i);
        const y = p.getY(i);
        const z = p.getZ(i);
        // y = +1 at the wrist, -1 at the knuckles
        const w = lerp(1.02, 0.72, sstep((y + 0.1) / 1.1));
        p.setXYZ(i, x * 0.019 * F.finger, sq(y) * 0.048, sq(z) * 0.04 * w);
      }
      weldNormals(pg);
      part(pg, look.skin, hand, { pos: [0, -0.044, 0.002] });
      // the thumb's pad (thenar), on the palm side by the thumb
      part(ellipsoid(0.012 * F.finger, 0.027, 0.015, 16, 12), look.skin, hand, {
        pos: [-sd * 0.006, -0.036, 0.026],
        rot: [0.25, 0, 0],
        outline: 0.12,
      });
    }
    // nails on the back of each finger (the palm faces -sd x): clear on a man, a soft
    // rose polish on a woman
    const nailColor = new THREE.Color(look.skin)
      .lerp(new THREE.Color(fem ? 0xc76f7c : 0xf3dcd2), fem ? 0.45 : 0.25)
      .getHex();
    const nail = (parent: THREE.Object3D, r: number, len: number) =>
      part(ellipsoid(0.0018, 0.006 * F.finger, r * 0.66, 10, 8), nailColor, parent, {
        pos: [sd * (r - 0.001), -(len + r * 0.2), 0],
        outline: 0,
        shadow: false,
      });
    // each finger in two segments (knuckle and middle joint), so a curl reads as a soft
    // curve rather than a stiff bent peg; equal radii at the joint keep it seamless
    const fingers: THREE.Group[] = [];
    const tips: THREE.Group[] = [];
    const segFinger = (parent: THREE.Object3D, r0: number, r1: number, len: number) => {
      const near = len * 0.56;
      const rm = lerp(r0, r1, 0.56);
      part(capsule(r0, rm, near, 16, 7), look.skin, parent, { outline: 0.12 });
      const tip = new THREE.Group();
      tip.position.set(0, -near, 0);
      parent.add(tip);
      part(capsule(rm, r1, len - near, 16, 7), look.skin, tip, { outline: 0.12 });
      nail(tip, r1, len - near);
      tips.push(tip);
    };
    const zs = [0.025, 0.008, -0.009];
    // knuckles: low bumps on the back of the hand at the root of each finger (bonier on a man)
    for (const z of [...zs, -0.025])
      part(ellipsoid(0.0045, 0.0075, 0.0072 * F.finger, 12, 8), look.skin, hand, {
        pos: [sd * (fem ? 0.0128 : 0.0142) * F.finger, -0.08 + (z < -0.02 ? 0.008 : 0), z],
        outline: 0,
        shadow: false,
      });
    for (let i = 0; i < 3; i += 1) {
      const f = new THREE.Group();
      f.position.set(0, -0.084 + (i === 1 ? 0.002 : 0), zs[i]!);
      hand.add(f);
      // soft, rounded fingers, tapering slightly to round tips
      segFinger(f, 0.0108 * F.finger, 0.0094 * F.finger, i === 1 ? 0.06 : 0.055);
      fingers.push(f);
    }
    {
      // pinky, follows the ring finger's curl
      const pinky = new THREE.Group();
      pinky.position.set(0, 0.008, -0.017);
      fingers[2]!.add(pinky);
      segFinger(pinky, 0.0096 * F.finger, 0.0084 * F.finger, 0.043);
    }
    // thumb from the pad, in two segments
    const thumb = new THREE.Group();
    thumb.position.set(-sd * 0.007, -0.036, 0.034);
    thumb.rotation.order = 'XZY';
    hand.add(thumb);
    part(capsule(0.0128 * F.finger, 0.0116 * F.finger, 0.026, 16, 7), look.skin, thumb, {
      outline: 0.12,
    });
    const thumbTip = new THREE.Group();
    thumbTip.position.set(0, -0.026, 0);
    thumb.add(thumbTip);
    part(capsule(0.0116 * F.finger, 0.0104 * F.finger, 0.022, 16, 7), look.skin, thumbTip, {
      outline: 0.12,
    });
    nail(thumbTip, 0.0104 * F.finger, 0.022);
    arms.push({ sd, sh, el, hand, fingers, tips, thumb, thumbTip });
  }

  // legs (posed in world space by IK)
  const legs: LegRig[] = [1, -1].map((sd) => {
    const bare = look.bottom !== 'trousers';
    const legSkin = look.bottom === 'skirt' ? look.socks : look.skin;
    const thigh = new THREE.Group();
    legWorld.add(thigh);
    // a woman's thighs fuller at the top and tapering more to the knee
    if (look.bottom === 'shorts') {
      part(capsule(F.thigh[0] + 0.004, F.thigh[0] - 0.004, 0.17), look.pants, thigh);
      part(capsule(F.bareThigh[0], F.bareThigh[1], GAIT.thigh - 0.02), look.skin, thigh, {
        outline: 0.2,
      });
    } else if (look.bottom === 'skirt')
      // slimmer at the top, so the thigh stays inside the skirt's waist
      part(capsule(0.064, 0.058, GAIT.thigh), legSkin, thigh);
    else part(capsule(F.thigh[0], F.thigh[1], GAIT.thigh), bare ? legSkin : look.pants, thigh);
    if (look.bottom === 'trousers') {
      // pressed crease down the front of the leg
      const cz = (t: number) => lerp(F.thigh[0], F.thigh[1], t) + 0.0005;
      stroke(
        [
          [0, -0.03, cz(0.08)],
          [0, -GAIT.thigh / 2, cz(0.5)],
          [0, -GAIT.thigh + 0.03, cz(0.92)],
        ],
        0.0022,
        shade(look.pants, 0.82),
        thigh,
      );
      // the outer side seam
      stroke(
        [
          [sd * (cz(0.1) + 0.0002), -0.04, 0],
          [sd * (cz(0.5) + 0.0002), -GAIT.thigh / 2, 0],
          [sd * (cz(0.92) + 0.0002), -GAIT.thigh + 0.03, 0],
        ],
        0.0016,
        shade(look.pants, 0.86),
        thigh,
      );
    }
    const shin = new THREE.Group();
    legWorld.add(shin);
    if (bare) {
      // knee, a calf that swells below it (more shaped on a woman), then a slim ankle
      part(new THREE.SphereGeometry(F.bareKnee, 18, 12), legSkin, shin, { outline: 0 });
      part(capsule(F.calf[0], F.calf[1], GAIT.shin - 0.07), legSkin, shin);
      if (fem)
        // the calf's swell, high on the back of the leg
        part(ellipsoid(0.045, 0.085, 0.044, 18, 12), legSkin, shin, {
          pos: [0, -0.1, -0.012],
          outline: 0.14,
        });
      // down into the shoe's opening (a flat is low-cut, so the ankle must reach it)
      part(capsule(F.ankle, F.ankle - 0.001, 0.095), look.socks, shin, {
        pos: [0, -(GAIT.shin - 0.09), 0],
      });
    } else {
      part(new THREE.SphereGeometry(F.knee, 20, 14), look.pants, shin);
      part(capsule(F.shin[0], F.shin[1], GAIT.shin - 0.05), look.pants, shin);
      const cz = (t: number) => lerp(F.shin[0], F.shin[1], t) + 0.0005;
      stroke(
        [
          [0, -0.01, cz(0)],
          [0, -GAIT.shin / 2, cz(0.5)],
          [0, -(GAIT.shin - 0.06), cz(0.95)],
        ],
        0.0022,
        shade(look.pants, 0.82),
        shin,
      );
      stroke(
        [
          [sd * (cz(0.05) + 0.0002), -0.02, 0],
          [sd * (cz(0.5) + 0.0002), -GAIT.shin / 2, 0],
          [sd * (cz(0.95) + 0.0002), -(GAIT.shin - 0.06), 0],
        ],
        0.0016,
        shade(look.pants, 0.86),
        shin,
      );
      // cloth gathers behind the knee and just below it at the front
      for (const [y, z, w] of [
        [-0.012, -1, 0.03],
        [-0.03, -1, 0.022],
        [-0.05, 1, 0.022],
      ] as const) {
        const r = F.knee * 0.96;
        stroke(
          [
            [-w, y, z * Math.sqrt(r * r - w * w)],
            [0, y - 0.005, z * r],
            [w, y, z * Math.sqrt(r * r - w * w)],
          ],
          0.0018,
          shade(look.pants, 0.8),
          shin,
        );
      }
      // trousers break over the shoe
      part(ring(F.shin[1] - 0.001, 0.007), shade(look.pants, 0.85), shin, {
        pos: [0, -(GAIT.shin - 0.045), 0],
        outline: 0,
      });
      // with flats a woman's ankle shows above the shoe (no-show socks)
      // long enough to reach into the low-cut flat
      part(capsule(F.ankle, F.ankle - 0.001, 0.085), fem ? look.skin : look.socks, shin, {
        pos: [0, -(GAIT.shin - 0.05), 0],
      });
    }
    const foot = new THREE.Group();
    legWorld.add(foot);
    foot.rotation.order = 'YXZ';
    // the shoe in its own group, sized to the figure (the foot's pivots stay where the gait
    // expects them)
    const shoe = new THREE.Group();
    shoe.scale.set(F.foot, 1, F.foot);
    foot.add(shoe);
    if (fem) {
      // a slim flat: thin sole with a low block heel, a low-cut upper, a strap with a small
      // metal bar across the instep; no laces
      const sole = shade(look.shoes, 0.5);
      part(puck(0.046, 0.124, 0.01), sole, shoe, { pos: [0, 0, 0.014], outline: 0.14 });
      part(puck(0.03, 0.032, 0.022), sole, shoe, { pos: [0, 0, -0.078], outline: 0.12 });
      part(ellipsoid(0.04, 0.031, 0.112), look.shoes, shoe, { pos: [0, 0.03, 0.012] });
      part(ellipsoid(0.036, 0.018, 0.066), shade(look.shoes, 0.95), shoe, {
        pos: [0, 0.018, 0.08],
      });
      // the low topline round the ankle opening, lying on the upper (a flat ring at one height
      // floated above the sides, where the upper curves down)
      const [ux, uy, uz, cy, cz] = [0.04, 0.031, 0.112, 0.03, 0.012];
      const tube = 0.0032;
      /** A point on the upper at (s, a) of the opening (s 0 = centre, 1 = edge), lifted `off`. */
      const onUpper = (s: number, a: number, off: number) => {
        const x = 0.031 * s * Math.sin(a);
        const z = -0.042 + 0.047 * s * Math.cos(a);
        const y = cy + uy * Math.sqrt(Math.max(0, 1 - (x / ux) ** 2 - ((z - cz) / uz) ** 2));
        const n = new V3(x / ux ** 2, (y - cy) / uy ** 2, (z - cz) / uz ** 2).normalize();
        return new V3(x, y, z).addScaledVector(n, off);
      };
      const edge: THREE.Vector3[] = [];
      for (let i = 0; i < 32; i += 1) edge.push(onUpper(1, (i / 32) * Math.PI * 2, tube * 0.4));
      const top = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(edge, true), 64, tube, 6, true);
      part(top, shade(look.shoes, 0.7), shoe, { outline: 0.08, shadow: false });
      // the opening's lining, a patch on the upper inside the topline, so the ankle reads as
      // going into the shoe rather than standing on it
      const [rings, segs] = [5, 32];
      const lp: number[] = [];
      const li: number[] = [];
      for (let r = 0; r <= rings; r += 1) {
        for (let k = 0; k <= segs; k += 1) {
          const p = onUpper((r / rings) * 0.98, (k / segs) * Math.PI * 2, 0.0008);
          lp.push(p.x, p.y, p.z);
        }
      }
      for (let r = 0; r < rings; r += 1) {
        for (let k = 0; k < segs; k += 1) {
          const a = r * (segs + 1) + k;
          const b = a + segs + 1;
          li.push(a, a + 1, b, a + 1, b + 1, b);
        }
      }
      const lining = new THREE.BufferGeometry();
      lining.setAttribute('position', new THREE.Float32BufferAttribute(lp, 3));
      lining.setIndex(li);
      lining.computeVertexNormals();
      part(lining, shade(look.shoes, 0.42), shoe, { outline: 0, shadow: false, double: true });
      part(
        taperTube(
          [
            [-0.034, 0.046, 0.03],
            [0, 0.0615, 0.04],
            [0.034, 0.046, 0.03],
          ],
          () => 0.0032,
          12,
          6,
        ),
        shade(look.shoes, 0.72),
        shoe,
        { outline: 0.1, shadow: false },
      );
      part(new THREE.BoxGeometry(0.016, 0.005, 0.006), BRASS, shoe, {
        pos: [0, 0.0645, 0.042],
        rot: [-0.3, 0, 0],
        outline: 0.08,
        shadow: false,
      });
    } else {
      // a low-profile trainer, about as long and narrow as an adult foot
      part(puck(0.05, 0.13, 0.024), '#EFE9E0', shoe, { pos: [0, 0.003, 0.012] });
      part(puck(0.052, 0.132, 0.008), '#BFB2A2', shoe, { pos: [0, 0, 0.012], outline: 0.14 });
      part(ellipsoid(0.047, 0.05, 0.118), look.shoes, shoe, { pos: [0, 0.038, 0.014] });
      part(ellipsoid(0.048, 0.034, 0.062), shade(look.shoes, 0.92), shoe, {
        pos: [0, 0.029, 0.074],
      });
      const col = new THREE.LatheGeometry(
        [
          [0.044, 0.03],
          [0.047, 0.07],
          [0.045, 0.095],
          [0.041, 0.105],
        ].map(([r, y]) => new THREE.Vector2(r!, y!)),
        24,
      );
      part(col, look.shoes, shoe, { pos: [0, 0, -0.035], double: true });
      part(ring(0.04, 0.006, 20), shade(look.shoes, 0.6), shoe, {
        pos: [0, 0.105, -0.035],
        outline: 0.12,
      });
      for (let i = 0; i < 3; i += 1) {
        const y = 0.064 + i * 0.016;
        const z = 0.05 - i * 0.014;
        part(
          taperTube(
            [
              [-0.021, y, z],
              [0, y + 0.004, z + 0.006],
              [0.021, y, z],
            ],
            () => 0.0035,
            10,
            6,
          ),
          '#F6EEE3',
          shoe,
          { outline: 0.1, shadow: false },
        );
      }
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
    face: { lids, lowLids, gaze, brows, shapeMouth },
    danglers,
    shoulderY,
    spineRest: spine.position.clone(),
    // the middle of the band where the top overlaps the hips (hem at torso -0.09, to the waist)
    spinePivot: TORSO_Y * -0.06,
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

/**
 * A point on hair hanging below the cap (bob, long hair) at azimuth `ph` and `v` from the top
 * (0) to the ends (1). `tuck` turns the ends under, as a bob's do.
 */
function drapeAt(
  ph: number,
  v: number,
  bottom: (ph: number) => number,
  flare: number,
  tuck: number,
  top = 0.06,
) {
  const y = lerp(top, bottom(ph), v);
  const s = 1.08 + flare * v * v - tuck * sstep((v - 0.62) / 0.38);
  const r = headSurface(new V3(Math.sin(ph), Math.max(top, 0.02), Math.cos(ph)));
  return new V3(r.p.x * s, y, r.p.z * s - 0.012);
}
/** Hair hanging below the cap round the sides and back, from azimuth `from` round to `-from`. */
function drape(from: number, bottom: (ph: number) => number, flare: number, tuck = 0) {
  return surf(
    (u, v, o) => {
      o.copy(drapeAt(from + u * (2 * Math.PI - 2 * from), v, bottom, flare, tuck));
    },
    72,
    16,
  );
}

/**
 * A shade of a colour worked out on its sRGB values (as a painter would mix it): channels times
 * `k`, then `toWhite` of the way to white. `Color.lerp` works in linear light, where even a
 * small step toward white turns dark hair grey.
 */
function srgbShade(hex: string, k: number, toWhite = 0): number {
  const c = new THREE.Color(hex).getHex();
  let out = 0;
  for (const sh of [16, 8, 0]) {
    const v = ((c >> sh) & 255) / 255;
    const m = Math.min(1, v * k);
    out |= Math.round((m + (1 - m) * toWhite) * 255) << sh;
  }
  return out;
}

/** Two colours mixed on their sRGB values (as paint mixes), `t` of the way from `a` to `b`. */
function mixHex(a: string, b: string, t: number): number {
  const ca = new THREE.Color(a).getHex();
  const cb = new THREE.Color(b).getHex();
  let out = 0;
  for (const sh of [16, 8, 0])
    out |= Math.round(((ca >> sh) & 255) * (1 - t) + ((cb >> sh) & 255) * t) << sh;
  return out;
}

/** Joins tube geometries into one mesh (hair strands), disposing the parts. */
function mergeTubes(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const pos: number[] = [];
  const idx: number[] = [];
  let off = 0;
  for (const g of geos) {
    const p = g.attributes.position!;
    for (let i = 0; i < p.count * 3; i += 1) pos.push((p.array as Float32Array)[i]!);
    for (const i of g.index!.array as ArrayLike<number> as number[]) idx.push(i + off);
    off += p.count;
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setIndex(idx);
  out.computeVertexNormals();
  return out;
}

function buildHair(look: ToonLook, head: THREE.Group, part: PartFn, danglers: THREE.Group[]): void {
  const H = look.hair;
  const accent = look.accent ?? H;
  const style = look.hairStyle;
  const masc = look.figure !== 'feminine';
  /** Hairline: a natural forehead height, receding a little at the temples on men. */
  const hairline = (front: number) => (ph: number) =>
    around(ph, front, 2.25) - (masc ? 0.1 : 0.03) * g2(Math.abs(ph) - 0.72, 0.22);
  const shortLine = hairline(0.72);
  let seed = 11;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  /*
   * Hair is a base volume (the cap, and a drape for longer styles) covered in locks: flattened,
   * tapered clumps that follow the scalp, in three close shades with thin ink between them. The
   * overlapping locks break up the silhouette and the hairline the way stylised game hair does.
   */
  const tones = [srgbShade(H, 1), srgbShade(H, 0.88), srgbShade(H, 1.08, 0.02)];
  const bins: THREE.BufferGeometry[][] = [[], [], []];
  /** Full in the middle, narrower at the root and pointed at the tip. */
  const lockShape = (t: number) => Math.pow(Math.sin(Math.PI * (0.14 + 0.86 * t)), 0.6);
  const addLock = (
    pts: THREE.Vector3[],
    ups: THREE.Vector3[],
    width: number,
    thick: number,
    shape = lockShape,
  ) => {
    const r = rnd();
    bins[r < 0.5 ? 0 : r < 0.8 ? 1 : 2]!.push(
      lockGeo(
        pts,
        ups,
        (t) => width * shape(t),
        (t) => thick * shape(t),
        Math.max(12, pts.length * 3),
        8,
      ),
    );
  };
  /** Adds the locks gathered so far to the head as one mesh per shade. */
  const flushLocks = (outline = 0.1) => {
    bins.forEach((b, i) => {
      if (b.length) part(mergeTubes(b), tones[i]!, head, { outline, shadow: false });
      b.length = 0;
    });
  };
  /** Lift above the scalp, settling onto the skin at the hairline as the cap does. */
  const capLift =
    (line: (ph: number) => number, puff: (ph: number, th: number) => number) =>
    (ph: number, th: number) =>
      puff(ph, th) * (1 - sstep((th / line(ph) - 0.78) / 0.22)) + 0.006;
  /** A lock over the cap from (ph0, th0) to (ph1, th1), with an optional bulge and tail. */
  const scalpLock = (
    a: [number, number],
    b: [number, number],
    lift: (ph: number, th: number) => number,
    width: number,
    thick: number,
    o: { bulge?: number; tail?: { p: THREE.Vector3; n: THREE.Vector3 }[] } = {},
  ) => {
    const pts: THREE.Vector3[] = [];
    const ups: THREE.Vector3[] = [];
    const n = 7;
    for (let k = 0; k <= n; k += 1) {
      const t = k / n;
      const ph = lerp(a[0], b[0], t);
      const th = lerp(a[1], b[1], t);
      const r = headSurface(polar(ph, th));
      pts.push(
        r.p.clone().addScaledVector(r.n, lift(ph, th) + (o.bulge ?? 0) * Math.sin(Math.PI * t)),
      );
      ups.push(r.n);
    }
    for (const q of o.tail ?? []) {
      pts.push(q.p);
      ups.push(q.n);
    }
    addLock(pts, ups, width, thick);
  };
  /** Two overlapping rows of locks over a short cap, swept by `sweep` toward the front. */
  const shortLocks = (
    line: (ph: number) => number,
    puff: (ph: number, th: number) => number,
    o: { n?: number; sweep?: number; width?: number } = {},
  ) => {
    const lift = capLift(line, puff);
    const n = o.n ?? 34;
    const w = o.width ?? 0.03;
    for (let i = 0; i < n; i += 1) {
      const ph0 = -Math.PI + ((i + rnd()) / n) * 2 * Math.PI;
      const sw = (o.sweep ?? 0) * frontness(ph0, 0.9, 0.6);
      scalpLock([ph0, 0.06 + 0.1 * rnd()], [ph0 + sw * 0.5, line(ph0) * 0.6], lift, w, 0.011);
    }
    for (let i = 0; i < n; i += 1) {
      const ph0 = -Math.PI + ((i + rnd()) / n) * 2 * Math.PI;
      const sw = (o.sweep ?? 0) * frontness(ph0, 0.9, 0.6);
      const ph1 = ph0 + sw;
      scalpLock(
        [ph0 + sw * 0.4, line(ph0) * 0.42],
        [ph1, line(ph1) * (0.95 + 0.05 * rnd())],
        lift,
        w * 0.9,
        0.01,
      );
    }
    flushLocks();
  };

  switch (style) {
    case 'bald':
      return;
    case 'buzz':
      part(
        cap(hairline(0.74), () => 0.004),
        H,
        head,
        { double: true, outline: 0.14 },
      );
      return;
    case 'short': {
      const puff = () => 0.016;
      part(cap(shortLine, puff), H, head, { double: true, outline: 0.12 });
      shortLocks(shortLine, puff, { sweep: 0.25 });
      return;
    }
    case 'sidePart': {
      const line = hairline(0.7);
      const puff = (ph: number, th: number) => 0.016 + 0.012 * Math.cos(th) * (ph > 0 ? 1 : 0.5);
      part(cap(line, puff), H, head, { double: true, outline: 0.12 });
      shortLocks(line, puff, { sweep: -0.45 });
      // the top combed over from the parting (on the figure's left) and lifting off the forehead
      const lift = capLift(line, puff);
      for (let k = 0; k < 13; k += 1) {
        const th0 = 0.2 + k * 0.058;
        const ph1 = -0.25 - 0.12 * k - 0.1 * rnd();
        scalpLock([0.5, th0], [ph1, line(ph1) * (0.9 + 0.06 * rnd())], lift, 0.03, 0.01, {
          bulge: 0.012 * (1 - k / 16),
        });
      }
      flushLocks();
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
      const puff = () => 0.026;
      part(cap(line, puff, 140), H, head, { double: true, outline: 0.12 });
      // short pointed locks rising from the crown and swept up and back (no side horns)
      const lift = capLift(line, puff);
      for (let i = 0; i < 30; i += 1) {
        const ph = -Math.PI + ((i + rnd()) / 30) * 2 * Math.PI;
        const th = lerp(0.12, 0.95, Math.pow(rnd(), 0.8)) * (Math.abs(ph) < 1.2 ? 0.85 : 1);
        // each spike lies back over the scalp (toward the crown and back) and lifts off it
        const len = 0.3 + 0.12 * rnd();
        const pts: THREE.Vector3[] = [];
        const ups: THREE.Vector3[] = [];
        const d0 = polar(ph, th);
        const back = new V3(0, 0.35, -1).normalize();
        for (let k = 0; k <= 5; k += 1) {
          const t = k / 5;
          const r = headSurface(
            d0
              .clone()
              .lerp(back, len * t)
              .normalize(),
          );
          pts.push(r.p.addScaledVector(r.n, lift(ph, th) - 0.01 + 0.07 * t * t));
          ups.push(r.n);
        }
        addLock(pts, ups, 0.032 + 0.01 * rnd(), 0.016, (t) => Math.pow(1 - t, 0.75));
      }
      flushLocks();
      return;
    }
    case 'bob':
    case 'long':
    case 'designerLong': {
      /*
       * Designer long: salon-styled long hair. A deep side part with the fringe swept across the
       * brow to one side, more volume at the crown, soft waves down the lengths and ends that
       * flick out a little instead of turning under.
       */
      const designer = style === 'designerLong';
      const long = style !== 'bob';
      const fringeAt = (ph: number) =>
        designer ? lerp(0.9, 1.16, sstep((-ph + 0.1) / 0.7)) : long ? 0.95 : 1.18;
      const line = (ph: number) => lerp(1.72, fringeAt(ph), frontness(ph, 0.75));
      const puff = designer
        ? (ph: number, th: number) => 0.03 + 0.018 * Math.cos(th) + 0.008 * (ph > 0 ? 1 : 0)
        : (_ph: number, th: number) => 0.024 + 0.012 * Math.cos(th);
      const bottom = (ph: number) =>
        designer
          ? around(ph, -0.44, -0.78)
          : long
            ? around(ph, -0.36, -0.66)
            : around(ph, -0.2, -0.17);
      const flare = designer ? 0.13 : long ? 0.08 : 0.1;
      const tuck = designer ? -0.03 : long ? 0.02 : 0.07;
      const D0 = 0.95;
      part(cap(line, puff), H, head, { double: true, outline: 0.1 });
      part(drape(D0, bottom, flare, tuck), H, head, { double: true, outline: 0.1 });
      // locks: from the crown over the cap, then on down the drape at the sides and back
      const lift = capLift(line, puff);
      const N = designer ? 60 : 52;
      for (let i = 0; i < N; i += 1) {
        const ph = -Math.PI + ((i + 0.5 + (rnd() - 0.5) * 0.5) / N) * 2 * Math.PI;
        const th0 = 0.1 + 0.08 * rnd();
        if (Math.abs(ph) < D0 + 0.06) {
          if (designer) {
            // swept from the parting (figure's left) across the brow, lifting off the forehead
            const ph1 = ph - 0.35 - 0.1 * rnd();
            scalpLock([0.45, th0], [ph1, line(ph1) * (0.97 + 0.05 * rnd())], lift, 0.032, 0.012, {
              bulge: 0.014,
            });
            continue;
          }
          // the fringe: locks ending in a soft, uneven edge over the brow, swept a little
          const ph1 = ph * 1.12 + 0.04;
          scalpLock([ph * 0.6, th0], [ph1, line(ph1) * (0.98 + 0.06 * rnd())], lift, 0.03, 0.012);
          continue;
        }
        // join the cap to the drape at its top (y 0.06, polar ~1.33) and run on to the ends
        const thJ = 1.3;
        const tail: { p: THREE.Vector3; n: THREE.Vector3 }[] = [];
        const end = 0.94 + 0.08 * rnd();
        const wave = rnd() * 2 * Math.PI;
        const vs = designer ? [0.15, 0.3, 0.45, 0.6, 0.75, 0.88, end] : [0.2, 0.45, 0.7, 0.88, end];
        for (const v of vs) {
          // soft waves: each lock sways sideways and in and out as it falls
          const sway = designer ? 0.05 * v * Math.sin(v * 3 * Math.PI + wave) : 0;
          const p = drapeAt(ph + sway, v, bottom, flare, tuck);
          const n = new V3(Math.sin(ph), 0.1 - 0.9 * tuck * sstep((v - 0.62) / 0.38), Math.cos(ph));
          const out = designer ? 0.004 + 0.008 * v * (1 + Math.cos(v * 3 * Math.PI + wave)) : 0.004;
          tail.push({ p: p.addScaledVector(n.normalize(), out), n });
        }
        scalpLock([ph, th0], [ph, thJ], lift, designer ? 0.036 : 0.034, 0.012, { tail });
      }
      flushLocks();
      return;
    }
    case 'ponytail':
    case 'bun':
    case 'buns': {
      const line = hairline(0.76);
      const puff = () => 0.016;
      part(cap(line, puff), H, head, { double: true, outline: 0.12 });
      // locks drawn back from the hairline to where the hair is tied
      const ties =
        style === 'ponytail'
          ? [new V3(0, 0.17, -0.25)]
          : style === 'bun'
            ? [new V3(0, 0.24, -0.14)]
            : [new V3(0.15, 0.2, -0.03), new V3(-0.15, 0.2, -0.03)];
      for (let i = 0; i < 44; i += 1) {
        const ph0 = -Math.PI + ((i + rnd()) / 44) * 2 * Math.PI;
        const a = polar(ph0, line(ph0) * 0.97);
        const tie = ties.length > 1 ? ties[a.x >= 0 ? 0 : 1]! : ties[0]!;
        const b = tie.clone().normalize();
        if (a.angleTo(b) < 0.35) continue;
        const pts: THREE.Vector3[] = [];
        const ups: THREE.Vector3[] = [];
        for (let k = 0; k <= 8; k += 1) {
          const t = k / 8;
          const r = headSurface(a.clone().lerp(b, t).normalize());
          pts.push(r.p.addScaledVector(r.n, 0.006 + 0.014 * sstep(t / 0.3)));
          ups.push(r.n);
        }
        addLock(pts, ups, 0.036, 0.0065);
      }
      flushLocks();
      if (style === 'ponytail') {
        const g = new THREE.Group();
        g.position.set(0, 0.17, -0.25);
        head.add(g);
        part(ring(0.04, 0.012, 16), look.accent ?? '#4FB7A8', g, {
          rot: [1.2, 0, 0],
          outline: 0.12,
        });
        const tail: P3[] = [
          [0, 0, -0.01],
          [0, 0.04, -0.09],
          [0, -0.08, -0.16],
          [0, -0.26, -0.14],
          [0, -0.38, -0.1],
        ];
        const tailR = (t: number) => 0.05 * Math.sin(Math.PI * (0.12 + 0.88 * t)) + 0.01;
        part(taperTube(tail, tailR, 30, 12), H, g, { outline: 0.1 });
        // the tail as a bundle of locks round that core, ends fanning a little
        const core = new THREE.CatmullRomCurve3(tail.map(toV));
        const tailBins: THREE.BufferGeometry[][] = [[], [], []];
        for (let j = 0; j < 9; j += 1) {
          const ang = (j / 9) * Math.PI * 2 + rnd() * 0.3;
          const pts: THREE.Vector3[] = [];
          const ups: THREE.Vector3[] = [];
          for (let k = 0; k <= 8; k += 1) {
            const t = 0.04 + (k / 8) * (0.93 + 0.05 * rnd());
            const P = core.getPoint(t);
            const T = core.getTangent(t);
            const side = new V3().crossVectors(T, new V3(1, 0, 0)).normalize();
            const out = new V3(1, 0, 0)
              .multiplyScalar(Math.cos(ang))
              .addScaledVector(side, Math.sin(ang));
            pts.push(P.addScaledVector(out, tailR(t) * (0.82 + 0.25 * t)));
            ups.push(out);
          }
          tailBins[j % 3]!.push(
            lockGeo(
              pts,
              ups,
              (t) => 0.026 * Math.pow(Math.sin(Math.PI * (0.1 + 0.9 * t)), 0.6),
              (t) => 0.012 * Math.pow(Math.sin(Math.PI * (0.1 + 0.9 * t)), 0.6),
              24,
              8,
            ),
          );
        }
        tailBins.forEach((b, i) => {
          if (b.length) part(mergeTubes(b), tones[i]!, g, { outline: 0.1, shadow: false });
        });
        danglers.push(g);
      } else if (style === 'bun') {
        part(new THREE.SphereGeometry(0.1, 22, 16), H, head, { pos: [0, 0.27, -0.12] });
        part(ring(0.07, 0.016, 24), tones[1]!, head, {
          pos: [0, 0.27, -0.12],
          rot: [0.5, 0, 0],
          outline: 0.1,
        });
      } else {
        for (const sd of [1, -1]) {
          part(new THREE.SphereGeometry(0.085, 22, 16), H, head, { pos: [sd * 0.17, 0.23, -0.03] });
          // the twist of the bun
          part(ring(0.055, 0.016, 22), tones[1]!, head, {
            pos: [sd * 0.17, 0.25, -0.03],
            rot: [0, 0, sd * 0.5],
            outline: 0.1,
          });
        }
      }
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
      const line = (ph: number) =>
        big ? lerp(2.05, 1.0, frontness(ph, 0.95)) : around(ph, 1.0, 2.2);
      const puff = (ph: number, th: number) => {
        const bump = 0.016 * Math.sin(ph * 9) * Math.sin(th * 11);
        return big
          ? 0.1 + 0.05 * Math.cos(th) + bump
          : 0.045 + 0.04 * Math.max(Math.cos(th), 0) + bump;
      };
      part(cap(line, puff, 120), H, head, { double: true, outline: 0.12 });
      // curls: small rounded clumps over the volume, flattened onto it, in three shades
      const lift = capLift(line, puff);
      const count = big ? 240 : 170;
      const m = new THREE.Matrix4();
      const q = new THREE.Quaternion();
      for (let i = 0; i < count; i += 1) {
        // even spread over the cap (golden-angle spiral), jittered
        const ph = -Math.PI + ((i * 2.39996 + rnd() * 0.3) % (2 * Math.PI));
        const th = line(ph) * Math.sqrt((i + 0.5) / count) * (0.94 + 0.04 * rnd());
        const r = headSurface(polar(ph, th));
        const s = (big ? 0.038 : 0.027) * (0.8 + 0.4 * rnd());
        const g = new THREE.SphereGeometry(1, 12, 8);
        q.setFromUnitVectors(ZAX, r.n);
        m.compose(
          r.p.clone().addScaledVector(r.n, lift(ph, th) - s * 0.25),
          q,
          new V3(s, s * 0.9, s * 0.75),
        );
        g.applyMatrix4(m);
        const k = rnd();
        bins[k < 0.45 ? 0 : k < 0.8 ? 1 : 2]!.push(g);
      }
      flushLocks(0.06);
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
            o.copy(skull(d.normalize())).multiplyScalar(1.13);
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
