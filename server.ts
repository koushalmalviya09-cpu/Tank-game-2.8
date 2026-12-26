import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { WebSocket, WebSocketServer } from 'ws';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

type RoomPhase = 'lobby' | 'countdown' | 'playing' | 'finished';
type LoadoutId = 'sandstorm' | 'viper' | 'ironclad';
type MapId = 'desert' | 'alpine' | 'valley';
type MatchMode = 'ffa' | 'team';
type TeamSize = 2 | 4;
type TeamId = 'blue' | 'red';
type VoiceChannel = 'all' | 'team';

interface TankUpgradesRecord {
  armor: number;
  speed: number;
  damage: number;
  reload: number;
}

interface VoicePeerRecord {
  id: string;
  muted: boolean;
  speaking: boolean;
  channel: VoiceChannel;
}

interface RoomPlayerRecord {
  id: string;
  name: string;
  loadoutId: LoadoutId;
  hullColor: string;
  upgrades: TankUpgradesRecord;
  team: TeamId | null;
  x: number;
  z: number;
  vx: number;
  vz: number;
  hullYaw: number;
  turretYaw: number;
  pitch: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  kills: number;
  deaths: number;
  damageDealt: number;
  score: number;
  seq: number;
  spawnEpoch: number;
}

interface RoomRecord {
  code: string;
  hostId: string;
  phase: RoomPhase;
  roundSeconds: number;
  targetKills: number;
  fillBots: boolean;
  mapId: MapId;
  mode: MatchMode;
  teamSize: TeamSize;
  teamKills: { blue: number; red: number };
  settingsVersion: number;
  countdownEndsAt: number | null;
  startedAt: number | null;
  seed: number;
  players: Map<string, RoomPlayerRecord>;
  sockets: Map<string, WebSocket>;
  voicePeers: Map<string, VoicePeerRecord>;
  recentKills: Map<string, number>;
  lastHitAt: Map<string, number>;
  countdownTimer: ReturnType<typeof setTimeout> | null;
  roundTimer: ReturnType<typeof setTimeout> | null;
  emptyTimer: ReturnType<typeof setTimeout> | null;
}

const rooms = new Map<string, RoomRecord>();
const clientMeta = new WeakMap<WebSocket, { id: string; roomCode: string | null }>();

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const MAX_PLAYERS = 8;
const ROUND_SECONDS = 180;
const TARGET_KILLS = 15;

const SPAWN_SLOTS: Array<{ x: number; z: number; yaw: number }> = [
  { x: -82, z: -64, yaw: Math.PI * 0.25 },
  { x: 82, z: 64, yaw: -Math.PI * 0.75 },
  { x: 82, z: -64, yaw: -Math.PI * 0.25 },
  { x: -82, z: 64, yaw: Math.PI * 0.75 },
  { x: 0, z: -92, yaw: 0 },
  { x: 0, z: 92, yaw: Math.PI },
  { x: -92, z: 0, yaw: Math.PI * 0.5 },
  { x: 92, z: 0, yaw: -Math.PI * 0.5 },
];

const TEAM_SPAWN_BLUE: Array<{ x: number; z: number; yaw: number }> = [
  { x: -82, z: -56, yaw: Math.PI * 0.35 },
  { x: -82, z: 56, yaw: Math.PI * 0.65 },
  { x: -96, z: -18, yaw: Math.PI * 0.5 },
  { x: -96, z: 18, yaw: Math.PI * 0.5 },
];

const TEAM_SPAWN_RED: Array<{ x: number; z: number; yaw: number }> = [
  { x: 82, z: 56, yaw: -Math.PI * 0.65 },
  { x: 82, z: -56, yaw: -Math.PI * 0.35 },
  { x: 96, z: 18, yaw: -Math.PI * 0.5 },
  { x: 96, z: -18, yaw: -Math.PI * 0.5 },
];

const ALPINE_SPAWN_BLUE: Array<{ x: number; z: number; yaw: number }> = [
  { x: -64, z: -88, yaw: 0.25 },
  { x: 0, z: -92, yaw: 0 },
  { x: 64, z: -88, yaw: -0.25 },
  { x: -28, z: -78, yaw: 0.1 },
];

const ALPINE_SPAWN_RED: Array<{ x: number; z: number; yaw: number }> = [
  { x: 64, z: 88, yaw: Math.PI - 0.25 },
  { x: 0, z: 92, yaw: Math.PI },
  { x: -64, z: 88, yaw: Math.PI + 0.25 },
  { x: 28, z: 78, yaw: Math.PI + 0.1 },
];

const VALLEY_SPAWN_SLOTS: Array<{ x: number; z: number; yaw: number }> = [
  { x: -135, z: -85, yaw: Math.PI * 0.3 },
  { x: 135, z: 75, yaw: -Math.PI * 0.7 },
  { x: 135, z: -85, yaw: -Math.PI * 0.3 },
  { x: -135, z: 75, yaw: Math.PI * 0.7 },
  { x: 0, z: -175, yaw: 0 },
  { x: 0, z: 215, yaw: Math.PI },
  { x: -210, z: 0, yaw: Math.PI * 0.5 },
  { x: 210, z: 0, yaw: -Math.PI * 0.5 },
];

const VALLEY_SPAWN_BLUE: Array<{ x: number; z: number; yaw: number }> = [
  { x: -210, z: -48, yaw: Math.PI * 0.45 },
  { x: -210, z: 48, yaw: Math.PI * 0.55 },
  { x: -145, z: -110, yaw: Math.PI * 0.32 },
  { x: -145, z: 110, yaw: Math.PI * 0.68 },
];

const VALLEY_SPAWN_RED: Array<{ x: number; z: number; yaw: number }> = [
  { x: 210, z: 48, yaw: -Math.PI * 0.55 },
  { x: 210, z: -48, yaw: -Math.PI * 0.45 },
  { x: 145, z: 110, yaw: -Math.PI * 0.68 },
  { x: 145, z: -110, yaw: -Math.PI * 0.32 },
];

const ALPINE_SPAWN_SLOTS: Array<{ x: number; z: number; yaw: number }> = [
  { x: -64, z: -88, yaw: 0.25 },
  { x: 64, z: 88, yaw: Math.PI - 0.25 },
  { x: 64, z: -88, yaw: -0.25 },
  { x: -64, z: 88, yaw: Math.PI + 0.25 },
  { x: 0, z: -92, yaw: 0 },
  { x: 0, z: 92, yaw: Math.PI },
  { x: -28, z: -78, yaw: 0.1 },
  { x: 28, z: 78, yaw: Math.PI + 0.1 },
];

function spawnSlotsForMap(mapId: MapId) {
  if (mapId === 'valley') return VALLEY_SPAWN_SLOTS;
  if (mapId === 'alpine') return ALPINE_SPAWN_SLOTS;
  return SPAWN_SLOTS;
}

function teamSpawnSlotsForMap(mapId: MapId, team: TeamId) {
  if (mapId === 'valley') return team === 'blue' ? VALLEY_SPAWN_BLUE : VALLEY_SPAWN_RED;
  if (mapId === 'alpine') return team === 'blue' ? ALPINE_SPAWN_BLUE : ALPINE_SPAWN_RED;
  return team === 'blue' ? TEAM_SPAWN_BLUE : TEAM_SPAWN_RED;
}

function pickBalancedTeam(room: RoomRecord): TeamId {
  let blue = 0;
  let red = 0;
  for (const p of room.players.values()) {
    if (p.team === 'blue') blue += 1;
    else if (p.team === 'red') red += 1;
  }
  return blue <= red ? 'blue' : 'red';
}

function ensureRoomTeams(room: RoomRecord) {
  if (room.mode === 'ffa') {
    for (const p of room.players.values()) {
      p.team = null;
    }
    return;
  }
  const arr = Array.from(room.players.values());
  let blue = arr.filter((p) => p.team === 'blue').length;
  let red = arr.filter((p) => p.team === 'red').length;
  for (const p of arr) {
    if (p.team !== 'blue' && p.team !== 'red') {
      if (blue <= red) {
        p.team = 'blue';
        blue += 1;
      } else {
        p.team = 'red';
        red += 1;
      }
    }
  }
}

function balanceRoomTeams(room: RoomRecord) {
  const arr = Array.from(room.players.values());
  arr.forEach((p, idx) => {
    p.team = idx % 2 === 0 ? 'blue' : 'red';
  });
}

function makeRoomCode(): string {
  for (let attempt = 0; attempt < 24; attempt++) {
    let code = '';
    for (let i = 0; i < 4; i++) {
      code += CODE_CHARS[crypto.randomInt(0, CODE_CHARS.length)];
    }
    if (!rooms.has(code)) return code;
  }
  return crypto.randomBytes(3).toString('hex').toUpperCase().slice(0, 5);
}

function cleanName(raw: unknown): string {
  if (typeof raw !== 'string') return 'Ranger';
  const s = raw.replace(/[^\w\s\-']/g, '').trim().slice(0, 14);
  return s || 'Ranger';
}

function cleanLoadout(raw: unknown): LoadoutId {
  if (raw === 'viper' || raw === 'ironclad') return raw;
  return 'sandstorm';
}

function cleanMapId(raw: unknown): MapId {
  if (raw === 'alpine' || raw === 'valley') return raw;
  return 'desert';
}

function cleanMode(raw: unknown): MatchMode {
  return raw === 'team' ? 'team' : 'ffa';
}

function cleanTeamSize(raw: unknown): TeamSize {
  return Number(raw) === 2 ? 2 : 4;
}

function cleanTeam(raw: unknown): TeamId {
  return raw === 'red' ? 'red' : 'blue';
}

function cleanChannel(raw: unknown): VoiceChannel {
  return raw === 'team' ? 'team' : 'all';
}

function sanitizeUpgrades(raw: unknown): TankUpgradesRecord {
  if (!raw || typeof raw !== 'object') {
    return { armor: 2, speed: 2, damage: 2, reload: 2 };
  }
  const src = raw as Partial<Record<keyof TankUpgradesRecord, unknown>>;
  const clamp = (v: unknown) => {
    const n = Math.floor(Number(v));
    if (!Number.isFinite(n)) return 0;
    return Math.max(0, Math.min(4, n));
  };
  let armor = clamp(src.armor);
  let speed = clamp(src.speed);
  let damage = clamp(src.damage);
  let reload = clamp(src.reload);
  let excess = armor + speed + damage + reload - 8;
  if (excess > 0) {
    const vals: TankUpgradesRecord = { armor, speed, damage, reload };
    const order: Array<keyof TankUpgradesRecord> = ['reload', 'damage', 'speed', 'armor'];
    for (const k of order) {
      if (excess <= 0) break;
      const drop = Math.min(vals[k], excess);
      vals[k] -= drop;
      excess -= drop;
    }
    armor = vals.armor;
    speed = vals.speed;
    damage = vals.damage;
    reload = vals.reload;
  }
  return { armor, speed, damage, reload };
}

function roomMaxPlayers(room: RoomRecord): number {
  return room.mode === 'team' ? room.teamSize * 2 : MAX_PLAYERS;
}

function baseHpForLoadout(id: LoadoutId): number {
  if (id === 'viper') return 95;
  if (id === 'ironclad') return 155;
  return 120;
}

function maxHpForLoadout(id: LoadoutId, upgrades?: TankUpgradesRecord): number {
  const u = sanitizeUpgrades(upgrades);
  return Math.round(baseHpForLoadout(id) * (1 + u.armor * 0.06));
}

function baseDamageForLoadout(id: LoadoutId): number {
  if (id === 'viper') return 29;
  if (id === 'ironclad') return 48;
  return 38;
}

function maxDamageForLoadout(id: LoadoutId, upgrades?: TankUpgradesRecord): number {
  const u = sanitizeUpgrades(upgrades);
  const upgraded = Math.round(baseDamageForLoadout(id) * (1 + u.damage * 0.05));
  // Allow overcharge pickup multiplier (1.45x) + small rounding buffer
  return Math.ceil(upgraded * 1.45) + 4;
}

function cleanHex(raw: unknown, fallback: string): string {
  if (typeof raw === 'string' && /^#[0-9a-fA-F]{6}$/.test(raw)) return raw;
  return fallback;
}

function safeNum(raw: unknown, fallback = 0, min = -5000, max = 5000): number {
  const n = typeof raw === 'number' && Number.isFinite(raw) ? raw : fallback;
  return n < min ? min : n > max ? max : n;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function send(ws: WebSocket, payload: Record<string, unknown>) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function broadcast(room: RoomRecord, payload: Record<string, unknown>, excludeId?: string) {
  const data = JSON.stringify(payload);
  for (const [id, ws] of room.sockets) {
    if (excludeId && id === excludeId) continue;
    if (ws.readyState === WebSocket.OPEN) ws.send(data);
  }
}

function broadcastVoicePeers(room: RoomRecord) {
  broadcast(room, {
    type: 'voice:peers',
    peers: Array.from(room.voicePeers.values()),
  });
}

function serializeRoom(room: RoomRecord) {
  return {
    code: room.code,
    hostId: room.hostId,
    phase: room.phase,
    roundSeconds: room.roundSeconds,
    targetKills: room.targetKills,
    fillBots: room.fillBots,
    mapId: room.mapId,
    mode: room.mode,
    teamSize: room.teamSize,
    teamKills: { ...room.teamKills },
    settingsVersion: room.settingsVersion,
    countdownEndsAt: room.countdownEndsAt,
    startedAt: room.startedAt,
    seed: room.seed,
    players: Array.from(room.players.values()),
  };
}

function clearTimers(room: RoomRecord) {
  if (room.countdownTimer) {
    clearTimeout(room.countdownTimer);
    room.countdownTimer = null;
  }
  if (room.roundTimer) {
    clearTimeout(room.roundTimer);
    room.roundTimer = null;
  }
  if (room.emptyTimer) {
    clearTimeout(room.emptyTimer);
    room.emptyTimer = null;
  }
}

function resetPlayersForMatch(room: RoomRecord, bumpEpoch = true) {
  const arr = Array.from(room.players.values());
  room.teamKills = { blue: 0, red: 0 };
  if (room.mode === 'team') ensureRoomTeams(room);
  const ffaSlots = spawnSlotsForMap(room.mapId);
  let blueIdx = 0;
  let redIdx = 0;

  arr.forEach((p, idx) => {
    let slot = ffaSlots[idx % ffaSlots.length];
    if (room.mode === 'team' && (p.team === 'blue' || p.team === 'red')) {
      const teamSlots = teamSpawnSlotsForMap(room.mapId, p.team);
      const tIdx = p.team === 'blue' ? blueIdx++ : redIdx++;
      slot = teamSlots[tIdx % teamSlots.length];
    }
    p.x = slot.x;
    p.z = slot.z;
    p.vx = 0;
    p.vz = 0;
    p.hullYaw = slot.yaw;
    p.turretYaw = slot.yaw;
    p.pitch = 0;
    p.maxHp = maxHpForLoadout(p.loadoutId, p.upgrades);
    p.hp = p.maxHp;
    p.alive = true;
    p.kills = 0;
    p.deaths = 0;
    p.damageDealt = 0;
    p.score = 0;
    p.seq = 0;
    if (bumpEpoch) p.spawnEpoch += 1;
  });
}

function leaveRoom(ws: WebSocket) {
  const meta = clientMeta.get(ws);
  if (!meta || !meta.roomCode) return;
  const room = rooms.get(meta.roomCode);
  meta.roomCode = null;
  if (!room) return;

  room.players.delete(meta.id);
  room.sockets.delete(meta.id);
  room.lastHitAt.delete(meta.id);
  room.recentKills.delete(meta.id);
  const hadVoice = room.voicePeers.delete(meta.id);

  if (room.players.size === 0) {
    clearTimers(room);
    room.emptyTimer = setTimeout(() => {
      if (room.players.size === 0) rooms.delete(room.code);
    }, 120_000);
    return;
  }

  if (room.hostId === meta.id) {
    const nextHost = room.players.keys().next().value;
    if (nextHost) {
      room.hostId = nextHost;
      const nextName = room.players.get(nextHost)?.name || 'Commander';
      broadcast(room, { type: 'room:notice', message: `${nextName} is now the room host.` });
    }
  }

  broadcast(room, { type: 'player:left', id: meta.id });
  if (hadVoice) broadcastVoicePeers(room);
  broadcast(room, { type: 'room:state', room: serializeRoom(room) });
}

function endMatch(room: RoomRecord, winningTeam?: TeamId | null) {
  if (room.roundTimer) {
    clearTimeout(room.roundTimer);
    room.roundTimer = null;
  }
  room.phase = 'finished';
  let winner: TeamId | null = winningTeam ?? null;
  if (room.mode === 'team' && !winner) {
    if (room.teamKills.blue > room.teamKills.red) winner = 'blue';
    else if (room.teamKills.red > room.teamKills.blue) winner = 'red';
  }
  const results = Array.from(room.players.values()).sort((a, b) =>
    b.kills !== a.kills ? b.kills - a.kills : b.score - a.score,
  );
  broadcast(room, {
    type: 'round:end',
    results,
    mode: room.mode,
    teamKills: { ...room.teamKills },
    winningTeam: winner,
  });
  broadcast(room, { type: 'room:state', room: serializeRoom(room) });
}

async function startServer() {
  const app = express();
  app.use(express.json());
  app.use('/api', (_req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    if (_req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, rooms: rooms.size });
  });

  app.get('/api/rooms/:code', (req, res) => {
    const code = String(req.params.code || '').toUpperCase().trim();
    if (!/^[A-Z0-9]{4,8}$/.test(code)) {
      res.status(400).json({ exists: false, error: 'Invalid room code' });
      return;
    }
    const room = rooms.get(code);
    if (!room) {
      res.status(404).json({ exists: false });
      return;
    }
    res.json({
      exists: true,
      code: room.code,
      phase: room.phase,
      mode: room.mode,
      teamSize: room.teamSize,
      mapId: room.mapId,
      playerCount: room.players.size,
      maxPlayers: roomMaxPlayers(room),
    });
  });

  const server = http.createServer(app);
  // Disable perMessageDeflate to cut serialization/CPU latency on frequent 33Hz tank updates
  const wss = new WebSocketServer({ noServer: true, perMessageDeflate: false, maxPayload: 64 * 1024 });

  server.on('upgrade', (req, socket, head) => {
    try {
      const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
      if (url.pathname === '/ws') {
        if ('setNoDelay' in socket && typeof socket.setNoDelay === 'function') {
          socket.setNoDelay(true);
        }
        wss.handleUpgrade(req, socket, head, (ws) => {
          wss.emit('connection', ws, req);
        });
      }
    } catch {
      socket.destroy();
    }
  });

  wss.on('connection', (ws) => {
    const id = crypto.randomUUID().slice(0, 10);
    clientMeta.set(ws, { id, roomCode: null });
    send(ws, { type: 'connected', id });

    ws.on('message', (raw) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(raw));
      } catch {
        return;
      }

      const meta = clientMeta.get(ws);
      if (!meta || typeof msg.type !== 'string') return;

      switch (msg.type) {
        case 'ping': {
          send(ws, { type: 'pong', t: typeof msg.t === 'number' && Number.isFinite(msg.t) ? msg.t : 0 });
          break;
        }

        case 'room:create': {
          leaveRoom(ws);
          const code = makeRoomCode();
          const mapId = cleanMapId(msg.mapId);
          const mode = cleanMode(msg.mode);
          const teamSize = cleanTeamSize(msg.teamSize);
          const loadoutId = cleanLoadout(msg.loadoutId);
          const upgrades = sanitizeUpgrades(msg.upgrades);
          const maxHp = maxHpForLoadout(loadoutId, upgrades);
          const team: TeamId | null = mode === 'team' ? 'blue' : null;
          const slot = mode === 'team' ? teamSpawnSlotsForMap(mapId, 'blue')[0] : spawnSlotsForMap(mapId)[0];
          const player: RoomPlayerRecord = {
            id: meta.id,
            name: cleanName(msg.name),
            loadoutId,
            hullColor: cleanHex(msg.hullColor, '#b5986f'),
            upgrades,
            team,
            x: slot.x,
            z: slot.z,
            vx: 0,
            vz: 0,
            hullYaw: slot.yaw,
            turretYaw: slot.yaw,
            pitch: 0,
            hp: maxHp,
            maxHp,
            alive: true,
            kills: 0,
            deaths: 0,
            damageDealt: 0,
            score: 0,
            seq: 0,
            spawnEpoch: 1,
          };

          const room: RoomRecord = {
            code,
            hostId: meta.id,
            phase: 'lobby',
            roundSeconds: ROUND_SECONDS,
            targetKills: mode === 'team' ? (teamSize === 4 ? 25 : 20) : TARGET_KILLS,
            fillBots: true,
            mapId,
            mode,
            teamSize,
            teamKills: { blue: 0, red: 0 },
            settingsVersion: 1,
            countdownEndsAt: null,
            startedAt: null,
            seed: crypto.randomInt(1, 2_000_000_000),
            players: new Map([[meta.id, player]]),
            sockets: new Map([[meta.id, ws]]),
            voicePeers: new Map(),
            recentKills: new Map(),
            lastHitAt: new Map(),
            countdownTimer: null,
            roundTimer: null,
            emptyTimer: null,
          };

          rooms.set(code, room);
          meta.roomCode = code;
          send(ws, { type: 'room:state', room: serializeRoom(room) });
          break;
        }

        case 'room:join': {
          const code = typeof msg.code === 'string' ? msg.code.toUpperCase().trim() : '';
          const room = rooms.get(code);
          if (!room) {
            send(ws, { type: 'room:error', message: `Room ${code || ''} not found.` });
            return;
          }
          const maxAllowed = roomMaxPlayers(room);
          if (room.players.size >= maxAllowed && !room.players.has(meta.id)) {
            send(ws, { type: 'room:error', message: `This room is full (${maxAllowed}/${maxAllowed}).` });
            return;
          }

          leaveRoom(ws);
          if (room.emptyTimer) {
            clearTimeout(room.emptyTimer);
            room.emptyTimer = null;
          }

          const team: TeamId | null = room.mode === 'team' ? pickBalancedTeam(room) : null;
          const slot =
            room.mode === 'team' && team
              ? teamSpawnSlotsForMap(room.mapId, team)[
                  Array.from(room.players.values()).filter((p) => p.team === team).length % 4
                ]
              : spawnSlotsForMap(room.mapId)[room.players.size % 8];

          const loadoutId = cleanLoadout(msg.loadoutId);
          const upgrades = sanitizeUpgrades(msg.upgrades);
          const maxHp = maxHpForLoadout(loadoutId, upgrades);
          const player: RoomPlayerRecord = {
            id: meta.id,
            name: cleanName(msg.name),
            loadoutId,
            hullColor: cleanHex(msg.hullColor, '#5c6650'),
            upgrades,
            team,
            x: slot.x,
            z: slot.z,
            vx: 0,
            vz: 0,
            hullYaw: slot.yaw,
            turretYaw: slot.yaw,
            pitch: 0,
            hp: maxHp,
            maxHp,
            alive: true,
            kills: 0,
            deaths: 0,
            damageDealt: 0,
            score: 0,
            seq: 0,
            spawnEpoch: 1,
          };

          room.players.set(meta.id, player);
          room.sockets.set(meta.id, ws);
          meta.roomCode = code;

          send(ws, { type: 'room:state', room: serializeRoom(room) });
          broadcast(room, { type: 'room:state', room: serializeRoom(room) }, meta.id);
          if (room.voicePeers.size > 0) {
            send(ws, { type: 'voice:peers', peers: Array.from(room.voicePeers.values()) });
          }

          // If a friend joins a match already in progress, drop them straight into the arena!
          if (room.phase === 'playing' && room.startedAt) {
            const elapsedSec = Math.floor((Date.now() - room.startedAt) / 1000);
            const remaining = Math.max(15, room.roundSeconds - elapsedSec);
            send(ws, {
              type: 'round:start',
              startedAt: room.startedAt,
              roundSeconds: remaining,
              targetKills: room.targetKills,
              fillBots: room.fillBots,
              mapId: room.mapId,
              mode: room.mode,
              teamSize: room.teamSize,
              teamKills: { ...room.teamKills },
              seed: room.seed,
            });
          } else if (room.phase === 'countdown' && room.countdownEndsAt) {
            send(ws, {
              type: 'round:countdown',
              endsAt: room.countdownEndsAt,
              seed: room.seed,
              roundSeconds: room.roundSeconds,
              targetKills: room.targetKills,
              fillBots: room.fillBots,
              mapId: room.mapId,
              mode: room.mode,
              teamSize: room.teamSize,
            });
          }
          break;
        }

        case 'room:profile': {
          if (!meta.roomCode) return;
          const room = rooms.get(meta.roomCode);
          const p = room?.players.get(meta.id);
          if (!room || !p) return;
          p.name = cleanName(msg.name);
          if (room.phase === 'lobby') {
            p.loadoutId = cleanLoadout(msg.loadoutId);
          }
          p.hullColor = cleanHex(msg.hullColor, p.hullColor);
          if (msg.upgrades !== undefined && room.phase === 'lobby') {
            p.upgrades = sanitizeUpgrades(msg.upgrades);
          }
          if (room.phase === 'lobby') {
            p.maxHp = maxHpForLoadout(p.loadoutId, p.upgrades);
            p.hp = p.maxHp;
          }
          broadcast(room, { type: 'room:state', room: serializeRoom(room) });
          break;
        }

        case 'room:team': {
          if (!meta.roomCode) return;
          const room = rooms.get(meta.roomCode);
          const p = room?.players.get(meta.id);
          if (!room || !p || room.phase !== 'lobby' || room.mode !== 'team') return;
          const targetTeam = cleanTeam(msg.team);
          const countOnTarget = Array.from(room.players.values()).filter(
            (pl) => pl.id !== p.id && pl.team === targetTeam,
          ).length;
          if (countOnTarget >= room.teamSize) {
            send(ws, {
              type: 'room:error',
              message: `${targetTeam === 'blue' ? 'Blue' : 'Red'} team is full (${room.teamSize}/${room.teamSize}).`,
            });
            return;
          }
          p.team = targetTeam;
          resetPlayersForMatch(room, false);
          room.settingsVersion += 1;
          broadcast(room, { type: 'room:state', room: serializeRoom(room) });
          break;
        }

        case 'room:balance': {
          if (!meta.roomCode) return;
          const room = rooms.get(meta.roomCode);
          if (!room || room.hostId !== meta.id || room.phase !== 'lobby' || room.mode !== 'team') return;
          balanceRoomTeams(room);
          resetPlayersForMatch(room, false);
          room.settingsVersion += 1;
          broadcast(room, { type: 'room:state', room: serializeRoom(room) });
          break;
        }

        case 'room:settings': {
          if (!meta.roomCode) return;
          const room = rooms.get(meta.roomCode);
          if (!room || room.hostId !== meta.id || room.phase !== 'lobby') return;
          let changed = false;
          let needRespawn = false;

          if (typeof msg.fillBots === 'boolean' && msg.fillBots !== room.fillBots) {
            room.fillBots = msg.fillBots;
            changed = true;
          }
          const explicitTargetKills = typeof msg.targetKills === 'number' && Number.isFinite(msg.targetKills);
          if (explicitTargetKills) {
            const tk = Math.min(40, Math.max(5, Math.round(msg.targetKills as number)));
            if (tk !== room.targetKills) {
              room.targetKills = tk;
              changed = true;
            }
          }
          if (msg.mapId === 'desert' || msg.mapId === 'alpine' || msg.mapId === 'valley') {
            if (msg.mapId !== room.mapId) {
              room.mapId = msg.mapId;
              changed = true;
              needRespawn = true;
            }
          }
          if (msg.mode === 'ffa' || msg.mode === 'team') {
            if (msg.mode !== room.mode) {
              room.mode = msg.mode;
              changed = true;
              needRespawn = true;
              if (room.mode === 'team') {
                // Auto-bump to 4v4 if more than 4 players are already in the room
                if (room.teamSize === 2 && room.players.size > 4) {
                  room.teamSize = 4;
                }
                balanceRoomTeams(room);
                if (!explicitTargetKills && (room.targetKills === 15 || room.targetKills === 20 || room.targetKills === 25 || room.targetKills < 15)) {
                  room.targetKills = room.teamSize === 4 ? 25 : 20;
                }
              } else {
                ensureRoomTeams(room);
                if (!explicitTargetKills && (room.targetKills === 20 || room.targetKills === 25)) {
                  room.targetKills = 15;
                }
              }
            }
          }
          if (msg.teamSize === 2 || msg.teamSize === 4) {
            if (msg.teamSize !== room.teamSize) {
              if (room.mode === 'team' && room.players.size > msg.teamSize * 2) {
                send(ws, {
                  type: 'room:error',
                  message: `Cannot switch to ${msg.teamSize}v${msg.teamSize} with ${room.players.size} players in the room.`,
                });
                return;
              }
              room.teamSize = msg.teamSize;
              changed = true;
              if (room.mode === 'team') {
                balanceRoomTeams(room);
                needRespawn = true;
                if (!explicitTargetKills && (room.targetKills === 15 || room.targetKills === 20 || room.targetKills === 25)) {
                  room.targetKills = room.teamSize === 4 ? 25 : 20;
                }
              }
            }
          }
          if (changed) {
            if (needRespawn) resetPlayersForMatch(room, false);
            room.settingsVersion += 1;
            broadcast(room, { type: 'room:state', room: serializeRoom(room) });
          }
          break;
        }

        case 'room:leave': {
          leaveRoom(ws);
          break;
        }

        case 'room:start': {
          if (!meta.roomCode) return;
          const room = rooms.get(meta.roomCode);
          if (!room || room.hostId !== meta.id || room.phase === 'countdown' || room.phase === 'playing') return;

          if (room.countdownTimer) clearTimeout(room.countdownTimer);
          if (room.roundTimer) clearTimeout(room.roundTimer);

          room.seed = crypto.randomInt(1, 2_000_000_000);
          room.phase = 'countdown';
          room.countdownEndsAt = Date.now() + 3000;
          room.startedAt = null;
          room.recentKills.clear();
          room.lastHitAt.clear();
          resetPlayersForMatch(room, true);
          room.settingsVersion += 1;

          broadcast(room, {
            type: 'round:countdown',
            endsAt: room.countdownEndsAt,
            seed: room.seed,
            roundSeconds: room.roundSeconds,
            targetKills: room.targetKills,
            fillBots: room.fillBots,
            mapId: room.mapId,
            mode: room.mode,
            teamSize: room.teamSize,
          });
          broadcast(room, { type: 'room:state', room: serializeRoom(room) });

          room.countdownTimer = setTimeout(() => {
            if (room.phase !== 'countdown' || room.players.size === 0) return;
            room.phase = 'playing';
            room.startedAt = Date.now();
            room.countdownEndsAt = null;
            broadcast(room, {
              type: 'round:start',
              startedAt: room.startedAt,
              roundSeconds: room.roundSeconds,
              targetKills: room.targetKills,
              fillBots: room.fillBots,
              mapId: room.mapId,
              mode: room.mode,
              teamSize: room.teamSize,
              teamKills: { ...room.teamKills },
              seed: room.seed,
            });
            broadcast(room, { type: 'room:state', room: serializeRoom(room) });

            room.roundTimer = setTimeout(() => {
              if (room.phase === 'playing') endMatch(room);
            }, room.roundSeconds * 1000);
          }, 3000);
          break;
        }

        case 'room:lobby': {
          if (!meta.roomCode) return;
          const room = rooms.get(meta.roomCode);
          if (!room || room.hostId !== meta.id) return;
          if (room.countdownTimer) clearTimeout(room.countdownTimer);
          if (room.roundTimer) clearTimeout(room.roundTimer);
          room.recentKills.clear();
          room.lastHitAt.clear();
          room.phase = 'lobby';
          room.countdownEndsAt = null;
          room.startedAt = null;
          resetPlayersForMatch(room, true);
          room.settingsVersion += 1;
          broadcast(room, { type: 'room:state', room: serializeRoom(room) });
          break;
        }

        case 'tank:state': {
          if (!meta.roomCode) return;
          const room = rooms.get(meta.roomCode);
          const p = room?.players.get(meta.id);
          if (!room || !p || room.phase !== 'playing') return;

          // Ignore stale/out-of-order packets from an earlier epoch or older sequence
          const incomingEpoch = Math.max(0, Math.round(safeNum(msg.spawnEpoch, p.spawnEpoch, 0, 1_000_000)));
          const incomingSeq = Math.max(0, Math.round(safeNum(msg.seq, p.seq + 1, 0, 100_000_000)));
          if (incomingEpoch < p.spawnEpoch) return;
          if (incomingEpoch === p.spawnEpoch && incomingSeq <= p.seq) return;
          p.spawnEpoch = incomingEpoch;
          p.seq = incomingSeq;

          p.x = round2(safeNum(msg.x, p.x, -620, 620));
          p.z = round2(safeNum(msg.z, p.z, -620, 620));
          p.vx = round2(safeNum(msg.vx, p.vx, -60, 60));
          p.vz = round2(safeNum(msg.vz, p.vz, -60, 60));
          p.hullYaw = round2(safeNum(msg.hullYaw, p.hullYaw, -Math.PI * 4, Math.PI * 4));
          p.turretYaw = round2(safeNum(msg.turretYaw, p.turretYaw, -Math.PI * 4, Math.PI * 4));
          p.pitch = round2(safeNum(msg.pitch, 0, -0.35, 0.35));
          const allowedMaxHp = maxHpForLoadout(p.loadoutId, p.upgrades);
          p.maxHp = round2(safeNum(msg.maxHp, allowedMaxHp, 50, allowedMaxHp));
          p.hp = round2(safeNum(msg.hp, p.hp, 0, allowedMaxHp));
          p.alive = Boolean(msg.alive);
          // Keep kills and deaths server-authoritative via `tank:kill`; only accept bounded hit damage/score progress
          const nextDamage = Math.round(safeNum(msg.damageDealt, p.damageDealt, p.damageDealt, p.damageDealt + 350));
          const maxScore = Math.max(p.score, p.kills * 100 + Math.round(nextDamage * 0.5));
          p.damageDealt = Math.min(99999, Math.max(p.damageDealt, nextDamage));
          p.score = Math.min(99999, Math.max(p.score, Math.min(maxScore, Math.round(safeNum(msg.score, p.score, p.score, maxScore)))));

          broadcast(room, { type: 'tank:state', player: p }, meta.id);
          break;
        }

        case 'shell:fire': {
          if (!meta.roomCode) return;
          const room = rooms.get(meta.roomCode);
          if (!room || room.phase !== 'playing') return;
          const shooter = room.players.get(meta.id);
          const capDmg = shooter ? maxDamageForLoadout(shooter.loadoutId, shooter.upgrades) : 90;
          broadcast(
            room,
            {
              type: 'shell:fire',
              shell: {
                ownerId: meta.id,
                x: round2(safeNum(msg.x, 0, -620, 620)),
                y: round2(safeNum(msg.y, 1.9, 0, 20)),
                z: round2(safeNum(msg.z, 0, -620, 620)),
                vx: round2(safeNum(msg.vx, 0, -180, 180)),
                vy: round2(safeNum(msg.vy, 0, -80, 80)),
                vz: round2(safeNum(msg.vz, 0, -180, 180)),
                damage: round2(safeNum(msg.damage, 38, 10, capDmg)),
                overcharge: Boolean(msg.overcharge),
              },
            },
            meta.id,
          );
          break;
        }

        case 'tank:hit': {
          if (!meta.roomCode) return;
          const room = rooms.get(meta.roomCode);
          if (!room || room.phase !== 'playing') return;
          const targetId = typeof msg.targetId === 'string' ? msg.targetId : '';
          if (targetId === meta.id) return;
          const attacker = room.players.get(meta.id);
          const target = room.players.get(targetId);
          if (!attacker || !target) return;
          // No friendly fire in team mode
          if (room.mode === 'team' && attacker.team && target.team && attacker.team === target.team) return;
          // Per-attacker fire-rate guard (fastest upgraded reload is ~0.64s)
          const hitNow = Date.now();
          if (hitNow - (room.lastHitAt.get(meta.id) || 0) < 450) return;
          room.lastHitAt.set(meta.id, hitNow);
          const targetSocket = room.sockets.get(targetId);
          if (!targetSocket) return;
          const capDmg = maxDamageForLoadout(attacker.loadoutId, attacker.upgrades);
          send(targetSocket, {
            type: 'tank:hit',
            fromId: meta.id,
            damage: round2(safeNum(msg.damage, 35, 5, capDmg)),
            fromX: round2(safeNum(msg.fromX, 0, -620, 620)),
            fromZ: round2(safeNum(msg.fromZ, 0, -620, 620)),
          });
          break;
        }

        case 'tank:kill': {
          if (!meta.roomCode) return;
          const room = rooms.get(meta.roomCode);
          if (!room || room.phase !== 'playing') return;
          const victimId = typeof msg.victimId === 'string' ? msg.victimId.slice(0, 32) : meta.id;
          const killerId = typeof msg.killerId === 'string' ? msg.killerId.slice(0, 32) : meta.id;
          if (!victimId || !killerId || killerId === victimId) return;

          const victim = room.players.get(victimId);
          const killer = room.players.get(killerId);
          const victimIsBot = !victim && victimId.startsWith('mp_bot_') && room.fillBots;
          const killerIsBot = !killer && killerId.startsWith('mp_bot_') && room.fillBots;
          if (!victim && !victimIsBot) return;
          if (!killer && !killerIsBot) return;
          // Victim reports their own death; killer only reports kills on bots (blocks spoofing other players' kills)
          if (victim ? victimId !== meta.id : killerId !== meta.id) return;

          // Duplicate-kill guard + prune stale entries older than 10s
          const nowMs = Date.now();
          for (const [vid, ts] of room.recentKills) {
            if (nowMs - ts > 10_000) room.recentKills.delete(vid);
          }
          const lastKillMs = room.recentKills.get(victimId) || 0;
          if (nowMs - lastKillMs < 1500) return;

          const killerTeam = killer?.team ?? (killerIsBot && (msg.killerTeam === 'blue' || msg.killerTeam === 'red') ? msg.killerTeam : null);
          const victimTeam = victim?.team ?? (victimIsBot && (msg.victimTeam === 'blue' || msg.victimTeam === 'red') ? msg.victimTeam : null);
          if (room.mode === 'team' && killerTeam && victimTeam && killerTeam === victimTeam) return;

          room.recentKills.set(victimId, nowMs);
          if (victim) {
            victim.alive = false;
            victim.hp = 0;
            victim.deaths += 1;
          }
          if (killer) {
            killer.kills += 1;
            killer.score += 100;
            if (room.mode === 'team' && killer.team) {
              room.teamKills[killer.team] += 1;
            }
          } else if (room.mode === 'team' && killerTeam) {
            room.teamKills[killerTeam] += 1;
          }

          const payload = {
            type: 'tank:kill',
            killerId,
            killerName: killer ? killer.name : cleanName(msg.killerName),
            killerColor: killer ? killer.hullColor : cleanHex(msg.killerColor, '#b5986f'),
            killerTeam,
            victimId,
            victimName: victim ? victim.name : cleanName(msg.victimName),
            victimColor: victim ? victim.hullColor : cleanHex(msg.victimColor, '#5c6650'),
            victimTeam,
            teamKills: { ...room.teamKills },
          };

          if (room.mode === 'team') {
            if (room.teamKills.blue >= room.targetKills) {
              broadcast(room, payload);
              endMatch(room, 'blue');
              return;
            }
            if (room.teamKills.red >= room.targetKills) {
              broadcast(room, payload);
              endMatch(room, 'red');
              return;
            }
          } else if (killer && killer.kills >= room.targetKills) {
            broadcast(room, payload);
            endMatch(room);
            return;
          }

          broadcast(room, payload);
          break;
        }

        // ── WebRTC Voice Signaling Relay ─────────────────────────
        case 'voice:join': {
          if (!meta.roomCode) return;
          const room = rooms.get(meta.roomCode);
          if (!room) return;
          room.voicePeers.set(meta.id, {
            id: meta.id,
            muted: Boolean(msg.muted),
            speaking: false,
            channel: cleanChannel(msg.channel),
          });
          broadcastVoicePeers(room);
          break;
        }

        case 'voice:leave': {
          if (!meta.roomCode) return;
          const room = rooms.get(meta.roomCode);
          if (!room) return;
          if (room.voicePeers.delete(meta.id)) {
            broadcastVoicePeers(room);
          }
          break;
        }

        case 'voice:state': {
          if (!meta.roomCode) return;
          const room = rooms.get(meta.roomCode);
          const peer = room?.voicePeers.get(meta.id);
          if (!room || !peer) return;
          if (typeof msg.muted === 'boolean') peer.muted = msg.muted;
          if (typeof msg.speaking === 'boolean') peer.speaking = peer.muted ? false : msg.speaking;
          if (msg.channel === 'all' || msg.channel === 'team') peer.channel = msg.channel;
          broadcastVoicePeers(room);
          break;
        }

        case 'voice:offer':
        case 'voice:answer':
        case 'voice:ice': {
          if (!meta.roomCode) return;
          const room = rooms.get(meta.roomCode);
          if (!room || !room.voicePeers.has(meta.id)) return;
          const toId = typeof msg.toId === 'string' ? msg.toId : '';
          if (!toId || toId === meta.id) return;
          const targetSocket = room.sockets.get(toId);
          if (!targetSocket || !room.voicePeers.has(toId)) return;

          if (msg.type === 'voice:ice') {
            if (!msg.candidate || typeof msg.candidate !== 'object' || Array.isArray(msg.candidate)) return;
            send(targetSocket, {
              type: msg.type,
              fromId: meta.id,
              candidate: msg.candidate,
            });
          } else {
            const sdp = msg.sdp as Record<string, unknown> | undefined;
            if (!sdp || typeof sdp !== 'object' || Array.isArray(sdp) || typeof sdp.type !== 'string' || typeof sdp.sdp !== 'string') return;
            send(targetSocket, {
              type: msg.type,
              fromId: meta.id,
              sdp,
            });
          }
          break;
        }

        // ── WebSocket Audio Relay Fallback (for strict NAT / mobile APK) ──
        case 'voice:relay-request': {
          if (!meta.roomCode) return;
          const room = rooms.get(meta.roomCode);
          if (!room || !room.voicePeers.has(meta.id)) return;
          const toId = typeof msg.toId === 'string' ? msg.toId : '';
          if (!toId || toId === meta.id) return;
          const targetSocket = room.sockets.get(toId);
          if (!targetSocket || !room.voicePeers.has(toId)) return;
          send(targetSocket, {
            type: 'voice:relay-request',
            fromId: meta.id,
            enable: msg.enable !== false,
          });
          break;
        }

        case 'voice:audio': {
          if (!meta.roomCode) return;
          const room = rooms.get(meta.roomCode);
          const senderPeer = room?.voicePeers.get(meta.id);
          if (!room || !senderPeer || senderPeer.muted) return;
          const pcm = typeof msg.pcm === 'string' ? msg.pcm : '';
          if (!pcm || pcm.length > 24000) return;
          const rawRate = Number(msg.sampleRate);
          const sampleRate = Number.isFinite(rawRate) ? Math.max(8000, Math.min(48000, Math.round(rawRate))) : 16000;
          const senderPlayer = room.players.get(meta.id);
          const senderTeam = senderPlayer?.team ?? null;

          // If caller targets specific peers (those without P2P or requesting relay), only forward to them
          const targetSet =
            Array.isArray(msg.toIds) && msg.toIds.length > 0
              ? new Set(msg.toIds.filter((x): x is string => typeof x === 'string'))
              : null;

          for (const [peerId, peerState] of room.voicePeers) {
            if (peerId === meta.id) continue;
            if (targetSet && !targetSet.has(peerId)) continue;
            if (room.mode === 'team' && (senderPeer.channel === 'team' || peerState.channel === 'team')) {
              const peerTeam = room.players.get(peerId)?.team ?? null;
              if (!senderTeam || !peerTeam || senderTeam !== peerTeam) continue;
            }
            const targetSocket = room.sockets.get(peerId);
            if (targetSocket) {
              send(targetSocket, {
                type: 'voice:audio',
                fromId: meta.id,
                pcm,
                sampleRate,
              });
            }
          }
          break;
        }
      }
    });

    ws.on('close', () => leaveRoom(ws));
    ws.on('error', () => leaveRoom(ws));
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: {
          server,
          path: '/__vite_hmr',
        },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Tank Rush! server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
