import type { TankLoadoutId } from '../shared/tankStats';

export type VehicleRole = 'player' | 'future_enemy' | 'missile_update';

export type VehicleModelId =
  | 'avc_mk1'
  | 'avc_mk2'
  | 'armored_vehicle_mk1'
  | 'armored_vehicle_mk2_mobile'
  | 'tank_destroyer'
  | 'anti_aircraft_mobile'
  | 'rocket_artillery';

export interface VehicleNodeSpec {
  displayName: string;
  hullNode: string;
  turretNode: string | null;
  cannonNode: string;
  rocketsNode?: string;
  radarNode?: string;
  hasEmbeddedTextures: boolean;
}

export interface VehicleCatalogueEntry {
  id: VehicleModelId;
  fileName: string;
  path: string;
  role: VehicleRole;
  spawned: boolean;
  approved: boolean;
  triangleCount: number | null;
  sizeBytes: number | null;
  hasSeparateTurretAndGun: boolean | null;
  hasAnimations: boolean | null;
  animationNames: string[];
  nodeNames: string[];
  embeddedImages: number;
  loadStatus: 'missing' | 'failed' | 'loaded';
  spec: VehicleNodeSpec;
  flaggedReason?: string;
}

export const VEHICLE_SIZE_LIMIT_BYTES = 10 * 1024 * 1024; // 10 MB per model
export const VEHICLE_TRIANGLE_LIMIT = 60_000; // 60,000 triangles per model
export const VEHICLE_TOTAL_LIMIT_BYTES = 30 * 1024 * 1024; // 30 MB total for all tank .glb files

/**
 * Distinct active 3D vehicle models for each loadout (no firestore.rules change required).
 */
export const LOADOUT_MODEL_MAP: Record<TankLoadoutId, VehicleModelId> = {
  sandstorm: 'avc_mk2',
  viper: 'armored_vehicle_mk1',
  ironclad: 'armored_vehicle_mk2_mobile',
};

/**
 * All 6 lightweight approved models rotate across AI bots and showcase pads (~6.0 MB total).
 */
export const BOT_VEHICLE_POOL: readonly VehicleModelId[] = [
  'avc_mk2',
  'armored_vehicle_mk1',
  'armored_vehicle_mk2_mobile',
  'avc_mk1',
  'tank_destroyer',
  'anti_aircraft_mobile',
];

/**
 * Scanned vehicle catalogue (total: 15,982,332 bytes / 15.24 MB).
 * 6 lightweight models (~6.0 MB total) are active across player loadouts, bots, and lobby showcase.
 * rocket_artillery.glb (9.3 MB) remains catalogued/unspawned to keep mobile startup fast.
 */
export const VEHICLE_CATALOGUE: readonly VehicleCatalogueEntry[] = [
  {
    id: 'avc_mk1',
    fileName: 'avc_mk1.glb',
    path: '/assets/tanks/avc_mk1.glb',
    role: 'player',
    spawned: true,
    approved: true,
    triangleCount: 5_854,
    sizeBytes: 392_256,
    hasSeparateTurretAndGun: true,
    hasAnimations: true,
    animationNames: ['TurretAction', 'anti tank rocketsAction', 'CannonAction'],
    nodeNames: [
      'anti tank rockets',
      'Cannon',
      'Turret',
      'wheel.001',
      'wheel.002',
      'wheel.003',
      'wheel.004',
      'wheel.005',
      'wheel.006',
      'AVC Mk1',
    ],
    embeddedImages: 0,
    loadStatus: 'loaded',
    spec: {
      displayName: 'AVC Mk1',
      hullNode: 'AVC Mk1',
      turretNode: 'Turret',
      cannonNode: 'Cannon',
      rocketsNode: 'anti tank rockets',
      hasEmbeddedTextures: false,
    },
  },
  {
    id: 'avc_mk2',
    fileName: 'AVC_Mk2.glb',
    path: '/assets/tanks/AVC_Mk2.glb',
    role: 'player',
    spawned: true,
    approved: true,
    triangleCount: 6_300,
    sizeBytes: 1_101_284,
    hasSeparateTurretAndGun: true,
    hasAnimations: false,
    animationNames: [],
    nodeNames: [
      'AVC Mk2',
      'Cannon',
      'Turret',
      'wheel',
      'wheel.001',
      'wheel.002',
      'wheel.003',
      'wheel.004',
      'wheel.005',
    ],
    embeddedImages: 3,
    loadStatus: 'loaded',
    spec: {
      displayName: 'AVC Mk2',
      hullNode: 'AVC Mk2',
      turretNode: 'Turret',
      cannonNode: 'Cannon',
      hasEmbeddedTextures: true,
    },
  },
  {
    id: 'armored_vehicle_mk1',
    fileName: 'armored_vehicle_mk1.glb',
    path: '/assets/tanks/armored_vehicle_mk1.glb',
    role: 'player',
    spawned: true,
    approved: true,
    triangleCount: 6_072,
    sizeBytes: 958_372,
    hasSeparateTurretAndGun: true,
    hasAnimations: true,
    animationNames: ['turretAction', 'cannonAction', 'Mg turretAction', 'mg1Action', 'mg2Action.001'],
    nodeNames: [
      'cannon',
      'mg1',
      'mg2',
      'Mg turret',
      'turret',
      'wheel',
      'wheel.001',
      'wheel.002',
      'wheel.003',
      'wheel.004',
      'wheel.005',
      'armored vehicle Mk1',
    ],
    embeddedImages: 3,
    loadStatus: 'loaded',
    spec: {
      displayName: 'AV Mk1',
      hullNode: 'armored vehicle Mk1',
      turretNode: 'turret',
      cannonNode: 'cannon',
      hasEmbeddedTextures: true,
    },
  },
  {
    id: 'armored_vehicle_mk2_mobile',
    fileName: 'armored_vehicle_mk2_mobile.glb',
    path: '/assets/tanks/armored_vehicle_mk2_mobile.glb',
    role: 'player',
    spawned: true,
    approved: true,
    triangleCount: 12_432,
    sizeBytes: 1_652_916,
    hasSeparateTurretAndGun: true,
    hasAnimations: true,
    animationNames: ['TurretAction', 'CannonAction', 'Mg turretAction', 'Mg baseAction', 'Mg 1Action', 'mg 2Action'],
    nodeNames: [
      'Cannon',
      'Mg 1',
      'mg 2',
      'Mg base',
      'Mg turret',
      'Turret',
      'wheel',
      'wheel.001',
      'wheel.002',
      'wheel.003',
      'wheel.004',
      'wheel.005',
      'armored vehicle Mk2',
    ],
    embeddedImages: 3,
    loadStatus: 'loaded',
    spec: {
      displayName: 'AV Mk2',
      hullNode: 'armored vehicle Mk2',
      turretNode: 'Turret',
      cannonNode: 'Cannon',
      hasEmbeddedTextures: true,
    },
  },
  {
    id: 'rocket_artillery',
    fileName: 'rocket_artillery.glb',
    path: '/assets/tanks/rocket_artillery.glb',
    role: 'missile_update',
    spawned: false,
    approved: false,
    triangleCount: 7_802,
    sizeBytes: 9_739_924,
    hasSeparateTurretAndGun: true,
    hasAnimations: true,
    animationNames: ['Timeline'],
    nodeNames: [
      'gatling Barrel',
      'gatling base',
      'Gatling turret',
      'rocket artillery',
      'Rocket launcher',
      'wheel',
      'wheel.001',
      'wheel.002',
      'wheel.003',
      'wheel.004',
      'wheel.005',
    ],
    embeddedImages: 3,
    loadStatus: 'loaded',
    spec: {
      displayName: 'Rocket Artillery',
      hullNode: 'rocket artillery',
      turretNode: 'Gatling turret',
      cannonNode: 'gatling base',
      rocketsNode: 'Rocket launcher',
      hasEmbeddedTextures: true,
    },
  },
  {
    id: 'tank_destroyer',
    fileName: 'tank_destroyer.glb',
    path: '/assets/tanks/tank_destroyer.glb',
    role: 'future_enemy',
    spawned: true,
    approved: true,
    triangleCount: 5_974,
    sizeBytes: 967_624,
    hasSeparateTurretAndGun: false,
    hasAnimations: false,
    animationNames: [],
    nodeNames: [
      'Cannon',
      'Tank Destroyer-artillery',
      'wheel1',
      'wheel2',
      'wheel3',
      'wheel4',
      'wheel5',
      'wheel6',
    ],
    embeddedImages: 3,
    loadStatus: 'loaded',
    spec: {
      displayName: 'Tank Destroyer',
      hullNode: 'Tank Destroyer-artillery',
      turretNode: null,
      cannonNode: 'Cannon',
      hasEmbeddedTextures: true,
    },
  },
  {
    id: 'anti_aircraft_mobile',
    fileName: 'anti_aircraft_mobile.glb',
    path: '/assets/tanks/anti_aircraft_mobile.glb',
    role: 'future_enemy',
    spawned: true,
    approved: true,
    triangleCount: 5_876,
    sizeBytes: 1_169_956,
    hasSeparateTurretAndGun: true,
    hasAnimations: true,
    animationNames: ['TurretAction', 'gun turret Action', 'gun barrel 1Action', 'Gun barrel 2Action', 'radarAction'],
    nodeNames: [
      'gun barrel 1',
      'Gun barrel 2',
      'gun turret ',
      'radar',
      'Turret',
      'wheel',
      'wheel.001',
      'wheel.002',
      'wheel.003',
      'wheel.004',
      'wheel.006',
      'anti aircraft',
    ],
    embeddedImages: 3,
    loadStatus: 'loaded',
    spec: {
      displayName: 'AA Mobile',
      hullNode: 'anti aircraft',
      turretNode: 'Turret',
      cannonNode: 'gun turret ',
      radarNode: 'radar',
      hasEmbeddedTextures: true,
    },
  },
];

export function getApprovedVehicles(): VehicleCatalogueEntry[] {
  return VEHICLE_CATALOGUE.filter((v) => v.approved && v.loadStatus === 'loaded');
}

export function getVehicleEntry(id: VehicleModelId): VehicleCatalogueEntry | null {
  return VEHICLE_CATALOGUE.find((v) => v.id === id) ?? null;
}

export function getVehicleIdForLoadout(loadoutId: TankLoadoutId): VehicleModelId {
  return LOADOUT_MODEL_MAP[loadoutId] ?? 'avc_mk2';
}

export function getApprovedPlayerVehicle(): VehicleCatalogueEntry | null {
  return (
    VEHICLE_CATALOGUE.find(
      (v) => v.role === 'player' && v.approved && v.loadStatus === 'loaded',
    ) ?? null
  );
}
