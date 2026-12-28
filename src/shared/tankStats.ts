// Pure shared tank stats and upgrade math (used by both client and server).
// No Three.js, DOM, Node, or Math.random allowed in this module.

export type TankLoadoutId = 'sandstorm' | 'viper' | 'ironclad';

export interface TankUpgrades {
  armor: number;
  speed: number;
  damage: number;
  reload: number;
}

export interface TankLoadout {
  id: TankLoadoutId;
  name: string;
  role: string;
  hullColor: string;
  camoAccent: string;
  turretColor: string;
  maxHp: number;
  speed: number;
  turnSpeed: number;
  reloadSeconds: number;
  damage: number;
}

export interface EffectiveTankStats {
  maxHp: number;
  speed: number;
  turnSpeed: number;
  reloadSeconds: number;
  damage: number;
}

export const MAX_UPGRADE_POINTS = 8;
export const MAX_STAT_UPGRADE = 4;

export const DEFAULT_UPGRADES: TankUpgrades = {
  armor: 2,
  speed: 2,
  damage: 2,
  reload: 2,
};

// Shared collision hitbox radius (copied exactly from IronjawEngine)
export const TANK_RADIUS = 2.55;

// Shared movement physics constants (copied exactly from IronjawEngine)
export const MOVEMENT_CONSTANTS = {
  inputDeadzone: 0.06,
  boostMinEnergy: 0.06,
  boostDrainRate: 0.4,
  boostRegenRate: 0.25,
  boostSpeedMult: 1.58,
  boostTurnMult: 2.45,
  normalTurnMult: 2.15,
  reverseAngleThreshold: Math.PI * 0.62,
  alignFactorMin: 0.45,
  accelRateNormal: 9.8,
  accelRateBoost: 13.8,
  turretTurnRate: 18,
  pitchDampRate: 14,
  minPitch: -0.35,
  maxPitch: 0.35,
  worldBoundMargin: 2.5,
} as const;

export const TANK_LOADOUTS: TankLoadout[] = [
  {
    id: 'sandstorm',
    name: 'M1 Sandstorm',
    role: 'Balanced MBT',
    hullColor: '#b5986f',
    camoAccent: '#7d6647',
    turretColor: '#a3875e',
    maxHp: 120,
    speed: 13.8,
    turnSpeed: 2.35,
    reloadSeconds: 1.05,
    damage: 38,
  },
  {
    id: 'viper',
    name: 'Viper Recon',
    role: 'Fast Flanker',
    hullColor: '#5c6650',
    camoAccent: '#394132',
    turretColor: '#4e5844',
    maxHp: 95,
    speed: 17.5,
    turnSpeed: 2.95,
    reloadSeconds: 0.78,
    damage: 29,
  },
  {
    id: 'ironclad',
    name: 'Ironclad Urban',
    role: 'Heavy Armor',
    hullColor: '#585c60',
    camoAccent: '#36393c',
    turretColor: '#484c50',
    maxHp: 155,
    speed: 11.4,
    turnSpeed: 1.95,
    reloadSeconds: 1.35,
    damage: 48,
  },
];

export function sanitizeUpgrades(raw: unknown): TankUpgrades {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_UPGRADES };
  }
  const src = raw as Partial<Record<keyof TankUpgrades, unknown>>;
  const clampStat = (v: unknown) => {
    const n = Math.floor(Number(v));
    if (!Number.isFinite(n)) return 0;
    return Math.max(0, Math.min(MAX_STAT_UPGRADE, n));
  };
  let armor = clampStat(src.armor);
  let speed = clampStat(src.speed);
  let damage = clampStat(src.damage);
  let reload = clampStat(src.reload);
  // Enforce fixed total point pool strictly so online matches stay fair
  let excess = armor + speed + damage + reload - MAX_UPGRADE_POINTS;
  if (excess > 0) {
    const keys: Array<'reload' | 'damage' | 'speed' | 'armor'> = ['reload', 'damage', 'speed', 'armor'];
    const vals: TankUpgrades = { armor, speed, damage, reload };
    for (const k of keys) {
      if (excess <= 0) break;
      const drop = Math.min(vals[k], excess);
      vals[k] -= drop;
      excess -= drop;
    }
    ({ armor, speed, damage, reload } = vals);
  }
  return { armor, speed, damage, reload };
}

export function getUpgradePointsUsed(u: TankUpgrades): number {
  return u.armor + u.speed + u.damage + u.reload;
}

export function getLoadout(id: TankLoadoutId): TankLoadout {
  return TANK_LOADOUTS.find((l) => l.id === id) || TANK_LOADOUTS[0];
}

export function computeEffectiveStats(loadout: TankLoadout, upgrades?: TankUpgrades): EffectiveTankStats {
  const u = sanitizeUpgrades(upgrades ?? DEFAULT_UPGRADES);
  return {
    maxHp: Math.round(loadout.maxHp * (1 + u.armor * 0.06)),
    speed: Number((loadout.speed * (1 + u.speed * 0.045)).toFixed(2)),
    turnSpeed: Number((loadout.turnSpeed * (1 + u.speed * 0.035)).toFixed(2)),
    reloadSeconds: Number((loadout.reloadSeconds * (1 - u.reload * 0.045)).toFixed(3)),
    damage: Math.round(loadout.damage * (1 + u.damage * 0.05)),
  };
}
