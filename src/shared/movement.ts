// Pure deterministic tank movement, collision, and netcode v2 protocol math.
// Shared by both client and authoritative server.
// No Three.js, DOM, Node, Math.random, or rendering-time APIs allowed here.

import type { SharedBoxObstacle } from './mapData.ts';
import { MOVEMENT_CONSTANTS, TANK_RADIUS, type EffectiveTankStats } from './tankStats.ts';

export const SERVER_TICK_HZ = 30;
export const FIXED_DT = 1 / SERVER_TICK_HZ;
export const SNAPSHOT_HZ = 20;
export const INPUT_SEND_HZ = 30;
export const MAX_INPUTS_PER_SEC = 40;
export const INPUT_TIMEOUT_MS = 2000;
export const LOCAL_RECONCILE_THRESHOLD_M = 1.0;

export interface TankMoveState {
  x: number;
  z: number;
  vx: number;
  vz: number;
  heading: number;
  turret: number;
  gunPitch: number;
  boostEnergy: number;
  boostActive: boolean;
}

export interface TankMoveInput {
  /** World-space Z desired movement (-1..1). */
  throttle: number;
  /** World-space X desired movement (-1..1). */
  steer: number;
  /** Desired turret yaw in radians. */
  turret: number;
  /** Desired gun pitch in radians. */
  gunPitch: number;
  /** Optional boost flag (defaults false when omitted). */
  boost?: boolean;
  /** Whether fire trigger is pressed. */
  firePressed: boolean;
}

export interface V2InputMessage {
  type: 'input';
  seq: number;
  t: number;
  throttle: number;
  steer: number;
  turret: number;
  gunPitch: number;
  firePressed: boolean;
  boost?: boolean;
}

export interface V2SnapshotPlayer {
  id: string;
  x: number;
  z: number;
  heading: number;
  turret: number;
  gunPitch: number;
  hp: number;
  lastSeq: number;
}

export interface V2SnapshotMessage {
  type: 'snap';
  tick: number;
  serverTime: number;
  players: V2SnapshotPlayer[];
}

export type InputValidationResult =
  | { ok: true; value: V2InputMessage }
  | { ok: false; reason: string };

export function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function normalizeAngle(a: number): number {
  let r = a % (Math.PI * 2);
  if (r > Math.PI) r -= Math.PI * 2;
  if (r < -Math.PI) r += Math.PI * 2;
  return r;
}

export function lerpAngle(a: number, b: number, t: number): number {
  const diff = Math.atan2(Math.sin(b - a), Math.cos(b - a));
  return normalizeAngle(a + diff * t);
}

/** Exact exponential damping equivalent to THREE.MathUtils.damp(a, b, lambda, dt). */
export function damp(a: number, b: number, lambda: number, dt: number): number {
  return a + (b - a) * (1 - Math.exp(-lambda * dt));
}

export function clampFixedDt(dt: number, maxDt = 0.05): number {
  if (!Number.isFinite(dt) || dt <= 0) return 0;
  return dt > maxDt ? maxDt : dt;
}

export function validateInputMessage(raw: unknown): InputValidationResult {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, reason: 'payload_not_object' };
  }
  const msg = raw as Record<string, unknown>;
  if (msg.type !== 'input') {
    return { ok: false, reason: 'wrong_type' };
  }

  const seq = msg.seq;
  if (typeof seq !== 'number' || !Number.isFinite(seq) || !Number.isInteger(seq) || seq < 0 || seq > 1_000_000_000) {
    return { ok: false, reason: 'invalid_seq' };
  }

  const t = msg.t;
  if (typeof t !== 'number' || !Number.isFinite(t) || t < 0 || t > 1e15) {
    return { ok: false, reason: 'invalid_t' };
  }

  const throttle = msg.throttle;
  if (typeof throttle !== 'number' || !Number.isFinite(throttle) || throttle < -1 || throttle > 1) {
    return { ok: false, reason: 'invalid_throttle' };
  }

  const steer = msg.steer;
  if (typeof steer !== 'number' || !Number.isFinite(steer) || steer < -1 || steer > 1) {
    return { ok: false, reason: 'invalid_steer' };
  }

  const turret = msg.turret;
  const maxYaw = Math.PI * 4;
  if (typeof turret !== 'number' || !Number.isFinite(turret) || turret < -maxYaw || turret > maxYaw) {
    return { ok: false, reason: 'invalid_turret' };
  }

  const gunPitch = msg.gunPitch;
  if (
    typeof gunPitch !== 'number' ||
    !Number.isFinite(gunPitch) ||
    gunPitch < MOVEMENT_CONSTANTS.minPitch ||
    gunPitch > MOVEMENT_CONSTANTS.maxPitch
  ) {
    return { ok: false, reason: 'invalid_gunPitch' };
  }

  if (typeof msg.firePressed !== 'boolean') {
    return { ok: false, reason: 'invalid_firePressed' };
  }

  if (msg.boost !== undefined && typeof msg.boost !== 'boolean') {
    return { ok: false, reason: 'invalid_boost' };
  }

  return {
    ok: true,
    value: {
      type: 'input',
      seq,
      t,
      throttle,
      steer,
      turret: normalizeAngle(turret),
      gunPitch,
      firePressed: msg.firePressed,
      boost: msg.boost === true,
    },
  };
}

export function resolveObstacleCollision(
  state: { x: number; z: number },
  obstacles: SharedBoxObstacle[],
  halfExtent: number,
  radius = TANK_RADIUS,
): void {
  const rSq = radius * radius;
  for (let i = 0; i < obstacles.length; i++) {
    const o = obstacles[i];
    const closestX = clamp(state.x, o.cx - o.hx, o.cx + o.hx);
    const closestZ = clamp(state.z, o.cz - o.hz, o.cz + o.hz);
    const dx = state.x - closestX;
    const dz = state.z - closestZ;
    const distSq = dx * dx + dz * dz;
    if (distSq < rSq) {
      const dist = Math.sqrt(distSq);
      if (dist > 0.001) {
        const push = radius - dist;
        state.x += (dx / dist) * push;
        state.z += (dz / dist) * push;
      } else {
        // Deep inside fallback: push outward along nearest axis
        const penX = o.hx + radius - Math.abs(state.x - o.cx);
        const penZ = o.hz + radius - Math.abs(state.z - o.cz);
        if (penX < penZ) state.x += state.x >= o.cx ? penX : -penX;
        else state.z += state.z >= o.cz ? penZ : -penZ;
      }
    }
  }
  const margin = MOVEMENT_CONSTANTS.worldBoundMargin;
  state.x = clamp(state.x, -halfExtent + margin, halfExtent - margin);
  state.z = clamp(state.z, -halfExtent + margin, halfExtent - margin);
}

/**
 * Deterministic single-tank movement step matching IronjawEngine exactly.
 * Pure math — mutates only the provided state object.
 */
export function stepTankMovement(
  state: TankMoveState,
  input: TankMoveInput,
  stats: EffectiveTankStats,
  obstacles: SharedBoxObstacle[],
  halfExtent: number,
  rawDt: number,
  radius = TANK_RADIUS,
): void {
  const dt = clampFixedDt(rawDt);
  if (dt <= 0) return;

  const inX = clamp(Number.isFinite(input.steer) ? input.steer : 0, -1, 1);
  const inZ = clamp(Number.isFinite(input.throttle) ? input.throttle : 0, -1, 1);
  const inputMag = Math.min(1, Math.hypot(inX, inZ));

  const wantBoost = input.boost === true;
  if (wantBoost && state.boostEnergy > MOVEMENT_CONSTANTS.boostMinEnergy && inputMag > 0.08) {
    state.boostActive = true;
    state.boostEnergy = Math.max(0, state.boostEnergy - dt * MOVEMENT_CONSTANTS.boostDrainRate);
  } else {
    state.boostActive = false;
    state.boostEnergy = Math.min(1, state.boostEnergy + dt * MOVEMENT_CONSTANTS.boostRegenRate);
  }

  let targetVx = 0;
  let targetVz = 0;
  if (inputMag > MOVEMENT_CONSTANTS.inputDeadzone) {
    const wantYaw = Math.atan2(inX, inZ);
    const diff = normalizeAngle(wantYaw - state.heading);
    const agileTurn =
      stats.turnSpeed * (state.boostActive ? MOVEMENT_CONSTANTS.boostTurnMult : MOVEMENT_CONSTANTS.normalTurnMult);

    let driveSign = 1;
    let turnTargetYaw = wantYaw;

    // Smart reverse when pushing back behind the hull (matches client peek-and-reverse)
    if (Math.abs(diff) > MOVEMENT_CONSTANTS.reverseAngleThreshold) {
      driveSign = -1;
      turnTargetYaw = wantYaw + Math.PI;
    }

    state.heading = lerpAngle(state.heading, turnTargetYaw, 1 - Math.exp(-agileTurn * dt));
    const alignFactor = Math.max(MOVEMENT_CONSTANTS.alignFactorMin, Math.abs(Math.cos(diff)));
    const maxSp =
      stats.speed * (state.boostActive ? MOVEMENT_CONSTANTS.boostSpeedMult : 1.0) * inputMag * alignFactor;
    targetVx = Math.sin(state.heading) * driveSign * maxSp;
    targetVz = Math.cos(state.heading) * driveSign * maxSp;
  }

  const accelRate = state.boostActive ? MOVEMENT_CONSTANTS.accelRateBoost : MOVEMENT_CONSTANTS.accelRateNormal;
  state.vx = damp(state.vx, targetVx, accelRate, dt);
  state.vz = damp(state.vz, targetVz, accelRate, dt);
  state.x += state.vx * dt;
  state.z += state.vz * dt;
  resolveObstacleCollision(state, obstacles, halfExtent, radius);

  const wantTurret = Number.isFinite(input.turret) ? normalizeAngle(input.turret) : state.turret;
  const wantPitch = clamp(
    Number.isFinite(input.gunPitch) ? input.gunPitch : state.gunPitch,
    MOVEMENT_CONSTANTS.minPitch,
    MOVEMENT_CONSTANTS.maxPitch,
  );
  state.turret = lerpAngle(state.turret, wantTurret, 1 - Math.exp(-MOVEMENT_CONSTANTS.turretTurnRate * dt));
  state.gunPitch = damp(state.gunPitch, wantPitch, MOVEMENT_CONSTANTS.pitchDampRate, dt);
}

/**
 * Deterministic tank-vs-tank solid hull separation matching IronjawEngine.
 */
export function resolveTankPairCollisions(
  tanks: Array<{ x: number; z: number; alive: boolean; movable?: boolean }>,
  obstacles: SharedBoxObstacle[],
  halfExtent: number,
  radius = TANK_RADIUS,
): void {
  const minDist = radius * 2;
  for (let i = 0; i < tanks.length; i++) {
    const a = tanks[i];
    if (!a.alive) continue;
    for (let j = i + 1; j < tanks.length; j++) {
      const b = tanks[j];
      if (!b.alive) continue;
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const dist = Math.hypot(dx, dz) || 0.001;
      if (dist < minDist) {
        const ov = (minDist - dist) * 0.5;
        const nx = dx / dist;
        const nz = dz / dist;
        if (a.movable !== false) {
          a.x -= nx * ov;
          a.z -= nz * ov;
          resolveObstacleCollision(a, obstacles, halfExtent, radius);
        }
        if (b.movable !== false) {
          b.x += nx * ov;
          b.z += nz * ov;
          resolveObstacleCollision(b, obstacles, halfExtent, radius);
        }
      }
    }
  }
}
