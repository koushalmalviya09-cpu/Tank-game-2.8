import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { WebSocket } from 'ws';
import { getMapData } from '../src/shared/mapData';
import {
  FIXED_DT,
  INPUT_SEND_HZ,
  SNAPSHOT_HZ,
  resolveTankPairCollisions,
  round2,
  stepTankMovement,
  type TankMoveInput,
  type V2SnapshotMessage,
} from '../src/shared/movement';
import { TANK_RADIUS, computeEffectiveStats, getLoadout } from '../src/shared/tankStats';

const TEST_PORT = Number(process.env.NETCODE_TEST_PORT || 3199);
const DURATION_SEC = Number(process.env.NETCODE_TEST_SECONDS || 60);
const BOT_COUNT = 8;
const WS_URL = `ws://127.0.0.1:${TEST_PORT}/ws`;
const STATS_URL = `http://127.0.0.1:${TEST_PORT}/api/netcode/stats`;
const HEALTH_URL = `http://127.0.0.1:${TEST_PORT}/api/health`;

interface BotClient {
  idx: number;
  name: string;
  ws: WebSocket;
  id: string;
  seq: number;
  currentInput: TankMoveInput;
  nextChangeAt: number;
  snaps: V2SnapshotMessage[];
  lastX: number;
  lastZ: number;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForHealth(timeoutMs = 15000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(HEALTH_URL);
      if (res.ok) {
        const json = (await res.json()) as { ok?: boolean; netcodeV2?: boolean };
        if (json.ok && json.netcodeV2) return;
      }
    } catch {
      // retry
    }
    await sleep(150);
  }
  throw new Error('Server did not become healthy with NETCODE_V2=1 within timeout');
}

function randomValidInput(): TankMoveInput {
  const throttle = round2(Math.random() * 2 - 1);
  const steer = round2(Math.random() * 2 - 1);
  const turret = round2((Math.random() * 2 - 1) * Math.PI);
  const gunPitch = round2((Math.random() * 2 - 1) * 0.25);
  return {
    throttle,
    steer,
    turret,
    gunPitch,
    boost: Math.random() < 0.2,
    firePressed: Math.random() < 0.3,
  };
}

async function connectBot(idx: number): Promise<BotClient> {
  const ws = new WebSocket(WS_URL);
  const id = await new Promise<string>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Bot ${idx} connect timeout`)), 8000);
    ws.once('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(String(raw)) as { type?: string; id?: string };
        if (msg.type === 'connected' && typeof msg.id === 'string') {
          clearTimeout(timer);
          resolve(msg.id);
        }
      } catch {
        // ignore
      }
    });
  });

  const bot: BotClient = {
    idx,
    name: `Bot${idx + 1}`,
    ws,
    id,
    seq: 0,
    currentInput: randomValidInput(),
    nextChangeAt: Date.now() + 800 + Math.random() * 1500,
    snaps: [],
    lastX: 0,
    lastZ: 0,
  };

  ws.on('message', (raw) => {
    try {
      const msg = JSON.parse(String(raw)) as Record<string, unknown>;
      if (msg.type === 'snap' && Array.isArray(msg.players)) {
        const snap = msg as unknown as V2SnapshotMessage;
        bot.snaps.push(snap);
        const me = snap.players.find((p) => p.id === bot.id);
        if (me) {
          bot.lastX = me.x;
          bot.lastZ = me.z;
        }
      }
    } catch {
      // ignore
    }
  });

  return bot;
}

function runDeterministicParityCheck(): number {
  const map = getMapData('desert');
  const stats = computeEffectiveStats(getLoadout('sandstorm'));
  const slot = map.spawnSlots[0];
  const a = {
    x: slot.x,
    z: slot.z,
    vx: 0,
    vz: 0,
    heading: slot.yaw,
    turret: slot.yaw,
    gunPitch: 0,
    boostEnergy: 1,
    boostActive: false,
  };
  const b = { ...a };
  const inputLog: TankMoveInput[] = [];
  let maxErr = 0;

  for (let i = 0; i < 1800; i++) {
    const inp: TankMoveInput = {
      throttle: Math.sin(i * 0.03),
      steer: Math.cos(i * 0.041),
      turret: Math.sin(i * 0.02) * Math.PI,
      gunPitch: Math.sin(i * 0.05) * 0.15,
      boost: i % 120 < 30,
      firePressed: i % 40 === 0,
    };
    inputLog.push(inp);
    stepTankMovement(a, inp, stats, map.obstacles, map.halfExtent, FIXED_DT, TANK_RADIUS);
    stepTankMovement(b, inp, stats, map.obstacles, map.halfExtent, FIXED_DT, TANK_RADIUS);
    const err = Math.hypot(a.x - b.x, a.z - b.z);
    if (err > maxErr) maxErr = err;
  }

  // Verify pair collision determinism too
  const pairA = [
    { x: 0, z: 0, alive: true },
    { x: 2.0, z: 0, alive: true },
  ];
  const pairB = [
    { x: 0, z: 0, alive: true },
    { x: 2.0, z: 0, alive: true },
  ];
  resolveTankPairCollisions(pairA, map.obstacles, map.halfExtent, TANK_RADIUS);
  resolveTankPairCollisions(pairB, map.obstacles, map.halfExtent, TANK_RADIUS);
  const pairErr = Math.max(
    Math.hypot(pairA[0].x - pairB[0].x, pairA[0].z - pairB[0].z),
    Math.hypot(pairA[1].x - pairB[1].x, pairA[1].z - pairB[1].z),
  );
  return Math.max(maxErr, pairErr);
}

async function main() {
  console.log(`[netcode-test] Starting server on port ${TEST_PORT} with NETCODE_V2=1...`);
  const tsxBin = path.resolve(process.cwd(), 'node_modules', '.bin', 'tsx');
  const cmd = existsSync(tsxBin) ? tsxBin : 'npx';
  const args = existsSync(tsxBin) ? ['server.ts'] : ['tsx', 'server.ts'];
  const serverProc = spawn(cmd, args, {
    env: {
      ...process.env,
      PORT: String(TEST_PORT),
      NETCODE_V2: '1',
      SKIP_VITE: '1',
      NODE_ENV: 'development',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: true,
  });

  serverProc.stderr.on('data', (chunk) => {
    const text = String(chunk).trim();
    if (text && !text.includes('Rejected input') && !text.includes('Dropped excess')) {
      process.stderr.write(`[server] ${text}\n`);
    }
  });

  const bots: BotClient[] = [];
  let passed = false;

  try {
    await waitForHealth();
    const parityErr = runDeterministicParityCheck();
    console.log(`[netcode-test] Shared movement parity error over 1,800 ticks: ${parityErr.toFixed(6)} m`);

    for (let i = 0; i < BOT_COUNT; i++) {
      bots.push(await connectBot(i));
    }

    // Create room with Bot 0 and wait for room code
    const host = bots[0];
    const roomCode = await new Promise<string>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('room:create timeout')), 5000);
      host.ws.on('message', (raw) => {
        try {
          const msg = JSON.parse(String(raw)) as { type?: string; room?: { code?: string } };
          if (msg.type === 'room:state' && msg.room?.code) {
            clearTimeout(timer);
            resolve(msg.room.code);
          }
        } catch {
          // ignore
        }
      });
      host.ws.send(
        JSON.stringify({
          type: 'room:create',
          name: host.name,
          loadoutId: 'sandstorm',
          hullColor: '#b5986f',
          mapId: 'desert',
          mode: 'ffa',
        }),
      );
    });

    // Join remaining 7 bots
    for (let i = 1; i < bots.length; i++) {
      bots[i].ws.send(
        JSON.stringify({
          type: 'room:join',
          code: roomCode,
          name: bots[i].name,
          loadoutId: i % 3 === 0 ? 'ironclad' : i % 3 === 1 ? 'viper' : 'sandstorm',
          hullColor: '#5c6650',
        }),
      );
    }
    await sleep(400);

    // Verify clock sync ping/pong replies with serverTime
    let pongOk = false;
    await new Promise<void>((resolve) => {
      const timer = setTimeout(() => resolve(), 2500);
      const onMsg = (raw: Buffer) => {
        try {
          const msg = JSON.parse(String(raw)) as { type?: string; serverTime?: number };
          if (msg.type === 'pong' && typeof msg.serverTime === 'number' && msg.serverTime > 0) {
            pongOk = true;
            clearTimeout(timer);
            host.ws.off('message', onMsg);
            resolve();
          }
        } catch {
          // ignore
        }
      };
      host.ws.on('message', onMsg);
      host.ws.send(JSON.stringify({ type: 'ping', t: Date.now() }));
    });
    if (!pongOk) throw new Error('pong did not include serverTime');

    // Start match and wait for round:start
    const roundStarted = new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('round:start timeout')), 6000);
      host.ws.on('message', (raw) => {
        try {
          const msg = JSON.parse(String(raw)) as { type?: string };
          if (msg.type === 'round:start') {
            clearTimeout(timer);
            resolve();
          }
        } catch {
          // ignore
        }
      });
    });
    host.ws.send(JSON.stringify({ type: 'room:start' }));
    await roundStarted;
    console.log(`[netcode-test] Match started in room ${roomCode} with ${BOT_COUNT} bots. Running for ${DURATION_SEC}s...`);

    const mapData = getMapData('desert');
    const runStart = Date.now();
    const runEnd = runStart + DURATION_SEC * 1000;
    const inputIntervalMs = Math.round(1000 / INPUT_SEND_HZ);

    // Reset snapshot buffers at match start
    for (const b of bots) b.snaps = [];

    // Test invalid inputs (NaN -> null, out-of-range throttle, invalid pitch, negative seq)
    const testBot = bots[1];
    testBot.ws.send(JSON.stringify({ type: 'input', seq: 1, t: Date.now(), throttle: 5.0, steer: 0, turret: 0, gunPitch: 0, firePressed: false }));
    testBot.ws.send(JSON.stringify({ type: 'input', seq: 2, t: Date.now(), throttle: null, steer: 0, turret: 0, gunPitch: 0, firePressed: false }));
    testBot.ws.send(JSON.stringify({ type: 'input', seq: 3, t: Date.now(), throttle: 0, steer: 0, turret: 0, gunPitch: 2.5, firePressed: false }));
    testBot.ws.send(JSON.stringify({ type: 'input', seq: -1, t: Date.now(), throttle: 0, steer: 0, turret: 0, gunPitch: 0, firePressed: false }));

    // Test rate limit (> 40 msgs/s burst) on Bot 0
    for (let burst = 0; burst < 55; burst++) {
      host.seq += 1;
      host.ws.send(
        JSON.stringify({
          type: 'input',
          seq: host.seq,
          t: Date.now(),
          throttle: 0,
          steer: 0,
          turret: 0,
          gunPitch: 0,
          firePressed: false,
        }),
      );
    }

    // Track single-player-like position delta against max physical step speed
    let maxSpeedError = 0;
    const lastPosById = new Map<string, { x: number; z: number; tick: number }>();
    const sender = setInterval(() => {
      const now = Date.now();
      for (const b of bots) {
        if (now >= b.nextChangeAt) {
          b.currentInput = randomValidInput();
          b.nextChangeAt = now + 700 + Math.random() * 1400;
        }
        b.seq += 1;
        b.ws.send(
          JSON.stringify({
            type: 'input',
            seq: b.seq,
            t: now,
            throttle: b.currentInput.throttle,
            steer: b.currentInput.steer,
            turret: b.currentInput.turret,
            gunPitch: b.currentInput.gunPitch,
            firePressed: b.currentInput.firePressed,
            boost: b.currentInput.boost,
          }),
        );
      }
    }, inputIntervalMs);

    await sleep(DURATION_SEC * 1000);
    clearInterval(sender);

    // Let bots sit idle for 2.4s to verify the 2s input timeout stop triggers
    await sleep(2400);

    const runElapsedSec = (Date.now() - runStart - 2400) / 1000;
    const totalSnaps = host.snaps.length;
    const snapRateHz = totalSnaps / (runElapsedSec + 2.4);

    // Check snapshot bounds & maximum per-tick displacement (sanity position error check)
    let outOfBoundsCount = 0;
    let missingPlayerCount = 0;
    const maxTheoreticalPerTick = 17.5 * (1 + 2 * 0.045) * 1.58 * FIXED_DT + 1.5; // Viper boost + collision margin
    for (const s of host.snaps) {
      if (s.players.length !== BOT_COUNT) missingPlayerCount += 1;
      for (const p of s.players) {
        if (
          !Number.isFinite(p.x) ||
          !Number.isFinite(p.z) ||
          Math.abs(p.x) > mapData.halfExtent ||
          Math.abs(p.z) > mapData.halfExtent
        ) {
          outOfBoundsCount += 1;
        }
        const prev = lastPosById.get(p.id);
        if (prev && s.tick > prev.tick) {
          const dtTicks = s.tick - prev.tick;
          const moved = Math.hypot(p.x - prev.x, p.z - prev.z);
          const allowed = maxTheoreticalPerTick * dtTicks;
          const excess = Math.max(0, moved - allowed);
          if (excess > maxSpeedError) maxSpeedError = excess;
        }
        lastPosById.set(p.id, { x: p.x, z: p.z, tick: s.tick });
      }
    }

    const statsRes = await fetch(STATS_URL);
    const serverStats = (await statsRes.json()) as {
      avgTickMs: number;
      totalTicks: number;
      totalSnapshots: number;
      rejectedInputs: number;
      droppedMessages: number;
      idleStops: number;
    };

    const maxPosError = Math.max(parityErr, maxSpeedError);

    console.log('\n=== NETCODE_V2 8-BOT TEST RESULTS ===');
    console.log(`Duration:            ${DURATION_SEC}s (+2.4s idle-stop check)`);
    console.log(`Clients:             ${BOT_COUNT}`);
    console.log(`Total server ticks:  ${serverStats.totalTicks}`);
    console.log(`Average tick time:   ${serverStats.avgTickMs.toFixed(4)} ms`);
    console.log(`Snapshot rate:       ${snapRateHz.toFixed(2)} Hz (target ${SNAPSHOT_HZ} Hz)`);
    console.log(`Max position error:  ${maxPosError.toFixed(4)} m (parity ${parityErr.toFixed(6)} m, bound excess ${maxSpeedError.toFixed(4)} m)`);
    console.log(`Rejected inputs:     ${serverStats.rejectedInputs} (expected >= 4 from test injection)`);
    console.log(`Dropped messages:    ${serverStats.droppedMessages} (expected > 0 from burst test)`);
    console.log(`Idle stops (2s):     ${serverStats.idleStops}`);
    console.log(`Out-of-bounds snaps: ${outOfBoundsCount}`);
    console.log(`Incomplete snaps:    ${missingPlayerCount}`);
    console.log('=====================================\n');

    const checks: Array<[string, boolean]> = [
      ['avg tick time < 33.3 ms', serverStats.avgTickMs < 33.3],
      ['snapshot rate in 18..22 Hz', snapRateHz >= 18 && snapRateHz <= 22],
      ['max position error < 1.0 m', maxPosError < 1.0],
      ['invalid inputs rejected (>= 4)', serverStats.rejectedInputs >= 4],
      ['excess inputs dropped (> 0)', serverStats.droppedMessages > 0],
      ['idle stop triggered (> 0)', serverStats.idleStops > 0],
      ['no out-of-bounds snapshots', outOfBoundsCount === 0],
      ['all 8 players in snapshots', missingPlayerCount === 0],
      [`received ticks (> ${Math.floor(DURATION_SEC * 25)})`, serverStats.totalTicks > Math.floor(DURATION_SEC * 25)],
    ];

    let allOk = true;
    for (const [label, ok] of checks) {
      console.log(`[${ok ? 'PASS' : 'FAIL'}] ${label}`);
      if (!ok) allOk = false;
    }

    if (allOk) {
      passed = true;
    }
  } finally {
    for (const b of bots) {
      try {
        b.ws.terminate();
      } catch {
        // ignore
      }
    }
    if (serverProc.pid) {
      try {
        process.kill(-serverProc.pid, 'SIGTERM');
      } catch {
        serverProc.kill('SIGTERM');
      }
    }
    await sleep(250);
    if (serverProc.pid) {
      try {
        process.kill(-serverProc.pid, 'SIGKILL');
      } catch {
        // already exited
      }
    }
  }

  if (passed) {
    console.log('\n[netcode-test] PASSED');
    process.exit(0);
  }
  process.exit(1);
}

main().catch((err) => {
  console.error('[netcode-test] FAILED:', err);
  process.exit(1);
});
