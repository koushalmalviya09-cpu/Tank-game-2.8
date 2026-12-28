export type VehicleRole = 'player' | 'future_enemy' | 'missile_update';

export interface VehicleCatalogueEntry {
  id: string;
  fileName: string;
  path: string;
  role: VehicleRole;
  spawned: boolean;
  /** Keep disabled until explicitly approved to wire into gameplay. */
  approved: boolean;
  triangleCount: number | null;
  sizeBytes: number | null;
  hasSeparateTurretAndGun: boolean | null;
  hasAnimations: boolean | null;
  animationNames: string[];
  nodeNames: string[];
  embeddedImages: number;
  loadStatus: 'missing' | 'failed' | 'loaded';
  flaggedReason?: string;
}

export const VEHICLE_SIZE_LIMIT_BYTES = 10 * 1024 * 1024; // 10 MB per model
export const VEHICLE_TRIANGLE_LIMIT = 60_000; // 60,000 triangles per model
export const VEHICLE_TOTAL_LIMIT_BYTES = 30 * 1024 * 1024; // 30 MB total for all tank .glb files

/**
 * Scanned vehicle catalogue (total: 15,982,332 bytes / 15.24 MB).
 * All 7 models are valid glTF v2 GLBs under 10 MB and under 60,000 triangles.
 * Only avc_mk1.glb is active (player tank across all loadouts and maps).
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
  },
  {
    id: 'avc_mk2',
    fileName: 'AVC_Mk2.glb',
    path: '/assets/tanks/AVC_Mk2.glb',
    role: 'future_enemy',
    spawned: false,
    approved: false,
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
  },
  {
    id: 'armored_vehicle_mk1',
    fileName: 'armored_vehicle_mk1.glb',
    path: '/assets/tanks/armored_vehicle_mk1.glb',
    role: 'future_enemy',
    spawned: false,
    approved: false,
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
  },
  {
    id: 'armored_vehicle_mk2_mobile',
    fileName: 'armored_vehicle_mk2_mobile.glb',
    path: '/assets/tanks/armored_vehicle_mk2_mobile.glb',
    role: 'future_enemy',
    spawned: false,
    approved: false,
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
  },
  {
    id: 'tank_destroyer',
    fileName: 'tank_destroyer.glb',
    path: '/assets/tanks/tank_destroyer.glb',
    role: 'missile_update',
    spawned: false,
    approved: false,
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
  },
  {
    id: 'anti_aircraft_mobile',
    fileName: 'anti_aircraft_mobile.glb',
    path: '/assets/tanks/anti_aircraft_mobile.glb',
    role: 'missile_update',
    spawned: false,
    approved: false,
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
  },
];

export function getApprovedPlayerVehicle(): VehicleCatalogueEntry | null {
  return (
    VEHICLE_CATALOGUE.find(
      (v) => v.role === 'player' && v.approved && v.loadStatus === 'loaded',
    ) ?? null
  );
}
