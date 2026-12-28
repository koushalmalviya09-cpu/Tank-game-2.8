import * as THREE from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { countObjectTriangles, findNodeByTrimmedName } from '../assets/playerTankLoader';
import { getVehicleEntry, type VehicleNodeSpec } from '../assets/vehicleCatalogue';

export interface AvcAttachResult {
  attached: boolean;
  triangles: number;
  cannonPivot: { x: number; y: number; z: number } | null;
  missingNodes: string[];
}

export interface TankRig {
  root: THREE.Group;
  hull: THREE.Group;
  hullBody: THREE.Group;
  turret: THREE.Group;
  turretBody: THREE.Group;
  gunPivot: THREE.Group;
  barrelGroup: THREE.Group;
  antenna: THREE.Mesh;
  muzzleFlash: THREE.Mesh;
  muzzleRing: THREE.Mesh;
  muzzleAnchor: THREE.Object3D;
  missileAnchor: THREE.Object3D;
  roadWheels: THREE.Mesh[];
  labelSprite: THREE.Sprite;
  updateTracks: (deltaDist: number) => void;
  spinWheels: (angleDelta: number) => void;
  setBoostVisual: (intensity: number, elapsed: number) => void;
  setMuzzleBlast: (progress: number) => void;
  updateEnemyHud: (
    name: string,
    hp: number,
    maxHp: number,
    isBot: boolean,
    show: boolean,
    hullColor?: string,
    relation?: 'enemy' | 'ally',
    allyHex?: string,
  ) => void;
  setSelfHighlight: (isSelf: boolean) => void;
  setAllyHighlight: (isAlly: boolean, teamColor?: number) => void;
  setShieldActive: (active: boolean) => void;
  setPalette: (hullHex: string, camoHex: string, turretHex: string) => void;
  attachAvcModel: (gltf: GLTF, castShadow: boolean) => AvcAttachResult;
  attachVehicleModel: (gltf: GLTF, spec: VehicleNodeSpec, castShadow: boolean) => AvcAttachResult;
  detachAvcModel: () => void;
  updateIdle: (elapsed: number) => void;
  setShadowEnabled: (castShadow: boolean) => void;
  dispose: () => void;
}

export interface TankTexturePack {
  armorBump?: THREE.CanvasTexture;
  armorWearAlbedo?: THREE.CanvasTexture;
  trackAlbedo?: THREE.CanvasTexture;
  trackBump?: THREE.CanvasTexture;
}

function drawEnemyTag(
  canvas: HTMLCanvasElement,
  name: string,
  hp: number,
  maxHp: number,
  isBot: boolean,
  hullColor: string,
  relation: 'enemy' | 'ally',
  allyHex = '#38bdf8',
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  const isAlly = relation === 'ally';
  const isRedAlly = isAlly && allyHex.toLowerCase() === '#fb7185';
  const baseName = isBot ? `${name} · AI` : name;
  const label = isAlly ? `ALLY · ${baseName}` : baseName;
  ctx.font = '700 26px "Barlow Condensed", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // Text outline for bright sky/snow legibility
  ctx.lineWidth = 6;
  ctx.strokeStyle = 'rgba(10, 12, 16, 0.94)';
  ctx.strokeText(label, w * 0.5, 26);
  ctx.fillStyle = isAlly ? (isRedAlly ? '#fda4af' : '#7dd3fc') : isBot ? '#e5dfd3' : '#fff5e6';
  ctx.fillText(label, w * 0.5, 26);

  // Crisp HP bar with paint color / team swatch pip on the left
  const barW = 196;
  const barH = 14;
  const bx = (w - barW) * 0.5 + 8;
  const by = 48;
  ctx.fillStyle = 'rgba(16, 16, 16, 0.92)';
  ctx.fillRect(bx - 22, by - 2, barW + 24, barH + 4);
  ctx.fillStyle = isAlly ? allyHex : hullColor || '#dc2626';
  ctx.fillRect(bx - 20, by, 14, barH);
  const ratio = Math.max(0, Math.min(1, hp / Math.max(1, maxHp)));
  ctx.fillStyle = isAlly
    ? isRedAlly
      ? ratio > 0.35
        ? '#fb7185'
        : '#e11d48'
      : ratio > 0.35
        ? '#38bdf8'
        : '#0284c7'
    : ratio > 0.55
      ? '#ef4444'
      : ratio > 0.25
        ? '#f59e0b'
        : '#b91c1c';
  ctx.fillRect(bx, by, barW * ratio, barH);
}

export function createTankRig(
  hullHex: string,
  camoHex: string,
  turretHex: string,
  shadowTex: THREE.CanvasTexture,
  castShadow = true,
  armorBump?: THREE.CanvasTexture,
  extraTex?: TankTexturePack,
): TankRig {
  const root = new THREE.Group();
  const hull = new THREE.Group();
  const hullBody = new THREE.Group(); // Pitches/rolls on suspension during acceleration, braking, boost & firing!
  hull.add(hullBody);
  root.add(hull);

  const wearMap = extraTex?.armorWearAlbedo;
  const bumpTex = extraTex?.armorBump ?? armorBump;

  // World of Tanks Blitz–inspired satin-steel military armor PBR materials
  const hullMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(hullHex),
    map: wearMap,
    bumpMap: bumpTex,
    bumpScale: 0.042,
    roughness: 0.46,
    metalness: 0.46,
  });
  const camoMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(camoHex),
    map: wearMap,
    bumpMap: bumpTex,
    bumpScale: 0.036,
    roughness: 0.52,
    metalness: 0.38,
  });
  const turretMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(turretHex),
    map: wearMap,
    bumpMap: bumpTex,
    bumpScale: 0.044,
    roughness: 0.42,
    metalness: 0.5,
  });

  // Per-tank scrolling caterpillar track texture clone so each tank's treads churn independently
  const trackMap = extraTex?.trackAlbedo ? extraTex.trackAlbedo.clone() : undefined;
  if (trackMap) {
    trackMap.needsUpdate = true;
    trackMap.wrapS = THREE.RepeatWrapping;
    trackMap.wrapT = THREE.RepeatWrapping;
    trackMap.repeat.set(1, 3.2);
  }
  const trackBumpClone = extraTex?.trackBump ? extraTex.trackBump.clone() : undefined;
  if (trackBumpClone) {
    trackBumpClone.needsUpdate = true;
    trackBumpClone.wrapS = THREE.RepeatWrapping;
    trackBumpClone.wrapT = THREE.RepeatWrapping;
    trackBumpClone.repeat.set(1, 3.2);
  }

  const trackMat = new THREE.MeshStandardMaterial({
    color: trackMap ? 0xffffff : 0x222220,
    map: trackMap,
    bumpMap: trackBumpClone,
    bumpScale: 0.055,
    roughness: 0.78,
    metalness: 0.42,
  });
  const darkTrimMat = new THREE.MeshStandardMaterial({
    color: 0x202226,
    roughness: 0.74,
    metalness: 0.52,
  });
  const steelMat = new THREE.MeshStandardMaterial({
    color: 0x676d74,
    roughness: 0.34,
    metalness: 0.86,
  });
  const gunBarrelMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(turretHex),
    map: wearMap,
    bumpMap: bumpTex,
    bumpScale: 0.024,
    roughness: 0.36,
    metalness: 0.62,
  });
  const tailMat = new THREE.MeshBasicMaterial({ color: 0xff4c29 });
  const headMat = new THREE.MeshBasicMaterial({ color: 0xfff4d6 });
  const flameOuterMat = new THREE.MeshBasicMaterial({
    color: 0xff7b1a,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const flameCoreMat = new THREE.MeshBasicMaterial({
    color: 0x7dd3fc,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  // 1. Sloped main battle tank hull pointing +Z
  const hullShape = new THREE.Shape();
  hullShape.moveTo(-1.36, -2.56);
  hullShape.lineTo(1.36, -2.56);
  hullShape.lineTo(1.52, 1.88);
  hullShape.lineTo(1.02, 2.78);
  hullShape.lineTo(-1.02, 2.78);
  hullShape.lineTo(-1.52, 1.88);
  hullShape.closePath();

  const hullGeo = new THREE.ExtrudeGeometry(hullShape, {
    depth: 0.82,
    bevelEnabled: true,
    bevelThickness: 0.14,
    bevelSize: 0.12,
    bevelSegments: 2,
  });
  hullGeo.rotateX(Math.PI / 2);
  hullGeo.translate(0, 1.18, 0);
  const hullMesh = new THREE.Mesh(hullGeo, hullMat);
  hullMesh.castShadow = castShadow;
  hullMesh.receiveShadow = true;
  hullBody.add(hullMesh);

  // Sloped front glacis applique plate + spare track links + dual armored tow hooks
  const glacisPlate = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.14, 0.72), camoMat);
  glacisPlate.position.set(0, 1.16, 2.15);
  glacisPlate.rotation.x = 0.24;
  glacisPlate.castShadow = castShadow;
  hullBody.add(glacisPlate);

  const spareLinkGeo = new THREE.BoxGeometry(0.36, 0.1, 0.26);
  [-0.48, 0, 0.48].forEach((lx) => {
    const link = new THREE.Mesh(spareLinkGeo, darkTrimMat);
    link.position.set(lx, 1.24, 2.14);
    link.rotation.x = 0.24;
    hullBody.add(link);
  });

  const hookGeo = new THREE.BoxGeometry(0.18, 0.2, 0.28);
  [-0.74, 0.74].forEach((hx) => {
    const hook = new THREE.Mesh(hookGeo, steelMat);
    hook.position.set(hx, 0.9, 2.82);
    hullBody.add(hook);
  });

  // Rear engine deck & armored exhaust grill louver (rich silhouette from behind in chase cam!)
  const deckGeo = new THREE.BoxGeometry(2.38, 0.24, 1.5);
  const deck = new THREE.Mesh(deckGeo, camoMat);
  deck.position.set(0, 1.38, -1.65);
  deck.castShadow = castShadow;
  hullBody.add(deck);

  const louverGeo = new THREE.BoxGeometry(1.78, 0.12, 0.76);
  const louver = new THREE.Mesh(louverGeo, darkTrimMat);
  louver.position.set(0, 1.48, -1.78);
  hullBody.add(louver);

  // Twin rear armored exhaust pipes + glowing Tank Rush turbo flame cones!
  const exhaustGeo = new THREE.CylinderGeometry(0.12, 0.14, 0.68, 10);
  exhaustGeo.rotateX(Math.PI / 2);
  const flameOuterGeo = new THREE.ConeGeometry(0.24, 1.65, 8);
  flameOuterGeo.rotateX(-Math.PI / 2);
  flameOuterGeo.translate(0, 0, -0.82);
  const flameCoreGeo = new THREE.ConeGeometry(0.12, 0.98, 8);
  flameCoreGeo.rotateX(-Math.PI / 2);
  flameCoreGeo.translate(0, 0, -0.49);

  const boostFlames: THREE.Mesh[] = [];
  [-0.92, 0.92].forEach((ex) => {
    const pipe = new THREE.Mesh(exhaustGeo, steelMat);
    pipe.position.set(ex, 1.24, -2.56);
    hullBody.add(pipe);

    const outer = new THREE.Mesh(flameOuterGeo, flameOuterMat);
    outer.position.set(ex, 1.24, -2.86);
    outer.visible = false;
    hullBody.add(outer);
    boostFlames.push(outer);

    const core = new THREE.Mesh(flameCoreGeo, flameCoreMat);
    core.position.set(ex, 1.24, -2.84);
    core.visible = false;
    hullBody.add(core);
    boostFlames.push(core);
  });

  // Spare diesel fuel drums + steel mounting straps
  const spareDrumGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.78, 10);
  spareDrumGeo.rotateZ(Math.PI / 2);
  [-0.64, 0.64].forEach((dx) => {
    const drum = new THREE.Mesh(spareDrumGeo, camoMat);
    drum.position.set(dx, 1.4, -2.74);
    drum.castShadow = castShadow;
    hullBody.add(drum);
  });

  // Rear brake lights + front headlamps with steel guards
  const tailL = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.14, 0.08), tailMat);
  tailL.position.set(-1.14, 1.05, -2.64);
  const tailR = tailL.clone();
  tailR.position.x = 1.14;
  const headL = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.15, 0.08), headMat);
  headL.position.set(-1.02, 1.02, 2.7);
  const headR = headL.clone();
  headR.position.x = 1.02;
  hullBody.add(tailL, tailR, headL, headR);

  // 2. Dual Armored Side Skirts (segmented ERA plates) + Scrolling Caterpillar Tracks + 12 Spinning Road Wheels
  const roadWheels: THREE.Mesh[] = [];
  const skirtGeo = new THREE.BoxGeometry(0.26, 0.6, 4.98);
  const skirtPlateGeo = new THREE.BoxGeometry(0.1, 0.42, 0.72);
  const trackHousingGeo = new THREE.BoxGeometry(0.7, 0.74, 5.18);
  const wheelGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.74, 12);
  wheelGeo.rotateZ(Math.PI / 2);
  const hubGeo = new THREE.CylinderGeometry(0.16, 0.16, 0.79, 8);
  hubGeo.rotateZ(Math.PI / 2);

  [-1.58, 1.58].forEach((sx) => {
    const sign = Math.sign(sx);
    const housing = new THREE.Mesh(trackHousingGeo, trackMat);
    housing.position.set(sx, 0.56, -0.05);
    housing.castShadow = castShadow;
    housing.receiveShadow = true;
    hull.add(housing);

    const skirt = new THREE.Mesh(skirtGeo, camoMat);
    skirt.position.set(sx + sign * 0.24, 0.94, -0.05);
    skirt.castShadow = castShadow;
    hullBody.add(skirt);

    // Segmented Blitz-style side armor reactive panels with fastener rivets
    for (let p = 0; p < 5; p++) {
      const plate = new THREE.Mesh(skirtPlateGeo, p % 2 === 0 ? hullMat : steelMat);
      plate.position.set(sx + sign * 0.39, 0.92, -1.7 + p * 0.85);
      plate.castShadow = castShadow;
      hullBody.add(plate);
    }

    // Sloped front mudguard fender caps for crisp silhouette
    const fender = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.14, 0.72), darkTrimMat);
    fender.position.set(sx + sign * 0.04, 1.06, 2.52);
    fender.rotation.x = 0.48;
    fender.castShadow = castShadow;
    hullBody.add(fender);

    for (let w = 0; w < 6; w++) {
      const wz = -2.0 + w * 0.78;
      const wheel = new THREE.Mesh(wheelGeo, steelMat);
      wheel.position.set(sx, 0.38, wz);
      const hub = new THREE.Mesh(hubGeo, darkTrimMat);
      wheel.add(hub);
      hull.add(wheel);
      roadWheels.push(wheel);
    }
  });

  // Recessed rear engine deck louvers & tow shackles
  const ventSlatGeo = new THREE.BoxGeometry(1.72, 0.06, 0.16);
  for (let lv = 0; lv < 3; lv++) {
    const ventSlat = new THREE.Mesh(ventSlatGeo, steelMat);
    ventSlat.position.set(0, 1.53, -1.55 - lv * 0.24);
    hullBody.add(ventSlat);
  }
  const towGeo = new THREE.BoxGeometry(0.24, 0.18, 0.34);
  [-1.08, 1.08].forEach((tx) => {
    const shackle = new THREE.Mesh(towGeo, steelMat);
    shackle.position.set(tx, 0.86, 2.98);
    hullBody.add(shackle);
  });

  // 3. Independent Rotating Chamfered Main Battle Turret
  const turret = new THREE.Group();
  turret.position.set(0, 1.38, 0.08);
  const turretBody = new THREE.Group(); // Syncs subtly with hull suspension pitch/roll
  turret.add(turretBody);
  root.add(turret);

  const tShape = new THREE.Shape();
  tShape.moveTo(-1.12, -1.68);
  tShape.lineTo(1.12, -1.68);
  tShape.lineTo(1.4, -0.2);
  tShape.lineTo(0.88, 1.48);
  tShape.lineTo(-0.88, 1.48);
  tShape.lineTo(-1.4, -0.2);
  tShape.closePath();

  const tGeo = new THREE.ExtrudeGeometry(tShape, {
    depth: 0.74,
    bevelEnabled: true,
    bevelThickness: 0.14,
    bevelSize: 0.1,
    bevelSegments: 2,
  });
  tGeo.rotateX(Math.PI / 2);
  tGeo.translate(0, 0.84, 0);
  const tMesh = new THREE.Mesh(tGeo, turretMat);
  tMesh.castShadow = castShadow;
  tMesh.receiveShadow = true;
  turretBody.add(tMesh);

  // Turret-cheek ERA reactive armor bricks + smoke grenade launchers
  const eraGeo = new THREE.BoxGeometry(0.46, 0.34, 0.62);
  const smokePodGeo = new THREE.CylinderGeometry(0.06, 0.06, 0.34, 6);
  smokePodGeo.rotateX(Math.PI / 3);
  [-1.08, 1.08].forEach((ex) => {
    const sign = Math.sign(ex);
    const brick1 = new THREE.Mesh(eraGeo, camoMat);
    brick1.position.set(ex, 0.56, 0.78);
    brick1.rotation.y = sign * -0.32;
    brick1.castShadow = castShadow;
    const brick2 = new THREE.Mesh(eraGeo, camoMat);
    brick2.position.set(ex * 1.18, 0.54, -0.05);
    brick2.rotation.y = sign * 0.12;
    brick2.castShadow = castShadow;
    turretBody.add(brick1, brick2);

    // Dual smoke discharger tubes on turret cheek
    const s1 = new THREE.Mesh(smokePodGeo, steelMat);
    s1.position.set(ex * 1.14, 0.82, 0.88);
    s1.rotation.y = sign * -0.38;
    const s2 = new THREE.Mesh(smokePodGeo, steelMat);
    s2.position.set(ex * 1.24, 0.76, 0.74);
    s2.rotation.y = sign * -0.45;
    turretBody.add(s1, s2);
  });

  // Rear turret stowage bustle rack + side steel grab rails
  const bustle = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.44, 0.68), steelMat);
  bustle.position.set(0, 0.58, -1.94);
  bustle.castShadow = castShadow;
  const bustleBar = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.08, 0.08), darkTrimMat);
  bustleBar.position.set(0, 0.82, -2.26);
  turretBody.add(bustle, bustleBar);

  // Gunner primary thermal sight housing + coated glass optic lens
  const sightBox = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.28, 0.44), steelMat);
  sightBox.position.set(0.68, 0.98, 0.84);
  sightBox.castShadow = castShadow;
  const sightLens = new THREE.Mesh(
    new THREE.PlaneGeometry(0.22, 0.14),
    new THREE.MeshPhysicalMaterial({
      color: 0x38bdf8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 0.35,
      roughness: 0.08,
      metalness: 0.15,
      clearcoat: 1,
    }),
  );
  sightLens.position.set(0.68, 0.98, 1.07);
  turretBody.add(sightBox, sightLens);

  // Commander cupola, hatch, periscope ring, pintle roof machine gun + dynamic radio whip antenna
  const cupola = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.48, 0.25, 12), camoMat);
  cupola.position.set(-0.55, 1.02, -0.35);
  const periscopeMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.15,
    metalness: 0.65,
  });
  for (let pv = 0; pv < 4; pv++) {
    const ang = pv * (Math.PI / 2) + Math.PI / 4;
    const peri = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.07, 0.06), periscopeMat);
    peri.position.set(-0.55 + Math.sin(ang) * 0.44, 1.08, -0.35 + Math.cos(ang) * 0.44);
    peri.rotation.y = ang;
    turretBody.add(peri);
  }
  const hatch = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 0.13, 10), steelMat);
  hatch.position.set(0.55, 0.98, -0.32);

  // Commander pintle machine gun (iconic modern MBT silhouette)
  const mgBase = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.22, 0.44), darkTrimMat);
  mgBase.position.set(-0.55, 1.24, -0.1);
  const mgBarrel = new THREE.Mesh(
    new THREE.CylinderGeometry(0.025, 0.03, 0.78, 6).rotateX(Math.PI / 2),
    steelMat,
  );
  mgBarrel.position.set(-0.55, 1.26, 0.38);
  turretBody.add(cupola, hatch, mgBase, mgBarrel);

  // Antenna pivoted cleanly from base so whipping backward on boost looks real
  const antennaGeo = new THREE.CylinderGeometry(0.02, 0.032, 1.28, 6);
  antennaGeo.translate(0, 0.64, 0);
  const antenna = new THREE.Mesh(antennaGeo, darkTrimMat);
  antenna.position.set(-1.12, 0.86, -1.38);
  antenna.rotation.x = -0.14;
  const antennaTip = new THREE.Mesh(new THREE.SphereGeometry(0.036, 6, 6), steelMat);
  antennaTip.position.set(0, 1.28, 0);
  antenna.add(antennaTip);
  turretBody.add(antenna);

  // 4. Elevating & Recoiling 120mm Cannon Barrel
  const gunPivot = new THREE.Group();
  gunPivot.position.set(0, 0.54, 1.4);
  turretBody.add(gunPivot);

  const mantlet = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.58, 0.54), camoMat);
  mantlet.castShadow = castShadow;
  gunPivot.add(mantlet);

  const barrelGroup = new THREE.Group();
  gunPivot.add(barrelGroup);

  const barrelGeo = new THREE.CylinderGeometry(0.125, 0.165, 3.72, 12);
  barrelGeo.rotateX(Math.PI / 2);
  const barrel = new THREE.Mesh(barrelGeo, gunBarrelMat);
  barrel.position.set(0, 0, 1.88);
  barrel.castShadow = castShadow;

  // Bore evacuator collar mid-barrel (authentic Abrams/Leopard silhouette)
  const evacGeo = new THREE.CylinderGeometry(0.23, 0.23, 0.88, 12);
  evacGeo.rotateX(Math.PI / 2);
  const evac = new THREE.Mesh(evacGeo, camoMat);
  evac.position.set(0, 0, 1.66);

  const muzzleTip = new THREE.Mesh(new THREE.CylinderGeometry(0.175, 0.155, 0.34, 12).rotateX(Math.PI / 2), steelMat);
  muzzleTip.position.set(0, 0, 3.7);
  barrelGroup.add(barrel, evac, muzzleTip);

  // Muzzle blast flash cone + expanding shockwave ring
  const flashGeo = new THREE.ConeGeometry(0.72, 2.45, 8);
  flashGeo.rotateX(Math.PI / 2);
  flashGeo.translate(0, 0, 1.22);
  const muzzleFlash = new THREE.Mesh(
    flashGeo,
    new THREE.MeshBasicMaterial({
      color: 0xffd26e,
      transparent: true,
      opacity: 0.94,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  muzzleFlash.position.set(0, 0, 3.82);
  muzzleFlash.visible = false;
  barrelGroup.add(muzzleFlash);

  const muzzleRing = new THREE.Mesh(
    new THREE.RingGeometry(0.32, 0.56, 20),
    new THREE.MeshBasicMaterial({
      color: 0xffe6a8,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  muzzleRing.position.set(0, 0, 3.92);
  muzzleRing.visible = false;
  barrelGroup.add(muzzleRing);

  const muzzleAnchor = new THREE.Object3D();
  muzzleAnchor.position.set(0, 0, 3.96);
  barrelGroup.add(muzzleAnchor);

  // Reserved spawn point for future anti-tank missiles (no missiles spawned yet)
  const missileAnchor = new THREE.Object3D();
  missileAnchor.position.set(0.6, 0.9, 0.4);
  turretBody.add(missileAnchor);

  // 5. Soft Grounded Contact Shadow
  const shadowPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(5.9, 7.6),
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.82,
    }),
  );
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = 0.04;
  root.add(shadowPlane);

  // Subtle player-only hull heading chevron so hull orientation vs turret aim is crystal clear
  const selfGroup = new THREE.Group();
  const selfRing = new THREE.Mesh(
    new THREE.RingGeometry(2.65, 2.9, 32),
    new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  selfRing.rotation.x = -Math.PI / 2;
  selfRing.position.y = 0.06;
  const arrowShape = new THREE.Shape();
  arrowShape.moveTo(0, 0.72);
  arrowShape.lineTo(0.42, 0);
  arrowShape.lineTo(-0.42, 0);
  arrowShape.closePath();
  const arrowGeo = new THREE.ShapeGeometry(arrowShape);
  arrowGeo.rotateX(Math.PI / 2);
  const selfArrow = new THREE.Mesh(
    arrowGeo,
    new THREE.MeshBasicMaterial({
      color: 0xfbbf24,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  selfArrow.position.set(0, 0.08, 3.02);
  selfGroup.add(selfRing, selfArrow);
  selfGroup.visible = false;
  hull.add(selfGroup);

  // 6. Enemy-Only Crisp Floating Name + Health Bar Sprite
  const tagCanvas = document.createElement('canvas');
  tagCanvas.width = 320;
  tagCanvas.height = 76;
  const tagTex = new THREE.CanvasTexture(tagCanvas);
  tagTex.colorSpace = THREE.SRGBColorSpace;
  tagTex.minFilter = THREE.LinearFilter;
  const tagMat = new THREE.SpriteMaterial({
    map: tagTex,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });
  const labelSprite = new THREE.Sprite(tagMat);
  labelSprite.scale.set(5.2, 1.24, 1);
  labelSprite.position.set(0, 3.85, 0);
  labelSprite.renderOrder = 12;
  labelSprite.visible = false;
  root.add(labelSprite);

  // Spawn protection translucent ring
  const shieldRing = new THREE.Mesh(
    new THREE.RingGeometry(2.95, 3.25, 32),
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.65,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  shieldRing.rotation.x = -Math.PI / 2;
  shieldRing.position.y = 0.14;
  shieldRing.visible = false;
  root.add(shieldRing);

  // Subtle ally ring under teammates in Team Battle
  const allyRing = new THREE.Mesh(
    new THREE.RingGeometry(2.6, 2.86, 32),
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.62,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  allyRing.rotation.x = -Math.PI / 2;
  allyRing.position.y = 0.06;
  allyRing.visible = false;
  root.add(allyRing);

  const updateTracks = (deltaDist: number) => {
    const uvShift = deltaDist * 0.24;
    if (trackMap) {
      trackMap.offset.y -= uvShift;
    }
    if (trackBumpClone) {
      trackBumpClone.offset.y -= uvShift;
    }
  };

  const setBoostVisual = (intensity: number, elapsed: number) => {
    const active = intensity > 0.04;
    for (let i = 0; i < boostFlames.length; i++) {
      const m = boostFlames[i];
      m.visible = active;
      if (active) {
        const flicker = 0.8 + Math.sin(elapsed * 42 + i * 2.1) * 0.22;
        const isCore = i % 2 === 1;
        m.scale.set(
          (0.75 + intensity * 0.45) * flicker,
          (0.75 + intensity * 0.45) * flicker,
          (0.6 + intensity * 0.95) * flicker,
        );
        (m.material as THREE.MeshBasicMaterial).opacity = Math.min(0.95, intensity * (isCore ? 0.92 : 0.78));
      }
    }
    tailMat.color.setHex(active ? 0x38bdf8 : 0xff4c29);
    for (let i = 0; i < avcTailMats.length; i++) {
      avcTailMats[i].color.setHex(active ? 0x38bdf8 : 0xff4c29);
    }
  };

  const setMuzzleBlast = (progress: number) => {
    if (progress <= 0 || progress >= 1) {
      muzzleRing.visible = false;
      return;
    }
    muzzleRing.visible = true;
    const scale = 0.65 + progress * 3.1;
    muzzleRing.scale.setScalar(scale);
    (muzzleRing.material as THREE.MeshBasicMaterial).opacity = (1 - progress) * 0.88;
  };

  let lastTagKey = '';
  const updateEnemyHud = (
    name: string,
    hp: number,
    maxHp: number,
    isBot: boolean,
    show: boolean,
    hullColor = '#dc2626',
    relation: 'enemy' | 'ally' = 'enemy',
    allyHex = '#38bdf8',
  ) => {
    labelSprite.visible = show;
    if (!show) return;
    const key = `${name}|${Math.ceil(hp)}|${maxHp}|${isBot}|${hullColor}|${relation}|${allyHex}`;
    if (key === lastTagKey) return;
    lastTagKey = key;
    drawEnemyTag(tagCanvas, name, hp, maxHp, isBot, hullColor, relation, allyHex);
    tagTex.needsUpdate = true;
  };

  const setSelfHighlight = (isSelf: boolean) => {
    selfGroup.visible = isSelf;
  };

  const setAllyHighlight = (isAlly: boolean, teamColor = 0x38bdf8) => {
    allyRing.visible = isAlly;
    if (isAlly) {
      (allyRing.material as THREE.MeshBasicMaterial).color.setHex(teamColor);
    }
  };

  const setShieldActive = (active: boolean) => {
    shieldRing.visible = active;
    if (active) {
      const pulse = 0.42 + Math.sin(performance.now() * 0.012) * 0.28;
      (shieldRing.material as THREE.MeshBasicMaterial).opacity = pulse;
    }
  };

  // Track procedural visual parts so avc_mk1.glb can swap in/out with full procedural fallback
  const proceduralParts: THREE.Object3D[] = [];
  const boostFlameSet = new Set<THREE.Object3D>(boostFlames);
  const keepAlways = new Set<THREE.Object3D>([
    selfGroup,
    muzzleFlash,
    muzzleRing,
    muzzleAnchor,
    missileAnchor,
    gunPivot,
    barrelGroup,
    hullBody,
    turretBody,
  ]);
  for (const child of hull.children) {
    if (!keepAlways.has(child)) proceduralParts.push(child);
  }
  for (const child of hullBody.children) {
    if (!boostFlameSet.has(child)) proceduralParts.push(child);
  }
  for (const child of turretBody.children) {
    if (!keepAlways.has(child)) proceduralParts.push(child);
  }
  for (const child of barrelGroup.children) {
    if (!keepAlways.has(child)) proceduralParts.push(child);
  }

  const defaultTurretPos = turret.position.clone();
  const defaultGunPivotPos = gunPivot.position.clone();
  const defaultMuzzleAnchorPos = muzzleAnchor.position.clone();
  const defaultMuzzleFlashPos = muzzleFlash.position.clone();
  const defaultMuzzleRingPos = muzzleRing.position.clone();
  const defaultMissileAnchorPos = missileAnchor.position.clone();
  const defaultLabelY = labelSprite.position.y;
  const proceduralShadowMeshes: THREE.Mesh[] = [];
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh && obj.castShadow) {
      proceduralShadowMeshes.push(obj);
    }
  });

  type AvcMatRole = 'hull' | 'turret' | 'camo' | 'wheel' | 'headlight' | 'taillight' | 'lens' | 'dark';
  let activeHullHex = hullHex;
  let activeCamoHex = camoHex;
  let activeTurretHex = turretHex;
  let avcHullGroup: THREE.Group | null = null;
  let avcTurretGroup: THREE.Group | null = null;
  let avcGunGroup: THREE.Group | null = null;
  let avcRocketsGroup: THREE.Group | null = null;
  let avcRadarNode: THREE.Object3D | null = null;
  let avcWheels: THREE.Object3D[] = [];
  let avcShadowMeshes: THREE.Mesh[] = [];
  let avcMaterials: Array<{ mat: THREE.Material; role: AvcMatRole; hasMap: boolean }> = [];
  let avcTailMats: THREE.MeshBasicMaterial[] = [];

  const applyAvcPalette = (hHex: string, cHex: string, tHex: string) => {
    const hCol = new THREE.Color(hHex);
    const tCol = new THREE.Color(tHex);
    const cCol = new THREE.Color(cHex);
    const white = new THREE.Color(0xffffff);
    const wheelCol = new THREE.Color(0x282c31);
    for (const entry of avcMaterials) {
      if (!(entry.mat instanceof THREE.MeshStandardMaterial)) continue;
      if (entry.role === 'hull') {
        entry.mat.color.copy(entry.hasMap ? white.clone().lerp(hCol, 0.36) : hCol);
      } else if (entry.role === 'turret') {
        entry.mat.color.copy(entry.hasMap ? white.clone().lerp(tCol, 0.36) : tCol);
      } else if (entry.role === 'camo') {
        entry.mat.color.copy(entry.hasMap ? white.clone().lerp(cCol, 0.36) : cCol);
      } else if (entry.role === 'wheel') {
        if (entry.hasMap) entry.mat.color.setHex(0xffffff);
        else entry.mat.color.copy(wheelCol);
      }
    }
  };

  const cloneAvcMaterials = (
    rootObj: THREE.Object3D,
    primaryRole: AvcMatRole,
    castShadow: boolean,
    exclude?: Set<THREE.Object3D>,
  ) => {
    const visit = (obj: THREE.Object3D) => {
      if (exclude && exclude.has(obj)) return;
      if (obj instanceof THREE.Mesh) {
        obj.castShadow = castShadow;
        obj.receiveShadow = true;
        avcShadowMeshes.push(obj);
      const srcMats = Array.isArray(obj.material) ? obj.material : [obj.material];
      const nextMats = srcMats.map((m) => {
        const name = (m.name || '').trim().toLowerCase();
        if (name.includes('front-lights-glass') || name.includes('fornt lights glass')) {
          const hm = new THREE.MeshBasicMaterial({ color: 0xfff4d6 });
          avcMaterials.push({ mat: hm, role: 'headlight', hasMap: false });
          return hm;
        }
        if (name.includes('back-lights-glass') || name.includes('back-light-glass') || name.includes('back lights glass')) {
          const tm = new THREE.MeshBasicMaterial({ color: 0xff4c29 });
          avcMaterials.push({ mat: tm, role: 'taillight', hasMap: false });
          avcTailMats.push(tm);
          return tm;
        }
        if (name.includes('lens') || name.includes('optics')) {
          const lm = new THREE.MeshStandardMaterial({
            color: 0x38bdf8,
            emissive: 0x0ea5e9,
            emissiveIntensity: 0.45,
            roughness: 0.12,
            metalness: 0.35,
          });
          avcMaterials.push({ mat: lm, role: 'lens', hasMap: false });
          return lm;
        }
        if (name.includes('light')) {
          const dm = new THREE.MeshStandardMaterial({
            color: 0x1d2228,
            roughness: 0.55,
            metalness: 0.65,
          });
          avcMaterials.push({ mat: dm, role: 'dark', hasMap: false });
          return dm;
        }
        const cm =
          m instanceof THREE.MeshStandardMaterial
            ? m.clone()
            : new THREE.MeshStandardMaterial({ color: 0x8a8f96 });
        const hasMap = Boolean(cm.map);
        if (primaryRole === 'wheel') {
          cm.roughness = hasMap ? Math.max(0.65, cm.roughness) : 0.84;
          cm.metalness = hasMap ? Math.min(0.35, cm.metalness) : 0.22;
        } else if (primaryRole === 'camo') {
          cm.roughness = hasMap ? Math.min(0.85, Math.max(0.42, cm.roughness)) : 0.54;
          cm.metalness = hasMap ? Math.min(0.55, Math.max(0.18, cm.metalness)) : 0.36;
        } else {
          cm.roughness = hasMap ? Math.min(0.82, Math.max(0.38, cm.roughness)) : 0.46;
          cm.metalness = hasMap ? Math.min(0.6, Math.max(0.22, cm.metalness)) : 0.44;
        }
        avcMaterials.push({ mat: cm, role: primaryRole, hasMap });
        return cm;
      });
        obj.material = Array.isArray(obj.material) ? nextMats : nextMats[0];
      }
      for (const child of obj.children) visit(child);
    };
    visit(rootObj);
  };

  const detachAvcModel = () => {
    if (avcHullGroup) {
      hullBody.remove(avcHullGroup);
      avcHullGroup = null;
    }
    if (avcTurretGroup) {
      turretBody.remove(avcTurretGroup);
      avcTurretGroup = null;
    }
    if (avcGunGroup) {
      barrelGroup.remove(avcGunGroup);
      avcGunGroup = null;
    }
    if (avcRocketsGroup) {
      turretBody.remove(avcRocketsGroup);
      avcRocketsGroup = null;
    }
    for (const entry of avcMaterials) {
      entry.mat.dispose();
    }
    avcMaterials = [];
    avcTailMats = [];
    avcRadarNode = null;
    avcWheels = [];
    avcShadowMeshes = [];

    turret.position.copy(defaultTurretPos);
    gunPivot.position.copy(defaultGunPivotPos);
    muzzleAnchor.position.copy(defaultMuzzleAnchorPos);
    muzzleFlash.position.copy(defaultMuzzleFlashPos);
    muzzleRing.position.copy(defaultMuzzleRingPos);
    missileAnchor.position.copy(defaultMissileAnchorPos);
    labelSprite.position.y = defaultLabelY;

    for (const part of proceduralParts) {
      part.visible = true;
    }
  };

  const attachVehicleModel = (
    gltf: GLTF,
    spec: VehicleNodeSpec,
    shouldCastShadow: boolean,
  ): AvcAttachResult => {
    detachAvcModel();

    const cloned = gltf.scene.clone(true);
    const missingNodes: string[] = [];

    const hullNode = findNodeByTrimmedName(cloned, spec.hullNode);
    const turretNode = spec.turretNode ? findNodeByTrimmedName(cloned, spec.turretNode) : null;
    const cannonNode = findNodeByTrimmedName(cloned, spec.cannonNode);
    const rocketsNode = spec.rocketsNode ? findNodeByTrimmedName(cloned, spec.rocketsNode) : null;
    const radarNode = spec.radarNode ? findNodeByTrimmedName(cloned, spec.radarNode) : null;

    if (!hullNode) missingNodes.push(spec.hullNode);
    if (spec.turretNode && !turretNode) missingNodes.push(spec.turretNode);
    if (!cannonNode) missingNodes.push(spec.cannonNode);
    if (spec.rocketsNode && !rocketsNode) missingNodes.push(spec.rocketsNode);

    if (!hullNode || !cannonNode || (spec.turretNode && !turretNode)) {
      console.warn(`[TankRig] Missing nodes for ${spec.displayName}:`, missingNodes);
      return { attached: false, triangles: 0, cannonPivot: null, missingNodes };
    }

    const totalTris = countObjectTriangles(cloned);

    // Every tank GLB faces -Z in raw scene world space; rotating Y by PI aligns all models to Tank Rush +Z forward.
    const orientationWrap = new THREE.Group();
    orientationWrap.rotation.y = Math.PI;
    orientationWrap.add(cloned);
    orientationWrap.updateMatrixWorld(true);

    // Measure hull + wheels bounds (excluding turret/gun/rockets/radar) to normalize length to ~5.65m
    const hullBox = new THREE.Box3();
    const wheelNodes: THREE.Object3D[] = [];
    for (const child of hullNode.children) {
      if (child === turretNode || child === cannonNode || child === rocketsNode) continue;
      if (/^wheel/i.test(child.name.trim())) {
        wheelNodes.push(child);
      }
      hullBox.expandByObject(child);
    }
    if (hullNode instanceof THREE.Mesh && hullNode.geometry) {
      hullNode.geometry.computeBoundingBox();
      if (hullNode.geometry.boundingBox) {
        hullBox.union(hullNode.geometry.boundingBox.clone().applyMatrix4(hullNode.matrixWorld));
      }
    }
    if (hullBox.isEmpty()) hullBox.expandByObject(orientationWrap);

    const hullSize = hullBox.getSize(new THREE.Vector3());
    const hullLength = Math.max(hullSize.z, 0.001);
    const scale = 5.65 / hullLength;
    const hullCenter = hullBox.getCenter(new THREE.Vector3());
    const hullMinY = hullBox.min.y;

    // Apply uniform scale + grounding to orientationWrap BEFORE capturing parent linear matrices
    orientationWrap.scale.setScalar(scale);
    orientationWrap.position.set(-hullCenter.x * scale, -hullMinY * scale, -hullCenter.z * scale);
    orientationWrap.updateMatrixWorld(true);

    const captureLinearAndPos = (node: THREE.Object3D) => {
      const worldPos = new THREE.Vector3();
      node.getWorldPosition(worldPos);
      const parentLin = new THREE.Matrix4();
      if (node.parent) {
        parentLin.copy(node.parent.matrixWorld);
        parentLin.setPosition(0, 0, 0);
      }
      return { worldPos, parentLin };
    };

    const turretCap = turretNode ? captureLinearAndPos(turretNode) : null;
    const cannonCap = captureLinearAndPos(cannonNode);
    const rocketsCap = rocketsNode ? captureLinearAndPos(rocketsNode) : null;

    // Detach articulated nodes cleanly from hull before mounting hull
    cannonNode.parent?.remove(cannonNode);
    if (rocketsNode) rocketsNode.parent?.remove(rocketsNode);
    if (turretNode) turretNode.parent?.remove(turretNode);

    const wrapWithParentMatrix = (
      node: THREE.Object3D,
      parentLin: THREE.Matrix4,
      role: AvcMatRole,
      offset?: THREE.Vector3,
    ): THREE.Group => {
      node.position.set(0, 0, 0);
      const wrap = new THREE.Group();
      wrap.matrixAutoUpdate = false;
      wrap.matrix.copy(parentLin);
      if (offset) wrap.matrix.setPosition(offset.x, offset.y, offset.z);
      else wrap.matrix.setPosition(0, 0, 0);
      wrap.add(node);
      cloneAvcMaterials(wrap, role, shouldCastShadow);
      return wrap;
    };

    // Mount hull & wheels
    const wheelSet = new Set<THREE.Object3D>(wheelNodes);
    cloneAvcMaterials(hullNode, 'hull', shouldCastShadow, wheelSet);
    for (const w of wheelNodes) {
      cloneAvcMaterials(w, 'wheel', shouldCastShadow);
      avcWheels.push(w);
    }

    avcHullGroup = new THREE.Group();
    avcHullGroup.add(orientationWrap);
    hullBody.add(avcHullGroup);

    // Mount Turret (if separate turret exists) or pivot at Cannon mount (tank_destroyer.glb)
    let pivotOrigin: THREE.Vector3;
    if (turretNode && turretCap) {
      pivotOrigin = turretCap.worldPos;
      turret.position.copy(pivotOrigin);
      avcTurretGroup = wrapWithParentMatrix(turretNode, turretCap.parentLin, 'turret');
      turretBody.add(avcTurretGroup);
      if (radarNode) avcRadarNode = radarNode;
    } else {
      pivotOrigin = cannonCap.worldPos;
      turret.position.copy(pivotOrigin);
      avcTurretGroup = null;
    }

    // Mount Cannon (elevates on X via gunPivot, recoils along Z via barrelGroup)
    const cannonPivot = {
      x: Number((cannonCap.worldPos.x - pivotOrigin.x).toFixed(4)),
      y: Number((cannonCap.worldPos.y - pivotOrigin.y).toFixed(4)),
      z: Number((cannonCap.worldPos.z - pivotOrigin.z).toFixed(4)),
    };
    gunPivot.position.set(cannonPivot.x, cannonPivot.y, cannonPivot.z);
    avcGunGroup = wrapWithParentMatrix(cannonNode, cannonCap.parentLin, 'turret');
    barrelGroup.add(avcGunGroup);

    // Align muzzleAnchor, muzzleFlash, and muzzleRing to the exact Cannon barrel tip
    root.updateMatrixWorld(true);
    const invGunWorld = new THREE.Matrix4().copy(avcGunGroup.matrixWorld).invert();
    const gunBox = new THREE.Box3();
    avcGunGroup.traverse((o) => {
      if (o instanceof THREE.Mesh && o.geometry) {
        o.geometry.computeBoundingBox();
        if (o.geometry.boundingBox) {
          const b = o.geometry.boundingBox;
          const relMat = new THREE.Matrix4().multiplyMatrices(invGunWorld, o.matrixWorld);
          const corner = new THREE.Vector3();
          for (let ix = 0; ix < 2; ix++) {
            for (let iy = 0; iy < 2; iy++) {
              for (let iz = 0; iz < 2; iz++) {
                corner.set(ix ? b.max.x : b.min.x, iy ? b.max.y : b.min.y, iz ? b.max.z : b.min.z);
                corner.applyMatrix4(relMat);
                gunBox.expandByPoint(corner);
              }
            }
          }
        }
      }
    });
    if (!gunBox.isEmpty()) {
      const tipX = (gunBox.min.x + gunBox.max.x) * 0.5;
      const tipY = (gunBox.min.y + gunBox.max.y) * 0.5;
      const tipZ = gunBox.max.z;
      muzzleFlash.position.set(tipX, tipY, tipZ + 0.04);
      muzzleRing.position.set(tipX, tipY, tipZ + 0.14);
      muzzleAnchor.position.set(tipX, tipY, tipZ + 0.18);
    }

    // Mount anti tank rockets as future missile spawn anchor (no missiles spawned yet)
    if (rocketsNode && rocketsCap) {
      const rOff = new THREE.Vector3(
        rocketsCap.worldPos.x - pivotOrigin.x,
        rocketsCap.worldPos.y - pivotOrigin.y,
        rocketsCap.worldPos.z - pivotOrigin.z,
      );
      avcRocketsGroup = wrapWithParentMatrix(rocketsNode, rocketsCap.parentLin, 'camo', rOff);
      turretBody.add(avcRocketsGroup);
      root.updateMatrixWorld(true);
      const invTurretBody = new THREE.Matrix4().copy(turretBody.matrixWorld).invert();
      const rBox = new THREE.Box3();
      avcRocketsGroup.traverse((o) => {
        if (o instanceof THREE.Mesh && o.geometry) {
          o.geometry.computeBoundingBox();
          if (o.geometry.boundingBox) {
            const b = o.geometry.boundingBox;
            const relMat = new THREE.Matrix4().multiplyMatrices(invTurretBody, o.matrixWorld);
            const corner = new THREE.Vector3();
            for (let ix = 0; ix < 2; ix++) {
              for (let iy = 0; iy < 2; iy++) {
                for (let iz = 0; iz < 2; iz++) {
                  corner.set(ix ? b.max.x : b.min.x, iy ? b.max.y : b.min.y, iz ? b.max.z : b.min.z);
                  corner.applyMatrix4(relMat);
                  rBox.expandByPoint(corner);
                }
              }
            }
          }
        }
      });
      if (!rBox.isEmpty()) {
        missileAnchor.position.set(
          (rBox.min.x + rBox.max.x) * 0.5,
          (rBox.min.y + rBox.max.y) * 0.5,
          rBox.max.z + 0.08,
        );
      }
    }

    // Raise floating health/name tag cleanly above hull/turret/radar
    const topBox = new THREE.Box3().setFromObject(avcHullGroup);
    if (avcTurretGroup) topBox.expandByObject(avcTurretGroup);
    if (avcRocketsGroup) topBox.expandByObject(avcRocketsGroup);
    if (!topBox.isEmpty()) {
      const worldOffset = root.position.y;
      labelSprite.position.y = Math.max(defaultLabelY, topBox.max.y - worldOffset + 0.95);
    }

    for (const part of proceduralParts) {
      part.visible = false;
    }
    applyAvcPalette(activeHullHex, activeCamoHex, activeTurretHex);

    return {
      attached: true,
      triangles: totalTris,
      cannonPivot,
      missingNodes,
    };
  };

  const attachAvcModel = (gltf: GLTF, shouldCastShadow: boolean): AvcAttachResult => {
    const spec = getVehicleEntry('avc_mk1')?.spec ?? {
      displayName: 'AVC Mk1',
      hullNode: 'AVC Mk1',
      turretNode: 'Turret',
      cannonNode: 'Cannon',
      rocketsNode: 'anti tank rockets',
      hasEmbeddedTextures: false,
    };
    return attachVehicleModel(gltf, spec, shouldCastShadow);
  };

  const spinWheels = (angleDelta: number) => {
    for (let w = 0; w < roadWheels.length; w++) {
      roadWheels[w].rotation.x += angleDelta;
    }
    for (let w = 0; w < avcWheels.length; w++) {
      const wh = avcWheels[w];
      // Skip wheels exported with baked vertical Z rotation (avoids wobbling laterally)
      if (Math.abs(wh.quaternion.z) > 0.3) continue;
      wh.rotation.x -= angleDelta * 0.72;
    }
  };

  const updateIdle = (elapsed: number) => {
    if (avcRadarNode) {
      avcRadarNode.rotation.y = elapsed * 2.1;
    }
  };

  const setShadowEnabled = (shouldCast: boolean) => {
    for (const m of proceduralShadowMeshes) {
      m.castShadow = shouldCast;
    }
    for (const m of avcShadowMeshes) {
      m.castShadow = shouldCast;
    }
  };

  const setPalette = (hHex: string, cHex: string, tHex: string) => {
    activeHullHex = hHex;
    activeCamoHex = cHex;
    activeTurretHex = tHex;
    hullMat.color.set(hHex);
    camoMat.color.set(cHex);
    turretMat.color.set(tHex);
    gunBarrelMat.color.set(tHex);
    if (avcMaterials.length > 0) {
      applyAvcPalette(hHex, cHex, tHex);
    }
  };

  const dispose = () => {
    detachAvcModel();
    trackMap?.dispose();
    trackBumpClone?.dispose();
    tagTex.dispose();
    tagMat.dispose();
    root.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
        else obj.material.dispose();
      }
    });
  };

  return {
    root,
    hull,
    hullBody,
    turret,
    turretBody,
    gunPivot,
    barrelGroup,
    antenna,
    muzzleFlash,
    muzzleRing,
    muzzleAnchor,
    missileAnchor,
    roadWheels,
    labelSprite,
    updateTracks,
    spinWheels,
    setBoostVisual,
    setMuzzleBlast,
    updateEnemyHud,
    setSelfHighlight,
    setAllyHighlight,
    setShieldActive,
    setPalette,
    attachAvcModel,
    attachVehicleModel,
    detachAvcModel,
    updateIdle,
    setShadowEnabled,
    dispose,
  };
}
