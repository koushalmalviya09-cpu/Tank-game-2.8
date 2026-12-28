import {
  DEFAULT_UPGRADES,
  type MapId,
  type MatchMode,
  type RemoteShellEvent,
  type RoomPlayer,
  type RoomState,
  type TankLoadoutId,
  type TankUpgrades,
  type TeamId,
  type TeamSize,
  type VoiceChannel,
  type VoicePeerState,
} from './types';
import {
  INPUT_SEND_HZ,
  type V2InputMessage,
  type V2SnapshotMessage,
} from '../shared/movement';

// Feature flag: default OFF. Set VITE_NETCODE_V2=1 (and server NETCODE_V2=1) to enable.
export const NETCODE_V2: boolean =
  import.meta.env?.VITE_NETCODE_V2 === '1' || import.meta.env?.VITE_NETCODE_V2 === 'true';

const INPUT_MIN_INTERVAL_MS = 1000 / INPUT_SEND_HZ;
const CLOCK_SYNC_SAMPLES = 8;
const CLOCK_SYNC_INTERVAL_MS = 200;

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

const SERVER_URL_STORAGE_KEY = 'ironjaw_server_url';
export const DEFAULT_LIVE_SERVER_URL = 'https://tank-rush-1727.ai.studio';

export function isPackagedAppOrigin(): boolean {
  if (typeof window === 'undefined') return false;
  const { protocol, hostname, port } = window.location;
  const cap = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
  if (cap?.isNativePlatform?.()) return true;
  if (protocol === 'capacitor:' || protocol === 'file:' || protocol === 'ionic:') return true;
  // Capacitor Android defaults to https://localhost (no port)
  if ((hostname === 'localhost' || hostname === '127.0.0.1') && !port) return true;
  return false;
}

export function normalizeWsUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  let candidate = trimmed;
  if (!/^(wss?|https?):\/\//i.test(candidate)) {
    candidate = `https://${candidate}`;
  }
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol === 'https:') parsed.protocol = 'wss:';
    else if (parsed.protocol === 'http:') parsed.protocol = 'ws:';
    else if (parsed.protocol !== 'wss:' && parsed.protocol !== 'ws:') return null;
    parsed.search = '';
    parsed.hash = '';
    const cleanPath = parsed.pathname.replace(/\/+$/, '');
    parsed.pathname = cleanPath.endsWith('/ws') ? cleanPath : `${cleanPath}/ws`;
    return parsed.toString();
  } catch {
    return null;
  }
}

function isStaleServerUrl(url: string): boolean {
  const lower = url.toLowerCase();
  if (!lower.includes('tank-rush-') || !lower.includes('.ai.studio')) return false;
  return !lower.includes('tank-rush-1727.ai.studio');
}

export function getSavedServerUrl(): string {
  try {
    const saved = (localStorage.getItem(SERVER_URL_STORAGE_KEY) || '').trim();
    if (!saved) return '';
    if (isStaleServerUrl(saved)) {
      if (isPackagedAppOrigin()) {
        localStorage.setItem(SERVER_URL_STORAGE_KEY, DEFAULT_LIVE_SERVER_URL);
        return DEFAULT_LIVE_SERVER_URL;
      }
      localStorage.removeItem(SERVER_URL_STORAGE_KEY);
      return '';
    }
    return saved;
  } catch {
    return '';
  }
}

export function getDefaultServerUrl(): string {
  const envUrl = (import.meta.env?.VITE_SERVER_URL as string | undefined) || '';
  if (envUrl.trim() && !isStaleServerUrl(envUrl)) return envUrl.trim();
  if (isPackagedAppOrigin()) return DEFAULT_LIVE_SERVER_URL;
  if (typeof window === 'undefined') return '';
  return `${window.location.protocol}//${window.location.host}`;
}

export interface IronjawMultiplayerHandlers {
  onConnected?: (id: string) => void;
  onConnectionChange?: (connected: boolean) => void;
  onPing?: (rttMs: number) => void;
  onRoomState?: (room: RoomState) => void;
  onRoomError?: (message: string) => void;
  onRoomNotice?: (message: string) => void;
  onKicked?: (message: string) => void;
  onCountdown?: (payload: {
    endsAt: number;
    seed: number;
    roundSeconds: number;
    targetKills: number;
    fillBots?: boolean;
    mapId?: MapId;
    mode?: MatchMode;
    teamSize?: TeamSize;
  }) => void;
  onRoundStart?: (payload: {
    startedAt: number;
    roundSeconds: number;
    targetKills: number;
    seed: number;
    fillBots?: boolean;
    mapId?: MapId;
    mode?: MatchMode;
    teamSize?: TeamSize;
    teamKills?: { blue: number; red: number };
  }) => void;
  onRoundEnd?: (
    results: RoomPlayer[],
    meta?: { mode?: MatchMode; teamKills?: { blue: number; red: number }; winningTeam?: TeamId | null },
  ) => void;
  onTankState?: (player: RoomPlayer) => void;
  onSnap?: (snap: V2SnapshotMessage) => void;
  onPlayerLeft?: (id: string) => void;
  onShellFire?: (shell: RemoteShellEvent) => void;
  onTankHit?: (payload: { fromId: string; damage: number; fromX: number; fromZ: number }) => void;
  onKill?: (payload: {
    killerId: string;
    killerName: string;
    killerColor: string;
    killerTeam?: TeamId | null;
    victimId: string;
    victimName: string;
    victimColor: string;
    victimTeam?: TeamId | null;
    teamKills?: { blue: number; red: number };
  }) => void;
  onVoicePeers?: (peers: VoicePeerState[]) => void;
  onVoiceOffer?: (fromId: string, sdp: RTCSessionDescriptionInit) => void;
  onVoiceAnswer?: (fromId: string, sdp: RTCSessionDescriptionInit) => void;
  onVoiceIce?: (fromId: string, candidate: RTCIceCandidateInit) => void;
  onVoiceAudio?: (fromId: string, pcm: string, sampleRate: number) => void;
  onVoiceRelayRequest?: (fromId: string, enable: boolean) => void;
}

export class IronjawMultiplayerClient {
  private ws: WebSocket | null = null;
  private handlers: IronjawMultiplayerHandlers;
  private id: string | null = null;
  private roomCode: string | null = null;
  private lastSendMs = 0;
  private lastInputSendMs = 0;
  private queue: string[] = [];
  private closed = false;
  private customServerUrl: string = getSavedServerUrl();
  private profile: { name: string; loadoutId: TankLoadoutId; hullColor: string; upgrades: TankUpgrades } = {
    name: 'Ranger',
    loadoutId: 'sandstorm',
    hullColor: '#b5986f',
    upgrades: { ...DEFAULT_UPGRADES },
  };
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private clockSyncTimer: ReturnType<typeof setInterval> | null = null;
  private clockSamples: Array<{ rtt: number; offset: number }> = [];
  private clockOffsetMs = 0;
  private hasClockSync = false;
  private reconnectAttempts = 0;

  constructor(handlers: IronjawMultiplayerHandlers) {
    this.handlers = handlers;
  }

  getId(): string | null {
    return this.id;
  }

  getRoomCode(): string | null {
    return this.roomCode;
  }

  /** Estimated authoritative server time in ms (wall clock + RTT-compensated offset). */
  serverNow(): number {
    return Date.now() + this.clockOffsetMs;
  }

  getClockOffsetMs(): number {
    return this.clockOffsetMs;
  }

  isNetcodeV2Active(): boolean {
    return NETCODE_V2;
  }

  getServerUrl(): string {
    return this.customServerUrl || getDefaultServerUrl();
  }

  getResolvedWsUrl(): string | null {
    const raw = this.getServerUrl();
    return raw ? normalizeWsUrl(raw) : null;
  }

  setServerUrl(url: string): boolean {
    const trimmed = url.trim();
    if (!trimmed) {
      const prev = this.customServerUrl;
      this.customServerUrl = '';
      try {
        localStorage.removeItem(SERVER_URL_STORAGE_KEY);
      } catch {
        // ignore
      }
      if (prev !== this.customServerUrl) {
        this.roomCode = null;
        this.queue = [];
        this.id = null;
      }
      this.reconnectNow();
      return true;
    }
    const normalized = normalizeWsUrl(trimmed);
    if (!normalized) return false;
    const prevNormalized = this.getResolvedWsUrl();
    this.customServerUrl = trimmed;
    try {
      localStorage.setItem(SERVER_URL_STORAGE_KEY, trimmed);
    } catch {
      // ignore
    }
    if (prevNormalized !== normalized) {
      this.roomCode = null;
      this.queue = [];
      this.id = null;
    }
    this.reconnectNow();
    return true;
  }

  reconnectNow(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.reconnectAttempts = 0;
    if (this.ws) {
      const old = this.ws;
      this.ws = null;
      old.onclose = null;
      old.onerror = null;
      try {
        old.close();
      } catch {
        // ignore
      }
    }
    this.stopPingLoop();
    this.handlers.onConnectionChange?.(false);
    this.closed = false;
    this.connect();
  }

  private startPingLoop(): void {
    this.stopPingLoop();
    this.clockSamples = [];
    this.hasClockSync = false;
    let burstCount = 0;

    const sendPing = () => {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.ws.send(JSON.stringify({ type: 'ping', t: Date.now() }));
      }
    };

    // Initial 8-sample burst every 200ms for accurate lowest-RTT clock offset estimation
    sendPing();
    burstCount += 1;
    this.clockSyncTimer = setInterval(() => {
      if (burstCount >= CLOCK_SYNC_SAMPLES) {
        if (this.clockSyncTimer) {
          clearInterval(this.clockSyncTimer);
          this.clockSyncTimer = null;
        }
        return;
      }
      sendPing();
      burstCount += 1;
    }, CLOCK_SYNC_INTERVAL_MS);

    this.pingTimer = setInterval(sendPing, 3000);
  }

  private stopPingLoop(): void {
    if (this.clockSyncTimer) {
      clearInterval(this.clockSyncTimer);
      this.clockSyncTimer = null;
    }
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  connect(): void {
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }
    this.closed = false;
    const wsUrl = this.getResolvedWsUrl();
    if (!wsUrl) {
      this.handlers.onConnectionChange?.(false);
      return;
    }

    let ws: WebSocket;
    try {
      ws = new WebSocket(wsUrl);
    } catch {
      this.handlers.onConnectionChange?.(false);
      return;
    }
    this.ws = ws;

    ws.onopen = () => {
      this.reconnectAttempts = 0;
      this.handlers.onConnectionChange?.(true);
      this.startPingLoop();
      let sentJoinForRoom = false;
      while (this.queue.length > 0 && ws.readyState === WebSocket.OPEN) {
        const msg = this.queue.shift();
        if (msg) {
          if (this.roomCode) {
            try {
              const parsed = JSON.parse(msg) as { type?: string; code?: string };
              if (parsed.type === 'room:join' && String(parsed.code || '').toUpperCase() === this.roomCode) {
                sentJoinForRoom = true;
              }
            } catch {
              // ignore malformed queued entry
            }
          }
          ws.send(msg);
        }
      }
      if (this.roomCode && !sentJoinForRoom) {
        this.sendNow({
          type: 'room:join',
          code: this.roomCode,
          ...this.profile,
        });
      }
    };

    ws.onmessage = (ev) => {
      let data: Record<string, unknown>;
      try {
        data = JSON.parse(String(ev.data));
      } catch {
        return;
      }

      switch (data.type) {
        case 'connected':
          this.id = String(data.id);
          this.handlers.onConnected?.(this.id);
          break;
        case 'pong': {
          const sent = Number(data.t);
          if (Number.isFinite(sent) && sent > 0) {
            const recv = Date.now();
            const rttRaw = recv - sent;
            const rtt = Math.max(1, Math.min(999, Math.round(rttRaw)));
            this.handlers.onPing?.(rtt);

            const serverTime = Number(data.serverTime);
            if (Number.isFinite(serverTime) && serverTime > 0 && rttRaw >= 0 && rttRaw < 2000) {
              const sampleOffset = serverTime - (sent + rttRaw * 0.5);
              if (this.clockSamples.length < CLOCK_SYNC_SAMPLES) {
                this.clockSamples.push({ rtt: rttRaw, offset: sampleOffset });
                // Pick the sample with the lowest round-trip time during the initial 8-ping burst
                let best = this.clockSamples[0];
                for (let i = 1; i < this.clockSamples.length; i++) {
                  if (this.clockSamples[i].rtt < best.rtt) best = this.clockSamples[i];
                }
                this.clockOffsetMs = best.offset;
                this.hasClockSync = true;
              } else if (this.hasClockSync) {
                // Smooth later estimates to resist RTT jitter
                this.clockOffsetMs = this.clockOffsetMs * 0.8 + sampleOffset * 0.2;
              }
            }
          }
          break;
        }
        case 'room:state': {
          const room = data.room as RoomState;
          this.roomCode = room?.code || null;
          this.handlers.onRoomState?.(room);
          break;
        }
        case 'room:error': {
          const message = String(data.message || 'Room error');
          if (/not found/i.test(message)) {
            this.roomCode = null;
          }
          this.handlers.onRoomError?.(message);
          break;
        }
        case 'room:notice':
          this.handlers.onRoomNotice?.(String(data.message || ''));
          break;
        case 'room:kicked':
          this.roomCode = null;
          this.queue = [];
          this.handlers.onKicked?.(String(data.message || 'Removed by the party leader.'));
          break;
        case 'round:countdown':
          this.handlers.onCountdown?.(
            data as unknown as {
              endsAt: number;
              seed: number;
              roundSeconds: number;
              targetKills: number;
              fillBots?: boolean;
              mapId?: MapId;
              mode?: MatchMode;
            },
          );
          break;
        case 'round:start':
          this.handlers.onRoundStart?.(
            data as unknown as {
              startedAt: number;
              roundSeconds: number;
              targetKills: number;
              seed: number;
              fillBots?: boolean;
              mapId?: MapId;
              mode?: MatchMode;
              teamKills?: { blue: number; red: number };
            },
          );
          break;
        case 'round:end':
          this.handlers.onRoundEnd?.((data.results as RoomPlayer[]) || [], {
            mode: data.mode === 'team' ? 'team' : 'ffa',
            teamKills: data.teamKills as { blue: number; red: number } | undefined,
            winningTeam: data.winningTeam === 'blue' || data.winningTeam === 'red' ? data.winningTeam : null,
          });
          break;
        case 'tank:state':
          if (data.player) this.handlers.onTankState?.(data.player as RoomPlayer);
          break;
        case 'snap':
          if (NETCODE_V2 && Array.isArray(data.players)) {
            this.handlers.onSnap?.(data as unknown as V2SnapshotMessage);
          }
          break;
        case 'player:left':
          if (typeof data.id === 'string') this.handlers.onPlayerLeft?.(data.id);
          break;
        case 'shell:fire':
          if (data.shell) this.handlers.onShellFire?.(data.shell as RemoteShellEvent);
          break;
        case 'tank:hit':
          this.handlers.onTankHit?.({
            fromId: String(data.fromId || ''),
            damage: Number(data.damage || 0),
            fromX: Number(data.fromX || 0),
            fromZ: Number(data.fromZ || 0),
          });
          break;
        case 'tank:kill':
          this.handlers.onKill?.({
            killerId: String(data.killerId || ''),
            killerName: String(data.killerName || 'Tank'),
            killerColor: String(data.killerColor || '#b5986f'),
            killerTeam: data.killerTeam === 'blue' || data.killerTeam === 'red' ? data.killerTeam : null,
            victimId: String(data.victimId || ''),
            victimName: String(data.victimName || 'Tank'),
            victimColor: String(data.victimColor || '#5c6650'),
            victimTeam: data.victimTeam === 'blue' || data.victimTeam === 'red' ? data.victimTeam : null,
            teamKills: data.teamKills as { blue: number; red: number } | undefined,
          });
          break;
        case 'voice:peers':
          this.handlers.onVoicePeers?.((data.peers as VoicePeerState[]) || []);
          break;
        case 'voice:offer':
          if (typeof data.fromId === 'string' && data.sdp) {
            this.handlers.onVoiceOffer?.(data.fromId, data.sdp as RTCSessionDescriptionInit);
          }
          break;
        case 'voice:answer':
          if (typeof data.fromId === 'string' && data.sdp) {
            this.handlers.onVoiceAnswer?.(data.fromId, data.sdp as RTCSessionDescriptionInit);
          }
          break;
        case 'voice:ice':
          if (typeof data.fromId === 'string' && data.candidate) {
            this.handlers.onVoiceIce?.(data.fromId, data.candidate as RTCIceCandidateInit);
          }
          break;
        case 'voice:audio':
          if (typeof data.fromId === 'string' && typeof data.pcm === 'string') {
            this.handlers.onVoiceAudio?.(data.fromId, data.pcm, Number(data.sampleRate) || 16000);
          }
          break;
        case 'voice:relay-request':
          if (typeof data.fromId === 'string') {
            this.handlers.onVoiceRelayRequest?.(data.fromId, data.enable !== false);
          }
          break;
      }
    };

    ws.onerror = () => {
      // onclose handles cleanup & retry
    };

    ws.onclose = () => {
      if (this.ws === ws) this.ws = null;
      this.stopPingLoop();
      this.handlers.onConnectionChange?.(false);
      if (!this.closed && this.getResolvedWsUrl()) {
        const delay = this.roomCode
          ? Math.min(8000, 1500 * Math.pow(1.6, this.reconnectAttempts))
          : Math.min(12000, 2000 * Math.pow(1.6, Math.min(this.reconnectAttempts, 5)));
        this.reconnectAttempts += 1;
        this.reconnectTimer = setTimeout(() => this.connect(), delay);
      }
    };
  }

  private sendNow(payload: Record<string, unknown>): void {
    const raw = JSON.stringify(payload);
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(raw);
    } else {
      if (!this.getResolvedWsUrl()) {
        this.handlers.onRoomError?.('Set a live Battle Server URL to play online from the APK.');
        return;
      }
      this.queue.push(raw);
      this.connect();
    }
  }

  createRoom(
    name: string,
    loadoutId: TankLoadoutId,
    hullColor: string,
    mapId: MapId = 'desert',
    mode: MatchMode = 'ffa',
    teamSize: TeamSize = 4,
    upgrades: TankUpgrades = DEFAULT_UPGRADES,
  ): void {
    this.profile = { name, loadoutId, hullColor, upgrades };
    this.roomCode = null;
    this.queue = [];
    this.sendNow({ type: 'room:create', name, loadoutId, hullColor, mapId, mode, teamSize, upgrades });
  }

  joinRoom(
    code: string,
    name: string,
    loadoutId: TankLoadoutId,
    hullColor: string,
    upgrades: TankUpgrades = DEFAULT_UPGRADES,
  ): void {
    this.profile = { name, loadoutId, hullColor, upgrades };
    this.roomCode = code.toUpperCase().trim();
    this.queue = [];
    this.sendNow({ type: 'room:join', code: this.roomCode, name, loadoutId, hullColor, upgrades });
  }

  updateProfile(
    name: string,
    loadoutId: TankLoadoutId,
    hullColor: string,
    upgrades: TankUpgrades = DEFAULT_UPGRADES,
  ): void {
    this.profile = { name, loadoutId, hullColor, upgrades };
    if (this.ws && this.ws.readyState === WebSocket.OPEN && this.roomCode) {
      this.ws.send(JSON.stringify({ type: 'room:profile', name, loadoutId, hullColor, upgrades }));
    }
  }

  updateSettings(settings: {
    fillBots?: boolean;
    targetKills?: number;
    mapId?: MapId;
    mode?: MatchMode;
    teamSize?: TeamSize;
  }): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN && this.roomCode) {
      this.ws.send(JSON.stringify({ type: 'room:settings', ...settings }));
    }
  }

  switchTeam(team: TeamId): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN && this.roomCode) {
      this.ws.send(JSON.stringify({ type: 'room:team', team }));
    }
  }

  balanceTeams(): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN && this.roomCode) {
      this.ws.send(JSON.stringify({ type: 'room:balance' }));
    }
  }

  setReady(ready: boolean): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN && this.roomCode) {
      this.ws.send(JSON.stringify({ type: 'room:ready', ready: Boolean(ready) }));
    }
  }

  kickPlayer(targetId: string): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN && this.roomCode && targetId) {
      this.ws.send(JSON.stringify({ type: 'room:kick', targetId }));
    }
  }

  leaveRoom(): void {
    this.roomCode = null;
    this.queue = [];
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'room:leave' }));
    }
  }

  startMatch(): void {
    this.sendNow({ type: 'room:start' });
  }

  returnToLobby(): void {
    this.sendNow({ type: 'room:lobby' });
  }

  sendState(state: Omit<RoomPlayer, 'id' | 'name' | 'loadoutId' | 'hullColor' | 'team'>, force = false): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.roomCode) return;
    const now = performance.now();
    // ~33 Hz low-latency state sync
    if (!force && now - this.lastSendMs < 30) return;
    this.lastSendMs = now;
    this.ws.send(
      JSON.stringify({
        type: 'tank:state',
        x: round2(state.x),
        z: round2(state.z),
        vx: round2(state.vx),
        vz: round2(state.vz),
        hullYaw: round2(state.hullYaw),
        turretYaw: round2(state.turretYaw),
        pitch: round2(state.pitch),
        hp: round2(state.hp),
        maxHp: round2(state.maxHp),
        alive: state.alive,
        kills: state.kills,
        deaths: state.deaths,
        damageDealt: state.damageDealt,
        score: state.score,
        seq: state.seq,
        spawnEpoch: state.spawnEpoch,
      }),
    );
  }

  sendInput(input: Omit<V2InputMessage, 'type'>, force = false): void {
    if (!NETCODE_V2) return;
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.roomCode) return;
    const now = performance.now();
    // 30 Hz authoritative input stream
    if (!force && now - this.lastInputSendMs < INPUT_MIN_INTERVAL_MS) return;
    this.lastInputSendMs = now;
    this.ws.send(
      JSON.stringify({
        type: 'input',
        seq: input.seq,
        t: Math.round(input.t),
        throttle: round2(Math.max(-1, Math.min(1, input.throttle))),
        steer: round2(Math.max(-1, Math.min(1, input.steer))),
        turret: round2(input.turret),
        gunPitch: round2(Math.max(-0.35, Math.min(0.35, input.gunPitch))),
        firePressed: Boolean(input.firePressed),
        boost: Boolean(input.boost),
      }),
    );
  }

  sendFire(shell: Omit<RemoteShellEvent, 'ownerId'>): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.roomCode) return;
    this.ws.send(
      JSON.stringify({
        type: 'shell:fire',
        x: round2(shell.x),
        y: round2(shell.y),
        z: round2(shell.z),
        vx: round2(shell.vx),
        vy: round2(shell.vy),
        vz: round2(shell.vz),
        damage: round2(shell.damage),
        overcharge: shell.overcharge,
      }),
    );
  }

  sendHit(targetId: string, damage: number, fromX: number, fromZ: number): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.roomCode) return;
    this.ws.send(
      JSON.stringify({
        type: 'tank:hit',
        targetId,
        damage: round2(damage),
        fromX: round2(fromX),
        fromZ: round2(fromZ),
      }),
    );
  }

  sendKill(
    killerId: string,
    killerName: string,
    killerColor: string,
    victimId: string,
    victimName: string,
    victimColor: string,
    killerTeam?: TeamId | null,
    victimTeam?: TeamId | null,
  ): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.roomCode) return;
    this.ws.send(
      JSON.stringify({
        type: 'tank:kill',
        killerId,
        killerName,
        killerColor,
        killerTeam,
        victimId,
        victimName,
        victimColor,
        victimTeam,
      }),
    );
  }

  sendVoiceJoin(channel: VoiceChannel, muted: boolean): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.roomCode) return;
    this.ws.send(JSON.stringify({ type: 'voice:join', channel, muted }));
  }

  sendVoiceLeave(): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.roomCode) return;
    this.ws.send(JSON.stringify({ type: 'voice:leave' }));
  }

  sendVoiceState(state: { muted?: boolean; speaking?: boolean; channel?: VoiceChannel }): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.roomCode) return;
    this.ws.send(JSON.stringify({ type: 'voice:state', ...state }));
  }

  sendVoiceOffer(toId: string, sdp: RTCSessionDescriptionInit): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.roomCode) return;
    this.ws.send(JSON.stringify({ type: 'voice:offer', toId, sdp }));
  }

  sendVoiceAnswer(toId: string, sdp: RTCSessionDescriptionInit): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.roomCode) return;
    this.ws.send(JSON.stringify({ type: 'voice:answer', toId, sdp }));
  }

  sendVoiceIce(toId: string, candidate: RTCIceCandidateInit): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.roomCode) return;
    this.ws.send(JSON.stringify({ type: 'voice:ice', toId, candidate }));
  }

  sendVoiceAudio(pcm: string, sampleRate: number, toIds?: string[]): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.roomCode) return;
    this.ws.send(JSON.stringify({ type: 'voice:audio', pcm, sampleRate, toIds }));
  }

  sendVoiceRelayRequest(toId: string, enable: boolean): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.roomCode) return;
    this.ws.send(JSON.stringify({ type: 'voice:relay-request', toId, enable }));
  }

  dispose(): void {
    this.closed = true;
    this.roomCode = null;
    this.queue = [];
    this.stopPingLoop();
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }
}
