import * as THREE from 'three';
import type { DesertAssetBundle } from '../assets/desertAssets';
import type { DesertTextures } from './textures';
import type { BoxObstacle, GraphicsQuality, MapId } from './types';

export const MAP_HALF_EXTENT = 120; // Default 240x240 battlefield
export const VALLEY_HALF_EXTENT = 600; // Expansive 1200x1200 mega theater

export const DEFAULT_SPAWN_POINTS: Array<{ x: number; z: number; yaw: number }> = [
  { x: -82, z: -64, yaw: Math.PI * 0.25 },
  { x: 82, z: 64, yaw: -Math.PI * 0.75 },
  { x: 82, z: -64, yaw: -Math.PI * 0.25 },
  { x: -82, z: 64, yaw: Math.PI * 0.75 },
  { x: 0, z: -92, yaw: 0 },
  { x: 0, z: 92, yaw: Math.PI },
  { x: -92, z: 0, yaw: Math.PI * 0.5 },
  { x: 92, z: 0, yaw: -Math.PI * 0.5 },
];

export const VALLEY_SPAWN_POINTS: Array<{ x: number; z: number; yaw: number }> = [
  { x: -135, z: -85, yaw: Math.PI * 0.3 },
  { x: 135, z: 75, yaw: -Math.PI * 0.7 },
  { x: 135, z: -85, yaw: -Math.PI * 0.3 },
  { x: -135, z: 75, yaw: Math.PI * 0.7 },
  { x: 0, z: -175, yaw: 0 },
  { x: 0, z: 215, yaw: Math.PI },
  { x: -210, z: 0, yaw: Math.PI * 0.5 },
  { x: 210, z: 0, yaw: -Math.PI * 0.5 },
];

export interface CrateSpot {
  kind: 'repair' | 'overcharge' | 'fuel';
  x: number;
  z: number;
}

export const DEFAULT_CRATE_SPOTS: CrateSpot[] = [
  { kind: 'repair', x: 0, z: 0 },
  { kind: 'overcharge', x: -24, z: -48 },
  { kind: 'overcharge', x: 24, z: 48 },
  { kind: 'repair', x: -58, z: -24 },
  { kind: 'repair', x: 58, z: 24 },
  { kind: 'fuel', x: 0, z: -34 },
  { kind: 'fuel', x: 0, z: 34 },
  { kind: 'repair', x: -56, z: 32 },
  { kind: 'overcharge', x: 56, z: -32 },
  { kind: 'fuel', x: -86, z: 0 },
];

export interface BattleMap {
  mapId: MapId;
  halfExtent: number;
  spawnPoints: Array<{ x: number; z: number; yaw: number }>;
  crateSpots: CrateSpot[];
  group: THREE.Group;
  obstacles: BoxObstacle[];
  skyUniforms: {
    uTopColor: { value: THREE.Color };
    uHorizonColor: { value: THREE.Color };
    uSunDir: { value: THREE.Vector3 };
    uTime: { value: number };
    uCloudStrength: { value: number };
    uAuroraStrength: { value: number };
  };
  radarDish: THREE.Group;
  rotatingProps: THREE.Object3D[];
  ambientPoints: THREE.Points;
  ambientSpeedY: number;
  ambientDriftX: number;
  onAnimate?: (elapsed: number, dt: number) => void;
  applyDesertAssets?: (bundle: DesertAssetBundle, quality: GraphicsQuality) => void;
  setPropQuality?: (quality: GraphicsQuality) => void;
  dispose: () => void;
}

export type DesertMap = BattleMap;

function createSkyDome(
  sunDir: [number, number, number],
  cloudStrength: number,
  radius = 520,
  auroraStrength = 0,
) {
  const skyUniforms = {
    uTopColor: { value: new THREE.Color(0x4b749e) },
    uHorizonColor: { value: new THREE.Color(0xe6ccb0) },
    uSunDir: { value: new THREE.Vector3(...sunDir).normalize() },
    uTime: { value: 0 },
    uCloudStrength: { value: cloudStrength },
    uAuroraStrength: { value: auroraStrength },
  };
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: skyUniforms,
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vDir = normalize(wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 uTopColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uSunDir;
      uniform float uTime;
      uniform float uCloudStrength;
      uniform float uAuroraStrength;
      varying vec3 vDir;

      float hash2(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash2(i);
        float b = hash2(i + vec2(1.0, 0.0));
        float c = hash2(i + vec2(0.0, 1.0));
        float d = hash2(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }

      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 4; i++) {
          v += a * noise(p);
          p = p * 2.06 + vec2(17.1, 31.7);
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 sDir = normalize(uSunDir);
        float h = clamp(vDir.y, 0.0, 1.0);
        vec3 col = mix(uHorizonColor, uTopColor, pow(h, 0.48));

        // Warm atmospheric horizon scattering band toward the sun
        float sunAmt = max(dot(vDir, sDir), 0.0);
        float horizonHaze = pow(1.0 - h, 4.5);
        col = mix(col, mix(uHorizonColor, vec3(1.0, 0.9, 0.72), pow(sunAmt, 2.2) * 0.55), horizonHaze * 0.65);

        // Two-layer drifting volumetric-style cumulus clouds with sunlit silver linings
        if (vDir.y > 0.03) {
          vec2 uv = vDir.xz / (vDir.y + 0.22) * 1.4;
          uv += vec2(uTime * 0.011, uTime * 0.004);
          float c = fbm(uv);
          float cEdge = fbm(uv + sDir.xz * 0.09);
          float heightFade = smoothstep(0.03, 0.24, vDir.y) * smoothstep(0.99, 0.52, vDir.y);
          float mask = smoothstep(0.47, 0.77, c) * heightFade;
          float lit = clamp((c - cEdge) * 2.6 + 0.55, 0.0, 1.0);
          vec3 cloudShadow = mix(uTopColor * 0.92, uHorizonColor * 0.9, 0.55);
          vec3 cloudBright = mix(vec3(1.0, 0.99, 0.96), vec3(1.0, 0.88, 0.68), pow(sunAmt, 3.0) * 0.6);
          vec3 cloudCol = mix(cloudShadow, cloudBright, lit);
          // Crisp bright rim toward sun
          cloudCol += vec3(1.0, 0.92, 0.72) * pow(sunAmt, 6.0) * (1.0 - mask * 0.55) * 0.28;
          col = mix(col, cloudCol, mask * uCloudStrength);

          // High wispy cirrus streaks
          float cirrus = smoothstep(0.62, 0.88, fbm(uv * 2.4 + vec2(-uTime * 0.006, 9.2))) * heightFade;
          col = mix(col, vec3(0.98, 0.98, 1.0), cirrus * uCloudStrength * 0.26);
        }

        // Shimmering Northern Lights (Arctic Glacier)
        if (uAuroraStrength > 0.01 && vDir.y > 0.1) {
          vec2 ap = vDir.xz / (vDir.y + 0.35);
          float wave = sin(ap.x * 2.4 + uTime * 0.28) * 0.35 + sin(ap.x * 5.2 - uTime * 0.18) * 0.14;
          float band1 = smoothstep(0.42, 0.0, abs(ap.y - 0.35 - wave));
          float band2 = smoothstep(0.32, 0.0, abs(ap.y + 0.45 + wave * 0.8));
          float curtain = 0.55 + 0.45 * sin(ap.x * 16.0 + uTime * 0.65 + fbm(ap * 2.5) * 4.0);
          float elevMask = smoothstep(0.1, 0.32, vDir.y) * smoothstep(0.95, 0.45, vDir.y);
          vec3 auroraCol = mix(vec3(0.16, 0.94, 0.68), vec3(0.36, 0.66, 1.0), clamp(ap.y + 0.4, 0.0, 1.0));
          col += auroraCol * (band1 * 0.65 + band2 * 0.42) * curtain * elevMask * uAuroraStrength * 0.55;
        }

        // Crisp sun disc + warm Mie glow
        col += vec3(1.0, 0.86, 0.62) * pow(sunAmt, 12.0) * 0.38;
        col += vec3(1.0, 0.97, 0.88) * pow(sunAmt, 280.0) * 1.1;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const skyDome = new THREE.Mesh(new THREE.SphereGeometry(radius, 32, 20), skyMat);
  return { skyDome, skyUniforms };
}

function createAmbientParticles(
  texture: THREE.CanvasTexture,
  count: number,
  colorHex: number,
  size: number,
  opacity: number,
  maxY: number,
): THREE.Points {
  const positions = new Float32Array(count * 3);
  let seed = 918273;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < count; i++) {
    positions[i * 3] = (rand() - 0.5) * 260;
    positions[i * 3 + 1] = 0.8 + rand() * maxY;
    positions[i * 3 + 2] = (rand() - 0.5) * 260;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const mat = new THREE.PointsMaterial({
    map: texture,
    color: colorHex,
    size,
    transparent: true,
    opacity,
    depthWrite: false,
    sizeAttenuation: true,
  });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  return pts;
}

// Sculpted Stratified Canyon Mesa (replaces flat cylinders on Desert Outpost)
function createSculptedMesaGeometry(rTop: number, rBot: number, height: number, seed: number): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(rTop, rBot, height, 18, 6, false);
  const pos = g.getAttribute('position');
  const cols = new Float32Array(pos.count * 3);
  const cBase = new THREE.Color(0x9a8c82);
  const cMid = new THREE.Color(0xe6ddd2);
  const cBand = new THREE.Color(0xc29e88);
  const cTop = new THREE.Color(0xfff4e0);
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    let vx = pos.getX(i);
    const vy = pos.getY(i);
    let vz = pos.getZ(i);
    const hT = Math.max(0, Math.min(1, (vy + height * 0.5) / height));
    const r = Math.hypot(vx, vz);
    if (r > 0.1) {
      const ang = Math.atan2(vz, vx);
      // Terraced rock steps + wind-carved gullies
      const stepWave = Math.sin(hT * Math.PI * 5 + seed) * 0.06;
      const flute =
        1.0 +
        Math.sin(ang * 5 + seed) * 0.18 +
        Math.cos(ang * 9 - seed * 1.4) * 0.09 +
        stepWave;
      // Flared talus apron at bottom
      const apron = hT < 0.28 ? 1.0 + (0.28 - hT) * 1.25 : 1.0;
      const scale = flute * apron;
      vx *= scale;
      vz *= scale;
    }
    pos.setXYZ(i, vx, vy, vz);

    if (hT > 0.94) tmp.copy(cTop);
    else if (Math.sin(hT * 18 + seed) > 0.35) tmp.copy(cBand);
    else tmp.lerpColors(cBase, cMid, hT);
    cols[i * 3] = tmp.r;
    cols[i * 3 + 1] = tmp.g;
    cols[i * 3 + 2] = tmp.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  g.computeVertexNormals();
  return g;
}

// Sculpted Jagged Alpine Mountain Peak with granite base & snow ridges
function createSculptedMountainGeometry(
  radius: number,
  height: number,
  seed: number,
  rockHex: number,
  cragHex: number,
  snowHex: number,
  snowStart = 0.56,
): THREE.BufferGeometry {
  const g = new THREE.ConeGeometry(radius, height, 18, 6, false);
  const pos = g.getAttribute('position');
  const cols = new Float32Array(pos.count * 3);
  const cRock = new THREE.Color(rockHex);
  const cCrag = new THREE.Color(cragHex);
  const cSnow = new THREE.Color(snowHex);
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    let vx = pos.getX(i);
    let vy = pos.getY(i);
    let vz = pos.getZ(i);
    const hT = Math.max(0, Math.min(1, (vy + height * 0.5) / height));
    const r = Math.hypot(vx, vz);
    if (r > 0.2) {
      const ang = Math.atan2(vz, vx);
      const ridge =
        1.0 +
        Math.sin(ang * 4 + seed) * 0.24 +
        Math.cos(ang * 7 - seed * 1.7) * 0.14 +
        Math.sin(ang * 11 + seed * 0.6) * 0.06;
      const spread = hT < 0.35 ? 1.0 + (0.35 - hT) * 0.6 : 1.0;
      vx *= ridge * spread;
      vz *= ridge * spread;
      vy += Math.sin(ang * 4 + seed) * height * 0.055 * (1 - hT) * hT * 4;
    }
    pos.setXYZ(i, vx, vy, vz);

    const snowNoise = Math.sin(Math.atan2(vz, vx) * 5 + seed) * 0.08;
    const st = snowStart + snowNoise;
    if (hT > st + 0.1) tmp.copy(cSnow);
    else if (hT > st - 0.06) tmp.lerpColors(cCrag, cSnow, (hT - (st - 0.06)) / 0.16);
    else tmp.lerpColors(cRock, cCrag, Math.min(1, hT / Math.max(0.1, st)));
    cols[i * 3] = tmp.r;
    cols[i * 3 + 1] = tmp.g;
    cols[i * 3 + 2] = tmp.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  g.computeVertexNormals();
  return g;
}

// Wind-carved faceted boulder geometry
function createSculptedBoulderGeometry(radius: number, seed: number): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(radius, 1);
  const pos = g.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const n =
      1.0 +
      Math.sin(vx * 1.9 + seed) * 0.16 +
      Math.cos(vz * 2.1 - seed * 0.7) * 0.15 +
      Math.sin(vy * 2.5 + seed * 1.3) * 0.1;
    // Flatten underside slightly so boulders seat firmly on the ground
    const flatY = vy < 0 ? vy * 0.58 : vy * 0.88;
    pos.setXYZ(i, vx * n * 1.15, flatY * n, vz * n);
  }
  g.computeVertexNormals();
  return g;
}

// Undulating terrain backdrop ring outside the battlefield walls (eliminates flat horizon edge!)
function createTerrainBackdropRing(
  innerR: number,
  outerR: number,
  radialSegs: number,
  maxH: number,
  lowHex: number,
  highHex: number,
  seed: number,
): THREE.Mesh {
  const geo = new THREE.RingGeometry(innerR, outerR, radialSegs, 5);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.getAttribute('position');
  const cols = new Float32Array(pos.count * 3);
  const cLow = new THREE.Color(lowHex);
  const cHigh = new THREE.Color(highHex);
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const dist = Math.hypot(x, z);
    const t = Math.max(0, Math.min(1, (dist - innerR) / Math.max(1, outerR - innerR)));
    const ang = Math.atan2(z, x);
    const wave =
      Math.sin(ang * 5 + seed) * 0.42 +
      Math.cos(ang * 9 - seed * 1.3) * 0.28 +
      Math.sin(dist * 0.035 + ang * 3) * 0.3;
    const h = Math.pow(t, 1.35) * maxH * (0.55 + wave * 0.45);
    pos.setY(i, Math.max(-0.2, h));
    tmp.lerpColors(cLow, cHigh, Math.max(0, Math.min(1, h / Math.max(1, maxH))));
    cols[i * 3] = tmp.r;
    cols[i * 3 + 1] = tmp.g;
    cols[i * 3 + 2] = tmp.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.94,
    metalness: 0.02,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  return mesh;
}

// Sagging catenary power cable connecting two 3D points
function addCable(
  group: THREE.Group,
  a: THREE.Vector3,
  b: THREE.Vector3,
  sag: number,
  mat: THREE.Material,
  radius = 0.08,
): void {
  const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
  mid.y -= sag;
  const curve = new THREE.CatmullRomCurve3([a, mid, b]);
  const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 10, radius, 4, false), mat);
  group.add(mesh);
}

// Composite 5-part military outpost building (plinth, main block, overhanging steel roof, AC vents, blast door & beacon)
function addCompositeShed(
  group: THREE.Group,
  addBox: (
    id: string,
    cx: number,
    cz: number,
    sx: number,
    sy: number,
    sz: number,
    mat: THREE.Material,
    kind: BoxObstacle['kind'],
    yBase?: number,
  ) => THREE.Mesh,
  id: string,
  x: number,
  z: number,
  concreteMat: THREE.Material,
  roofMat: THREE.Material,
  steelMat: THREE.Material,
  lampMat: THREE.Material,
  sx = 14,
  sz = 10,
): void {
  // Foundation plinth curb
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(sx + 0.8, 0.48, sz + 0.8), steelMat);
  plinth.position.set(x, 0.24, z);
  plinth.receiveShadow = true;
  group.add(plinth);

  addBox(id, x, z, sx, 4.8, sz, concreteMat, 'shed');

  // Overhanging corrugated steel roof + fascia edge trim
  const roof = new THREE.Mesh(new THREE.BoxGeometry(sx + 1.6, 0.42, sz + 1.6), roofMat);
  roof.position.set(x, 5.0, z);
  roof.castShadow = true;
  roof.receiveShadow = true;
  const fascia = new THREE.Mesh(new THREE.BoxGeometry(sx + 1.85, 0.22, sz + 1.85), steelMat);
  fascia.position.set(x, 4.82, z);
  group.add(roof, fascia);

  // Rooftop AC condenser units & exhaust stack
  const ac1 = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.9, 1.8), steelMat);
  ac1.position.set(x - sx * 0.25, 5.65, z - sz * 0.15);
  ac1.castShadow = true;
  const vent = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.48, 1.4, 8), steelMat);
  vent.position.set(x + sx * 0.28, 5.9, z + sz * 0.2);
  group.add(ac1, vent);

  // Recessed armored blast door frame + warm bulkhead lamp facing center
  const faceSign = z < 0 ? 1 : -1;
  const door = new THREE.Mesh(new THREE.BoxGeometry(4.2, 3.2, 0.28), steelMat);
  door.position.set(x, 1.6, z + faceSign * (sz * 0.5 + 0.08));
  const lamp = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.28, 0.22), lampMat);
  lamp.position.set(x, 3.65, z + faceSign * (sz * 0.5 + 0.16));
  group.add(door, lamp);
}

// Open-frame 4-leg Lattice Radar Tower with rotating parabolic dish
function addRadarTower(
  group: THREE.Group,
  addBox: (
    id: string,
    cx: number,
    cz: number,
    sx: number,
    sy: number,
    sz: number,
    mat: THREE.Material,
    kind: BoxObstacle['kind'],
    yBase?: number,
  ) => THREE.Mesh,
  x: number,
  z: number,
  concreteMat: THREE.Material,
  steelMat: THREE.Material,
  dishColor: number,
  beaconColor: number,
): THREE.Group {
  addBox('radar_base', x, z, 7.6, 2.4, 7.6, concreteMat, 'tower');
  const cap = new THREE.Mesh(new THREE.BoxGeometry(8.2, 0.42, 8.2), steelMat);
  cap.position.set(x, 2.55, z);
  group.add(cap);

  // 4 tapered angled steel lattice legs
  const legH = 22.4;
  const legGeo = new THREE.CylinderGeometry(0.18, 0.28, legH, 6);
  const corners: Array<[number, number]> = [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ];
  corners.forEach(([cx, cz]) => {
    const leg = new THREE.Mesh(legGeo, steelMat);
    leg.position.set(x + cx * 1.65, 2.5 + legH * 0.5, z + cz * 1.65);
    leg.rotation.z = cx * 0.085;
    leg.rotation.x = -cz * 0.085;
    leg.castShadow = true;
    group.add(leg);
  });
  // Horizontal steel collar rings up the lattice mast
  [6.5, 11.5, 16.5, 21.5].forEach((ry) => {
    const t = (ry - 2.5) / legH;
    const w = 4.3 * (1 - t * 0.52);
    const ring = new THREE.Mesh(new THREE.BoxGeometry(w, 0.28, w), steelMat);
    ring.position.set(x, ry, z);
    group.add(ring);
  });

  // Top turntable platform + curved radar dish bar + warning beacon
  const plat = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 1.9, 0.7, 10), steelMat);
  plat.position.set(x, 24.8, z);
  group.add(plat);

  const radarDish = new THREE.Group();
  radarDish.position.set(x, 26.2, z);
  const dishMat = new THREE.MeshStandardMaterial({ color: dishColor, roughness: 0.42, metalness: 0.52 });
  const dishBar = new THREE.Mesh(new THREE.BoxGeometry(9.8, 1.75, 0.48), dishMat);
  const dishRibL = new THREE.Mesh(new THREE.BoxGeometry(0.42, 2.1, 1.2), steelMat);
  dishRibL.position.x = -3.4;
  const dishRibR = dishRibL.clone();
  dishRibR.position.x = 3.4;
  const feedHorn = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 2.2, 6).rotateX(Math.PI / 2), steelMat);
  feedHorn.position.set(0, 0, 1.2);
  const dishBeacon = new THREE.Mesh(
    new THREE.SphereGeometry(0.46, 10, 8),
    new THREE.MeshBasicMaterial({ color: beaconColor }),
  );
  dishBeacon.position.y = 1.45;
  radarDish.add(dishBar, dishRibL, dishRibR, feedHorn, dishBeacon);
  group.add(radarDish);
  return radarDish;
}

function disposeGroup(group: THREE.Group): void {
  const seenGeo = new Set<THREE.BufferGeometry>();
  const seenMat = new Set<THREE.Material>();
  group.traverse((obj) => {
    if (
      obj instanceof THREE.Mesh ||
      obj instanceof THREE.InstancedMesh ||
      obj instanceof THREE.Points ||
      obj instanceof THREE.Line
    ) {
      if (!seenGeo.has(obj.geometry)) {
        seenGeo.add(obj.geometry);
        obj.geometry.dispose();
      }
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      mats.forEach((m) => {
        if (!seenMat.has(m)) {
          seenMat.add(m);
          m.dispose();
        }
      });
    }
  });
}

function mergeStaticGeometries(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const nonIndexed = parts.map((raw) => {
    const g = raw.index ? raw.toNonIndexed() : raw.clone();
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    raw.dispose();
    return g;
  });

  const hasColor = nonIndexed.some((g) => Boolean(g.getAttribute('color')));
  let totalVerts = 0;
  for (const g of nonIndexed) {
    totalVerts += g.getAttribute('position').count;
  }

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const colors = hasColor ? new Float32Array(totalVerts * 3) : null;

  let offset = 0;
  for (const g of nonIndexed) {
    const pos = g.getAttribute('position');
    const norm = g.getAttribute('normal');
    const col = g.getAttribute('color');
    const count = pos.count;
    for (let i = 0; i < count; i++) {
      const i3 = (offset + i) * 3;
      positions[i3] = pos.getX(i);
      positions[i3 + 1] = pos.getY(i);
      positions[i3 + 2] = pos.getZ(i);
      normals[i3] = norm.getX(i);
      normals[i3 + 1] = norm.getY(i);
      normals[i3 + 2] = norm.getZ(i);
      if (colors) {
        if (col) {
          colors[i3] = col.getX(i);
          colors[i3 + 1] = col.getY(i);
          colors[i3 + 2] = col.getZ(i);
        } else {
          colors[i3] = 1;
          colors[i3 + 1] = 1;
          colors[i3 + 2] = 1;
        }
      }
    }
    offset += count;
    g.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  if (colors) merged.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  merged.computeBoundingSphere();
  return merged;
}

function paintVertexGradient(
  geo: THREE.BufferGeometry,
  bottomHex: number,
  topHex: number,
  yMin: number,
  yMax: number,
): THREE.BufferGeometry {
  const pos = geo.getAttribute('position');
  const colors = new Float32Array(pos.count * 3);
  const cBottom = new THREE.Color(bottomHex);
  const cTop = new THREE.Color(topHex);
  const tmp = new THREE.Color();
  const span = Math.max(0.001, yMax - yMin);
  for (let i = 0; i < pos.count; i++) {
    const t = Math.max(0, Math.min(1, (pos.getY(i) - yMin) / span));
    tmp.lerpColors(cBottom, cTop, t);
    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}

// Scalloped fluted evergreen bough tier (real pine silhouette with drooping tips)
function createFlutedWhorlGeometry(
  outerRadius: number,
  height: number,
  lobes: number,
  droop: number,
  seed: number,
): THREE.BufferGeometry {
  const segs = lobes * 2;
  const g = new THREE.ConeGeometry(outerRadius, height, segs, 2, false);
  const pos = g.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    let vx = pos.getX(i);
    let vy = pos.getY(i);
    let vz = pos.getZ(i);
    const r = Math.hypot(vx, vz);
    if (r > 0.05) {
      const ang = Math.atan2(vz, vx);
      const lobeFactor = Math.cos(ang * lobes + seed);
      const radialScale = 1.0 + lobeFactor * 0.28 + Math.sin(ang * (lobes + 2) + seed * 1.7) * 0.06;
      const tierT = Math.max(0, Math.min(1, (height * 0.5 - vy) / height));
      const scale = 1.0 + (radialScale - 1.0) * tierT;
      vx *= scale;
      vz *= scale;
      // Droop outer branch tips down naturally
      vy -= Math.max(0, lobeFactor) * droop * tierT * tierT;
      vy += Math.sin(ang * 3 + seed) * 0.08 * tierT;
    }
    pos.setXYZ(i, vx, vy, vz);
  }
  g.computeVertexNormals();
  return g;
}

// Desert Date Palm: curved ringed trunk + coconut cluster + arching curved palm fronds
function createPalmTreeGeometries(): { trunkGeo: THREE.BufferGeometry; frondGeo: THREE.BufferGeometry } {
  const trunkParts: THREE.BufferGeometry[] = [];
  const segCount = 8;
  const totalH = 9.4;
  const segH = totalH / segCount;

  // Root flare collar
  const flare = new THREE.CylinderGeometry(0.46, 0.72, 0.75, 7);
  flare.translate(0, 0.35, 0);
  paintVertexGradient(flare, 0x5c422c, 0x735337, 0, 0.8);
  trunkParts.push(flare);

  let cx = 0;
  let cz = 0;
  for (let s = 0; s < segCount; s++) {
    const t = s / segCount;
    const tNext = (s + 1) / segCount;
    const rBot = 0.44 * (1 - t * 0.46);
    const rTop = 0.44 * (1 - tNext * 0.46);
    const leanX = Math.sin(t * Math.PI * 0.7) * 0.22;
    const leanZ = Math.sin(t * Math.PI * 0.55) * 0.14;
    const seg = new THREE.CylinderGeometry(rTop, rBot, segH + 0.14, 7);
    // Subtle organic bark curve tilt
    seg.rotateZ(-leanX * 0.42);
    seg.rotateX(leanZ * 0.35);
    seg.translate(cx + leanX * 0.5, s * segH + segH * 0.55, cz + leanZ * 0.5);
    paintVertexGradient(seg, 0x5c4028, 0x86613e, s * segH, (s + 1) * segH);
    trunkParts.push(seg);

    // Fibrous bark leaf-scar ring
    const ring = new THREE.CylinderGeometry(rBot * 1.18, rBot * 1.04, 0.24, 7);
    ring.translate(cx + leanX * 0.25, s * segH + 0.25, cz + leanZ * 0.25);
    paintVertexGradient(ring, 0x4b3320, 0x6f4e32, s * segH, s * segH + 0.3);
    trunkParts.push(ring);

    cx += leanX * 0.65;
    cz += leanZ * 0.65;
  }

  // Coconut cluster tucked under crown
  for (let c = 0; c < 5; c++) {
    const a = (c / 5) * Math.PI * 2;
    const nut = new THREE.DodecahedronGeometry(0.24, 0);
    nut.translate(cx + Math.cos(a) * 0.34, totalH - 0.15 - (c % 2) * 0.18, cz + Math.sin(a) * 0.34);
    paintVertexGradient(nut, 0x4a3118, 0x6b4722, totalH - 0.5, totalH + 0.2);
    trunkParts.push(nut);
  }

  // Arching V-folded tapered palm fronds in 2 realistic crown tiers
  const frondParts: THREE.BufferGeometry[] = [];
  const buildFrondBlade = (length: number, width: number, archH: number, droopEnd: number): THREE.BufferGeometry => {
    const steps = 6;
    const verts: number[] = [];
    const cols: number[] = [];
    const cBase = new THREE.Color(0x2f5a27);
    const cMid = new THREE.Color(0x4f7d32);
    const cTip = new THREE.Color(0x7d923a);
    const tmp = new THREE.Color();

    const pt = (s: number, side: number): [number, number, number] => {
      const t = s / steps;
      const z = t * length;
      const y = Math.sin(t * Math.PI * 0.85) * archH - t * t * droopEnd;
      // Tapered serrated palm-leaflet silhouette
      const wEnv = Math.sin(Math.pow(t, 0.7) * Math.PI) * width;
      const notch = s > 0 && s < steps && s % 2 === 1 ? 0.72 : 1.0;
      const x = side * wEnv * notch;
      const vy = y - Math.abs(side) * wEnv * 0.36; // V-fold droop across rib
      return [x, vy, z];
    };

    const pushTri = (a: [number, number, number], b: [number, number, number], c: [number, number, number], tCol: number) => {
      verts.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
      if (tCol < 0.5) tmp.lerpColors(cBase, cMid, tCol * 2);
      else tmp.lerpColors(cMid, cTip, (tCol - 0.5) * 2);
      for (let k = 0; k < 3; k++) cols.push(tmp.r, tmp.g, tmp.b);
    };

    for (let s = 0; s < steps; s++) {
      const tCol = (s + 0.5) / steps;
      const c0 = pt(s, 0);
      const c1 = pt(s + 1, 0);
      const l0 = pt(s, -1);
      const l1 = pt(s + 1, -1);
      const r0 = pt(s, 1);
      const r1 = pt(s + 1, 1);
      // Left leaflet strip (double-sided visual via top & bottom faces for sharp silhouettes)
      pushTri(c0, l0, l1, tCol);
      pushTri(c0, l1, c1, tCol);
      pushTri(c0, l1, l0, tCol);
      pushTri(c0, c1, l1, tCol);
      // Right leaflet strip
      pushTri(c0, r1, r0, tCol);
      pushTri(c0, c1, r1, tCol);
      pushTri(c0, r0, r1, tCol);
      pushTri(c0, r1, c1, tCol);
    }

    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    g.computeVertexNormals();
    return g;
  };

  // Lower arching ring (6 longer drooping fronds)
  for (let i = 0; i < 6; i++) {
    const yaw = (i / 6) * Math.PI * 2 + (i % 2) * 0.14;
    const f = buildFrondBlade(4.2 + (i % 2) * 0.35, 0.92, 1.35, 2.55);
    f.rotateX(-0.08 - (i % 3) * 0.06);
    f.rotateY(yaw);
    f.translate(cx, totalH + 0.15, cz);
    frondParts.push(f);
  }
  // Upper crown ring (5 perky fronds)
  for (let i = 0; i < 5; i++) {
    const yaw = (i / 5) * Math.PI * 2 + 0.32;
    const f = buildFrondBlade(3.25 + (i % 2) * 0.25, 0.78, 1.85, 1.45);
    f.rotateX(-0.46);
    f.rotateY(yaw);
    f.translate(cx, totalH + 0.28, cz);
    frondParts.push(f);
  }

  return {
    trunkGeo: mergeStaticGeometries(trunkParts),
    frondGeo: mergeStaticGeometries(frondParts),
  };
}

// Snow-Laden Arctic Spruce: ribbed trunk + 5 drooping scalloped bough whorls + contoured snow shelves
function createArcticPineGeometries(): {
  trunkGeo: THREE.BufferGeometry;
  foliageGeo: THREE.BufferGeometry;
  snowGeo: THREE.BufferGeometry;
} {
  const trunkParts: THREE.BufferGeometry[] = [];
  const root = new THREE.CylinderGeometry(0.42, 0.68, 1.0, 7);
  root.translate(0, 0.5, 0);
  trunkParts.push(root);
  const stem = new THREE.CylinderGeometry(0.14, 0.42, 7.6, 7);
  stem.translate(0, 4.1, 0);
  trunkParts.push(stem);

  const foliageParts: THREE.BufferGeometry[] = [];
  const snowParts: THREE.BufferGeometry[] = [];
  const tiers: Array<[number, number, number, number, number]> = [
    // [y, radius, height, lobes, droop]
    [2.7, 2.85, 2.45, 9, 0.58],
    [4.2, 2.38, 2.25, 8, 0.52],
    [5.6, 1.88, 2.05, 8, 0.44],
    [6.95, 1.38, 1.85, 7, 0.34],
    [8.2, 0.88, 1.8, 6, 0.22],
  ];

  tiers.forEach(([y, r, h, lobes, droop], idx) => {
    const rotY = idx * 0.63;
    const whorl = createFlutedWhorlGeometry(r, h, lobes, droop, idx * 1.3);
    whorl.rotateY(rotY);
    whorl.translate(0, y, 0);
    paintVertexGradient(whorl, 0x18342a, 0x2e5b49, y - h * 0.5, y + h * 0.5);
    foliageParts.push(whorl);

    // Sculpted snow pillow resting atop each bough whorl
    const snow = createFlutedWhorlGeometry(r * 0.82, h * 0.46, lobes, droop * 0.72, idx * 1.3);
    snow.rotateY(rotY);
    snow.translate(0, y + h * 0.26, 0);
    paintVertexGradient(snow, 0xcfe2f2, 0xf6fbff, y, y + h * 0.52);
    snowParts.push(snow);
  });

  return {
    trunkGeo: mergeStaticGeometries(trunkParts),
    foliageGeo: mergeStaticGeometries(foliageParts),
    snowGeo: mergeStaticGeometries(snowParts),
  };
}

// Highland Layered Pine / Douglas Fir (no snow caps)
function createHighlandPineGeometries(): { trunkGeo: THREE.BufferGeometry; foliageGeo: THREE.BufferGeometry } {
  const trunkParts: THREE.BufferGeometry[] = [];
  const root = new THREE.CylinderGeometry(0.46, 0.74, 1.1, 7);
  root.translate(0, 0.55, 0);
  trunkParts.push(root);
  const stem = new THREE.CylinderGeometry(0.16, 0.46, 8.8, 7);
  stem.translate(0, 4.9, 0);
  trunkParts.push(stem);

  const foliageParts: THREE.BufferGeometry[] = [];
  const tiers: Array<[number, number, number, number, number]> = [
    [3.5, 3.35, 2.9, 9, 0.62],
    [5.35, 2.75, 2.6, 8, 0.54],
    [7.1, 2.15, 2.4, 8, 0.46],
    [8.75, 1.52, 2.2, 7, 0.36],
    [10.2, 0.95, 2.1, 6, 0.24],
  ];
  tiers.forEach(([y, r, h, lobes, droop], idx) => {
    const whorl = createFlutedWhorlGeometry(r, h, lobes, droop, idx * 1.15 + 0.4);
    whorl.rotateY(idx * 0.58);
    whorl.translate(0, y, 0);
    paintVertexGradient(whorl, 0x203b22, 0x457038, y - h * 0.5, y + h * 0.5);
    foliageParts.push(whorl);
  });

  return {
    trunkGeo: mergeStaticGeometries(trunkParts),
    foliageGeo: mergeStaticGeometries(foliageParts),
  };
}

// Multi-Branch Broadleaf Oak/Maple Tree (natural forked limbs + irregular organic sunlit crown)
function createBroadleafTreeGeometries(): { trunkGeo: THREE.BufferGeometry; foliageGeo: THREE.BufferGeometry } {
  const trunkParts: THREE.BufferGeometry[] = [];
  const root = new THREE.CylinderGeometry(0.58, 0.92, 1.2, 7);
  root.translate(0, 0.6, 0);
  paintVertexGradient(root, 0x3b2c1e, 0x523e2b, 0, 1.2);
  trunkParts.push(root);

  const mainTrunk = new THREE.CylinderGeometry(0.36, 0.58, 3.6, 7);
  mainTrunk.translate(0, 2.7, 0);
  paintVertexGradient(mainTrunk, 0x4a3726, 0x624933, 0.9, 4.5);
  trunkParts.push(mainTrunk);

  const limbSpecs: Array<[number, number, number, number]> = [
    // [yaw, tilt, len, rTop]
    [0.2, 0.56, 3.1, 0.16],
    [2.3, 0.62, 2.9, 0.15],
    [4.4, 0.52, 3.2, 0.16],
    [1.2, 0.26, 2.5, 0.14],
  ];
  const crownCenters: Array<[number, number, number, number]> = [[0, 7.6, 0, 2.55]];

  limbSpecs.forEach(([yaw, tilt, len, rTop]) => {
    const limb = new THREE.CylinderGeometry(rTop, 0.28, len, 6);
    limb.translate(0, len * 0.5, 0);
    limb.rotateZ(tilt);
    limb.rotateY(yaw);
    limb.translate(0, 3.9, 0);
    paintVertexGradient(limb, 0x4f3b28, 0x684e36, 3.8, 7.2);
    trunkParts.push(limb);

    const tipX = -Math.sin(tilt) * len * Math.cos(yaw);
    const tipZ = Math.sin(tilt) * len * Math.sin(yaw);
    const tipY = 3.9 + Math.cos(tilt) * len;
    crownCenters.push([tipX, tipY + 0.65, tipZ, 1.95 + (rTop - 0.14) * 10]);
  });

  // Irregular organic overlapping foliage lobes with sunlit crown vertex tint
  const foliageParts: THREE.BufferGeometry[] = [];
  const subOffsets: Array<[number, number, number, number]> = [
    [1.1, 0.4, -0.7, 1.55],
    [-1.2, -0.1, 0.9, 1.6],
    [0.2, 1.35, 0.3, 1.7],
  ];
  const allLobes = [...crownCenters, ...subOffsets.map(([dx, dy, dz, r]): [number, number, number, number] => [dx, 6.9 + dy, dz, r])];

  allLobes.forEach(([lx, ly, lz, rad], idx) => {
    const lobe = new THREE.IcosahedronGeometry(rad, 1);
    const pos = lobe.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      const wobble = 1.0 + Math.sin(vx * 1.9 + idx) * 0.11 + Math.cos(vz * 2.1 - idx * 0.7) * 0.11;
      pos.setXYZ(i, vx * wobble * 1.12, vy * wobble * 0.84, vz * wobble * 1.08);
    }
    lobe.computeVertexNormals();
    lobe.translate(lx, ly, lz);
    paintVertexGradient(lobe, 0x264821, 0x6c9c43, ly - rad, ly + rad);
    foliageParts.push(lobe);
  });

  return {
    trunkGeo: mergeStaticGeometries(trunkParts),
    foliageGeo: mergeStaticGeometries(foliageParts),
  };
}

export function createDesertOutpostMap(textures: DesertTextures): BattleMap {
  const group = new THREE.Group();
  const obstacles: BoxObstacle[] = [];

  // 1. Sun-baked desert floor with wind-ripple bump relief
  const groundMat = new THREE.MeshStandardMaterial({
    map: textures.sandAlbedo,
    roughnessMap: textures.sandRoughness,
    bumpMap: textures.sandBump,
    bumpScale: 0.14,
    roughness: 0.94,
    metalness: 0.02,
  });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(980, 980), groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  group.add(ground);

  // 2. Intersecting cracked convoy asphalt highways + concrete shoulders + crossroads compass decal
  const roadMat = new THREE.MeshStandardMaterial({
    map: textures.asphaltAlbedo,
    bumpMap: textures.asphaltBump,
    bumpScale: 0.06,
    roughness: 0.84,
    metalness: 0.08,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const curbMat = new THREE.MeshStandardMaterial({
    color: 0xa89b84,
    roughness: 0.92,
    metalness: 0.02,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const addRoad = (w: number, l: number, x: number, z: number, rotZ = 0, y = 0.03) => {
    const shoulder = new THREE.Mesh(new THREE.PlaneGeometry(w + 2.8, l), curbMat);
    shoulder.rotation.x = -Math.PI / 2;
    shoulder.rotation.z = rotZ;
    shoulder.position.set(x, y - 0.008, z);
    shoulder.receiveShadow = true;
    group.add(shoulder);

    const r = new THREE.Mesh(new THREE.PlaneGeometry(w, l), roadMat);
    r.rotation.x = -Math.PI / 2;
    r.rotation.z = rotZ;
    r.position.set(x, y, z);
    r.receiveShadow = true;
    group.add(r);
  };
  addRoad(22, 240, 0, 0, 0, 0.032);
  addRoad(22, 240, 0, 0, Math.PI / 2, 0.036);
  addRoad(13, 180, -86, 0, 0, 0.028);
  addRoad(13, 180, 86, 0, 0, 0.028);
  addRoad(13, 184, 0, -86, Math.PI / 2, 0.031);
  addRoad(13, 184, 0, 86, Math.PI / 2, 0.031);

  // Central tactical crossroads compass decal
  const plazaDecal = new THREE.Mesh(
    new THREE.PlaneGeometry(36, 36),
    new THREE.MeshBasicMaterial({
      map: textures.plazaDecalAlbedo,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
  );
  plazaDecal.rotation.x = -Math.PI / 2;
  plazaDecal.position.y = 0.052;
  group.add(plazaDecal);

  const concreteMat = new THREE.MeshStandardMaterial({
    map: textures.concreteAlbedo,
    bumpMap: textures.concreteBump,
    bumpScale: 0.08,
    roughness: 0.86,
    metalness: 0.05,
  });
  const sandbagMat = new THREE.MeshStandardMaterial({
    map: textures.sandbagAlbedo,
    roughness: 0.95,
    metalness: 0.0,
  });
  const steelMat = new THREE.MeshStandardMaterial({
    color: 0x3b3e42,
    roughness: 0.44,
    metalness: 0.74,
  });
  const containerMats = [
    new THREE.MeshStandardMaterial({
      map: textures.containerOlive,
      bumpMap: textures.containerBump,
      bumpScale: 0.12,
      roughness: 0.58,
      metalness: 0.38,
    }),
    new THREE.MeshStandardMaterial({
      map: textures.containerRust,
      bumpMap: textures.containerBump,
      bumpScale: 0.12,
      roughness: 0.64,
      metalness: 0.34,
    }),
    new THREE.MeshStandardMaterial({
      map: textures.containerSlate,
      bumpMap: textures.containerBump,
      bumpScale: 0.12,
      roughness: 0.54,
      metalness: 0.42,
    }),
  ];

  const addBox = (
    id: string,
    cx: number,
    cz: number,
    sx: number,
    sy: number,
    sz: number,
    mat: THREE.Material,
    kind: BoxObstacle['kind'],
    yBase = 0,
  ) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), mat);
    mesh.position.set(cx, yBase + sy * 0.5, cz);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    if (yBase < 1.5) {
      obstacles.push({
        id,
        cx,
        cz,
        hx: sx * 0.5,
        hz: sz * 0.5,
        height: yBase + sy,
        kind,
      });
    }
    return mesh;
  };

  // 3. Tactical Shipping Containers
  const containerSpecs: Array<[number, number, number, number, number, number, number?]> = [
    [-26, -24, 14, 3.8, 4.2, 0],
    [-26, -24, 14, 3.8, 4.2, 1, 3.8],
    [26, 24, 14, 3.8, 4.2, 1],
    [26, 24, 14, 3.8, 4.2, 2, 3.8],
    [-26, 26, 4.2, 3.8, 14, 2],
    [26, -26, 4.2, 3.8, 14, 0],
    [0, -48, 13, 3.6, 4.0, 2],
    [0, 48, 13, 3.6, 4.0, 0],
    [-50, 0, 4.0, 3.6, 13, 1],
    [50, 0, 4.0, 3.6, 13, 2],
    [-58, -42, 16, 3.8, 4.2, 0],
    [-58, -58, 16, 3.8, 4.2, 2],
    [-44, -68, 4.2, 3.8, 14, 1],
    [-56, 44, 16, 3.8, 4.2, 1],
    [-44, 64, 4.2, 3.8, 15, 0],
    [-64, 62, 14, 3.8, 4.2, 2],
    [56, 44, 16, 3.8, 4.2, 0],
    [66, 62, 4.2, 3.8, 14, 1],
    [56, -42, 16, 3.8, 4.2, 2],
    [44, -66, 4.2, 3.8, 14, 0],
  ];
  const containerMeshes: THREE.Mesh[] = [];
  containerSpecs.forEach(([x, z, sx, sy, sz, matIdx, yBase], i) => {
    containerMeshes.push(
      addBox(`cont_${i}`, x, z, sx, sy, sz, containerMats[matIdx], 'container', yBase || 0),
    );
  });

  // 4. Concrete Jersey Blast Walls
  const wallSpecs: Array<[number, number, number, number, number]> = [
    [-14, -8, 1.5, 2.0, 10],
    [14, 8, 1.5, 2.0, 10],
    [-8, 14, 10, 2.0, 1.5],
    [8, -14, 10, 2.0, 1.5],
    [-36, -38, 11, 2.4, 1.6],
    [36, 38, 11, 2.4, 1.6],
    [38, -36, 1.6, 2.4, 11],
    [-38, 36, 1.6, 2.4, 11],
    [-72, -18, 12, 2.2, 1.6],
    [72, 18, 12, 2.2, 1.6],
    [-18, -72, 1.6, 2.2, 12],
    [18, 72, 1.6, 2.2, 12],
    [-72, 22, 1.6, 2.2, 11],
    [72, -22, 1.6, 2.2, 11],
    [-22, 72, 11, 2.2, 1.6],
    [22, -72, 11, 2.2, 1.6],
  ];
  wallSpecs.forEach(([x, z, sx, sy, sz], i) => {
    addBox(`wall_${i}`, x, z, sx, sy, sz, concreteMat, 'wall');
  });

  // 5. Sandbag Firing Pits
  const bagSpecs: Array<[number, number, number, number]> = [
    [-16, 22, 7.2, 1.7],
    [16, -22, 7.2, 1.7],
    [-22, -56, 1.7, 7.2],
    [22, 56, 1.7, 7.2],
    [-64, -18, 6.8, 1.7],
    [64, 18, 6.8, 1.7],
    [-18, 64, 1.7, 6.8],
    [18, -64, 1.7, 6.8],
  ];
  bagSpecs.forEach(([x, z, sx, sz], i) => {
    addBox(`bag_${i}`, x, z, sx, 1.55, sz, sandbagMat, 'sandbag');
  });

  // 6. Composite Multi-Part Outpost Hangars + Corner Perimeter Guard Watchtowers
  const warmLampMat = new THREE.MeshBasicMaterial({ color: 0xffd580 });
  addCompositeShed(group, addBox, 'shed_nw', -66, -72, concreteMat, containerMats[0], steelMat, warmLampMat, 16, 11);
  addCompositeShed(group, addBox, 'shed_se', 66, 72, concreteMat, containerMats[1], steelMat, warmLampMat, 16, 11);
  addCompositeShed(group, addBox, 'shed_sw', -68, 76, concreteMat, containerMats[2], steelMat, warmLampMat, 14, 9);
  addCompositeShed(group, addBox, 'shed_ne_cmd', 68, -76, concreteMat, containerMats[0], steelMat, warmLampMat, 13, 9);

  // Overhead camo sun-canopies over outer sandbag firing pits (visual skyline depth!)
  const camoNetMat = new THREE.MeshStandardMaterial({
    color: 0x7b6f4e,
    roughness: 0.96,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });
  [
    [-16, 22, 7.6, 4.2],
    [16, -22, 7.6, 4.2],
  ].forEach(([cx, cz, cw, cd]) => {
    const canopy = new THREE.Mesh(new THREE.PlaneGeometry(cw, cd), camoNetMat);
    canopy.rotation.x = -Math.PI / 2;
    canopy.position.set(cx, 3.65, cz);
    canopy.castShadow = true;
    group.add(canopy);
    for (const dx of [-cw * 0.44, cw * 0.44]) {
      for (const dz of [-cd * 0.42, cd * 0.42]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 3.65, 6), steelMat);
        post.position.set(cx + dx, 1.82, cz + dz);
        group.add(post);
      }
    }
  });

  // 4 Scenic Guard Watchtowers framing corners just outside the retaining wall
  [
    [-126, -126],
    [126, -126],
    [-126, 126],
    [126, 126],
  ].forEach(([wx, wz]) => {
    const base = new THREE.Mesh(new THREE.BoxGeometry(5.5, 11.5, 5.5), concreteMat);
    base.position.set(wx, 5.75, wz);
    base.castShadow = true;
    const cab = new THREE.Mesh(new THREE.BoxGeometry(7.2, 3.2, 7.2), steelMat);
    cab.position.set(wx, 13.1, wz);
    cab.castShadow = true;
    const roof = new THREE.Mesh(new THREE.BoxGeometry(8.2, 0.45, 8.2), containerMats[1]);
    roof.position.set(wx, 14.9, wz);
    const beacon = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.35, 1.1), warmLampMat);
    beacon.position.set(wx, 15.35, wz);
    group.add(base, cab, roof, beacon);
  });

  // 7. Hero Desert Communications Lattice Radar Tower
  const radarDish = addRadarTower(group, addBox, 66, -58, concreteMat, steelMat, 0xd8cbb2, 0xff5733);

  // 8. Roadside Steel Utility Poles + Warm Street Lamps + Sagging Overhead Catenary Cables
  const poleCoords: Array<[number, number]> = [
    [-12.6, -98], [-12.6, -68], [-12.6, -34], [-12.6, 34], [-12.6, 68], [-12.6, 98],
    [12.6, -98], [12.6, -68], [12.6, -34], [12.6, 34], [12.6, 68], [12.6, 98],
    [-68, -12.6], [-34, -12.6], [34, -12.6], [68, -12.6],
  ];
  const poleGeo = new THREE.CylinderGeometry(0.18, 0.26, 9.8, 8);
  const crossGeo = new THREE.BoxGeometry(3.2, 0.18, 0.18);
  const lampHeadGeo = new THREE.BoxGeometry(0.75, 0.22, 0.42);
  const poleInst = new THREE.InstancedMesh(poleGeo, steelMat, poleCoords.length);
  const crossInst = new THREE.InstancedMesh(crossGeo, steelMat, poleCoords.length);
  const lampInst = new THREE.InstancedMesh(lampHeadGeo, warmLampMat, poleCoords.length);
  const dummy = new THREE.Object3D();
  poleCoords.forEach(([x, z], idx) => {
    dummy.position.set(x, 4.9, z);
    dummy.rotation.set(0, Math.abs(x) > Math.abs(z) ? Math.PI / 2 : 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    poleInst.setMatrixAt(idx, dummy.matrix);
    dummy.position.set(x, 9.1, z);
    dummy.updateMatrix();
    crossInst.setMatrixAt(idx, dummy.matrix);
    dummy.position.set(x + (Math.abs(x) > 13 ? 0 : x < 0 ? 1.35 : -1.35), 9.0, z + (Math.abs(x) > 13 ? 1.35 : 0));
    dummy.updateMatrix();
    lampInst.setMatrixAt(idx, dummy.matrix);
  });
  [poleInst, crossInst, lampInst].forEach((inst) => {
    inst.instanceMatrix.needsUpdate = true;
    inst.computeBoundingSphere();
    group.add(inst);
  });
  poleInst.castShadow = true;

  // Sagging overhead power lines along the main North-South highway poles
  const cableMat = new THREE.MeshBasicMaterial({ color: 0x262422 });
  for (const px of [-12.6, 12.6]) {
    const zs = [-98, -68, -34, 34, 68, 98];
    for (let i = 0; i < zs.length - 1; i++) {
      if (zs[i] === -34 && zs[i + 1] === 34) continue; // Keep central crossroads sky uncluttered
      addCable(group, new THREE.Vector3(px, 9.1, zs[i]), new THREE.Vector3(px, 9.1, zs[i + 1]), 1.3, cableMat, 0.06);
    }
  }

  // Instanced rusted fuel drums
  const drumMat = new THREE.MeshStandardMaterial({ color: 0x8f3a29, roughness: 0.58, metalness: 0.48 });
  const drumGeo = new THREE.CylinderGeometry(0.5, 0.5, 1.4, 12);
  const drumCoords: Array<[number, number]> = [
    [-19, -21], [-17.8, -20.5], [19, 21], [17.8, 20.5],
    [-25, 19], [25, -19], [-51, -46], [-50, -47],
    [51, 48], [52, 47], [-50, 50], [50, -50],
    [-76, -64], [76, 64], [-76, 66], [76, -66],
  ];
  const drumInst = new THREE.InstancedMesh(drumGeo, drumMat, drumCoords.length);
  drumCoords.forEach(([x, z], idx) => {
    dummy.position.set(x, 0.7, z);
    dummy.rotation.set(0, idx * 0.7, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    drumInst.setMatrixAt(idx, dummy.matrix);
  });
  drumInst.instanceMatrix.needsUpdate = true;
  drumInst.castShadow = true;
  drumInst.computeBoundingSphere();
  group.add(drumInst);

  // 9. Perimeter Concrete Retaining Boundary Walls
  const wallH = 3.8;
  const edge = MAP_HALF_EXTENT + 1.5;
  addBox('bound_n', 0, -edge, MAP_HALF_EXTENT * 2 + 6, wallH, 3, concreteMat, 'wall');
  addBox('bound_s', 0, edge, MAP_HALF_EXTENT * 2 + 6, wallH, 3, concreteMat, 'wall');
  addBox('bound_w', -edge, 0, 3, wallH, MAP_HALF_EXTENT * 2 + 6, concreteMat, 'wall');
  addBox('bound_e', edge, 0, 3, wallH, MAP_HALF_EXTENT * 2 + 6, concreteMat, 'wall');

  // 9b. Sculpted Stratified Desert Boulders & Arid Scrub Bushes
  const rockMat = new THREE.MeshStandardMaterial({
    map: textures.cliffAlbedo,
    bumpMap: textures.cliffBump,
    bumpScale: 0.14,
    roughness: 0.92,
    metalness: 0.04,
  });
  const rockGeo = createSculptedBoulderGeometry(1.22, 3.7);
  const rockCoords: Array<[number, number, number]> = [
    [-36, -16, 1.1], [36, 16, 1.2], [-34, 18, 0.9], [34, -18, 1.0],
    [-98, -42, 1.7], [98, 42, 1.6], [-98, 46, 1.5], [98, -46, 1.8],
    [-58, -98, 1.9], [58, 98, 1.7], [-54, 98, 1.4], [54, -98, 1.6],
    [-108, -104, 2.5], [108, 104, 2.4], [-108, 104, 2.2], [108, -104, 2.5],
    [-32, -96, 1.3], [32, 96, 1.4], [-96, -24, 1.2], [96, 24, 1.3],
    [-74, -34, 1.1], [74, 34, 1.0], [-74, 36, 1.2], [74, -36, 1.1],
  ];
  const rockInst = new THREE.InstancedMesh(rockGeo, rockMat, rockCoords.length);
  rockCoords.forEach(([x, z, sc], idx) => {
    dummy.position.set(x, sc * 0.42, z);
    dummy.rotation.set(idx * 0.12, idx * 1.1, idx * 0.08);
    dummy.scale.set(sc * 1.25, sc * 0.78, sc * 1.02);
    dummy.updateMatrix();
    rockInst.setMatrixAt(idx, dummy.matrix);
  });
  rockInst.instanceMatrix.needsUpdate = true;
  rockInst.castShadow = true;
  rockInst.receiveShadow = true;
  rockInst.computeBoundingSphere();
  group.add(rockInst);

  const bushMat = new THREE.MeshStandardMaterial({ color: 0x626946, roughness: 0.96, metalness: 0.0 });
  const bushGeo = new THREE.DodecahedronGeometry(0.68, 0);
  const bushCoords: Array<[number, number, number]> = [
    [-20, -10, 0.9], [20, 10, 0.85], [-18, 34, 1.05], [18, -34, 1.0],
    [-38, -50, 1.15], [38, 50, 1.1], [-72, -12, 0.95], [72, 12, 0.95],
    [-16, -66, 1.1], [16, 66, 1.05], [-92, -54, 1.25], [92, 54, 1.2],
    [-92, 54, 1.1], [92, -54, 1.25], [-46, -94, 1.2], [46, 94, 1.15],
    [-46, 94, 1.05], [46, -94, 1.2], [-28, -42, 0.85], [28, 42, 0.9],
  ];
  const bushInst = new THREE.InstancedMesh(bushGeo, bushMat, bushCoords.length);
  bushCoords.forEach(([x, z, sc], idx) => {
    dummy.position.set(x, sc * 0.34, z);
    dummy.rotation.set(0, idx * 0.9, 0);
    dummy.scale.set(sc * 1.15, sc * 0.72, sc);
    dummy.updateMatrix();
    bushInst.setMatrixAt(idx, dummy.matrix);
  });
  bushInst.instanceMatrix.needsUpdate = true;
  bushInst.computeBoundingSphere();
  group.add(bushInst);

  // 9c. Realistic Oasis Date Palms framing desert perimeter & flanking alcoves (clear of all roads & spawns)
  const palmCoords: Array<[number, number, number, number]> = [
    [-106, -82, 1.08, 0.4], [-96, -98, 0.96, 1.8], [-64, -104, 1.12, 2.7],
    [66, -104, 1.04, 0.9], [98, -96, 1.15, 2.1], [108, -74, 0.98, 3.6],
    [-106, 82, 1.1, 1.2], [-96, 98, 1.0, 2.9], [-62, 106, 1.08, 4.1],
    [62, 106, 1.14, 0.6], [96, 96, 1.02, 2.4], [108, 76, 1.06, 5.1],
    [-74, -73, 0.94, 1.5], [74, 73, 0.96, 4.6], [-74, 73, 0.92, 3.1], [74, -73, 0.95, 5.5],
    [-106, -26, 0.98, 2.2], [106, 26, 1.02, 4.9],
  ];
  const { trunkGeo: palmTrunkGeo, frondGeo: palmFrondGeo } = createPalmTreeGeometries();
  const palmTrunkMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0.0 });
  const palmFrondMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, metalness: 0.02 });
  const palmTrunkInst = new THREE.InstancedMesh(palmTrunkGeo, palmTrunkMat, palmCoords.length);
  const palmFrondInst = new THREE.InstancedMesh(palmFrondGeo, palmFrondMat, palmCoords.length);
  const palmTintPalette = [
    new THREE.Color(0xffffff),
    new THREE.Color(0xf2f0dc),
    new THREE.Color(0xe6f0de),
    new THREE.Color(0xf6ebd2),
  ];
  palmCoords.forEach(([px, pz, sc, rot], idx) => {
    dummy.position.set(px, 0, pz);
    dummy.rotation.set(((idx % 3) - 1) * 0.04, rot, (((idx + 1) % 3) - 1) * 0.04);
    dummy.scale.setScalar(sc);
    dummy.updateMatrix();
    palmTrunkInst.setMatrixAt(idx, dummy.matrix);
    palmFrondInst.setMatrixAt(idx, dummy.matrix);
    palmFrondInst.setColorAt(idx, palmTintPalette[idx % palmTintPalette.length]);
  });
  [palmTrunkInst, palmFrondInst].forEach((inst) => {
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.castShadow = true;
    inst.receiveShadow = true;
    inst.computeBoundingSphere();
    group.add(inst);
  });

  // 10. Expansive Outer Desert Canyon: Extended Highways, Oasis Palms, Boulders, Relay Towers, Dunes & Two-Tier Mesas
  // Extended desert approach highways running past the retaining walls toward the horizon
  addRoad(18, 220, 0, -230, 0, 0.024);
  addRoad(18, 220, 0, 230, 0, 0.024);
  addRoad(18, 220, -230, 0, Math.PI / 2, 0.024);
  addRoad(18, 220, 230, 0, Math.PI / 2, 0.024);

  // Outer stratified boulder fields (44 instanced)
  const outerRockCoords: Array<[number, number, number]> = [];
  for (let i = 0; i < 44; i++) {
    const ang = (i / 44) * Math.PI * 2 + (i % 3) * 0.07;
    const dist = 148 + (i % 5) * 26;
    const ox = Math.cos(ang) * dist;
    const oz = Math.sin(ang) * dist;
    if (Math.abs(ox) < 18 || Math.abs(oz) < 18) continue; // Keep highway approaches clear
    outerRockCoords.push([ox, oz, 2.2 + (i % 4) * 1.1]);
  }
  const outerRockInst = new THREE.InstancedMesh(rockGeo, rockMat, outerRockCoords.length);
  outerRockCoords.forEach(([x, z, sc], idx) => {
    dummy.position.set(x, sc * 0.45, z);
    dummy.rotation.set(idx * 0.17, idx * 1.3, idx * 0.11);
    dummy.scale.set(sc * 1.45, sc * 0.92, sc * 1.2);
    dummy.updateMatrix();
    outerRockInst.setMatrixAt(idx, dummy.matrix);
  });
  outerRockInst.instanceMatrix.needsUpdate = true;
  outerRockInst.receiveShadow = true;
  outerRockInst.computeBoundingSphere();
  group.add(outerRockInst);

  // Outer oasis date palm groves flanking distant roads & canyon foothills (24 instanced)
  const outerPalmCoords: Array<[number, number, number]> = [
    [-148, -148, 1.35], [-162, -138, 1.18], [-138, -162, 1.24],
    [148, -148, 1.3], [164, -136, 1.2], [138, -164, 1.15],
    [-148, 148, 1.28], [-162, 138, 1.16], [-138, 162, 1.32],
    [148, 148, 1.34], [164, 138, 1.22], [136, 164, 1.18],
    [-34, -168, 1.2], [34, -168, 1.24], [-34, 168, 1.22], [34, 168, 1.18],
    [-168, -34, 1.22], [-168, 34, 1.2], [168, -34, 1.24], [168, 34, 1.18],
    [-186, -86, 1.36], [186, -86, 1.3], [-186, 86, 1.26], [186, 86, 1.32],
  ];
  const outerPalmTrunkInst = new THREE.InstancedMesh(palmTrunkGeo, palmTrunkMat, outerPalmCoords.length);
  const outerPalmFrondInst = new THREE.InstancedMesh(palmFrondGeo, palmFrondMat, outerPalmCoords.length);
  outerPalmCoords.forEach(([px, pz, sc], idx) => {
    dummy.position.set(px, 0, pz);
    dummy.rotation.set(((idx % 3) - 1) * 0.04, idx * 1.15, (((idx + 1) % 3) - 1) * 0.04);
    dummy.scale.setScalar(sc);
    dummy.updateMatrix();
    outerPalmTrunkInst.setMatrixAt(idx, dummy.matrix);
    outerPalmFrondInst.setMatrixAt(idx, dummy.matrix);
    outerPalmFrondInst.setColorAt(idx, palmTintPalette[idx % palmTintPalette.length]);
  });
  [outerPalmTrunkInst, outerPalmFrondInst].forEach((inst) => {
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.computeBoundingSphere();
    group.add(inst);
  });

  // Distant scenic desert outpost water towers & tall relay masts framing the skyline
  [
    [-156, -112],
    [164, 118],
    [-118, 166],
    [126, -162],
  ].forEach(([tx, tz], idx) => {
    const legH = 14;
    for (const [lx, lz] of [[-2.2, -2.2], [2.2, -2.2], [-2.2, 2.2], [2.2, 2.2]]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.3, legH, 5), steelMat);
      leg.position.set(tx + lx, legH * 0.5, tz + lz);
      group.add(leg);
    }
    const tank = new THREE.Mesh(new THREE.CylinderGeometry(3.8, 3.8, 5.2, 10), containerMats[idx % containerMats.length]);
    tank.position.set(tx, legH + 2.4, tz);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(4.2, 2.6, 10), steelMat);
    roof.position.set(tx, legH + 6.2, tz);
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.42, 8, 6), warmLampMat);
    beacon.position.set(tx, legH + 7.9, tz);
    group.add(tank, roof, beacon);
  });

  // Two-layer golden sand dunes backdrop ring for seamless depth
  group.add(createTerrainBackdropRing(155, 315, 56, 20, 0xc9a87a, 0xdfc194, 1.4));
  group.add(createTerrainBackdropRing(295, 495, 64, 52, 0xd4b286, 0xb8865c, 3.7));

  const mesaMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: textures.cliffAlbedo,
    bumpMap: textures.cliffBump,
    bumpScale: 0.22,
    roughness: 0.94,
    metalness: 0.02,
  });
  const mesas: Array<[number, number, number, number, number]> = [
    [-195, -182, 42, 46, 54],
    [0, -218, 62, 54, 72],
    [196, -176, 44, 44, 52],
    [224, 18, 38, 42, 68],
    [-224, 24, 38, 48, 72],
    [172, 206, 52, 40, 62],
    [-172, 206, 50, 42, 60],
    [12, 226, 66, 38, 72],
    [-125, -238, 36, 36, 48],
    [128, 232, 34, 32, 44],
  ];
  mesas.forEach(([x, z, rTop, h, rBot], idx) => {
    const mGeo = createSculptedMesaGeometry(rTop * 0.68, rBot * 1.12, h, idx * 1.7 + 0.5);
    const m = new THREE.Mesh(mGeo, mesaMat);
    m.position.set(x, h * 0.5 - 2.2, z);
    m.rotation.y = idx * 0.6;
    group.add(m);
  });

  // Far outer canyon escarpment & towering mesas (360° distant parallax layer)
  for (let i = 0; i < 14; i++) {
    const ang = (i / 14) * Math.PI * 2 + 0.22;
    const dist = 345 + (i % 3) * 34;
    const h = 76 + ((i * 29) % 44);
    const rBot = 68 + (i % 4) * 14;
    const mGeo = createSculptedMesaGeometry(rBot * 0.52, rBot * 1.24, h, i * 2.3 + 4.1);
    const m = new THREE.Mesh(mGeo, mesaMat);
    m.position.set(Math.cos(ang) * dist, h * 0.5 - 5, Math.sin(ang) * dist);
    m.rotation.y = i * 0.9;
    group.add(m);
  }

  // 11. Atmospheric Sky Dome with drifting clouds + warm drifting sunlit dust motes
  const { skyDome, skyUniforms } = createSkyDome([-0.62, 0.42, -0.66], 0.42, 680);
  group.add(skyDome);

  const ambientPoints = createAmbientParticles(textures.dustPuff, 240, 0xead2a8, 1.35, 0.34, 18);
  group.add(ambientPoints);

  // 12. Desert-only lazy GLB/PBR asset hooks (zero effect on Alpine or Valley)
  let instancedPropGroups: Array<{
    meshes: THREE.InstancedMesh[];
    fullCount: number;
    lowCount: number;
  }> = [];
  let desertPropsGroup: THREE.Group | null = null;
  let activeQuality: GraphicsQuality = 'high';
  let assetsApplied = false;

  const isClearOfSpawnsAndCrates = (x: number, z: number, spawnClear = 10, crateClear = 6.5): boolean => {
    for (const sp of DEFAULT_SPAWN_POINTS) {
      if (Math.hypot(x - sp.x, z - sp.z) < spawnClear) return false;
    }
    for (const cr of DEFAULT_CRATE_SPOTS) {
      if (Math.hypot(x - cr.x, z - cr.z) < crateClear) return false;
    }
    return true;
  };

  const buildInstancedPropFromGltf = (
    gltfScene: THREE.Group,
    placements: Array<{ x: number; z: number; yaw: number; scale: number }>,
    targetHeight: number,
    lowFraction: number,
    castShadow: boolean,
  ): THREE.InstancedMesh[] => {
    const valid = placements.filter((p) => isClearOfSpawnsAndCrates(p.x, p.z));
    if (valid.length === 0) return [];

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
        const m = srcMat.clone();
        extracted.push({ geo: g, mat: m });
      }
    });

    const created: THREE.InstancedMesh[] = [];
    const tmp = new THREE.Object3D();
    for (const part of extracted) {
      const inst = new THREE.InstancedMesh(part.geo, part.mat, valid.length);
      valid.forEach((p, idx) => {
        tmp.position.set(p.x, 0, p.z);
        tmp.rotation.set(0, p.yaw, 0);
        tmp.scale.setScalar(p.scale);
        tmp.updateMatrix();
        inst.setMatrixAt(idx, tmp.matrix);
      });
      inst.instanceMatrix.needsUpdate = true;
      inst.computeBoundingSphere();
      inst.castShadow = castShadow;
      inst.receiveShadow = true;
      const lowCount = Math.max(1, Math.round(valid.length * lowFraction));
      inst.count = activeQuality === 'low' ? lowCount : valid.length;
      created.push(inst);
    }
    if (created.length > 0) {
      instancedPropGroups.push({
        meshes: created,
        fullCount: valid.length,
        lowCount: Math.max(1, Math.round(valid.length * lowFraction)),
      });
    }
    return created;
  };

  const setPropQuality = (quality: GraphicsQuality) => {
    activeQuality = quality;
    const cast = quality !== 'low';
    for (const pg of instancedPropGroups) {
      for (const m of pg.meshes) {
        m.count = quality === 'low' ? pg.lowCount : pg.fullCount;
        m.castShadow = cast;
      }
    }
    ground.receiveShadow = true;
  };

  const applyDesertAssets = (bundle: DesertAssetBundle, quality: GraphicsQuality) => {
    if (assetsApplied) {
      setPropQuality(quality);
      return;
    }
    assetsApplied = true;
    activeQuality = quality;
    const cast = quality !== 'low';

    // A) Blended gravelly_sand + rocky_trail PBR ground (keeps shadows, fog & lighting)
    if (bundle.gravellySand) {
      const gs = bundle.gravellySand;
      gs.diff.repeat.set(42, 42);
      gs.nor.repeat.set(42, 42);
      gs.arm.repeat.set(42, 42);
      gs.arm.channel = 0;

      groundMat.map = gs.diff;
      groundMat.normalMap = gs.nor;
      groundMat.normalScale = new THREE.Vector2(0.85, 0.85);
      groundMat.roughnessMap = gs.arm;
      groundMat.aoMap = gs.arm;
      groundMat.aoMapIntensity = 0.68;
      groundMat.bumpMap = null;
      groundMat.roughness = 1.0;
      groundMat.metalness = 0.0;

      if (bundle.rockyTrail) {
        const rt = bundle.rockyTrail;
        groundMat.customProgramCacheKey = () => 'desert-ground-blend-v1';
        groundMat.onBeforeCompile = (shader) => {
          shader.uniforms.uRockyDiff = { value: rt.diff };
          shader.uniforms.uRockyNor = { value: rt.nor };
          shader.uniforms.uRockyArm = { value: rt.arm };
          shader.uniforms.uRockyScale = { value: 0.045 };

          shader.vertexShader = shader.vertexShader
            .replace(
              '#include <common>',
              `#include <common>
varying vec2 vBlendWorldXZ;`,
            )
            .replace(
              '#include <worldpos_vertex>',
              `#include <worldpos_vertex>
vBlendWorldXZ = (modelMatrix * vec4(transformed, 1.0)).xz;`,
            );

          shader.fragmentShader = shader.fragmentShader
            .replace(
              '#include <common>',
              `#include <common>
uniform sampler2D uRockyDiff;
uniform sampler2D uRockyNor;
uniform sampler2D uRockyArm;
uniform float uRockyScale;
varying vec2 vBlendWorldXZ;
float desertHash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}
float desertNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(desertHash(i), desertHash(i + vec2(1.0, 0.0)), f.x),
    mix(desertHash(i + vec2(0.0, 1.0)), desertHash(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}
float desertTrailMask(vec2 xz) {
  float n = desertNoise(xz * 0.028) * 0.65 + desertNoise(xz * 0.085) * 0.35;
  float crossBand = max(
    smoothstep(34.0, 10.0, abs(xz.x)),
    smoothstep(34.0, 10.0, abs(xz.y))
  );
  float centerPad = smoothstep(82.0, 26.0, length(xz));
  return clamp(max(crossBand * 0.72, centerPad * 0.55) * (0.6 + n * 0.7) + smoothstep(0.58, 0.85, n) * 0.5, 0.0, 1.0);
}`,
            )
            .replace(
              '#include <map_fragment>',
              `#include <map_fragment>
float dMask = desertTrailMask(vBlendWorldXZ);
vec2 rUv = vBlendWorldXZ * uRockyScale;
vec3 rDiffLin = pow(texture2D(uRockyDiff, rUv).rgb, vec3(2.2));
diffuseColor.rgb = mix(diffuseColor.rgb, rDiffLin, dMask);`,
            )
            .replace(
              '#include <roughnessmap_fragment>',
              `#include <roughnessmap_fragment>
float rRough = texture2D(uRockyArm, vBlendWorldXZ * uRockyScale).g;
roughnessFactor = mix(roughnessFactor, rRough, dMask);`,
            )
            .replace(
              '#include <normal_fragment_maps>',
              `#ifdef USE_NORMALMAP_TANGENTSPACE
  vec3 mapN = texture2D(normalMap, vNormalMapUv).xyz * 2.0 - 1.0;
  vec3 rMapN = texture2D(uRockyNor, vBlendWorldXZ * uRockyScale).xyz * 2.0 - 1.0;
  mapN = mix(mapN, rMapN, dMask);
  mapN.xy *= normalScale;
  normal = normalize(tbn * mapN);
#endif`,
            )
            .replace(
              '#include <aomap_fragment>',
              `#ifdef USE_AOMAP
  float baseAo = texture2D(aoMap, vAoMapUv).r;
  float rAo = texture2D(uRockyArm, vBlendWorldXZ * uRockyScale).r;
  float ambientOcclusion = (mix(baseAo, rAo, dMask) - 1.0) * aoMapIntensity + 1.0;
  reflectedLight.indirectDiffuse *= ambientOcclusion;
#endif`,
            );
        };
      }
      groundMat.needsUpdate = true;
    }

    // B) Rusty metal grid PBR textures on existing shipping containers
    if (bundle.rustyMetal) {
      const rm = bundle.rustyMetal;
      rm.diff.repeat.set(2, 1);
      rm.arm.repeat.set(2, 1);
      rm.ao.repeat.set(2, 1);
      rm.ao.channel = 0;

      const tints = [0xc9c29e, 0xd9a188, 0x99aebf];
      containerMats.forEach((mat, idx) => {
        mat.map = rm.diff;
        mat.roughnessMap = rm.arm;
        mat.metalnessMap = rm.arm;
        mat.aoMap = rm.ao;
        mat.aoMapIntensity = 0.85;
        mat.bumpMap = null;
        mat.color.setHex(tints[idx % tints.length]);
        mat.roughness = 0.96;
        mat.metalness = 0.65;
        mat.needsUpdate = true;
      });
      containerMeshes.forEach((cm) => {
        cm.receiveShadow = true;
      });
    }

    // C) Instanced Desert Props (barrel.glb, road_barrier.glb, utility_box.glb)
    // Placed strictly beside existing obstacles/shoulders, avoiding all spawns & pickups.
    if (bundle.barrel || bundle.roadBarrier || bundle.utilityBox) {
      desertPropsGroup = new THREE.Group();
      group.add(desertPropsGroup);

      if (bundle.barrel) {
        drumInst.visible = false;
        const barrelPlacements = drumCoords.map(([x, z], idx) => ({
          x,
          z,
          yaw: idx * 0.85,
          scale: 0.94 + (idx % 3) * 0.08,
        }));
        const meshes = buildInstancedPropFromGltf(bundle.barrel.scene, barrelPlacements, 1.48, 0.45, cast);
        meshes.forEach((m) => desertPropsGroup!.add(m));
      }

      if (bundle.roadBarrier) {
        // Modest count because road_barrier.glb has ~31k verts; scaled further down on Low quality
        const barrierPlacements: Array<{ x: number; z: number; yaw: number; scale: number }> = [
          { x: -12.6, z: -18, yaw: Math.PI / 2, scale: 1.0 },
          { x: 12.6, z: 18, yaw: Math.PI / 2, scale: 1.0 },
          { x: -18, z: 12.6, yaw: 0, scale: 1.0 },
          { x: 18, z: -12.6, yaw: 0, scale: 1.0 },
          { x: -12.6, z: 54, yaw: Math.PI / 2, scale: 1.0 },
          { x: 12.6, z: -54, yaw: Math.PI / 2, scale: 1.0 },
          { x: -62, z: -12.6, yaw: 0, scale: 1.0 },
          { x: 62, z: 12.6, yaw: 0, scale: 1.0 },
          { x: -46, z: -36, yaw: 0.35, scale: 1.0 },
          { x: 46, z: 36, yaw: 0.35, scale: 1.0 },
        ];
        const meshes = buildInstancedPropFromGltf(bundle.roadBarrier.scene, barrierPlacements, 1.38, 0.4, cast);
        meshes.forEach((m) => desertPropsGroup!.add(m));
      }

      if (bundle.utilityBox) {
        const boxPlacements: Array<{ x: number; z: number; yaw: number; scale: number }> = [
          { x: -15.2, z: -26.5, yaw: 0, scale: 1.0 },
          { x: 15.2, z: 26.5, yaw: Math.PI, scale: 1.0 },
          { x: -57, z: -69, yaw: Math.PI / 2, scale: 1.0 },
          { x: 57, z: 69, yaw: -Math.PI / 2, scale: 1.0 },
          { x: -60, z: 72, yaw: 0, scale: 1.0 },
          { x: 61, z: -71, yaw: Math.PI, scale: 1.0 },
          { x: -34, z: -14.2, yaw: Math.PI / 2, scale: 0.95 },
          { x: 34, z: 14.2, yaw: -Math.PI / 2, scale: 0.95 },
        ];
        const meshes = buildInstancedPropFromGltf(bundle.utilityBox.scene, boxPlacements, 1.65, 0.5, cast);
        meshes.forEach((m) => desertPropsGroup!.add(m));
      }
    }
  };

  return {
    mapId: 'desert',
    halfExtent: MAP_HALF_EXTENT,
    spawnPoints: DEFAULT_SPAWN_POINTS,
    crateSpots: DEFAULT_CRATE_SPOTS,
    group,
    obstacles,
    skyUniforms,
    radarDish,
    rotatingProps: [],
    ambientPoints,
    ambientSpeedY: -0.35,
    ambientDriftX: 3.2,
    applyDesertAssets,
    setPropQuality,
    dispose: () => {
      instancedPropGroups = [];
      desertPropsGroup = null;
      disposeGroup(group);
    },
  };
}

export const ALPINE_SPAWN_POINTS: Array<{ x: number; z: number; yaw: number }> = [
  { x: -64, z: -88, yaw: 0.25 },
  { x: 64, z: 88, yaw: Math.PI - 0.25 },
  { x: 64, z: -88, yaw: -0.25 },
  { x: -64, z: 88, yaw: Math.PI + 0.25 },
  { x: 0, z: -92, yaw: 0 },
  { x: 0, z: 92, yaw: Math.PI },
  { x: -28, z: -78, yaw: 0.1 },
  { x: 28, z: 78, yaw: Math.PI + 0.1 },
];

export const ALPINE_CRATE_SPOTS: CrateSpot[] = [
  { kind: 'repair', x: 0, z: 0 },
  { kind: 'overcharge', x: -56, z: 0 },
  { kind: 'overcharge', x: 56, z: 0 },
  { kind: 'fuel', x: 0, z: -38 },
  { kind: 'fuel', x: 0, z: 38 },
  { kind: 'repair', x: -56, z: -46 },
  { kind: 'repair', x: 56, z: 46 },
  { kind: 'repair', x: -46, z: 56 },
  { kind: 'repair', x: 46, z: -56 },
  { kind: 'fuel', x: -84, z: -32 },
];

export function createAlpineFrostbaseMap(textures: DesertTextures): BattleMap {
  const group = new THREE.Group();
  const obstacles: BoxObstacle[] = [];
  const dummy = new THREE.Object3D();

  // 1. Wind-scoured Arctic snowfield ground
  const snowGroundMat = new THREE.MeshStandardMaterial({
    map: textures.snowAlbedo,
    roughnessMap: textures.snowRoughness,
    bumpMap: textures.snowBump,
    bumpScale: 0.14,
    roughness: 0.9,
    metalness: 0.04,
  });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(980, 980), snowGroundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  group.add(ground);

  // 2. Glacial Crevasse Ice River slicing East-West through z = 0 (3 Tactical Bridge Crossings)
  const riverW = 24;
  const iceMat = new THREE.MeshStandardMaterial({
    map: textures.iceAlbedo,
    roughnessMap: textures.iceRoughness,
    color: 0x7ecbe8,
    roughness: 0.18,
    metalness: 0.28,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const deepIceMat = new THREE.MeshStandardMaterial({
    color: 0x1b5e7a,
    roughness: 0.2,
    metalness: 0.35,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -2,
  });
  const shoreMat = new THREE.MeshStandardMaterial({
    color: 0xb7d1e2,
    roughness: 0.72,
    metalness: 0.06,
  });

  const riverBed = new THREE.Mesh(new THREE.PlaneGeometry(246, riverW + 8), shoreMat);
  riverBed.rotation.x = -Math.PI / 2;
  riverBed.position.y = 0.018;
  riverBed.receiveShadow = true;
  group.add(riverBed);

  const riverIce = new THREE.Mesh(new THREE.PlaneGeometry(244, riverW), iceMat);
  riverIce.rotation.x = -Math.PI / 2;
  riverIce.position.y = 0.028;
  riverIce.receiveShadow = true;
  group.add(riverIce);

  // Cracked deep turquoise core channel strip
  const deepStrip = new THREE.Mesh(new THREE.PlaneGeometry(244, 9), deepIceMat);
  deepStrip.rotation.x = -Math.PI / 2;
  deepStrip.position.y = 0.032;
  group.add(deepStrip);

  // Low river-edge ice blocks (height: 1.35 so cannon shells arc cleanly across the crevasse!)
  // Open crossings: West x in [-69, -43], Center x in [-22, 22], East x in [43, 69]
  const iceSpans: Array<[number, number]> = [
    [-120, -69],
    [-43, -22],
    [22, 43],
    [69, 120],
  ];
  const glacierEdgeMat = new THREE.MeshStandardMaterial({
    color: 0x9ad8ef,
    roughness: 0.34,
    metalness: 0.22,
  });
  iceSpans.forEach(([x0, x1], idx) => {
    const cx = (x0 + x1) * 0.5;
    const len = x1 - x0;
    obstacles.push({
      id: `alp_riv_${idx}`,
      cx,
      cz: 0,
      hx: len * 0.5,
      hz: riverW * 0.5 - 1.5,
      height: 1.35,
      kind: 'wall',
    });
    for (const side of [-1, 1]) {
      const lip = new THREE.Mesh(new THREE.BoxGeometry(len, 0.85, 1.8), glacierEdgeMat);
      lip.position.set(cx, 0.42, side * (riverW * 0.5 + 0.4));
      lip.receiveShadow = true;
      group.add(lip);
    }
  });

  // 3. Plowed Compacted Snow Supply Roads linking North Blue Base, South Red Base & 3 Bridges
  const roadMat = new THREE.MeshStandardMaterial({
    map: textures.asphaltAlbedo,
    bumpMap: textures.asphaltBump,
    bumpScale: 0.05,
    color: 0x8ea0b0,
    roughness: 0.76,
    metalness: 0.08,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const addRoad = (w: number, l: number, x: number, z: number, rotZ = 0, y = 0.036) => {
    const r = new THREE.Mesh(new THREE.PlaneGeometry(w, l), roadMat);
    r.rotation.x = -Math.PI / 2;
    r.rotation.z = rotZ;
    r.position.set(x, y, z);
    r.receiveShadow = true;
    group.add(r);
  };
  // Three north-south bridge corridors
  addRoad(18, 224, 0, 0, 0, 0.04);
  addRoad(15, 180, -56, 0, 0, 0.036);
  addRoad(15, 180, 56, 0, 0, 0.036);
  // East-west base aprons (Blue north & Red south)
  addRoad(14, 176, 0, -64, Math.PI / 2, 0.037);
  addRoad(14, 176, 0, 64, Math.PI / 2, 0.037);
  // Outer patrol edges
  addRoad(12, 140, -88, 0, 0, 0.032);
  addRoad(12, 140, 88, 0, 0, 0.032);

  // Shared polar industrial materials
  const slateWallMat = new THREE.MeshStandardMaterial({
    map: textures.rockSlateAlbedo,
    bumpMap: textures.concreteBump,
    bumpScale: 0.09,
    roughness: 0.84,
    metalness: 0.1,
  });
  const concreteMat = new THREE.MeshStandardMaterial({
    map: textures.concreteAlbedo,
    bumpMap: textures.concreteBump,
    bumpScale: 0.08,
    color: 0xd0d9e2,
    roughness: 0.82,
    metalness: 0.08,
  });
  const steelMat = new THREE.MeshStandardMaterial({
    color: 0x344250,
    roughness: 0.4,
    metalness: 0.78,
  });
  const blueTeamMat = new THREE.MeshStandardMaterial({
    color: 0x2563eb,
    roughness: 0.48,
    metalness: 0.35,
  });
  const redTeamMat = new THREE.MeshStandardMaterial({
    color: 0xdc2626,
    roughness: 0.48,
    metalness: 0.35,
  });
  const warmWindowMat = new THREE.MeshBasicMaterial({ color: 0xffd27d });
  const cyanBeaconMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
  const containerMats = [
    new THREE.MeshStandardMaterial({
      map: textures.containerArctic,
      bumpMap: textures.containerBump,
      bumpScale: 0.12,
      roughness: 0.56,
      metalness: 0.36,
    }),
    new THREE.MeshStandardMaterial({
      map: textures.containerRescue,
      bumpMap: textures.containerBump,
      bumpScale: 0.12,
      roughness: 0.52,
      metalness: 0.38,
    }),
    new THREE.MeshStandardMaterial({
      map: textures.containerSlate,
      bumpMap: textures.containerBump,
      bumpScale: 0.12,
      roughness: 0.54,
      metalness: 0.44,
    }),
  ];

  const addBox = (
    id: string,
    cx: number,
    cz: number,
    sx: number,
    sy: number,
    sz: number,
    mat: THREE.Material,
    kind: BoxObstacle['kind'],
    yBase = 0,
  ) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), mat);
    mesh.position.set(cx, yBase + sy * 0.5, cz);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    if (yBase < 1.5) {
      obstacles.push({
        id,
        cx,
        cz,
        hx: sx * 0.5,
        hz: sz * 0.5,
        height: yBase + sy,
        kind,
      });
    }
    return mesh;
  };

  // 4. Three Steel-Truss Glacial Bridges + Central Helipad Ring
  const bridgeSpecs: Array<[number, number, boolean]> = [
    [-56, 26, false],
    [0, 44, true],
    [56, 26, false],
  ];
  bridgeSpecs.forEach(([bx, bw, isCenter], idx) => {
    const deck = new THREE.Mesh(new THREE.BoxGeometry(bw, 0.42, riverW + 10), concreteMat);
    deck.position.set(bx, 0.1, 0);
    deck.receiveShadow = true;
    group.add(deck);

    // Side parapets (keep bridge drive lanes completely open)
    addBox(`alp_bpar_w_${idx}`, bx - bw * 0.5 + 0.9, 0, 1.8, 1.45, riverW + 8, steelMat, 'wall', 0.22);
    addBox(`alp_bpar_e_${idx}`, bx + bw * 0.5 - 0.9, 0, 1.8, 1.45, riverW + 8, steelMat, 'wall', 0.22);

    // Overhead high-clearance rescue-orange bridge arches
    for (const side of [-1, 1]) {
      const py = isCenter ? 10.5 : 8.2;
      const pz = side * (riverW * 0.5 + 2);
      const pL = new THREE.Mesh(new THREE.BoxGeometry(1.1, py, 1.1), steelMat);
      pL.position.set(bx - bw * 0.5 + 0.9, py * 0.5, pz);
      const pR = new THREE.Mesh(new THREE.BoxGeometry(1.1, py, 1.1), steelMat);
      pR.position.set(bx + bw * 0.5 - 0.9, py * 0.5, pz);
      const beam = new THREE.Mesh(new THREE.BoxGeometry(bw + 0.6, 0.9, 1.2), containerMats[1]);
      beam.position.set(bx, py + 0.35, pz);
      group.add(pL, pR, beam);
    }
  });

  // Central Helipad Ring (0, 0) stays completely open & driveable for intense bridge skirmishes
  const heliPad = new THREE.Mesh(
    new THREE.PlaneGeometry(34, 34),
    new THREE.MeshStandardMaterial({
      map: textures.helipadAlbedo,
      roughness: 0.78,
      metalness: 0.1,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    }),
  );
  heliPad.rotation.x = -Math.PI / 2;
  heliPad.position.set(0, 0.34, 0);
  heliPad.receiveShadow = true;
  group.add(heliPad);

  // Corner cyan guide beacons on central helipad
  for (const sx of [-16, 16]) {
    for (const sz of [-14, 14]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 1.8, 6), steelMat);
      post.position.set(sx, 1.1, sz);
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.28, 8, 6), cyanBeaconMat);
      lamp.position.set(sx, 2.1, sz);
      group.add(post, lamp);
    }
  }

  // 5. Landmark Geodesic Polar Research Dome (East North Shore — crisp sci-fi silhouette)
  const domeX = 36;
  const domeZ = -34;
  const domePed = new THREE.Mesh(new THREE.CylinderGeometry(11, 12.2, 2.0, 12), slateWallMat);
  domePed.position.set(domeX, 1.0, domeZ);
  domePed.castShadow = true;
  domePed.receiveShadow = true;
  group.add(domePed);
  const domeShell = new THREE.Mesh(
    new THREE.IcosahedronGeometry(10.2, 1),
    new THREE.MeshStandardMaterial({
      color: 0xeaf4fc,
      roughness: 0.32,
      metalness: 0.34,
      flatShading: true,
    }),
  );
  domeShell.position.set(domeX, 3.6, domeZ);
  domeShell.scale.set(1, 0.72, 1);
  domeShell.castShadow = true;
  group.add(domeShell);
  const domeRing = new THREE.Mesh(new THREE.TorusGeometry(9.8, 0.42, 6, 20), cyanBeaconMat);
  domeRing.rotation.x = Math.PI / 2;
  domeRing.position.set(domeX, 2.4, domeZ);
  group.add(domeRing);
  obstacles.push({ id: 'alp_dome', cx: domeX, cz: domeZ, hx: 9.6, hz: 9.6, height: 10.5, kind: 'shed' });

  // Secondary Polar Observatory Dome (West South Shore — balanced sightlines)
  const dome2X = -36;
  const dome2Z = 34;
  const dome2Ped = domePed.clone();
  dome2Ped.position.set(dome2X, 1.0, dome2Z);
  const dome2Shell = domeShell.clone();
  dome2Shell.position.set(dome2X, 3.6, dome2Z);
  const dome2Ring = new THREE.Mesh(new THREE.TorusGeometry(9.8, 0.42, 6, 20), warmWindowMat);
  dome2Ring.rotation.x = Math.PI / 2;
  dome2Ring.position.set(dome2X, 2.4, dome2Z);
  group.add(dome2Ped, dome2Shell, dome2Ring);
  obstacles.push({ id: 'alp_dome_2', cx: dome2X, cz: dome2Z, hx: 9.6, hz: 9.6, height: 10.5, kind: 'shed' });

  // 6. North (Blue) & South (Red) Polar Quonset Outpost Barracks with Warm Glowing Windows
  const addQuonset = (id: string, x: number, z: number, trimMat: THREE.Material) => {
    addBox(id, x, z, 18, 4.2, 9.5, slateWallMat, 'shed');
    const arch = new THREE.Mesh(new THREE.CylinderGeometry(4.9, 4.9, 18.4, 12, 1, false, 0, Math.PI), containerMats[2]);
    arch.rotation.z = Math.PI / 2;
    arch.position.set(x, 4.2, z);
    arch.castShadow = true;
    arch.receiveShadow = true;
    group.add(arch);

    const stripe = new THREE.Mesh(new THREE.BoxGeometry(18.6, 0.55, 9.9), trimMat);
    stripe.position.set(x, 4.15, z);
    group.add(stripe);

    // Warm interior window glow strips facing the central battlefield
    const faceZ = z < 0 ? z + 4.82 : z - 4.82;
    for (const wx of [-5.5, 0, 5.5]) {
      const win = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.15, 0.14), warmWindowMat);
      win.position.set(x + wx, 2.3, faceZ);
      group.add(win);
    }

    const snowCap = new THREE.Mesh(new THREE.BoxGeometry(15.5, 0.35, 3.6), snowGroundMat);
    snowCap.position.set(x, 9.0, z);
    group.add(snowCap);
  };
  // North Blue Outpost (clear of spawns [-64,-88], [0,-92], [64,-88], [-28,-78])
  addQuonset('alp_q_blue_w', -38, -56, blueTeamMat);
  addQuonset('alp_q_blue_e', 38, -76, blueTeamMat);
  // South Red Outpost (clear of spawns [64,88], [0,92], [-64,88], [28,78])
  addQuonset('alp_q_red_e', 38, 56, redTeamMat);
  addQuonset('alp_q_red_w', -38, 76, redTeamMat);

  // 7. Tactical Arctic Containers & Blast Walls (strictly clear of all spawn slots & bridge lanes!)
  const containerSpecs: Array<[number, number, number, number, number, number, number?]> = [
    // Flanking cover approaching West & East bridges
    [-28, -28, 12, 3.6, 4.2, 1],
    [28, 28, 12, 3.6, 4.2, 1],
    [-76, -26, 4.2, 3.6, 13, 0],
    [76, 26, 4.2, 3.6, 13, 0],
    [-76, 28, 4.2, 3.6, 12, 2],
    [76, -28, 4.2, 3.6, 12, 2],
    // Stacked cargo landmarks at outer flanks
    [-76, -26, 4.2, 3.6, 13, 1, 3.6],
    [76, 26, 4.2, 3.6, 13, 1, 3.6],
    // Base yard cover
    [-16, -42, 11, 3.4, 3.8, 0],
    [16, 42, 11, 3.4, 3.8, 0],
    [18, -56, 3.8, 3.4, 11, 2],
    [-18, 56, 3.8, 3.4, 11, 2],
    // Outer defensive supply walls
    [-88, -46, 10, 3.4, 3.8, 1],
    [88, 46, 10, 3.4, 3.8, 1],
  ];
  containerSpecs.forEach(([x, z, sx, sy, sz, matIdx, yBase], i) => {
    addBox(`alp_cont_${i}`, x, z, sx, sy, sz, containerMats[matIdx], 'container', yBase || 0);
  });

  const wallSpecs: Array<[number, number, number, number, number]> = [
    [-14, -22, 9, 2.0, 1.5],
    [14, 22, 9, 2.0, 1.5],
    [-34, -40, 1.5, 2.0, 8],
    [34, 40, 1.5, 2.0, 8],
    [-68, -44, 8, 2.1, 1.5],
    [68, 44, 8, 2.1, 1.5],
    [-68, 48, 8, 2.1, 1.5],
    [68, -48, 8, 2.1, 1.5],
  ];
  wallSpecs.forEach(([x, z, sx, sy, sz], i) => {
    addBox(`alp_wall_${i}`, x, z, sx, sy, sz, concreteMat, 'wall');
  });

  // 8. Polar Communications Radar Tower (northwest flank overlooking the glacier)
  const radarDish = addRadarTower(group, addBox, -68, -28, slateWallMat, steelMat, 0xe8f2fa, 0x38bdf8);

  // 9. Perimeter Granite & Ice Retaining Walls
  const wallH = 4.4;
  const edge = MAP_HALF_EXTENT + 1.5;
  addBox('alp_bound_n', 0, -edge, MAP_HALF_EXTENT * 2 + 6, wallH, 3, slateWallMat, 'wall');
  addBox('alp_bound_s', 0, edge, MAP_HALF_EXTENT * 2 + 6, wallH, 3, slateWallMat, 'wall');
  addBox('alp_bound_w', -edge, 0, 3, wallH, MAP_HALF_EXTENT * 2 + 6, slateWallMat, 'wall');
  addBox('alp_bound_e', edge, 0, 3, wallH, MAP_HALF_EXTENT * 2 + 6, slateWallMat, 'wall');

  // 10. Instanced Faceted Crystalline Ice Spires / Seracs + Floating Glacial River Ice Floes
  const crystalMat = new THREE.MeshStandardMaterial({
    color: 0xa8e0f6,
    emissive: 0x0e7490,
    emissiveIntensity: 0.28,
    roughness: 0.16,
    metalness: 0.26,
    flatShading: true,
  });
  const crystalGeo = new THREE.ConeGeometry(1.9, 8.2, 5);
  const crystalCoords: Array<[number, number, number, number]> = [
    [-108, -14, 1.3, 0.2], [-96, -15, 0.9, -0.15], [-34, -14, 0.8, 0.18], [32, -15, 0.95, -0.2],
    [92, -14, 1.25, 0.22], [108, -15, 1.4, -0.12],
    [-108, 15, 1.25, -0.2], [-94, 14, 0.85, 0.14], [-32, 15, 0.9, -0.16], [34, 14, 0.85, 0.18],
    [95, 15, 1.15, -0.22], [108, 14, 1.35, 0.15],
    [-112, -88, 2.2, 0.12], [112, -88, 2.4, -0.15], [-112, 88, 2.3, 0.18], [112, 88, 2.2, -0.14],
    [-112, -48, 1.6, 0.2], [112, 48, 1.7, -0.18], [-112, 48, 1.5, 0.16], [112, -48, 1.6, -0.12],
  ];
  const crystalInst = new THREE.InstancedMesh(crystalGeo, crystalMat, crystalCoords.length);
  crystalCoords.forEach(([x, z, sc, tilt], idx) => {
    dummy.position.set(x, 3.0 * sc, z);
    dummy.rotation.set(tilt, idx * 1.1, tilt * 0.7);
    dummy.scale.set(sc * 0.95, sc, sc * 0.85);
    dummy.updateMatrix();
    crystalInst.setMatrixAt(idx, dummy.matrix);
  });
  crystalInst.instanceMatrix.needsUpdate = true;
  crystalInst.castShadow = true;
  crystalInst.receiveShadow = true;
  crystalInst.computeBoundingSphere();
  group.add(crystalInst);

  // Cracked ice floes sitting inside the frozen river spans (pure visual depth)
  const floeGeo = new THREE.CylinderGeometry(2.4, 2.8, 0.24, 6);
  const floeMat = new THREE.MeshStandardMaterial({ color: 0xe6f4fc, roughness: 0.36, metalness: 0.14 });
  const floeCoords: Array<[number, number, number]> = [
    [-108, -3, 1.4], [-96, 4, 1.2], [-82, -2, 1.1], [-36, 3, 1.15],
    [32, -3, 1.2], [82, 4, 1.3], [98, -2, 1.4], [110, 3, 1.1],
  ];
  const floeInst = new THREE.InstancedMesh(floeGeo, floeMat, floeCoords.length);
  floeCoords.forEach(([fx, fz, sc], idx) => {
    dummy.position.set(fx, 0.14, fz);
    dummy.rotation.set(0, idx * 1.2, 0);
    dummy.scale.set(sc * 1.2, 1, sc * 0.85);
    dummy.updateMatrix();
    floeInst.setMatrixAt(idx, dummy.matrix);
  });
  floeInst.instanceMatrix.needsUpdate = true;
  floeInst.computeBoundingSphere();
  group.add(floeInst);

  // 11. Instanced Snow-Dusted Arctic Pine Forest (52 trees with natural green tint variation)
  const pineCoords: Array<[number, number, number]> = [
    [-102, -62, 1.15], [-104, -36, 1.05], [-100, -76, 1.25], [-92, -98, 1.1], [-76, -104, 1.2],
    [-52, -104, 1.05], [-26, -104, 1.15], [26, -104, 1.2], [52, -104, 1.08], [76, -104, 1.18],
    [94, -98, 1.22], [102, -74, 1.15], [104, -36, 1.08], [102, -62, 1.1],
    [-102, 62, 1.18], [-104, 36, 1.02], [-100, 76, 1.2], [-92, 98, 1.12], [-76, 104, 1.18],
    [-52, 104, 1.1], [-26, 104, 1.16], [26, 104, 1.22], [52, 104, 1.06], [76, 104, 1.15],
    [94, 98, 1.24], [102, 74, 1.1], [104, 36, 1.05], [102, 62, 1.15],
    [-82, -18, 0.95], [82, -18, 0.92], [-82, 18, 0.96], [82, 18, 0.94],
    [-40, -24, 0.9], [40, 24, 0.92], [-18, -32, 0.88], [18, 32, 0.9],
    [-96, -54, 1.05], [96, 54, 1.08], [-96, 54, 1.04], [96, -54, 1.08],
    [-44, -96, 1.02], [44, 96, 1.06], [-44, 96, 1.0], [44, -96, 1.04],
    [-108, -104, 1.35], [108, -104, 1.32], [-108, 104, 1.28], [108, 104, 1.34],
    [-16, -98, 1.05], [16, -98, 1.08], [-16, 98, 1.04], [16, 98, 1.1],
  ];
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x453528, roughness: 0.96, metalness: 0.0 });
  const foliageMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0.0 });
  const snowTipMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.84, metalness: 0.02 });

  const { trunkGeo, foliageGeo, snowGeo } = createArcticPineGeometries();
  const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, pineCoords.length);
  const foliageInst = new THREE.InstancedMesh(foliageGeo, foliageMat, pineCoords.length);
  const snowInst = new THREE.InstancedMesh(snowGeo, snowTipMat, pineCoords.length);
  const tintPalette = [
    new THREE.Color(0xf4fff9),
    new THREE.Color(0xdeece6),
    new THREE.Color(0xd6e6e8),
    new THREE.Color(0xeef6e8),
  ];

  pineCoords.forEach(([x, z, sc], idx) => {
    const rot = idx * 1.37;
    dummy.position.set(x, 0, z);
    dummy.rotation.set(((idx % 3) - 1) * 0.025, rot, (((idx + 1) % 3) - 1) * 0.025);
    dummy.scale.set(sc * (0.94 + (idx % 3) * 0.06), sc, sc * (0.94 + ((idx + 1) % 3) * 0.06));
    dummy.updateMatrix();
    trunkInst.setMatrixAt(idx, dummy.matrix);
    foliageInst.setMatrixAt(idx, dummy.matrix);
    foliageInst.setColorAt(idx, tintPalette[idx % tintPalette.length]);
    snowInst.setMatrixAt(idx, dummy.matrix);
  });
  [trunkInst, foliageInst, snowInst].forEach((inst) => {
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.castShadow = inst !== snowInst;
    inst.receiveShadow = true;
    inst.computeBoundingSphere();
    group.add(inst);
  });

  // 12. High-Visibility Polar Fuel Tanks & Warm Floodlight Masts
  const drumMat = new THREE.MeshStandardMaterial({ color: 0xe26727, roughness: 0.48, metalness: 0.4 });
  const drumGeo = new THREE.CylinderGeometry(0.55, 0.55, 1.5, 10);
  const drumCoords: Array<[number, number]> = [
    [-26, -54], [-24.6, -54], [26, 54], [24.6, 54],
    [-46, -44], [-46, -42.5], [46, 44], [46, 42.5],
    [-70, -54], [70, 54], [-70, 56], [70, -56],
    [-12, -48], [12, 48],
  ];
  const drumInst = new THREE.InstancedMesh(drumGeo, drumMat, drumCoords.length);
  drumCoords.forEach(([x, z], idx) => {
    dummy.position.set(x, 0.75, z);
    dummy.rotation.set(0, idx * 0.8, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    drumInst.setMatrixAt(idx, dummy.matrix);
  });
  drumInst.instanceMatrix.needsUpdate = true;
  drumInst.castShadow = true;
  drumInst.computeBoundingSphere();
  group.add(drumInst);

  // Floodlight towers along north & south base roads
  const lightPoleCoords: Array<[number, number]> = [
    [-20, -68], [20, -68], [-74, -68], [74, -68],
    [-20, 68], [20, 68], [-74, 68], [74, 68],
  ];
  const lpGeo = new THREE.CylinderGeometry(0.18, 0.28, 10.5, 6);
  const lpInst = new THREE.InstancedMesh(lpGeo, steelMat, lightPoleCoords.length);
  lightPoleCoords.forEach(([lx, lz], idx) => {
    dummy.position.set(lx, 5.25, lz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    lpInst.setMatrixAt(idx, dummy.matrix);

    const bulb = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.45, 0.6), warmWindowMat);
    bulb.position.set(lx, 10.6, lz);
    group.add(bulb);
  });
  lpInst.instanceMatrix.needsUpdate = true;
  lpInst.computeBoundingSphere();
  group.add(lpInst);

  // 13. Expansive Outer Polar World: Glacier Extensions, Pine Forest Belt, Icebergs, Relay Pods & Two-Tier Alpine Wall
  // Extend frozen glacial river straight out to both East & West horizons
  [-245, 245].forEach((rx) => {
    const extIce = new THREE.Mesh(new THREE.PlaneGeometry(250, riverW), iceMat);
    extIce.rotation.x = -Math.PI / 2;
    extIce.position.set(rx, 0.025, 0);
    const extDeep = new THREE.Mesh(new THREE.PlaneGeometry(250, 9), deepIceMat);
    extDeep.rotation.x = -Math.PI / 2;
    extDeep.position.set(rx, 0.03, 0);
    group.add(extIce, extDeep);
  });

  // Outer snow-laden Arctic spruce forest belt ringing the polar base (56 instanced trees)
  const outerPineCoords: Array<[number, number, number]> = [];
  for (let i = 0; i < 64; i++) {
    const ang = (i / 64) * Math.PI * 2 + (i % 3) * 0.04;
    const dist = 148 + (i % 4) * 19;
    const px = Math.cos(ang) * dist;
    const pz = Math.sin(ang) * dist;
    if (Math.abs(pz) < 22) continue; // Keep frozen river valley open
    outerPineCoords.push([px, pz, 1.35 + (i % 4) * 0.25]);
  }
  const outerTrunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, outerPineCoords.length);
  const outerFolInst = new THREE.InstancedMesh(foliageGeo, foliageMat, outerPineCoords.length);
  const outerSnowInst = new THREE.InstancedMesh(snowGeo, snowTipMat, outerPineCoords.length);
  outerPineCoords.forEach(([x, z, sc], idx) => {
    dummy.position.set(x, 0, z);
    dummy.rotation.set(((idx % 3) - 1) * 0.03, idx * 1.4, (((idx + 1) % 3) - 1) * 0.03);
    dummy.scale.set(sc, sc * (0.95 + (idx % 3) * 0.08), sc);
    dummy.updateMatrix();
    outerTrunkInst.setMatrixAt(idx, dummy.matrix);
    outerFolInst.setMatrixAt(idx, dummy.matrix);
    outerFolInst.setColorAt(idx, tintPalette[idx % tintPalette.length]);
    outerSnowInst.setMatrixAt(idx, dummy.matrix);
  });
  [outerTrunkInst, outerFolInst, outerSnowInst].forEach((inst) => {
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.computeBoundingSphere();
    group.add(inst);
  });

  // Outer giant crystalline glacier spires framing the river mouth & foothills
  const outerIceMat = new THREE.MeshStandardMaterial({
    color: 0xa6e4f8,
    emissive: 0x0e7490,
    emissiveIntensity: 0.22,
    roughness: 0.22,
    metalness: 0.34,
  });
  const outerSpireGeo = new THREE.ConeGeometry(7.5, 22, 6);
  const outerSpireCoords: Array<[number, number, number]> = [
    [-165, -26, 1.3], [-192, 24, 1.6], [168, -28, 1.4], [198, 22, 1.5],
    [-158, -118, 1.2], [156, 122, 1.35], [-126, 158, 1.25], [134, -156, 1.4],
  ];
  const outerSpireInst = new THREE.InstancedMesh(outerSpireGeo, outerIceMat, outerSpireCoords.length);
  outerSpireCoords.forEach(([sx, sz, sc], idx) => {
    dummy.position.set(sx, sc * 8.2, sz);
    dummy.rotation.set((idx % 2 === 0 ? 1 : -1) * 0.14, idx * 1.1, ((idx % 3) - 1) * 0.1);
    dummy.scale.set(sc, sc, sc * 0.8);
    dummy.updateMatrix();
    outerSpireInst.setMatrixAt(idx, dummy.matrix);
  });
  outerSpireInst.instanceMatrix.needsUpdate = true;
  outerSpireInst.computeBoundingSphere();
  group.add(outerSpireInst);

  // 4 distant high-visibility orange Polar Research Relay Pods with glowing windows
  const podMat = new THREE.MeshStandardMaterial({ color: 0xd96b27, roughness: 0.48, metalness: 0.35 });
  [
    [-152, -138],
    [154, -132],
    [-148, 146],
    [158, 142],
  ].forEach(([px, pz]) => {
    const pod = new THREE.Mesh(new THREE.BoxGeometry(10, 5.2, 6.5), podMat);
    pod.position.set(px, 2.6, pz);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(10.8, 0.9, 7.2), snowTipMat);
    roof.position.set(px, 5.4, pz);
    const win = new THREE.Mesh(new THREE.BoxGeometry(6.2, 1.3, 6.7), warmWindowMat);
    win.position.set(px, 2.8, pz);
    const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.22, 12, 5), steelMat);
    ant.position.set(px + 3.2, 10.6, pz);
    group.add(pod, roof, win, ant);
  });

  // Two-layer snowdrifts & distant tundra basin ring
  group.add(createTerrainBackdropRing(152, 320, 56, 26, 0xbcd4e6, 0xe8f3fc, 2.9));
  group.add(createTerrainBackdropRing(295, 495, 64, 58, 0x99b8d4, 0xdfeefa, 5.4));

  const alpinePeakMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.88,
    metalness: 0.06,
    flatShading: false,
  });
  const peaks: Array<[number, number, number, number]> = [
    [-198, -184, 78, 108],
    [-92, -216, 92, 134],
    [18, -222, 88, 146],
    [134, -206, 80, 114],
    [214, -92, 84, 108],
    [222, 42, 92, 122],
    [186, 180, 78, 104],
    [60, 218, 94, 126],
    [-78, 216, 86, 112],
    [-196, 178, 82, 106],
    [-218, 34, 88, 118],
    [-214, -84, 80, 104],
  ];
  peaks.forEach(([x, z, r, h], idx) => {
    const pGeo = createSculptedMountainGeometry(r, h, idx * 1.9 + 0.7, 0x3b4d60, 0x627c94, 0xf2f8fd, 0.5);
    const peak = new THREE.Mesh(pGeo, alpinePeakMat);
    peak.position.set(x, h * 0.5 - 4, z);
    peak.rotation.y = idx * 0.7;
    group.add(peak);
  });

  // Tall far aurora-lit mountain wall (14 massive background peaks)
  for (let i = 0; i < 14; i++) {
    const ang = (i / 14) * Math.PI * 2 + 0.19;
    const dist = 350 + (i % 3) * 32;
    const r = 104 + (i % 4) * 20;
    const h = 165 + ((i * 41) % 72);
    const pGeo = createSculptedMountainGeometry(r, h, i * 2.4 + 3.1, 0x2f4358, 0x526e8a, 0xeaf4fc, 0.44);
    const peak = new THREE.Mesh(pGeo, alpinePeakMat);
    peak.position.set(Math.cos(ang) * dist, h * 0.5 - 8, Math.sin(ang) * dist);
    peak.rotation.y = i * 0.85;
    group.add(peak);
  }

  // 14. Crisp Arctic Sky Dome with Shimmering Northern Lights (Aurora Borealis) + Drifting Snowfall
  const { skyDome, skyUniforms } = createSkyDome([0.42, 0.52, -0.74], 0.54, 680, 0.95);
  group.add(skyDome);

  const ambientPoints = createAmbientParticles(textures.snowPuff, 520, 0xf4f9ff, 0.82, 0.76, 36);
  group.add(ambientPoints);

  return {
    mapId: 'alpine',
    halfExtent: MAP_HALF_EXTENT,
    spawnPoints: ALPINE_SPAWN_POINTS,
    crateSpots: ALPINE_CRATE_SPOTS,
    group,
    obstacles,
    skyUniforms,
    radarDish,
    rotatingProps: [],
    ambientPoints,
    ambientSpeedY: -3.6,
    ambientDriftX: 2.1,
    dispose: () => disposeGroup(group),
  };
}

export const VALLEY_CRATE_SPOTS: CrateSpot[] = [
  { kind: 'repair', x: 0, z: 0 },
  { kind: 'overcharge', x: -28, z: -28 },
  { kind: 'overcharge', x: 28, z: 28 },
  { kind: 'fuel', x: 0, z: -115 },
  { kind: 'fuel', x: 0, z: 115 },
  { kind: 'repair', x: -260, z: -140 },
  { kind: 'overcharge', x: -260, z: -260 },
  { kind: 'fuel', x: -260, z: 115 },
  { kind: 'repair', x: 270, z: -145 },
  { kind: 'overcharge', x: 270, z: -230 },
  { kind: 'fuel', x: 260, z: 115 },
  { kind: 'repair', x: -190, z: 290 },
  { kind: 'overcharge', x: 210, z: 280 },
  { kind: 'fuel', x: 0, z: -350 },
  { kind: 'repair', x: -460, z: 0 },
  { kind: 'repair', x: 460, z: 0 },
];

export function createRedlineValleyMap(textures: DesertTextures): BattleMap {
  const group = new THREE.Group();
  const obstacles: BoxObstacle[] = [];
  const rotatingProps: THREE.Object3D[] = [];
  const dummy = new THREE.Object3D();

  // Deterministic PRNG so multiplayer matches share identical prop placement
  let seed = 421973;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  // 1. Expansive 1800x1800 Highland Valley Floor (1200x1200 playable + scenic valley rim)
  const grassMat = new THREE.MeshStandardMaterial({
    map: textures.valleyGrassAlbedo,
    roughnessMap: textures.valleyGrassRoughness,
    bumpMap: textures.valleyGrassBump,
    bumpScale: 0.16,
    roughness: 0.94,
    metalness: 0.02,
  });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(2600, 2600), grassMat);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  group.add(ground);

  // Shared industrial & highland materials
  const roadMat = new THREE.MeshStandardMaterial({
    map: textures.asphaltAlbedo,
    bumpMap: textures.asphaltBump,
    bumpScale: 0.05,
    color: 0x62676c,
    roughness: 0.82,
    metalness: 0.08,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const concreteMat = new THREE.MeshStandardMaterial({
    map: textures.concreteAlbedo,
    bumpMap: textures.concreteBump,
    bumpScale: 0.09,
    color: 0xc2c6c4,
    roughness: 0.84,
    metalness: 0.06,
  });
  const darkSlateMat = new THREE.MeshStandardMaterial({
    map: textures.rockSlateAlbedo,
    bumpMap: textures.concreteBump,
    bumpScale: 0.1,
    roughness: 0.86,
    metalness: 0.08,
  });
  const steelMat = new THREE.MeshStandardMaterial({
    color: 0x3a4046,
    roughness: 0.42,
    metalness: 0.78,
  });
  const yellowCraneMat = new THREE.MeshStandardMaterial({
    color: 0xd99b26,
    roughness: 0.46,
    metalness: 0.42,
  });
  const siloMat = new THREE.MeshStandardMaterial({
    map: textures.siloMetalAlbedo,
    roughness: 0.36,
    metalness: 0.68,
  });
  const containerMats = [
    new THREE.MeshStandardMaterial({
      map: textures.containerOlive,
      bumpMap: textures.containerBump,
      bumpScale: 0.12,
      roughness: 0.56,
      metalness: 0.38,
    }),
    new THREE.MeshStandardMaterial({
      map: textures.containerRust,
      bumpMap: textures.containerBump,
      bumpScale: 0.12,
      roughness: 0.6,
      metalness: 0.36,
    }),
    new THREE.MeshStandardMaterial({
      map: textures.containerSlate,
      bumpMap: textures.containerBump,
      bumpScale: 0.12,
      roughness: 0.52,
      metalness: 0.44,
    }),
    new THREE.MeshStandardMaterial({
      map: textures.containerRescue,
      bumpMap: textures.containerBump,
      bumpScale: 0.12,
      roughness: 0.5,
      metalness: 0.4,
    }),
  ];

  const addRoad = (w: number, l: number, x: number, z: number, rotZ = 0, y = 0.04) => {
    const r = new THREE.Mesh(new THREE.PlaneGeometry(w, l), roadMat);
    r.rotation.x = -Math.PI / 2;
    r.rotation.z = rotZ;
    r.position.set(x, y, z);
    r.receiveShadow = true;
    group.add(r);
  };

  const addBox = (
    id: string,
    cx: number,
    cz: number,
    sx: number,
    sy: number,
    sz: number,
    mat: THREE.Material,
    kind: BoxObstacle['kind'],
    yBase = 0,
    solid = true,
  ) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), mat);
    mesh.position.set(cx, yBase + sy * 0.5, cz);
    mesh.castShadow = sy > 1.2;
    mesh.receiveShadow = true;
    group.add(mesh);
    if (solid && yBase < 1.5) {
      obstacles.push({
        id,
        cx,
        cz,
        hx: sx * 0.5,
        hz: sz * 0.5,
        height: yBase + sy,
        kind,
      });
    }
    return mesh;
  };

  // 2. Four-Lane Cross-Valley Expressways + Perimeter Beltway Highway + Landmark Connectors
  // Primary cross axes (length 1180)
  addRoad(28, 1180, 0, 0, 0, 0.04);
  addRoad(28, 1180, 0, 0, Math.PI / 2, 0.045);
  // Outer Beltway Loop (±460)
  addRoad(20, 940, -460, 0, 0, 0.036);
  addRoad(20, 940, 460, 0, 0, 0.036);
  addRoad(20, 940, 0, -460, Math.PI / 2, 0.039);
  addRoad(20, 940, 0, 460, Math.PI / 2, 0.039);
  // District north-south connector boulevards (aligned with West & East river bridges at ±260)
  addRoad(18, 920, -260, 0, 0, 0.038);
  addRoad(18, 920, 260, 0, 0, 0.038);
  // Harbor east-west service avenue (south of river)
  addRoad(18, 920, 0, 285, Math.PI / 2, 0.037);
  // Wind Farm Ridge service road
  addRoad(14, 780, 0, -350, Math.PI / 2, 0.034);

  // 3. Animated Flowing Highland River (z = 115, width = 38) with 3 Wide Concrete Tank Bridges
  const riverZ = 115;
  const riverW = 38;
  const valleyWaterMap = textures.waterAlbedo.clone();
  valleyWaterMap.needsUpdate = true;
  valleyWaterMap.wrapS = THREE.RepeatWrapping;
  valleyWaterMap.wrapT = THREE.RepeatWrapping;
  valleyWaterMap.repeat.set(16, 1.5);
  const riverMat = new THREE.MeshStandardMaterial({
    color: 0xc5ecff,
    map: valleyWaterMap,
    roughness: 0.14,
    metalness: 0.46,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const riverBankMat = new THREE.MeshStandardMaterial({
    color: 0x9b8c74,
    roughness: 0.94,
    metalness: 0.02,
  });
  const riverBed = new THREE.Mesh(new THREE.PlaneGeometry(2100, riverW + 10), riverBankMat);
  riverBed.rotation.x = -Math.PI / 2;
  riverBed.position.set(0, 0.015, riverZ);
  riverBed.receiveShadow = true;
  group.add(riverBed);

  const riverWater = new THREE.Mesh(new THREE.PlaneGeometry(2100, riverW), riverMat);
  riverWater.rotation.x = -Math.PI / 2;
  riverWater.position.set(0, 0.028, riverZ);
  riverWater.receiveShadow = true;
  group.add(riverWater);

  // Blocked river spans leave clean open lanes for the 3 bridges:
  // Bridge W: x in [-278, -242], Bridge C: x in [-22, 22], Bridge E: x in [242, 278]
  const riverSpans: Array<[number, number]> = [
    [-600, -278],
    [-242, -22],
    [22, 242],
    [278, 600],
  ];
  riverSpans.forEach(([x0, x1], idx) => {
    const cx = (x0 + x1) * 0.5;
    const len = x1 - x0;
    // Low tank blocker inside water so shells fly over (height: 1.35) while tanks use bridges
    obstacles.push({
      id: `val_river_${idx}`,
      cx,
      cz: riverZ,
      hx: len * 0.5,
      hz: riverW * 0.5 - 1.5,
      height: 1.35,
      kind: 'wall',
    });
    // Low concrete shoreline embankment strips for crisp visual edge
    const northBank = new THREE.Mesh(new THREE.BoxGeometry(len, 0.75, 2.2), concreteMat);
    northBank.position.set(cx, 0.375, riverZ - riverW * 0.5);
    northBank.receiveShadow = true;
    group.add(northBank);

    const southBank = new THREE.Mesh(new THREE.BoxGeometry(len, 0.75, 2.2), concreteMat);
    southBank.position.set(cx, 0.375, riverZ + riverW * 0.5);
    southBank.receiveShadow = true;
    group.add(southBank);
  });

  // 3 Wide Concrete Tank Bridges
  const bridgeSpecs: Array<[number, number]> = [
    [-260, 34],
    [0, 42],
    [260, 34],
  ];
  bridgeSpecs.forEach(([bx, bw], idx) => {
    const deck = new THREE.Mesh(new THREE.BoxGeometry(bw, 0.45, riverW + 14), concreteMat);
    deck.position.set(bx, 0.12, riverZ);
    deck.receiveShadow = true;
    group.add(deck);

    // Asphalt driving strip across bridge deck
    const lane = new THREE.Mesh(new THREE.PlaneGeometry(bw - 6, riverW + 14), roadMat);
    lane.rotation.x = -Math.PI / 2;
    lane.position.set(bx, 0.36, riverZ);
    lane.receiveShadow = true;
    group.add(lane);

    // Concrete bridge parapets on left & right sides (leaving the road wide open)
    addBox(`val_bpar_w_${idx}`, bx - bw * 0.5 + 1.1, riverZ, 2.2, 1.5, riverW + 10, concreteMat, 'wall', 0.25);
    addBox(`val_bpar_e_${idx}`, bx + bw * 0.5 - 1.1, riverZ, 2.2, 1.5, riverW + 10, concreteMat, 'wall', 0.25);

    // Bridge approach steel portal arches (high overhead clearance)
    for (const side of [-1, 1]) {
      const py = 11.5;
      const pz = riverZ + side * (riverW * 0.5 + 2);
      const pillarL = new THREE.Mesh(new THREE.BoxGeometry(1.6, py, 1.6), steelMat);
      pillarL.position.set(bx - bw * 0.5 + 1.1, py * 0.5, pz);
      pillarL.castShadow = true;
      const pillarR = new THREE.Mesh(new THREE.BoxGeometry(1.6, py, 1.6), steelMat);
      pillarR.position.set(bx + bw * 0.5 - 1.1, py * 0.5, pz);
      pillarR.castShadow = true;
      const beam = new THREE.Mesh(new THREE.BoxGeometry(bw + 1.2, 1.3, 1.8), yellowCraneMat);
      beam.position.set(bx, py + 0.5, pz);
      beam.castShadow = true;
      group.add(pillarL, pillarR, beam);
    }
  });

  // 4. Central Citadel Plaza (0, 0) — concrete tactical ring, blast walls, corner towers, hero radar
  const plaza = new THREE.Mesh(new THREE.CircleGeometry(62, 48), concreteMat);
  plaza.rotation.x = -Math.PI / 2;
  plaza.position.y = 0.055;
  plaza.receiveShadow = true;
  group.add(plaza);

  const plazaRing = new THREE.Mesh(
    new THREE.RingGeometry(52, 58, 48),
    new THREE.MeshStandardMaterial({ color: 0x3b4146, roughness: 0.78, metalness: 0.14 }),
  );
  plazaRing.rotation.x = -Math.PI / 2;
  plazaRing.position.y = 0.062;
  plazaRing.receiveShadow = true;
  group.add(plazaRing);

  // Inner Citadel cover walls & stacked containers
  const citadelWalls: Array<[number, number, number, number, number]> = [
    [-26, -14, 1.8, 2.5, 14],
    [26, 14, 1.8, 2.5, 14],
    [-14, 26, 14, 2.5, 1.8],
    [14, -26, 14, 2.5, 1.8],
    [-38, -36, 12, 2.6, 1.8],
    [38, 36, 12, 2.6, 1.8],
    [38, -36, 1.8, 2.6, 12],
    [-38, 36, 1.8, 2.6, 12],
  ];
  citadelWalls.forEach(([x, z, sx, sy, sz], i) => {
    addBox(`val_cit_w_${i}`, x, z, sx, sy, sz, concreteMat, 'wall');
  });

  // 4 Corner Citadel Watchtowers
  const watchOffsets: Array<[number, number]> = [
    [-46, -46],
    [46, -46],
    [-46, 46],
    [46, 46],
  ];
  watchOffsets.forEach(([wx, wz], i) => {
    addBox(`val_cit_tw_${i}`, wx, wz, 7.5, 11, 7.5, darkSlateMat, 'tower');
    const deck = new THREE.Mesh(new THREE.BoxGeometry(10.5, 1.4, 10.5), steelMat);
    deck.position.set(wx, 11.7, wz);
    deck.castShadow = true;
    const roof = new THREE.Mesh(new THREE.BoxGeometry(9.4, 0.5, 9.4), yellowCraneMat);
    roof.position.set(wx, 15.2, wz);
    roof.castShadow = true;
    group.add(deck, roof);
  });

  // Hero Central Citadel Communications Radar Spire
  const radarDish = addRadarTower(group, addBox, 20, -20, darkSlateMat, steelMat, 0xe8edf2, 0xf59e0b);

  // 5. West Airfield (-260, -160): painted Runway, Helipad, Hangars & ATC Control Tower
  const runway = new THREE.Mesh(
    new THREE.PlaneGeometry(46, 280),
    new THREE.MeshStandardMaterial({
      map: textures.runwayAlbedo,
      roughness: 0.84,
      metalness: 0.06,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
  );
  runway.rotation.x = -Math.PI / 2;
  runway.position.set(-295, 0.055, -165);
  runway.receiveShadow = true;
  group.add(runway);

  const helipad = new THREE.Mesh(
    new THREE.PlaneGeometry(42, 42),
    new THREE.MeshStandardMaterial({
      map: textures.helipadAlbedo,
      roughness: 0.82,
      metalness: 0.06,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
  );
  helipad.rotation.x = -Math.PI / 2;
  helipad.position.set(-215, 0.06, -120);
  helipad.receiveShadow = true;
  group.add(helipad);

  // Two large aircraft hangars west of runway
  const addHangar = (id: string, hx: number, hz: number, roofColor: number) => {
    addBox(id, hx, hz, 34, 11, 24, concreteMat, 'shed');
    const arch = new THREE.Mesh(
      new THREE.CylinderGeometry(12.2, 12.2, 34.4, 16, 1, false, 0, Math.PI),
      new THREE.MeshStandardMaterial({ color: roofColor, roughness: 0.52, metalness: 0.48 }),
    );
    arch.rotation.z = Math.PI / 2;
    arch.position.set(hx, 11, hz);
    arch.castShadow = true;
    arch.receiveShadow = true;
    group.add(arch);
  };
  addHangar('val_hangar_1', -358, -110, 0x4b5563);
  addHangar('val_hangar_2', -358, -210, 0x5c6650);

  // Air Traffic Control Tower
  addBox('val_atc_base', -348, -32, 12, 18, 12, concreteMat, 'tower');
  const atcCab = new THREE.Mesh(
    new THREE.CylinderGeometry(9.5, 7.2, 6.2, 8),
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.25, metalness: 0.72 }),
  );
  atcCab.position.set(-348, 21.1, -32);
  atcCab.castShadow = true;
  const atcCap = new THREE.Mesh(new THREE.CylinderGeometry(10.6, 10.6, 1.2, 8), yellowCraneMat);
  atcCap.position.set(-348, 24.6, -32);
  group.add(atcCab, atcCap);

  // 6. East Fuel Refinery (290, -155): Giant Oil Storage Silos, Piping, Containment Walls
  const refineryPad = new THREE.Mesh(new THREE.PlaneGeometry(165, 195), concreteMat);
  refineryPad.rotation.x = -Math.PI / 2;
  refineryPad.position.set(325, 0.048, -155);
  refineryPad.receiveShadow = true;
  group.add(refineryPad);

  const siloPositions: Array<[number, number, number, number]> = [
    [300, -100, 15, 22],
    [352, -100, 15, 22],
    [300, -155, 17, 25],
    [356, -155, 15, 20],
    [300, -210, 14, 18],
    [352, -210, 18, 26],
  ];
  siloPositions.forEach(([sx, sz, rad, h], i) => {
    const tankMesh = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad, h, 24), siloMat);
    tankMesh.position.set(sx, h * 0.5, sz);
    tankMesh.castShadow = true;
    tankMesh.receiveShadow = true;
    group.add(tankMesh);

    const rim = new THREE.Mesh(new THREE.TorusGeometry(rad + 0.15, 0.45, 6, 24), yellowCraneMat);
    rim.rotation.x = Math.PI / 2;
    rim.position.set(sx, h - 1.2, sz);
    group.add(rim);

    // Square bounding collision aligned with tank cylinder
    obstacles.push({
      id: `val_silo_${i}`,
      cx: sx,
      cz: sz,
      hx: rad * 0.88,
      hz: rad * 0.88,
      height: h,
      kind: 'tower',
    });
  });

  // Overhead steel refinery pipeline connecting silos
  const pipe = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 130, 10), steelMat);
  pipe.rotation.x = Math.PI / 2;
  pipe.position.set(326, 8.5, -155);
  pipe.castShadow = true;
  group.add(pipe);

  // Refinery perimeter containment walls & rescue-orange cargo
  addBox('val_ref_cont_1', 265, -215, 16, 4.2, 5.2, containerMats[3], 'container');
  addBox('val_ref_cont_2', 265, -215, 16, 4.2, 5.2, containerMats[2], 'container', 4.2);
  addBox('val_ref_wall_1', 274, -84, 2.0, 2.8, 22, concreteMat, 'wall');
  addBox('val_ref_wall_2', 394, -155, 2.4, 3.2, 160, concreteMat, 'wall');

  // 7. North Wind Farm Ridge (z = -350): 6 Rotating Giant Wind Turbines!
  const turbineXs = [-350, -210, -70, 70, 210, 350];
  const turbineMat = new THREE.MeshStandardMaterial({ color: 0xeaf0f4, roughness: 0.38, metalness: 0.25 });
  const bladeGeo = new THREE.BoxGeometry(1.8, 19, 0.55);
  turbineXs.forEach((tx, idx) => {
    const tz = -385;
    addBox(`val_wt_pad_${idx}`, tx, tz, 9.5, 1.8, 9.5, concreteMat, 'wall');
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 2.1, 52, 12), turbineMat);
    mast.position.set(tx, 27.5, tz);
    mast.castShadow = true;
    group.add(mast);

    const nacelle = new THREE.Mesh(new THREE.BoxGeometry(3.6, 3.6, 8.2), turbineMat);
    nacelle.position.set(tx, 53.5, tz);
    group.add(nacelle);

    const rotor = new THREE.Group();
    rotor.position.set(tx, 53.5, tz + 4.5);
    const hub = new THREE.Mesh(new THREE.ConeGeometry(1.5, 3.2, 10), yellowCraneMat);
    hub.rotation.x = Math.PI / 2;
    rotor.add(hub);

    for (let b = 0; b < 3; b++) {
      const arm = new THREE.Group();
      arm.rotation.z = (b * Math.PI * 2) / 3;
      const blade = new THREE.Mesh(bladeGeo, turbineMat);
      blade.position.y = 9.8;
      arm.add(blade);
      rotor.add(arm);
    }
    rotor.rotation.z = idx * 1.1;
    group.add(rotor);
    rotatingProps.push(rotor);
  });

  // 8. South Harbor Container Yard (-190, 290 & 210, 280) + Yellow Overhead Gantry Cranes
  const yardPadW = new THREE.Mesh(new THREE.PlaneGeometry(210, 120), concreteMat);
  yardPadW.rotation.x = -Math.PI / 2;
  yardPadW.position.set(-195, 0.045, 355);
  yardPadW.receiveShadow = true;
  group.add(yardPadW);

  const yardPadE = new THREE.Mesh(new THREE.PlaneGeometry(210, 120), concreteMat);
  yardPadE.rotation.x = -Math.PI / 2;
  yardPadE.position.set(205, 0.045, 355);
  yardPadE.receiveShadow = true;
  group.add(yardPadE);

  const harborStacks: Array<[number, number, number, number, number, number, number?]> = [
    // West Harbor
    [-150, 330, 18, 4.4, 5.2, 0],
    [-150, 330, 18, 4.4, 5.2, 1, 4.4],
    [-188, 330, 18, 4.4, 5.2, 2],
    [-228, 330, 18, 4.4, 5.2, 3],
    [-228, 330, 18, 4.4, 5.2, 0, 4.4],
    [-150, 375, 18, 4.4, 5.2, 3],
    [-190, 375, 18, 4.4, 5.2, 1],
    [-232, 375, 18, 4.4, 5.2, 2],
    [-112, 352, 5.2, 4.4, 18, 0],
    // East Harbor
    [155, 330, 18, 4.4, 5.2, 2],
    [155, 330, 18, 4.4, 5.2, 3, 4.4],
    [195, 330, 18, 4.4, 5.2, 1],
    [235, 330, 18, 4.4, 5.2, 0],
    [155, 375, 18, 4.4, 5.2, 1],
    [195, 375, 18, 4.4, 5.2, 2],
    [195, 375, 18, 4.4, 5.2, 3, 4.4],
    [235, 375, 18, 4.4, 5.2, 0],
    [118, 352, 5.2, 4.4, 18, 1],
  ];
  harborStacks.forEach(([x, z, sx, sy, sz, matIdx, yBase], i) => {
    addBox(`val_harb_${i}`, x, z, sx, sy, sz, containerMats[matIdx], 'container', yBase || 0);
  });

  // Twin Yellow Overhead Gantry Cranes spanning Harbor container lanes
  for (const gx of [-192, 198]) {
    const gz = 352;
    const h = 24;
    for (const dx of [-42, 42]) {
      for (const dz of [-14, 14]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(2.2, h, 2.2), yellowCraneMat);
        leg.position.set(gx + dx, h * 0.5, gz + dz);
        leg.castShadow = true;
        group.add(leg);
      }
    }
    const girder1 = new THREE.Mesh(new THREE.BoxGeometry(92, 2.8, 3.0), yellowCraneMat);
    girder1.position.set(gx, h + 1, gz - 14);
    const girder2 = new THREE.Mesh(new THREE.BoxGeometry(92, 2.8, 3.0), yellowCraneMat);
    girder2.position.set(gx, h + 1, gz + 14);
    const trolley = new THREE.Mesh(new THREE.BoxGeometry(8, 2.6, 32), steelMat);
    trolley.position.set(gx + 8, h + 3.2, gz);
    group.add(girder1, girder2, trolley);
  }

  // Additional strategic roadside forward outposts across outer quadrants (±420)
  const outposts: Array<[number, number, number]> = [
    [-415, -360, 0],
    [415, -360, 2],
    [-415, 220, 1],
    [415, 220, 3],
    [-125, -245, 0],
    [125, -245, 2],
    [-125, 215, 3],
    [125, 215, 1],
  ];
  outposts.forEach(([ox, oz, mIdx], i) => {
    addBox(`val_out_a_${i}`, ox, oz, 16, 4.0, 4.8, containerMats[mIdx], 'container');
    addBox(`val_out_b_${i}`, ox + 12, oz + 12, 4.8, 4.0, 14, concreteMat, 'wall');
  });

  // 9. Instanced Cypress / Highland Pine Forest (160 lush trees safely clear of roads & landmarks)
  const isClearForProp = (x: number, z: number, minPad = 26): boolean => {
    if (Math.abs(x) > 575 || Math.abs(z) > 575) return false;
    // Keep cross expressways, connectors, beltway & harbor road clear
    if (Math.abs(x) < minPad + 14 || Math.abs(z) < minPad + 14) return false;
    if (Math.abs(Math.abs(x) - 460) < minPad + 8 || Math.abs(Math.abs(z) - 460) < minPad + 8) return false;
    if (Math.abs(Math.abs(x) - 260) < minPad + 6) return false;
    if (Math.abs(z - 285) < minPad + 6 || Math.abs(z + 350) < minPad + 6) return false;
    // River corridor
    if (Math.abs(z - riverZ) < riverW * 0.5 + minPad) return false;
    // Central Citadel plaza
    if (Math.hypot(x, z) < 82) return false;
    // West Airfield + Hangars
    if (x > -400 && x < -175 && z > -325 && z < 10) return false;
    // East Fuel Refinery
    if (x > 240 && x < 425 && z > -275 && z < -45) return false;
    // South Harbor Yards
    if (z > 280 && z < 430 && Math.abs(x) > 85 && Math.abs(x) < 330) return false;
    // Spawn points
    for (const sp of VALLEY_SPAWN_POINTS) {
      if (Math.hypot(x - sp.x, z - sp.z) < 34) return false;
    }
    return true;
  };

  const treeCoords: Array<[number, number, number]> = [];
  for (let attempt = 0; attempt < 1500 && treeCoords.length < 280; attempt++) {
    const tx = (rand() - 0.5) * 1140;
    const tz = (rand() - 0.5) * 1140;
    if (!isClearForProp(tx, tz, 18)) continue;
    const sc = 0.95 + rand() * 1.25;
    treeCoords.push([tx, tz, sc]);
  }
  const pineCoordsV: Array<[number, number, number]> = [];
  const oakCoordsV: Array<[number, number, number]> = [];
  treeCoords.forEach((entry, idx) => {
    if (idx % 2 === 0) pineCoordsV.push(entry);
    else oakCoordsV.push(entry);
  });

  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4f3d2b, roughness: 0.96, metalness: 0.0 });
  const oakTrunkMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0.0 });
  const foliageVMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0.0 });
  const pineTints = [
    new THREE.Color(0xf6fff2),
    new THREE.Color(0xdbe8d6),
    new THREE.Color(0xe6f0d8),
    new THREE.Color(0xd4e6df),
  ];
  const oakTints = [
    new THREE.Color(0xf8ffea),
    new THREE.Color(0xedf2ce),
    new THREE.Color(0xdcecd0),
    new THREE.Color(0xf5e8c2), // subtle warm sunlit autumn/olive tree variation
  ];

  // Layered highland pines / firs
  if (pineCoordsV.length > 0) {
    const { trunkGeo: pTrunkGeo, foliageGeo: pFolGeo } = createHighlandPineGeometries();
    const pTrunkInst = new THREE.InstancedMesh(pTrunkGeo, trunkMat, pineCoordsV.length);
    const pFolInst = new THREE.InstancedMesh(pFolGeo, foliageVMat, pineCoordsV.length);
    pineCoordsV.forEach(([tx, tz, sc], idx) => {
      dummy.position.set(tx, 0, tz);
      dummy.rotation.set(((idx % 3) - 1) * 0.025, rand() * Math.PI * 2, (((idx + 1) % 3) - 1) * 0.025);
      dummy.scale.set(sc * (0.94 + (idx % 3) * 0.06), sc, sc * (0.94 + ((idx + 1) % 3) * 0.06));
      dummy.updateMatrix();
      pTrunkInst.setMatrixAt(idx, dummy.matrix);
      pFolInst.setMatrixAt(idx, dummy.matrix);
      pFolInst.setColorAt(idx, pineTints[idx % pineTints.length]);
    });
    [pTrunkInst, pFolInst].forEach((inst) => {
      inst.instanceMatrix.needsUpdate = true;
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      inst.receiveShadow = true;
      inst.computeBoundingSphere();
      group.add(inst);
    });
  }

  // Multi-branch broadleaf oaks & maples
  if (oakCoordsV.length > 0) {
    const { trunkGeo: oTrunkGeo, foliageGeo: oFolGeo } = createBroadleafTreeGeometries();
    const oTrunkInst = new THREE.InstancedMesh(oTrunkGeo, oakTrunkMat, oakCoordsV.length);
    const oFolInst = new THREE.InstancedMesh(oFolGeo, foliageVMat, oakCoordsV.length);
    oakCoordsV.forEach(([tx, tz, sc], idx) => {
      dummy.position.set(tx, 0, tz);
      dummy.rotation.set(((idx % 3) - 1) * 0.03, rand() * Math.PI * 2, (((idx + 1) % 3) - 1) * 0.03);
      dummy.scale.set(sc * (0.96 + (idx % 3) * 0.08), sc * 0.92, sc * (0.96 + ((idx + 1) % 3) * 0.08));
      dummy.updateMatrix();
      oTrunkInst.setMatrixAt(idx, dummy.matrix);
      oFolInst.setMatrixAt(idx, dummy.matrix);
      oFolInst.setColorAt(idx, oakTints[idx % oakTints.length]);
    });
    [oTrunkInst, oFolInst].forEach((inst) => {
      inst.instanceMatrix.needsUpdate = true;
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      inst.receiveShadow = true;
      inst.computeBoundingSphere();
      group.add(inst);
    });
  }

  // 10. Sculpted Highland Boulders & Wild Grass Tufts (110 boulders + 220 grass tufts)
  const rockCoords: Array<[number, number, number]> = [];
  for (let attempt = 0; attempt < 650 && rockCoords.length < 110; attempt++) {
    const rx = (rand() - 0.5) * 1140;
    const rz = (rand() - 0.5) * 1140;
    if (!isClearForProp(rx, rz, 18)) continue;
    rockCoords.push([rx, rz, 1.3 + rand() * 2.4]);
  }
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x77766e, roughness: 0.92, metalness: 0.04 });
  const rockGeo = createSculptedBoulderGeometry(1.45, 7.2);
  const rockInst = new THREE.InstancedMesh(rockGeo, rockMat, rockCoords.length);
  rockCoords.forEach(([rx, rz, sc], idx) => {
    dummy.position.set(rx, sc * 0.48, rz);
    dummy.rotation.set(idx * 0.14, idx * 1.1, idx * 0.1);
    dummy.scale.set(sc * 1.35, sc * 0.78, sc);
    dummy.updateMatrix();
    rockInst.setMatrixAt(idx, dummy.matrix);
  });
  rockInst.instanceMatrix.needsUpdate = true;
  rockInst.receiveShadow = true;
  rockInst.computeBoundingSphere();
  group.add(rockInst);

  // Instanced crossed meadow grass blade tufts
  const tuftParts: THREE.BufferGeometry[] = [];
  for (let b = 0; b < 3; b++) {
    const blade = new THREE.PlaneGeometry(1.8, 1.35);
    blade.rotateY((b * Math.PI) / 3);
    blade.translate(0, 0.62, 0);
    tuftParts.push(blade);
  }
  const tuftGeo = mergeStaticGeometries(tuftParts);
  const tuftMat = new THREE.MeshStandardMaterial({
    color: 0x6c8744,
    roughness: 0.94,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });
  const tuftCoords: Array<[number, number, number]> = [];
  for (let attempt = 0; attempt < 900 && tuftCoords.length < 220; attempt++) {
    const gx = (rand() - 0.5) * 1100;
    const gz = (rand() - 0.5) * 1100;
    if (!isClearForProp(gx, gz, 12)) continue;
    tuftCoords.push([gx, gz, 0.8 + rand() * 1.1]);
  }
  const tuftInst = new THREE.InstancedMesh(tuftGeo, tuftMat, tuftCoords.length);
  const grassTints = [new THREE.Color(0x9cb36b), new THREE.Color(0x7c964c), new THREE.Color(0xb8c26b)];
  tuftCoords.forEach(([gx, gz, sc], idx) => {
    dummy.position.set(gx, 0, gz);
    dummy.rotation.set(0, idx * 1.7, 0);
    dummy.scale.set(sc * 1.25, sc, sc * 1.25);
    dummy.updateMatrix();
    tuftInst.setMatrixAt(idx, dummy.matrix);
    tuftInst.setColorAt(idx, grassTints[idx % grassTints.length]);
  });
  tuftInst.instanceMatrix.needsUpdate = true;
  if (tuftInst.instanceColor) tuftInst.instanceColor.needsUpdate = true;
  tuftInst.computeBoundingSphere();
  group.add(tuftInst);

  const bushCoords: Array<[number, number, number]> = [];
  for (let attempt = 0; attempt < 700 && bushCoords.length < 120; attempt++) {
    const bx = (rand() - 0.5) * 1120;
    const bz = (rand() - 0.5) * 1120;
    if (!isClearForProp(bx, bz, 15)) continue;
    bushCoords.push([bx, bz, 0.9 + rand() * 1.1]);
  }
  const bushMat = new THREE.MeshStandardMaterial({ color: 0x4d5b34, roughness: 0.96, metalness: 0.0 });
  const bushGeo = new THREE.DodecahedronGeometry(1.0, 0);
  const bushInst = new THREE.InstancedMesh(bushGeo, bushMat, bushCoords.length);
  bushCoords.forEach(([bx, bz, sc], idx) => {
    dummy.position.set(bx, sc * 0.42, bz);
    dummy.rotation.set(0, idx * 1.3, 0);
    dummy.scale.set(sc * 1.35, sc * 0.7, sc * 1.1);
    dummy.updateMatrix();
    bushInst.setMatrixAt(idx, dummy.matrix);
  });
  bushInst.instanceMatrix.needsUpdate = true;
  bushInst.computeBoundingSphere();
  group.add(bushInst);

  // 10b. Detailed C-130 Cargo Transport Aircraft & Windsock at West Airfield
  const planeMat = new THREE.MeshStandardMaterial({ color: 0x7b868f, roughness: 0.44, metalness: 0.52 });
  const cockpitMat = new THREE.MeshStandardMaterial({ color: 0x162436, roughness: 0.16, metalness: 0.85 });
  const planeGroup = new THREE.Group();
  planeGroup.position.set(-295, 0, -210);
  const fuselage = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.0, 28, 12), planeMat);
  fuselage.rotation.x = Math.PI / 2;
  fuselage.position.y = 4.2;
  fuselage.castShadow = true;
  const noseCone = new THREE.Mesh(new THREE.ConeGeometry(3.0, 5.2, 12), planeMat);
  noseCone.rotation.x = Math.PI / 2;
  noseCone.position.set(0, 4.2, 16.5);
  const cockpit = new THREE.Mesh(new THREE.BoxGeometry(3.6, 1.4, 2.6), cockpitMat);
  cockpit.position.set(0, 5.8, 13.8);
  const wing = new THREE.Mesh(new THREE.BoxGeometry(38, 0.75, 5.8), planeMat);
  wing.position.set(0, 5.9, -1.5);
  wing.castShadow = true;
  // 4 Wing-mounted turboprop engine nacelles
  [-13.5, -7.2, 7.2, 13.5].forEach((ex) => {
    const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.85, 5.4, 8).rotateX(Math.PI / 2), steelMat);
    pod.position.set(ex, 5.2, 0.8);
    const prop = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.28, 0.2), cockpitMat);
    prop.position.set(ex, 5.2, 3.6);
    planeGroup.add(pod, prop);
  });
  const tailWing = new THREE.Mesh(new THREE.BoxGeometry(13.5, 0.55, 3.4), planeMat);
  tailWing.position.set(0, 7.6, -12.5);
  const tailFin = new THREE.Mesh(new THREE.BoxGeometry(0.65, 7.8, 5.0), containerMats[3]);
  tailFin.position.set(0, 7.8, -12.2);
  planeGroup.add(fuselage, noseCone, cockpit, wing, tailWing, tailFin);
  group.add(planeGroup);
  obstacles.push({ id: 'val_plane', cx: -295, cz: -210, hx: 14, hz: 14, height: 8, kind: 'shed' });

  // Orange airfield windsock pole near helipad
  const wsPole = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 9, 6), steelMat);
  wsPole.position.set(-192, 4.5, -142);
  const wsCone = new THREE.Mesh(new THREE.ConeGeometry(0.7, 3.2, 8), containerMats[3]);
  wsCone.rotation.z = -Math.PI / 2;
  wsCone.position.set(-190.2, 8.6, -142);
  group.add(wsPole, wsCone);

  // 10c. East Refinery Flare Stack (glowing orange beacon) & Concrete Cooling Tower
  const flareStack = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 1.5, 42, 10), steelMat);
  flareStack.position.set(380, 21, -225);
  flareStack.castShadow = true;
  const flame = new THREE.Mesh(
    new THREE.ConeGeometry(2.1, 6.2, 8),
    new THREE.MeshBasicMaterial({ color: 0xff8c1a }),
  );
  flame.position.set(380, 44.5, -225);
  group.add(flareStack, flame);

  const coolingTower = new THREE.Mesh(new THREE.CylinderGeometry(11, 16, 32, 16), concreteMat);
  coolingTower.position.set(378, 16, -78);
  coolingTower.castShadow = true;
  coolingTower.receiveShadow = true;
  group.add(coolingTower);
  obstacles.push({ id: 'val_cool_tower', cx: 378, cz: -78, hx: 14.5, hz: 14.5, height: 32, kind: 'tower' });

  // 10d. Solar Farm Array in Open Southeast Meadow (24 tilted photovoltaic panels)
  const solarMat = new THREE.MeshStandardMaterial({ color: 0x1d406b, roughness: 0.24, metalness: 0.68 });
  const solarPanelGeo = new THREE.BoxGeometry(11.5, 0.28, 6.2);
  const solarCoords: Array<[number, number]> = [];
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 6; col++) {
      solarCoords.push([125 + col * 16, -305 + row * 12]);
    }
  }
  const solarInst = new THREE.InstancedMesh(solarPanelGeo, solarMat, solarCoords.length);
  solarCoords.forEach(([sx, sz], idx) => {
    dummy.position.set(sx, 2.2, sz);
    dummy.rotation.set(0.36, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    solarInst.setMatrixAt(idx, dummy.matrix);
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 2.2, 6), steelMat);
    leg.position.set(sx, 1.1, sz);
    group.add(leg);
  });
  solarInst.instanceMatrix.needsUpdate = true;
  solarInst.computeBoundingSphere();
  group.add(solarInst);

  // 10e. High-Voltage Transmission Pylons + Sagging Overhead Power Lines across valley flanks
  const pylonCoords: Array<[number, number]> = [
    [-390, -295], [-210, -295], [-30, -295], [180, -425], [380, -425],
    [-390, 215], [-190, 215], [190, 215], [390, 215],
  ];
  const pylonBaseGeo = new THREE.BoxGeometry(4.5, 22, 4.5);
  const pylonArmGeo = new THREE.BoxGeometry(16, 1.2, 1.6);
  const pylonInst = new THREE.InstancedMesh(pylonBaseGeo, steelMat, pylonCoords.length);
  const pylonArmInst = new THREE.InstancedMesh(pylonArmGeo, steelMat, pylonCoords.length);
  pylonCoords.forEach(([px, pz], idx) => {
    dummy.position.set(px, 11, pz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(0.65, 1, 0.65);
    dummy.updateMatrix();
    pylonInst.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(px, 19.5, pz);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    pylonArmInst.setMatrixAt(idx, dummy.matrix);
  });
  pylonInst.instanceMatrix.needsUpdate = true;
  pylonArmInst.instanceMatrix.needsUpdate = true;
  pylonInst.computeBoundingSphere();
  pylonArmInst.computeBoundingSphere();
  group.add(pylonInst, pylonArmInst);

  const valleyCableMat = new THREE.MeshBasicMaterial({ color: 0x1f2428 });
  [
    [[-390, -295], [-210, -295]],
    [[-210, -295], [-30, -295]],
    [[180, -425], [380, -425]],
    [[-390, 215], [-190, 215]],
    [[-190, 215], [190, 215]],
    [[190, 215], [390, 215]],
  ].forEach(([[x1, z1], [x2, z2]]) => {
    for (const off of [-6.5, 6.5]) {
      addCable(group, new THREE.Vector3(x1, 19.4, z1 + off), new THREE.Vector3(x2, 19.4, z2 + off), 5.2, valleyCableMat, 0.14);
    }
  });

  // 10f. Wrecked Armored Tank Hulks & Anti-Tank Dragon's Teeth Cover Props
  const wreckMat = new THREE.MeshStandardMaterial({ color: 0x3b3530, roughness: 0.9, metalness: 0.4 });
  const wreckSpecs: Array<[number, number, number]> = [
    [-76, -34, 0.6],
    [82, 48, -1.2],
    [-168, 42, 0.3],
    [164, -46, 2.2],
    [-124, 178, 0.9],
    [138, 176, -0.7],
    [-335, 62, 1.4],
    [332, 68, -0.4],
  ];
  wreckSpecs.forEach(([wx, wz, yaw], i) => {
    const wg = new THREE.Group();
    wg.position.set(wx, 0, wz);
    wg.rotation.y = yaw;
    const h = new THREE.Mesh(new THREE.BoxGeometry(3.5, 1.5, 5.6), wreckMat);
    h.position.y = 0.75;
    h.castShadow = true;
    h.receiveShadow = true;
    const t = new THREE.Mesh(new THREE.BoxGeometry(2.5, 1.0, 2.8), wreckMat);
    t.position.set(0.2, 1.85, -0.2);
    t.rotation.y = 0.55;
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 3.2, 8).rotateX(Math.PI / 2), wreckMat);
    b.position.set(0.7, 1.85, 2.1);
    b.rotation.set(0.18, 0.55, 0);
    wg.add(h, t, b);
    group.add(wg);
    obstacles.push({ id: `val_wreck_${i}`, cx: wx, cz: wz, hx: 2.5, hz: 2.5, height: 2.2, kind: 'wall' });
  });

  // Anti-tank dragon's teeth pyramids flanking the 3 bridge approaches
  const teethGeo = new THREE.ConeGeometry(1.35, 2.3, 4);
  const teethCoords: Array<[number, number]> = [];
  for (const bx of [-260, 0, 260]) {
    for (const side of [-1, 1]) {
      for (const dx of [-32, -26, 26, 32]) {
        teethCoords.push([bx + dx, riverZ + side * 26]);
      }
    }
  }
  const teethInst = new THREE.InstancedMesh(teethGeo, concreteMat, teethCoords.length);
  teethCoords.forEach(([tx, tz], idx) => {
    dummy.position.set(tx, 1.15, tz);
    dummy.rotation.set(0, Math.PI * 0.25, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    teethInst.setMatrixAt(idx, dummy.matrix);
  });
  teethInst.instanceMatrix.needsUpdate = true;
  teethInst.receiveShadow = true;
  teethInst.computeBoundingSphere();
  group.add(teethInst);

  // 10g. Military Field Tents (near Airfield & Outposts) & Harbor Guard Booths
  const tentMat = new THREE.MeshStandardMaterial({ color: 0x5d6748, roughness: 0.9, metalness: 0.05 });
  const tentCoords: Array<[number, number, number]> = [
    [-198, -205, 0], [-198, -182, 0], [-222, -205, Math.PI / 2],
    [-415, -332, 0], [415, -332, 0], [-415, 248, 0], [415, 248, 0],
  ];
  tentCoords.forEach(([tx, tz, ry], i) => {
    const tg = new THREE.Group();
    tg.position.set(tx, 0, tz);
    tg.rotation.y = ry;
    const roof = new THREE.Mesh(new THREE.CylinderGeometry(3.8, 3.8, 12, 3), tentMat);
    roof.rotation.z = Math.PI / 2;
    roof.rotation.x = Math.PI / 2;
    roof.position.y = 2.0;
    roof.castShadow = true;
    roof.receiveShadow = true;
    tg.add(roof);
    group.add(tg);
    obstacles.push({ id: `val_tent_${i}`, cx: tx, cz: tz, hx: 5.5, hz: 3.4, height: 3.5, kind: 'shed' });
  });

  // Harbor flatbed cargo trailers & guard booths
  const trailerCoords: Array<[number, number]> = [[-132, 304], [132, 304], [-268, 304], [268, 304]];
  trailerCoords.forEach(([tx, tz], i) => {
    addBox(`val_trailer_${i}`, tx, tz, 13, 2.2, 4.2, containerMats[i % containerMats.length], 'container');
    addBox(`val_booth_${i}`, tx + 11, tz - 1.5, 3.4, 3.2, 3.4, concreteMat, 'shed');
  });

  // 11. Instanced Highway Light Poles & Guardrail Chevrons along Central Expressways
  const poleCoords: Array<[number, number]> = [];
  for (let d = -420; d <= 420; d += 70) {
    if (Math.abs(d) < 75 || Math.abs(d - riverZ) < 35) continue;
    poleCoords.push([16, d], [-16, d], [d, 16], [d, -16]);
  }
  const poleGeo = new THREE.CylinderGeometry(0.22, 0.32, 11.5, 6);
  const armGeo = new THREE.BoxGeometry(3.6, 0.25, 0.25);
  const poleInst = new THREE.InstancedMesh(poleGeo, steelMat, poleCoords.length);
  const armInst = new THREE.InstancedMesh(armGeo, steelMat, poleCoords.length);
  poleCoords.forEach(([px, pz], idx) => {
    dummy.position.set(px, 5.75, pz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    poleInst.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(px, 11.4, pz);
    dummy.rotation.set(0, Math.abs(px) > Math.abs(pz) ? Math.PI / 2 : 0, 0);
    dummy.updateMatrix();
    armInst.setMatrixAt(idx, dummy.matrix);
  });
  [poleInst, armInst].forEach((inst) => {
    inst.instanceMatrix.needsUpdate = true;
    inst.computeBoundingSphere();
    group.add(inst);
  });

  // Beltway hazard chevron marker bollards
  const chevronCoords: Array<[number, number]> = [];
  for (let d = -400; d <= 400; d += 80) {
    chevronCoords.push([-472, d], [472, d], [d, -472], [d, 472]);
  }
  const chevGeo = new THREE.BoxGeometry(0.7, 1.8, 0.7);
  const chevInst = new THREE.InstancedMesh(chevGeo, yellowCraneMat, chevronCoords.length);
  chevronCoords.forEach(([cx, cz], idx) => {
    dummy.position.set(cx, 0.9, cz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    chevInst.setMatrixAt(idx, dummy.matrix);
  });
  chevInst.instanceMatrix.needsUpdate = true;
  chevInst.computeBoundingSphere();
  group.add(chevInst);

  // 12. Instanced Hazard Fuel Drums clustered at Airfield, Refinery, Outposts & Harbor (44 drums)
  const drumCoords: Array<[number, number]> = [
    [-245, -145], [-243, -146], [-244, -143], [-328, -95], [-326, -96],
    [282, -125], [284, -124], [283, -127], [282, -185], [284, -184],
    [325, -125], [327, -126], [326, -188], [328, -187],
    [-162, 322], [-160, 323], [-210, 322], [-208, 323],
    [168, 322], [170, 323], [218, 322], [220, 323],
    [-34, -34], [-32, -35], [34, 34], [32, 35], [34, -34], [-34, 34],
    [-405, -350], [-403, -351], [405, -350], [403, -351],
    [-405, 210], [-403, 211], [405, 210], [403, 211],
    [-115, -235], [-113, -236], [115, -235], [113, -236],
    [-115, 205], [-113, 206], [115, 205], [113, 206],
  ];
  const drumMat = new THREE.MeshStandardMaterial({ color: 0xc2410c, roughness: 0.5, metalness: 0.44 });
  const drumGeo = new THREE.CylinderGeometry(0.55, 0.55, 1.5, 10);
  const drumInst = new THREE.InstancedMesh(drumGeo, drumMat, drumCoords.length);
  drumCoords.forEach(([dx, dz], idx) => {
    dummy.position.set(dx, 0.75, dz);
    dummy.rotation.set(0, idx * 0.7, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    drumInst.setMatrixAt(idx, dummy.matrix);
  });
  drumInst.instanceMatrix.needsUpdate = true;
  drumInst.computeBoundingSphere();
  group.add(drumInst);

  // 13. Perimeter Reinforced Boundary Retaining Walls (±601.5)
  const edge = VALLEY_HALF_EXTENT + 1.5;
  addBox('val_bound_n', 0, -edge, VALLEY_HALF_EXTENT * 2 + 8, 6.5, 3, darkSlateMat, 'wall');
  addBox('val_bound_s', 0, edge, VALLEY_HALF_EXTENT * 2 + 8, 6.5, 3, darkSlateMat, 'wall');
  addBox('val_bound_w', -edge, 0, 3, 6.5, VALLEY_HALF_EXTENT * 2 + 8, darkSlateMat, 'wall');
  addBox('val_bound_e', edge, 0, 3, 6.5, VALLEY_HALF_EXTENT * 2 + 8, darkSlateMat, 'wall');

  // 14. Expansive Outer Valley: Extended Expressways, Foothill Forest Belt, Ridge Wind Turbines & Two-Tier Alpine Horizon
  // Extend main N-S and E-W expressways past the perimeter retaining walls toward the mountain passes
  addRoad(24, 420, 0, -810, 0, 0.032);
  addRoad(24, 420, 0, 810, 0, 0.032);
  addRoad(24, 420, -810, 0, Math.PI / 2, 0.032);
  addRoad(24, 420, 810, 0, Math.PI / 2, 0.032);

  // Outer highland conifer & broadleaf forest belt surrounding the valley rim (140 pines + 80 oaks)
  const { trunkGeo: outPineTrunkGeo, foliageGeo: outPineFolGeo } = createHighlandPineGeometries();
  const outPineCoords: Array<[number, number, number]> = [];
  for (let i = 0; i < 160; i++) {
    const ang = (i / 160) * Math.PI * 2 + (i % 5) * 0.015;
    const dist = 638 + (i % 5) * 32;
    const ox = Math.cos(ang) * dist;
    const oz = Math.sin(ang) * dist;
    if (Math.abs(ox) < 28 || Math.abs(oz) < 28 || Math.abs(oz - riverZ) < 34) continue;
    outPineCoords.push([ox, oz, 1.8 + (i % 4) * 0.45]);
  }
  const outPineTrunkInst = new THREE.InstancedMesh(outPineTrunkGeo, oakTrunkMat, outPineCoords.length);
  const outPineFolInst = new THREE.InstancedMesh(outPineFolGeo, foliageVMat, outPineCoords.length);
  outPineCoords.forEach(([tx, tz, sc], idx) => {
    dummy.position.set(tx, 0, tz);
    dummy.rotation.set(0, idx * 1.37, 0);
    dummy.scale.set(sc, sc * (0.95 + (idx % 3) * 0.08), sc);
    dummy.updateMatrix();
    outPineTrunkInst.setMatrixAt(idx, dummy.matrix);
    outPineFolInst.setMatrixAt(idx, dummy.matrix);
    outPineFolInst.setColorAt(idx, pineTints[idx % pineTints.length]);
  });
  [outPineTrunkInst, outPineFolInst].forEach((inst) => {
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.computeBoundingSphere();
    group.add(inst);
  });

  const { trunkGeo: outOakTrunkGeo, foliageGeo: outOakFolGeo } = createBroadleafTreeGeometries();
  const outOakCoords: Array<[number, number, number]> = [];
  for (let i = 0; i < 90; i++) {
    const ang = (i / 90) * Math.PI * 2 + 0.08;
    const dist = 655 + (i % 4) * 36;
    const ox = Math.cos(ang) * dist;
    const oz = Math.sin(ang) * dist;
    if (Math.abs(ox) < 30 || Math.abs(oz) < 30 || Math.abs(oz - riverZ) < 36) continue;
    outOakCoords.push([ox, oz, 1.65 + (i % 3) * 0.35]);
  }
  const outOakTrunkInst = new THREE.InstancedMesh(outOakTrunkGeo, oakTrunkMat, outOakCoords.length);
  const outOakFolInst = new THREE.InstancedMesh(outOakFolGeo, foliageVMat, outOakCoords.length);
  outOakCoords.forEach(([tx, tz, sc], idx) => {
    dummy.position.set(tx, 0, tz);
    dummy.rotation.set(0, idx * 1.9, 0);
    dummy.scale.set(sc * 1.05, sc * 0.94, sc * 1.05);
    dummy.updateMatrix();
    outOakTrunkInst.setMatrixAt(idx, dummy.matrix);
    outOakFolInst.setMatrixAt(idx, dummy.matrix);
    outOakFolInst.setColorAt(idx, oakTints[idx % oakTints.length]);
  });
  [outOakTrunkInst, outOakFolInst].forEach((inst) => {
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.computeBoundingSphere();
    group.add(inst);
  });

  // 6 giant scenic ridge wind turbines spinning on the outer northern & southern hills
  const turbineWhiteMat = new THREE.MeshStandardMaterial({ color: 0xecf2f7, roughness: 0.42, metalness: 0.25 });
  const outerTurbineCoords: Array<[number, number]> = [
    [-460, -690], [-220, -720], [240, -710], [490, -680],
    [-380, 695], [380, 695],
  ];
  outerTurbineCoords.forEach(([tx, tz]) => {
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 3.2, 86, 8), turbineWhiteMat);
    mast.position.set(tx, 43, tz);
    const nacelle = new THREE.Mesh(new THREE.BoxGeometry(5.2, 5.4, 12), turbineWhiteMat);
    nacelle.position.set(tx, 87, tz);
    const rotor = new THREE.Group();
    rotor.position.set(tx, 87, tz + 6.8);
    for (let b = 0; b < 3; b++) {
      const arm = new THREE.Group();
      arm.rotation.z = (b * Math.PI * 2) / 3;
      const blade = new THREE.Mesh(new THREE.BoxGeometry(1.9, 32, 0.7), turbineWhiteMat);
      blade.position.y = 16;
      arm.add(blade);
      rotor.add(arm);
    }
    group.add(mast, nacelle, rotor);
    rotatingProps.push(rotor);
  });

  // Two-tier rolling emerald foothills & distant misty ridge terrain
  group.add(createTerrainBackdropRing(635, 920, 64, 58, 0x4f633e, 0x76885b, 4.2));
  group.add(createTerrainBackdropRing(885, 1240, 72, 118, 0x5d724c, 0x6f7f6a, 6.9));

  const valleyPeakMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.92,
    metalness: 0.04,
  });
  for (let i = 0; i < 16; i++) {
    const ang = (i / 16) * Math.PI * 2 + 0.14;
    const dist = 760 + (i % 3) * 62;
    const r = 142 + (i % 4) * 28;
    const h = 175 + ((i * 37) % 105);
    const px = Math.cos(ang) * dist;
    const pz = Math.sin(ang) * dist;

    const pGeo = createSculptedMountainGeometry(r, h, i * 2.1 + 0.3, 0x465242, 0x676f68, 0xf2f6fa, 0.62);
    const peak = new THREE.Mesh(pGeo, valleyPeakMat);
    peak.position.set(px, h * 0.5 - 6, pz);
    peak.rotation.y = i * 0.85;
    group.add(peak);
  }

  // Second far towering snow-capped alpine range (18 monumental background peaks)
  for (let i = 0; i < 18; i++) {
    const ang = (i / 18) * Math.PI * 2 + 0.09;
    const dist = 1010 + (i % 3) * 65;
    const r = 200 + (i % 4) * 38;
    const h = 290 + ((i * 53) % 130);
    const pGeo = createSculptedMountainGeometry(r, h, i * 2.7 + 1.9, 0x3f4c50, 0x647078, 0xeef5fc, 0.52);
    const peak = new THREE.Mesh(pGeo, valleyPeakMat);
    peak.position.set(Math.cos(ang) * dist, h * 0.5 - 12, Math.sin(ang) * dist);
    peak.rotation.y = i * 1.1;
    group.add(peak);
  }

  // Central Citadel tactical compass decal
  const valDecal = new THREE.Mesh(
    new THREE.PlaneGeometry(54, 54),
    new THREE.MeshBasicMaterial({
      map: textures.plazaDecalAlbedo,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
  );
  valDecal.rotation.x = -Math.PI / 2;
  valDecal.position.y = 0.07;
  group.add(valDecal);

  // 15. Wide Horizon Sky Dome (radius 1900, safely inside camera far=2200) + Sunlit Highland Pollen/Dust Motes
  const { skyDome, skyUniforms } = createSkyDome([0.55, 0.48, -0.68], 0.52, 1900, 0);
  group.add(skyDome);

  const ambientPoints = createAmbientParticles(textures.dustPuff, 300, 0xf3e8d0, 1.15, 0.3, 22);
  group.add(ambientPoints);

  return {
    mapId: 'valley',
    halfExtent: VALLEY_HALF_EXTENT,
    spawnPoints: VALLEY_SPAWN_POINTS,
    crateSpots: VALLEY_CRATE_SPOTS,
    group,
    obstacles,
    skyUniforms,
    radarDish,
    rotatingProps,
    ambientPoints,
    ambientSpeedY: -0.45,
    ambientDriftX: 2.8,
    onAnimate: (elapsed, dt) => {
      valleyWaterMap.offset.x += dt * 0.09;
      valleyWaterMap.offset.y += Math.sin(elapsed * 0.6) * dt * 0.01;
      const flicker = 0.92 + Math.sin(elapsed * 18) * 0.12 + Math.cos(elapsed * 31) * 0.08;
      flame.scale.set(flicker, 0.95 + Math.sin(elapsed * 22) * 0.18, flicker);
    },
    dispose: () => {
      valleyWaterMap.dispose();
      disposeGroup(group);
    },
  };
}

export function createBattlefieldMap(mapId: MapId, textures: DesertTextures): BattleMap {
  if (mapId === 'alpine') return createAlpineFrostbaseMap(textures);
  if (mapId === 'valley') return createRedlineValleyMap(textures);
  return createDesertOutpostMap(textures);
}
