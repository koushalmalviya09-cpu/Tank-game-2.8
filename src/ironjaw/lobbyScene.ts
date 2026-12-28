import * as THREE from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { DesertAssetBundle } from '../assets/desertAssets';
import {
  getVehicleEntry,
  getVehicleIdForLoadout,
  type VehicleModelId,
} from '../assets/vehicleCatalogue';
import { getLoadout as sharedGetLoadout } from '../shared/tankStats';
import { createTankRig, type TankRig } from './tank';
import type { DesertTextures } from './textures';
import { getPaintFromHex, type GraphicsQuality, type MatchMode, type TankLoadoutId, type TeamId } from './types';

export interface LobbySquadMember {
  id: string;
  name: string;
  loadoutId: TankLoadoutId;
  hullColor: string;
  team?: TeamId | null;
  ready?: boolean;
  isSelf: boolean;
}

interface ShowcaseSlot {
  id: string;
  loadoutId: TankLoadoutId;
  hullColor: string;
  team: TeamId | null;
  ready: boolean;
  isSelf: boolean;
  rig: TankRig;
  ringMesh: THREE.Mesh;
  ringMat: THREE.MeshBasicMaterial;
  baseX: number;
  baseZ: number;
  baseYaw: number;
  turretBase: number;
  phaseOffset: number;
  attachedModelId: VehicleModelId | null;
}

interface TitleFlankProp {
  modelId: VehicleModelId;
  rig: TankRig;
  x: number;
  z: number;
  yaw: number;
  turretYaw: number;
  phase: number;
  hullHex: string;
  camoHex: string;
  turretHex: string;
  attached: boolean;
}

interface SlotPlacement {
  x: number;
  z: number;
  yaw: number;
  turret: number;
}

const MAX_SQUAD_SLOTS = 8;

// Staggered hero V-formation facing the camera with clean 3/4 armor silhouettes
function getSlotPlacement(index: number, total: number, isSelf: boolean, mode: 'title' | 'squad'): SlotPlacement {
  if (mode === 'title' || total <= 1) {
    return { x: 0, z: 0.2, yaw: 0.58, turret: -0.14 };
  }
  if (isSelf) {
    return { x: 0, z: 2.4, yaw: 0.42, turret: -0.1 };
  }
  const positions: SlotPlacement[] = [
    { x: -6.8, z: -1.4, yaw: 0.54, turret: -0.12 },
    { x: 6.8, z: -1.4, yaw: -0.34, turret: 0.1 },
    { x: -12.8, z: -4.4, yaw: 0.62, turret: -0.14 },
    { x: 12.8, z: -4.4, yaw: -0.44, turret: 0.12 },
    { x: -4.2, z: -7.6, yaw: 0.44, turret: -0.08 },
    { x: 4.2, z: -7.6, yaw: -0.22, turret: 0.08 },
    { x: 0.0, z: -11.6, yaw: 0.16, turret: -0.06 },
  ];
  return positions[Math.max(0, Math.min(positions.length - 1, index))];
}

function createCommandPadTexture(): THREE.CanvasTexture {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const cx = size * 0.5;
  const cy = size * 0.5;

  // Sun-bleached weathered desert tarmac/concrete
  ctx.fillStyle = '#7c7366';
  ctx.fillRect(0, 0, size, size);

  let seed = 7331;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  // Broad dust drifts & darker oil/tire patches
  for (let i = 0; i < 650; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 10 + rand() * 58;
    const isDust = rand() > 0.42;
    ctx.fillStyle = isDust ? 'rgba(188, 158, 118, 0.075)' : 'rgba(38, 34, 29, 0.075)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Fine mineral grain
  for (let i = 0; i < 2400; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const a = 0.05 + rand() * 0.09;
    ctx.fillStyle = rand() > 0.5 ? `rgba(224,205,176,${a})` : `rgba(34,30,26,${a})`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Radial concrete expansion joints
  ctx.strokeStyle = 'rgba(36, 32, 28, 0.36)';
  ctx.lineWidth = 3;
  for (let i = 0; i < 8; i++) {
    const ang = (i * Math.PI) / 4;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(ang) * 115, cy + Math.sin(ang) * 115);
    ctx.lineTo(cx + Math.cos(ang) * 490, cy + Math.sin(ang) * 490);
    ctx.stroke();
  }

  // Outer tactical ring + amber dashed segments
  ctx.strokeStyle = 'rgba(232, 181, 66, 0.48)';
  ctx.lineWidth = 9;
  ctx.beginPath();
  ctx.arc(cx, cy, 430, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(28, 25, 22, 0.5)';
  ctx.lineWidth = 14;
  ctx.setLineDash([42, 34]);
  ctx.beginPath();
  ctx.arc(cx, cy, 456, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Compass degree ticks around center ring
  ctx.strokeStyle = 'rgba(240, 226, 198, 0.34)';
  for (let i = 0; i < 36; i++) {
    const ang = (i * Math.PI * 2) / 36;
    const major = i % 3 === 0;
    const r0 = major ? 242 : 254;
    const r1 = 272;
    ctx.lineWidth = major ? 5 : 2.5;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(ang) * r0, cy + Math.sin(ang) * r0);
    ctx.lineTo(cx + Math.cos(ang) * r1, cy + Math.sin(ang) * r1);
    ctx.stroke();
  }

  // Inner weathered crosshair
  ctx.strokeStyle = 'rgba(232, 181, 66, 0.3)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(cx, cy, 128, 0, Math.PI * 2);
  ctx.stroke();

  // Sand blowing across outer rim to blend into terrain seamlessly
  const edgeGrad = ctx.createRadialGradient(cx, cy, 340, cx, cy, 512);
  edgeGrad.addColorStop(0, 'rgba(184, 149, 106, 0)');
  edgeGrad.addColorStop(1, 'rgba(184, 149, 106, 0.48)');
  ctx.fillStyle = edgeGrad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function createDustSpriteTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 32, 1, 32, 32, 31);
  g.addColorStop(0, 'rgba(255, 232, 188, 0.85)');
  g.addColorStop(0.45, 'rgba(236, 198, 138, 0.35)');
  g.addColorStop(1, 'rgba(220, 178, 118, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildInstancedGltfProp(
  gltfScene: THREE.Group,
  placements: Array<{ x: number; y?: number; z: number; yaw: number; scale: number }>,
  targetHeight: number,
  castShadow: boolean,
): THREE.InstancedMesh[] {
  gltfScene.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(gltfScene);
  const size = box.getSize(new THREE.Vector3());
  const baseScale = targetHeight / Math.max(size.y, 0.001);
  const minY = box.min.y;
  const centerX = (box.min.x + box.max.x) * 0.5;
  const centerZ = (box.min.z + box.max.z) * 0.5;

  const extracted: Array<{ geo: THREE.BufferGeometry; mat: THREE.Material }> = [];
  const invRoot = new THREE.Matrix4().copy(gltfScene.matrixWorld).invert();
  const localMat = new THREE.Matrix4();

  gltfScene.traverse((obj) => {
    if (obj instanceof THREE.Mesh && obj.geometry) {
      const g = obj.geometry.clone();
      localMat.multiplyMatrices(invRoot, obj.matrixWorld);
      g.applyMatrix4(localMat);
      g.translate(-centerX, -minY, -centerZ);
      g.scale(baseScale, baseScale, baseScale);
      g.computeBoundingSphere();
      const srcMat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
      extracted.push({ geo: g, mat: srcMat.clone() });
    }
  });

  const created: THREE.InstancedMesh[] = [];
  const tmp = new THREE.Object3D();
  for (const part of extracted) {
    const inst = new THREE.InstancedMesh(part.geo, part.mat, placements.length);
    placements.forEach((p, idx) => {
      tmp.position.set(p.x, p.y ?? 0, p.z);
      tmp.rotation.set(0, p.yaw, 0);
      tmp.scale.setScalar(p.scale);
      tmp.updateMatrix();
      inst.setMatrixAt(idx, tmp.matrix);
    });
    inst.instanceMatrix.needsUpdate = true;
    inst.computeBoundingSphere();
    inst.castShadow = castShadow;
    inst.receiveShadow = true;
    created.push(inst);
  }
  return created;
}

export class LobbyGarageScene {
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;

  private textures: DesertTextures;
  private isSoftwareGl: boolean;
  private shadowsEnabled: boolean;
  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private rimLight: THREE.DirectionalLight;

  private fallbackSky: THREE.Mesh;
  private terrainMat: THREE.MeshStandardMaterial;
  private padMat: THREE.MeshStandardMaterial;
  private apronMat: THREE.MeshStandardMaterial;
  private steelPlateMats: THREE.MeshStandardMaterial[] = [];
  private dustPoints: THREE.Points;
  private dustPositions: Float32Array;
  private glbPropsGroup: THREE.Group | null = null;
  private glbApplied = false;
  private terrainPbrApplied = false;
  private hdriApplied = false;
  private defaultEnvTex: THREE.Texture;

  private vehicleModels = new Map<VehicleModelId, GLTF>();
  private avcGltf: GLTF | null = null;
  private slots = new Map<string, ShowcaseSlot>();
  private titleFlanks: TitleFlankProp[] = [];
  private viewportMode: 'title' | 'squad' = 'title';
  private matchMode: MatchMode = 'ffa';
  private aspect = 16 / 9;

  private disposableGeos: THREE.BufferGeometry[] = [];
  private disposableMats: THREE.Material[] = [];
  private disposableTex: THREE.Texture[] = [];
  private clonedAssetTex: THREE.Texture[] = [];
  private glbInstancedMeshes: THREE.InstancedMesh[] = [];

  private camDesired = new THREE.Vector3(4.0, 3.6, 11.2);
  private camLook = new THREE.Vector3(0, 1.45, -0.35);
  private ringGeo: THREE.RingGeometry;
  private camInitialized = false;

  constructor(textures: DesertTextures, defaultEnvTex: THREE.Texture, isSoftwareGl: boolean, shadowsEnabled: boolean) {
    this.textures = textures;
    this.defaultEnvTex = defaultEnvTex;
    this.isSoftwareGl = isSoftwareGl;
    this.shadowsEnabled = !isSoftwareGl && shadowsEnabled;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xcfa97d);
    this.scene.fog = new THREE.FogExp2(0xd5b085, 0.0046);
    this.scene.environment = defaultEnvTex;
    this.scene.environmentIntensity = 0.92;

    this.camera = new THREE.PerspectiveCamera(46, this.aspect, 0.35, 420);
    this.camera.position.copy(this.camDesired);
    this.camera.lookAt(this.camLook);

    this.ringGeo = new THREE.RingGeometry(2.85, 3.16, 48);
    this.ringGeo.rotateX(-Math.PI / 2);
    this.disposableGeos.push(this.ringGeo);

    // Cinematic golden-hour 3-point desert lighting rig
    this.sunLight = new THREE.DirectionalLight(0xffe0ad, 2.95);
    this.sunLight.position.set(34, 24, 22);
    this.sunLight.castShadow = this.shadowsEnabled;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.radius = 2.6;
    const sd = 24;
    this.sunLight.shadow.camera.left = -sd;
    this.sunLight.shadow.camera.right = sd;
    this.sunLight.shadow.camera.top = sd;
    this.sunLight.shadow.camera.bottom = -sd;
    this.sunLight.shadow.camera.near = 4;
    this.sunLight.shadow.camera.far = 96;
    this.sunLight.shadow.bias = -0.0004;
    this.sunLight.shadow.normalBias = 0.028;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.hemiLight = new THREE.HemisphereLight(0x9fcdf2, 0xa87c4f, 0.98);
    this.scene.add(this.hemiLight);

    // Cool sky / warm golden horizon rim light for crisp tank silhouettes
    this.rimLight = new THREE.DirectionalLight(0xffbe73, 1.15);
    this.rimLight.position.set(-28, 12, -30);
    this.scene.add(this.rimLight);

    this.fallbackSky = this.buildAtmosphericSkyDome();
    this.terrainMat = this.buildSweepingTerrain();
    const mats = this.buildTacticalCommandPad();
    this.padMat = mats.padMat;
    this.apronMat = mats.apronMat;
    this.buildPerimeterOutpostDetails();
    const dust = this.buildSunlitDustMotes();
    this.dustPoints = dust.points;
    this.dustPositions = dust.positions;
    this.buildTitleFlankShowcase();
  }

  private trackGeo<T extends THREE.BufferGeometry>(g: T): T {
    this.disposableGeos.push(g);
    return g;
  }

  private trackMat<T extends THREE.Material>(m: T): T {
    this.disposableMats.push(m);
    return m;
  }

  private cloneTex(src: THREE.Texture, rx: number, ry: number, srgb: boolean): THREE.Texture {
    const c = src.clone();
    c.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    c.wrapS = THREE.RepeatWrapping;
    c.wrapT = THREE.RepeatWrapping;
    c.repeat.set(rx, ry);
    c.channel = 0;
    c.needsUpdate = true;
    this.clonedAssetTex.push(c);
    return c;
  }

  private buildAtmosphericSkyDome(): THREE.Mesh {
    const geo = this.trackGeo(new THREE.SphereGeometry(280, 36, 20));
    const mat = this.trackMat(
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        uniforms: {
          uTop: { value: new THREE.Color(0x215082) },
          uMid: { value: new THREE.Color(0x88adc4) },
          uHorizon: { value: new THREE.Color(0xebbf85) },
          uGround: { value: new THREE.Color(0xa87c52) },
          uSunDir: { value: new THREE.Vector3(0.54, 0.2, -0.82).normalize() },
        },
        vertexShader: `
          varying vec3 vDir;
          void main() {
            vDir = normalize(position);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          uniform vec3 uTop;
          uniform vec3 uMid;
          uniform vec3 uHorizon;
          uniform vec3 uGround;
          uniform vec3 uSunDir;
          varying vec3 vDir;
          void main() {
            float y = vDir.y;
            vec3 col = y >= 0.0
              ? mix(uHorizon, uMid, smoothstep(0.0, 0.28, y))
              : mix(uHorizon, uGround, smoothstep(0.0, -0.25, y));
            col = mix(col, uTop, smoothstep(0.22, 0.85, max(y, 0.0)));
            float sunAmt = max(dot(normalize(vDir), uSunDir), 0.0);
            col += vec3(1.0, 0.82, 0.52) * pow(sunAmt, 10.0) * 0.34;
            col += vec3(1.0, 0.94, 0.80) * pow(sunAmt, 120.0) * 0.65;
            // Subtle high wispy desert clouds
            float c = sin(vDir.x * 14.0 + vDir.z * 9.0) * cos(vDir.z * 11.0 - vDir.x * 6.0);
            float cloudBand = smoothstep(0.06, 0.22, y) * (1.0 - smoothstep(0.32, 0.58, y));
            col = mix(col, vec3(0.98, 0.89, 0.76), smoothstep(0.15, 0.75, c) * cloudBand * 0.22);
            gl_FragColor = vec4(col, 1.0);
          }
        `,
      }),
    );
    const dome = new THREE.Mesh(geo, mat);
    this.scene.add(dome);
    return dome;
  }

  private buildSweepingTerrain(): THREE.MeshStandardMaterial {
    // Broad gently undulating desert basin so the horizon dissolves seamlessly into the HDRI sky
    const geo = this.trackGeo(new THREE.PlaneGeometry(360, 360, 72, 72));
    geo.rotateX(-Math.PI / 2);
    const pos = geo.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const r = Math.hypot(x, z + 1.5);
      // Keep central tactical pad zone dead flat at y = -0.05
      const flatBlend = THREE.MathUtils.smoothstep(r, 24, 62);
      const ridge =
        (Math.sin(x * 0.032 + 0.5) * Math.cos(z * 0.028) * 3.8 +
          Math.sin(x * 0.075 - z * 0.06) * 1.45 +
          Math.max(0, -z - 42) * 0.08) *
        flatBlend;
      // Keep foreground clear behind camera
      const backLift = z > 18 ? 0 : 1;
      pos.setY(i, -0.05 + ridge * backLift);
    }
    geo.computeVertexNormals();

    const mat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: this.textures.sandAlbedo,
        roughnessMap: this.textures.sandRoughness,
        bumpMap: this.textures.sandBump,
        bumpScale: 0.14,
        roughness: 0.94,
        metalness: 0.02,
      }),
    );
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    this.scene.add(mesh);
    return mat;
  }

  private buildTacticalCommandPad(): { padMat: THREE.MeshStandardMaterial; apronMat: THREE.MeshStandardMaterial } {
    const padTex = createCommandPadTexture();
    this.disposableTex.push(padTex);

    // Wide bevelled concrete tactical staging pad flush at y = 0
    const padGeo = this.trackGeo(new THREE.CylinderGeometry(18.5, 20.2, 0.24, 32));
    const padMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: padTex,
        bumpMap: this.textures.concreteBump,
        bumpScale: 0.045,
        roughness: 0.86,
        metalness: 0.05,
      }),
    );
    const pad = new THREE.Mesh(padGeo, padMat);
    pad.position.set(0, -0.12, -2.2);
    pad.receiveShadow = true;
    this.scene.add(pad);

    // Outer compacted gravel collar ring
    const apronGeo = this.trackGeo(new THREE.RingGeometry(18.2, 26.5, 40));
    apronGeo.rotateX(-Math.PI / 2);
    const apronMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: this.textures.concreteAlbedo,
        bumpMap: this.textures.concreteBump,
        bumpScale: 0.06,
        color: 0xa89275,
        roughness: 0.94,
        metalness: 0.02,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      }),
    );
    const apron = new THREE.Mesh(apronGeo, apronMat);
    apron.position.set(0, -0.02, -2.2);
    apron.receiveShadow = true;
    this.scene.add(apron);

    // Subtle steel curb segments & glowing amber edge markers around the pad rim
    const curbMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x3f4348,
        roughness: 0.56,
        metalness: 0.62,
      }),
    );
    this.steelPlateMats.push(curbMat);
    const markerMat = this.trackMat(new THREE.MeshBasicMaterial({ color: 0xf5b82e }));
    const curbGeo = this.trackGeo(new THREE.BoxGeometry(2.6, 0.14, 0.55));
    const markerGeo = this.trackGeo(new THREE.BoxGeometry(0.9, 0.06, 0.12));

    for (let i = 0; i < 12; i++) {
      const ang = (i * Math.PI * 2) / 12 + Math.PI / 12;
      const r = 18.6;
      const x = Math.sin(ang) * r;
      const z = -2.2 + Math.cos(ang) * r;
      const curb = new THREE.Mesh(curbGeo, curbMat);
      curb.position.set(x, 0.03, z);
      curb.rotation.y = ang;
      curb.receiveShadow = true;
      this.scene.add(curb);

      if (i % 2 === 0) {
        const marker = new THREE.Mesh(markerGeo, markerMat);
        marker.position.set(x * 0.98, 0.11, -2.2 + Math.cos(ang) * (r * 0.98));
        marker.rotation.y = ang;
        this.scene.add(marker);
      }
    }

    return { padMat, apronMat };
  }

  private buildPerimeterOutpostDetails(): void {
    // Low angled armor blast shields on far left/right flanks — keeps center HDRI vista wide open
    const steelMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x4b463f,
        roughness: 0.64,
        metalness: 0.55,
      }),
    );
    this.steelPlateMats.push(steelMat);

    const trimMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xc28a2d,
        roughness: 0.52,
        metalness: 0.25,
      }),
    );
    const poleMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x35393e,
        roughness: 0.5,
        metalness: 0.72,
      }),
    );
    const lampMat = this.trackMat(new THREE.MeshBasicMaterial({ color: 0xffe8b8 }));

    // Distant field lighting masts with angled hoods (composite multi-part groups)
    const buildMast = (x: number, z: number, ry: number) => {
      const grp = new THREE.Group();
      grp.position.set(x, 0, z);
      grp.rotation.y = ry;

      const plinth = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(1.15, 0.55, 1.15)), steelMat);
      plinth.position.y = 0.275;
      plinth.castShadow = this.shadowsEnabled;
      plinth.receiveShadow = true;
      grp.add(plinth);

      const stripe = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(1.18, 0.14, 1.18)), trimMat);
      stripe.position.y = 0.48;
      grp.add(stripe);

      const shaft = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.11, 0.17, 7.6, 10)), poleMat);
      shaft.position.y = 0.55 + 3.8;
      shaft.castShadow = this.shadowsEnabled;
      grp.add(shaft);

      const arm = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.18, 0.18, 1.9)), poleMat);
      arm.position.set(0, 8.1, 0.8);
      grp.add(arm);

      const head = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(1.6, 0.34, 0.55)), poleMat);
      head.position.set(0, 7.98, 1.6);
      head.rotation.x = 0.35;
      grp.add(head);

      const emitter = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(1.36, 0.22)), lampMat);
      emitter.position.set(0, 7.82, 1.72);
      emitter.rotation.x = Math.PI * 0.5 + 0.35;
      grp.add(emitter);

      this.scene.add(grp);
    };

    buildMast(-17.8, -11.5, 0.62);
    buildMast(17.8, -11.5, -0.62);

    // Sculpted layered desert boulders around the outer ring (organic displaced icosahedrons)
    const rockMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: this.textures.cliffAlbedo,
        bumpMap: this.textures.cliffBump,
        bumpScale: 0.2,
        color: 0xc2986d,
        roughness: 0.94,
        metalness: 0.02,
      }),
    );
    const rockCoords: Array<[number, number, number, number, number, number]> = [
      [-23.5, -18.0, 3.6, 2.2, 2.9, 0.4],
      [-27.2, -13.4, 2.5, 1.4, 2.1, 1.2],
      [24.2, -17.0, 3.8, 2.4, 3.0, -0.6],
      [27.8, -12.0, 2.2, 1.3, 1.9, 2.1],
      [-28.0, -2.5, 2.8, 1.5, 2.4, 0.9],
      [29.0, -1.0, 2.6, 1.4, 2.2, -1.1],
    ];
    rockCoords.forEach(([x, z, sx, sy, sz, ry], idx) => {
      const geo = this.trackGeo(new THREE.IcosahedronGeometry(1, 2));
      const p = geo.getAttribute('position');
      for (let i = 0; i < p.count; i++) {
        const vx = p.getX(i);
        const vy = p.getY(i);
        const vz = p.getZ(i);
        const noise = 0.84 + 0.16 * Math.sin(vx * 3.1 + idx) * Math.cos(vz * 2.7 - idx);
        p.setXYZ(i, vx * noise * sx, Math.max(-0.45, vy * noise) * sy, vz * noise * sz);
      }
      geo.computeVertexNormals();
      const mesh = new THREE.Mesh(geo, rockMat);
      mesh.position.set(x, 0.15, z);
      mesh.rotation.y = ry;
      mesh.castShadow = this.shadowsEnabled;
      mesh.receiveShadow = true;
      this.scene.add(mesh);
    });
  }

  private buildSunlitDustMotes(): { points: THREE.Points; positions: Float32Array } {
    const count = 90;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3 + 0] = (Math.random() - 0.5) * 44;
      positions[i * 3 + 1] = 0.5 + Math.random() * 8.5;
      positions[i * 3 + 2] = -18 + Math.random() * 28;
    }
    const geo = this.trackGeo(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const tex = createDustSpriteTexture();
    this.disposableTex.push(tex);
    const mat = this.trackMat(
      new THREE.PointsMaterial({
        map: tex,
        size: 0.34,
        transparent: true,
        opacity: 0.42,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    const points = new THREE.Points(geo, mat);
    this.scene.add(points);
    return { points, positions };
  }

  private buildTitleFlankShowcase(): void {
    // Flank the solo hero tank on the Title screen so players immediately see the new vehicles
    const defs: Array<{
      modelId: VehicleModelId;
      x: number;
      z: number;
      yaw: number;
      turretYaw: number;
      hullHex: string;
      camoHex: string;
      turretHex: string;
    }> = [
      {
        modelId: 'armored_vehicle_mk1',
        x: -7.4,
        z: -4.2,
        yaw: 0.72,
        turretYaw: -0.18,
        hullHex: '#5a6b48',
        camoHex: '#3f4c34',
        turretHex: '#63754e',
      },
      {
        modelId: 'armored_vehicle_mk2_mobile',
        x: 7.4,
        z: -4.2,
        yaw: -0.58,
        turretYaw: 0.16,
        hullHex: '#525d6b',
        camoHex: '#38404a',
        turretHex: '#5b6775',
      },
      {
        modelId: 'tank_destroyer',
        x: -11.4,
        z: -8.6,
        yaw: 0.56,
        turretYaw: 0.0,
        hullHex: '#b88d5c',
        camoHex: '#8d6840',
        turretHex: '#c29968',
      },
      {
        modelId: 'anti_aircraft_mobile',
        x: 11.4,
        z: -8.6,
        yaw: -0.48,
        turretYaw: 0.22,
        hullHex: '#4f6d7a',
        camoHex: '#364d57',
        turretHex: '#5b7b8a',
      },
      {
        modelId: 'avc_mk1',
        x: 0.0,
        z: -10.8,
        yaw: 0.28,
        turretYaw: -0.08,
        hullHex: '#9e4f3f',
        camoHex: '#73382d',
        turretHex: '#ab5a48',
      },
    ];

    defs.forEach((d, idx) => {
      const rig = createTankRig(
        d.hullHex,
        d.camoHex,
        d.turretHex,
        this.textures.contactShadow,
        this.shadowsEnabled,
        this.textures.armorBump,
        {
          armorBump: this.textures.armorBump,
          armorWearAlbedo: this.textures.armorWearAlbedo,
          trackAlbedo: this.textures.trackAlbedo,
          trackBump: this.textures.trackBump,
        },
      );
      rig.labelSprite.visible = false;
      rig.setSelfHighlight(false);
      rig.root.position.set(d.x, 0, d.z);
      rig.hull.rotation.y = d.yaw;
      rig.turret.rotation.y = d.yaw + d.turretYaw;
      rig.root.visible = this.viewportMode === 'title';
      this.scene.add(rig.root);

      this.titleFlanks.push({
        modelId: d.modelId,
        rig,
        x: d.x,
        z: d.z,
        yaw: d.yaw,
        turretYaw: d.turretYaw,
        phase: idx * 1.45 + 0.6,
        hullHex: d.hullHex,
        camoHex: d.camoHex,
        turretHex: d.turretHex,
        attached: false,
      });
    });
  }

  private attachRigModel(rig: TankRig, modelId: VehicleModelId, castShadow: boolean): boolean {
    const gltf = this.vehicleModels.get(modelId) ?? (modelId === 'avc_mk1' ? this.avcGltf : null);
    const entry = getVehicleEntry(modelId);
    if (!gltf || !entry) return false;
    const res = rig.attachVehicleModel(gltf, entry.spec, !this.isSoftwareGl && castShadow);
    return res.attached;
  }

  /**
   * Upgrades the lobby vista seamlessly with the real high-resolution HDRI sky,
   * PBR ground textures, rusty metal steel plates, and real GLB desert props.
   * Reuses the engine's cached DesertAssetBundle (zero duplicate network downloads).
   */
  applyDesertBundle(bundle: DesertAssetBundle, envTex: THREE.Texture | null, castShadow: boolean): void {
    // 1) High-res 1K HDRI sky panorama + crisp PBR metallic armor reflections
    if (bundle.envExr && !this.hdriApplied) {
      this.hdriApplied = true;
      this.scene.background = bundle.envExr;
      this.scene.backgroundBlurriness = 0.035;
      this.scene.backgroundIntensity = 0.94;
      this.scene.backgroundRotation.set(0, 1.38, 0);
      this.fallbackSky.visible = false;
      this.scene.fog = new THREE.FogExp2(0xd8bd98, 0.0042);
    }
    if (envTex) {
      this.scene.environment = envTex;
      this.scene.environmentIntensity = 1.05;
    }

    // 2) Real PBR gravelly_sand + rocky_trail terrain & rusty_metal plates (cloned wrappers so map.ts UVs stay untouched)
    if (!this.terrainPbrApplied && bundle.gravellySand) {
      this.terrainPbrApplied = true;
      const gsDiff = this.cloneTex(bundle.gravellySand.diff, 28, 28, true);
      const gsNor = this.cloneTex(bundle.gravellySand.nor, 28, 28, false);
      const gsArm = this.cloneTex(bundle.gravellySand.arm, 28, 28, false);

      this.terrainMat.map = gsDiff;
      this.terrainMat.normalMap = gsNor;
      this.terrainMat.normalScale = new THREE.Vector2(1.0, 1.0);
      this.terrainMat.roughnessMap = gsArm;
      this.terrainMat.aoMap = gsArm;
      this.terrainMat.aoMapIntensity = 0.65;
      this.terrainMat.bumpMap = null;
      this.terrainMat.roughness = 1.0;
      this.terrainMat.metalness = 0.0;
      this.terrainMat.needsUpdate = true;

      if (bundle.rockyTrail) {
        const rtDiff = this.cloneTex(bundle.rockyTrail.diff, 4.5, 4.5, true);
        const rtNor = this.cloneTex(bundle.rockyTrail.nor, 4.5, 4.5, false);
        const rtArm = this.cloneTex(bundle.rockyTrail.arm, 4.5, 4.5, false);

        this.apronMat.map = rtDiff;
        this.apronMat.normalMap = rtNor;
        this.apronMat.normalScale = new THREE.Vector2(0.85, 0.85);
        this.apronMat.roughnessMap = rtArm;
        this.apronMat.aoMap = rtArm;
        this.apronMat.aoMapIntensity = 0.6;
        this.apronMat.bumpMap = null;
        this.apronMat.color.setHex(0xe8d9c4);
        this.apronMat.roughness = 1.0;
        this.apronMat.needsUpdate = true;
      }

      if (bundle.rustyMetal) {
        const rmDiff = this.cloneTex(bundle.rustyMetal.diff, 1, 1, true);
        const rmArm = this.cloneTex(bundle.rustyMetal.arm, 1, 1, false);
        const rmAo = this.cloneTex(bundle.rustyMetal.ao, 1, 1, false);
        for (const m of this.steelPlateMats) {
          m.map = rmDiff;
          m.roughnessMap = rmArm;
          m.metalnessMap = rmArm;
          m.aoMap = rmAo;
          m.aoMapIntensity = 0.8;
          m.color.setHex(0x8e867c);
          m.roughness = 0.95;
          m.metalness = 0.62;
          m.needsUpdate = true;
        }
      }
    }

    // 3) High-detail real GLB desert props framing the command pad (clear of all tank slots)
    if (!this.glbApplied && (bundle.barrel || bundle.roadBarrier || bundle.utilityBox)) {
      this.glbApplied = true;
      const group = new THREE.Group();
      this.glbPropsGroup = group;
      this.scene.add(group);
      const cast = !this.isSoftwareGl && castShadow;

      if (bundle.barrel) {
        const meshes = buildInstancedGltfProp(
          bundle.barrel.scene,
          [
            { x: -14.8, z: -10.6, yaw: 0.4, scale: 1.0 },
            { x: -15.7, z: -9.8, yaw: 1.9, scale: 0.96 },
            { x: -13.9, z: -11.3, yaw: -0.7, scale: 1.04 },
            { x: 14.9, z: -10.4, yaw: 1.1, scale: 1.0 },
            { x: 15.8, z: -9.5, yaw: -0.3, scale: 0.98 },
          ],
          1.42,
          cast,
        );
        meshes.forEach((m) => {
          this.glbInstancedMeshes.push(m);
          group.add(m);
        });
      }

      if (bundle.roadBarrier) {
        const meshes = buildInstancedGltfProp(
          bundle.roadBarrier.scene,
          [
            { x: -10.5, z: -16.8, yaw: 0.34, scale: 1.0 },
            { x: 10.5, z: -16.8, yaw: -0.34, scale: 1.0 },
            { x: -17.6, z: -4.2, yaw: Math.PI * 0.5 - 0.14, scale: 1.0 },
            { x: 17.6, z: -4.2, yaw: Math.PI * 0.5 + 0.14, scale: 1.0 },
          ],
          1.34,
          cast,
        );
        meshes.forEach((m) => {
          this.glbInstancedMeshes.push(m);
          group.add(m);
        });
      }

      if (bundle.utilityBox) {
        const meshes = buildInstancedGltfProp(
          bundle.utilityBox.scene,
          [
            { x: -15.8, z: -13.6, yaw: 0.55, scale: 1.0 },
            { x: 15.8, z: -13.6, yaw: -0.55, scale: 1.0 },
          ],
          1.62,
          cast,
        );
        meshes.forEach((m) => {
          this.glbInstancedMeshes.push(m);
          group.add(m);
        });
      }
    }
  }

  setEnvironment(envTex: THREE.Texture): void {
    this.scene.environment = envTex || this.defaultEnvTex;
  }

  setQuality(q: GraphicsQuality): void {
    this.dustPoints.visible = q !== 'low';
    this.setShadowsEnabled(q !== 'low');
  }

  setShadowsEnabled(enabled: boolean): void {
    this.shadowsEnabled = !this.isSoftwareGl && enabled;
    this.sunLight.castShadow = this.shadowsEnabled;
    for (const slot of this.slots.values()) {
      slot.rig.setShadowEnabled(this.shadowsEnabled);
    }
    for (const flank of this.titleFlanks) {
      flank.rig.setShadowEnabled(this.shadowsEnabled);
    }
    for (const m of this.glbInstancedMeshes) {
      m.castShadow = this.shadowsEnabled;
    }
  }

  setAvcModel(gltf: GLTF | null, castShadow: boolean): void {
    this.avcGltf = gltf;
    if (!gltf) return;
    this.vehicleModels.set('avc_mk1', gltf);
    this.setVehicleModels(this.vehicleModels, castShadow);
  }

  setVehicleModels(models: Map<VehicleModelId, GLTF>, castShadow: boolean): void {
    this.vehicleModels = models;
    const cast = !this.isSoftwareGl && castShadow;
    for (const slot of this.slots.values()) {
      const targetModelId = getVehicleIdForLoadout(slot.loadoutId);
      if (slot.attachedModelId !== targetModelId && this.vehicleModels.has(targetModelId)) {
        if (this.attachRigModel(slot.rig, targetModelId, cast)) {
          slot.attachedModelId = targetModelId;
        }
      }
    }
    for (const flank of this.titleFlanks) {
      if (!flank.attached && this.vehicleModels.has(flank.modelId)) {
        flank.attached = this.attachRigModel(flank.rig, flank.modelId, cast);
      }
    }
  }

  setViewportMode(mode: 'title' | 'squad'): void {
    if (this.viewportMode === mode) return;
    this.viewportMode = mode;
    this.relayoutSlots();
  }

  setViewport(w: number, h: number): void {
    if (w <= 0 || h <= 0) return;
    this.aspect = w / h;
    this.camera.aspect = this.aspect;
    this.camera.updateProjectionMatrix();
  }

  syncSquad(members: LobbySquadMember[], matchMode: MatchMode): void {
    this.matchMode = matchMode;
    const capped = members.slice(0, MAX_SQUAD_SLOTS);
    const keepIds = new Set(capped.map((m) => m.id));

    for (const [id, slot] of this.slots.entries()) {
      if (!keepIds.has(id)) {
        this.scene.remove(slot.rig.root);
        this.scene.remove(slot.ringMesh);
        slot.rig.dispose();
        slot.ringMat.dispose();
        this.slots.delete(id);
      }
    }

    capped.forEach((m, idx) => {
      const loadout = sharedGetLoadout(m.loadoutId);
      const hullHex = m.hullColor || loadout.hullColor;
      const paint = getPaintFromHex(hullHex);
      const ready = Boolean(m.ready);
      const team: TeamId | null = matchMode === 'team' ? (m.team ?? null) : null;

      const targetModelId = getVehicleIdForLoadout(m.loadoutId);
      let slot = this.slots.get(m.id);
      if (!slot) {
        const rig = createTankRig(
          paint.hullColor,
          paint.camoAccent,
          paint.turretColor,
          this.textures.contactShadow,
          this.shadowsEnabled,
          this.textures.armorBump,
          {
            armorBump: this.textures.armorBump,
            armorWearAlbedo: this.textures.armorWearAlbedo,
            trackAlbedo: this.textures.trackAlbedo,
            trackBump: this.textures.trackBump,
          },
        );
        rig.labelSprite.visible = false;
        rig.setSelfHighlight(false);
        let attachedModelId: VehicleModelId | null = null;
        if (this.attachRigModel(rig, targetModelId, this.shadowsEnabled)) {
          attachedModelId = targetModelId;
        }
        const ringMat = new THREE.MeshBasicMaterial({
          color: 0xf5b82e,
          transparent: true,
          opacity: 0.65,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -2,
        });
        const ringMesh = new THREE.Mesh(this.ringGeo, ringMat);
        ringMesh.position.y = 0.025;

        this.scene.add(rig.root);
        this.scene.add(ringMesh);
        slot = {
          id: m.id,
          loadoutId: m.loadoutId,
          hullColor: hullHex,
          team,
          ready,
          isSelf: m.isSelf,
          rig,
          ringMesh,
          ringMat,
          baseX: 0,
          baseZ: 0,
          baseYaw: 0.45,
          turretBase: -0.1,
          phaseOffset: idx * 1.37,
          attachedModelId,
        };
        this.slots.set(m.id, slot);
      } else {
        if (slot.loadoutId !== m.loadoutId) {
          slot.loadoutId = m.loadoutId;
          if (this.attachRigModel(slot.rig, targetModelId, this.shadowsEnabled)) {
            slot.attachedModelId = targetModelId;
          }
        }
        if (slot.hullColor.toLowerCase() !== hullHex.toLowerCase()) {
          slot.rig.setPalette(paint.hullColor, paint.camoAccent, paint.turretColor);
          slot.hullColor = hullHex;
        } else {
          slot.rig.setPalette(paint.hullColor, paint.camoAccent, paint.turretColor);
        }
        slot.team = team;
        slot.ready = ready;
        slot.isSelf = m.isSelf;
      }

      const ringColor = ready
        ? 0x34d399
        : matchMode === 'team' && team === 'blue'
          ? 0x38bdf8
          : matchMode === 'team' && team === 'red'
            ? 0xfb7185
            : 0xf5b82e;
      slot.ringMat.color.setHex(ringColor);
      slot.ringMat.opacity = this.viewportMode === 'squad' ? (ready ? 0.92 : 0.68) : 0.36;
    });

    this.relayoutSlots();
  }

  private relayoutSlots(): void {
    const arr = Array.from(this.slots.values());
    const others = arr.filter((s) => !s.isSelf);
    const total = arr.length;
    const mode = this.viewportMode;

    arr.forEach((slot) => {
      const otherIdx = others.indexOf(slot);
      const place = getSlotPlacement(otherIdx >= 0 ? otherIdx : 0, total, slot.isSelf, mode);
      slot.baseX = place.x;
      slot.baseZ = place.z;
      slot.baseYaw = place.yaw;
      slot.turretBase = place.turret;
      slot.rig.root.position.set(place.x, 0, place.z);
      slot.rig.hull.rotation.y = place.yaw;
      // rig.turret is a child of rig.root (not rig.hull), so include baseYaw so turret tracks hull heading
      slot.rig.turret.rotation.y = place.yaw + place.turret;
      slot.ringMesh.position.set(place.x, 0.025, place.z);
      slot.ringMat.opacity = mode === 'squad' ? (slot.ready ? 0.92 : 0.68) : 0.36;
    });

    arr.forEach((slot) => {
      const visible = mode === 'squad' || slot.isSelf;
      slot.rig.root.visible = visible;
      slot.ringMesh.visible = visible;
    });
    for (const flank of this.titleFlanks) {
      flank.rig.root.visible = mode === 'title';
    }
  }

  update(dt: number, elapsed: number): void {
    const slotCount = this.viewportMode === 'squad' ? Math.max(1, this.slots.size) : 1;
    const portraitFactor = this.aspect < 1.0 ? Math.min(1.65, 1.0 / Math.max(0.55, this.aspect)) : 1.0;

    // Gentle turret breathing + radar spin aligned cleanly to each tank's hull yaw
    for (const slot of this.slots.values()) {
      if (!slot.rig.root.visible) continue;
      const sway = Math.sin(elapsed * 0.42 + slot.phaseOffset) * 0.14;
      slot.rig.turret.rotation.y = slot.baseYaw + slot.turretBase + sway;
      slot.rig.updateIdle(elapsed);
      if (this.viewportMode === 'squad' && slot.ready) {
        slot.ringMat.opacity = 0.72 + Math.sin(elapsed * 3.0 + slot.phaseOffset) * 0.2;
      }
    }

    for (const flank of this.titleFlanks) {
      if (!flank.rig.root.visible) continue;
      if (flank.modelId !== 'tank_destroyer') {
        flank.rig.turret.rotation.y =
          flank.yaw + flank.turretYaw + Math.sin(elapsed * 0.35 + flank.phase) * 0.12;
      }
      flank.rig.updateIdle(elapsed);
    }

    // Subtle sunlit desert dust drift
    if (this.dustPoints.visible) {
      const attr = this.dustPoints.geometry.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < this.dustPositions.length; i += 3) {
        this.dustPositions[i] += dt * 0.85;
        this.dustPositions[i + 1] += Math.sin(elapsed * 0.5 + i) * dt * 0.08;
        if (this.dustPositions[i] > 22) this.dustPositions[i] = -22;
      }
      attr.needsUpdate = true;
    }

    // Cinematic camera framing for solo title (framing hero + flanking new tanks), squad landscape, and portrait
    const swayX = Math.sin(elapsed * 0.22) * (this.viewportMode === 'squad' ? 0.95 : 0.75);
    if (this.viewportMode === 'title') {
      const dist = 12.8 * portraitFactor;
      this.camDesired.set(2.4 * (this.aspect < 1 ? 0.42 : 1) + swayX, 4.1 + (portraitFactor - 1) * 1.4, dist);
      this.camLook.set(0.0, 1.45, -2.0);
    } else {
      const spread = slotCount <= 1 ? 0 : slotCount <= 3 ? 3.8 : slotCount <= 5 ? 6.6 : 8.8;
      const baseZ = 10.8 + spread * 0.85;
      const baseY = 4.4 + spread * 0.42;
      this.camDesired.set(
        swayX,
        baseY + (portraitFactor - 1) * 2.6,
        baseZ * (this.aspect < 1 ? Math.min(1.55, portraitFactor * 0.96) : 1.0),
      );
      this.camLook.set(0, 1.35, -Math.min(4.2, spread * 0.45));
    }

    if (!this.camInitialized) {
      this.camera.position.copy(this.camDesired);
      this.camInitialized = true;
    } else {
      this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, this.camDesired.x, 3.8, dt);
      this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, this.camDesired.y, 3.8, dt);
      this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, this.camDesired.z, 3.8, dt);
    }
    this.camera.lookAt(this.camLook);

    const targetFov = this.viewportMode === 'squad' ? (this.aspect < 1 ? 56 : 48) : this.aspect < 1 ? 52 : 45;
    if (Math.abs(this.camera.fov - targetFov) > 0.08) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 4.5, dt);
      this.camera.updateProjectionMatrix();
    }
  }

  dispose(): void {
    for (const slot of this.slots.values()) {
      this.scene.remove(slot.rig.root);
      this.scene.remove(slot.ringMesh);
      slot.rig.dispose();
      slot.ringMat.dispose();
    }
    this.slots.clear();
    for (const flank of this.titleFlanks) {
      this.scene.remove(flank.rig.root);
      flank.rig.dispose();
    }
    this.titleFlanks = [];
    if (this.glbPropsGroup) {
      this.scene.remove(this.glbPropsGroup);
      for (const m of this.glbInstancedMeshes) {
        m.geometry.dispose();
        if (Array.isArray(m.material)) m.material.forEach((mat) => mat.dispose());
        else m.material.dispose();
      }
      this.glbInstancedMeshes = [];
      this.glbPropsGroup = null;
    }
    for (const g of this.disposableGeos) g.dispose();
    for (const m of this.disposableMats) m.dispose();
    for (const t of this.disposableTex) t.dispose();
    for (const t of this.clonedAssetTex) t.dispose();
    this.disposableGeos = [];
    this.disposableMats = [];
    this.disposableTex = [];
    this.clonedAssetTex = [];
  }
}
