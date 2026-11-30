/**
 * The 3D stage for one realistic avatar: renderer, colour management, image-
 * based lighting, soft shadows, camera framing and the frame loop. Framework
 * free; `HumanAvatar.tsx` mounts it in React.
 *
 * Lighting is generated in the browser (Three's RoomEnvironment through PMREM),
 * so no HDR file is downloaded. A key light casts soft shadows onto an
 * invisible floor that only shows the shadow.
 */
import {
  ACESFilmicToneMapping,
  Box3,
  BoxGeometry,
  Color,
  DirectionalLight,
  Group,
  HemisphereLight,
  Mesh,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  Scene,
  ShadowMaterial,
  SRGBColorSpace,
  Timer,
  Vector3,
  WebGLRenderer,
  type Material,
  type Object3D,
  type SkinnedMesh,
  type Texture,
} from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import {
  loadClips,
  loadGltf,
  loadManifest,
  markModelMissing,
  modelUrlFor,
  type LoadReport,
} from './assets';
import { AvatarController } from './AvatarController';
import { FRAMING, HUMAN_HEIGHT, type Body3D, type Framing } from './config';
import { follow } from './locomotion.logic';

export interface SceneOptions {
  body: Body3D;
  framing: Framing;
  /** Camera follows the avatar (dev lab); otherwise the camera is fixed. */
  follow?: boolean;
  /** Background colour; transparent when omitted. */
  background?: string;
}

export class ModelMissingError extends Error {
  constructor(
    readonly url: string,
    readonly report: Pick<LoadReport, 'warnings'>,
  ) {
    super(`Character model not found: ${url}`);
  }
}

/** Material touch-ups for realism, guided by material and mesh names. */
function upgradeMaterials(root: Object3D, maxAnisotropy: number): Material[] {
  const swap = new Map<Material, Material>();
  const created: Material[] = [];
  root.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    // Animated meshes leave their bind-pose bounds; never cull them by mistake.
    if ((mesh as SkinnedMesh).isSkinnedMesh) mesh.frustumCulled = false;
    const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const next = list.map((m) => {
      if (swap.has(m)) return swap.get(m)!;
      const name = `${m.name} ${mesh.name}`.toLowerCase();
      let out: Material = m;
      for (const tex of ['map', 'normalMap', 'roughnessMap'] as const) {
        const t = (m as MeshStandardMaterial)[tex] as Texture | null | undefined;
        if (t) t.anisotropy = maxAnisotropy;
      }
      if (
        (m as MeshStandardMaterial).isMeshStandardMaterial &&
        !(m as MeshPhysicalMaterial).isMeshPhysicalMaterial
      ) {
        const std = m as MeshStandardMaterial;
        if (/cornea|eye.?(occlusion|wet|moisture)|tearline/.test(name)) {
          // Wet eye surface: clear, glossy reflections.
          const p = new MeshPhysicalMaterial();
          MeshStandardMaterial.prototype.copy.call(p, std); // standard fields only
          p.roughness = 0.02;
          p.clearcoat = 1;
          p.clearcoatRoughness = 0.02;
          out = p;
        } else if (
          /skin|body|face|head|arm|leg|hand/.test(name) &&
          !/hair|lash|brow|cloth|shirt|pant|shoe/.test(name)
        ) {
          // Skin: soft sheen and subdued specular instead of plastic shine.
          const p = new MeshPhysicalMaterial();
          MeshStandardMaterial.prototype.copy.call(p, std); // standard fields only
          p.roughness = Math.max(std.roughness, 0.5);
          p.sheen = 0.25;
          p.sheenRoughness = 0.6;
          p.sheenColor = new Color(0xffd9c8);
          p.specularIntensity = 0.5;
          out = p;
        } else if (/hair|lash|brow|beard|fuzz/.test(name)) {
          // Hair cards: dithered alpha avoids sorting errors between strands.
          std.alphaHash = std.transparent || std.alphaTest > 0 || !!std.alphaMap;
          if (std.alphaHash) {
            std.transparent = false;
            std.alphaTest = 0;
            std.depthWrite = true;
          }
          std.side = 2; // DoubleSide
          std.roughness = Math.max(std.roughness, 0.45);
        }
      }
      swap.set(m, out);
      if (out !== m) created.push(out);
      return out;
    });
    mesh.material = Array.isArray(mesh.material) ? next : next[0]!;
  });
  return created;
}

export class AvatarScene {
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(28, 1, 0.05, 60);
  readonly holder = new Group();
  controller: AvatarController | null = null;
  report: LoadReport | null = null;
  /** Gaze target; defaults to the camera (eye contact). */
  lookTarget: Vector3 | null = null;
  lookAtCamera = true;
  onFrame: ((dt: number) => void) | null = null;

  private readonly timer = new Timer();
  private readonly key: DirectionalLight;
  private frame = 0;
  private disposed = false;
  private height = HUMAN_HEIGHT;
  private camTarget = new Vector3();
  /** Per-frame scratch for the camera. */
  private readonly camGoal = new Vector3();
  private readonly camWanted = new Vector3();
  private chair: Mesh | null = null;
  private envTexture: Texture | null = null;
  /** Materials made by the upgrade (the originals belong to the shared load cache). */
  private ownMaterials: Material[] = [];

  constructor(
    readonly canvasHost: HTMLElement,
    readonly options: SceneOptions,
  ) {
    this.renderer = new WebGLRenderer({
      antialias: true,
      alpha: !options.background,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    canvasHost.appendChild(this.renderer.domElement);
    if (options.background) this.scene.background = new Color(options.background);

    // Image-based lighting generated locally.
    const pmrem = new PMREMGenerator(this.renderer);
    this.envTexture = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = this.envTexture;
    this.scene.environmentIntensity = 0.55;
    pmrem.dispose();

    // Key (soft shadow), fill from the sky/ground, and a cool rim from behind.
    this.key = new DirectionalLight(0xfff4e6, 2.2);
    this.key.position.set(1.8, 3.2, 2.4);
    this.key.castShadow = true;
    this.key.shadow.mapSize.set(2048, 2048);
    this.key.shadow.radius = 6;
    this.key.shadow.bias = -0.0004;
    this.key.shadow.normalBias = 0.02;
    const cam = this.key.shadow.camera;
    cam.left = -2;
    cam.right = 2;
    cam.top = 2.5;
    cam.bottom = -0.5;
    cam.near = 0.5;
    cam.far = 10;
    this.scene.add(this.key, this.key.target);
    this.scene.add(new HemisphereLight(0xdfe8ff, 0x3a2f28, 0.5));
    const rim = new DirectionalLight(0xcfe0ff, 1.1);
    rim.position.set(-2, 2.6, -2.5);
    this.scene.add(rim);

    // Floor that only shows shadows.
    const floor = new Mesh(new PlaneGeometry(40, 40), new ShadowMaterial({ opacity: 0.28 }));
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.scene.add(floor);
    this.scene.add(this.holder);
  }

  /** Loads the character and its clips. Throws `ModelMissingError` without a model. */
  async load(): Promise<LoadReport> {
    const { manifest, warnings } = await loadManifest();
    const url = modelUrlFor(this.options.body, manifest);
    let gltf;
    try {
      gltf = await loadGltf(url);
    } catch {
      markModelMissing(this.options.body);
      throw new ModelMissingError(url, { warnings });
    }
    if (this.disposed) throw new Error('disposed');

    const model = SkeletonUtils.clone(gltf.scene);
    // Normalise size (centimetre exports) and stand the model on the floor at the origin.
    model.updateMatrixWorld(true);
    let box = new Box3().setFromObject(model);
    const h = box.max.y - box.min.y;
    if (h > 0 && (h < 1.2 || h > 2.3)) model.scale.multiplyScalar(HUMAN_HEIGHT / h);
    model.updateMatrixWorld(true);
    box = new Box3().setFromObject(model);
    const centre = box.getCenter(new Vector3());
    model.position.x -= centre.x;
    model.position.z -= centre.z;
    model.position.y -= box.min.y;
    this.height = box.max.y - box.min.y;
    this.holder.add(model);
    this.holder.updateMatrixWorld(true);
    this.ownMaterials = upgradeMaterials(model, this.renderer.capabilities.getMaxAnisotropy());

    const { rig, clips, report } = await loadClips(model, gltf.animations, manifest);
    // Disposed while the clips loaded: a controller made now would never be disposed.
    if (this.disposed) throw new Error('disposed');
    this.controller = new AvatarController(this.holder, rig, clips, model);
    this.report = { modelUrl: url, ...report, warnings: [...warnings, ...report.warnings] };
    this.frameCamera(true);
    this.start();
    return this.report;
  }

  /** Camera placement for the framing; `snap` jumps instead of easing. */
  private frameCamera(snap: boolean, dt = 0): void {
    const f = FRAMING[this.options.framing];
    const pos = this.controller?.pose.position ?? { x: 0, z: 0 };
    const follows = this.options.follow;
    const target = this.camGoal.set(
      follows ? pos.x : 0,
      this.height * f.lookAt,
      follows ? pos.z : 0,
    );
    const k = snap ? 1 : follow(dt, 0.35);
    this.camTarget.lerp(target, k);
    const vfov = (this.camera.fov * Math.PI) / 180;
    const distance = (this.height * f.span) / 2 / Math.tan(vfov / 2) + 0.2;
    const wanted = this.camWanted.set(
      this.camTarget.x,
      this.camTarget.y + this.height * 0.03,
      this.camTarget.z + distance,
    );
    if (snap) this.camera.position.copy(wanted);
    else if (follows) this.camera.position.lerp(wanted, k);
    this.camera.lookAt(this.camTarget);
    // Keep the shadow camera around the avatar.
    this.key.target.position.set(pos.x, 0, pos.z);
    this.key.position.set(pos.x + 1.8, 3.2, pos.z + 2.4);
  }

  resize(width: number, height: number): void {
    if (width <= 0 || height <= 0) return;
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  /** Shows a simple seat behind the avatar while it sits (the lab has no furniture). */
  showChair(on: boolean): void {
    if (on && !this.chair && this.controller) {
      const { position, yaw } = this.controller.pose;
      const seat = this.controller.anim.prepared('sitDown')?.motion;
      const back = seat ? Math.hypot(seat.travelForward, seat.travelRight) : 0.3;
      this.chair = new Mesh(
        new BoxGeometry(0.46, 0.44, 0.44),
        new MeshStandardMaterial({ color: 0x6b7280, roughness: 0.8 }),
      );
      this.chair.castShadow = this.chair.receiveShadow = true;
      this.chair.position.set(
        position.x - Math.sin(yaw) * (back + 0.05),
        0.22,
        position.z - Math.cos(yaw) * (back + 0.05),
      );
      this.chair.rotation.y = yaw;
      this.scene.add(this.chair);
    } else if (!on && this.chair) {
      this.scene.remove(this.chair);
      this.chair.geometry.dispose();
      (this.chair.material as Material).dispose();
      this.chair = null;
    }
  }

  private start(): void {
    const tick = (now?: number) => {
      if (this.disposed) return;
      this.frame = requestAnimationFrame(tick);
      this.timer.update(now);
      const dt = this.timer.getDelta();
      const c = this.controller;
      if (c) {
        const look = this.lookAtCamera ? this.camera.position : this.lookTarget;
        c.update(dt, look);
      }
      this.onFrame?.(dt);
      this.frameCamera(false, dt);
      this.renderer.render(this.scene, this.camera);
    };
    tick();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    cancelAnimationFrame(this.frame);
    this.controller?.dispose();
    this.showChair(false);
    this.envTexture?.dispose();
    this.ownMaterials.forEach((m) => m.dispose());
    this.scene.traverse((o) => {
      // Geometry and materials of the model are shared with the load cache; dispose only our own.
      if (o === this.holder) return;
      const m = o as Mesh;
      if (m.isMesh && !this.holder.getObjectById(m.id)) {
        m.geometry.dispose();
        (Array.isArray(m.material) ? m.material : [m.material]).forEach((x) => x.dispose());
      }
    });
    this.renderer.dispose();
    // Release the WebGL context now rather than at garbage collection: browsers allow only a
    // few at once, and each presenter swap makes a new one.
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }
}
