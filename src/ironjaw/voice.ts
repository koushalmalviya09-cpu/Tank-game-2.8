import type { MatchMode, TeamId, VoiceChannel, VoicePeerState } from './types';

export interface VoiceSignalSender {
  sendVoiceJoin: (channel: VoiceChannel, muted: boolean) => void;
  sendVoiceLeave: () => void;
  sendVoiceState: (state: { muted?: boolean; speaking?: boolean; channel?: VoiceChannel }) => void;
  sendVoiceOffer: (toId: string, sdp: RTCSessionDescriptionInit) => void;
  sendVoiceAnswer: (toId: string, sdp: RTCSessionDescriptionInit) => void;
  sendVoiceIce: (toId: string, candidate: RTCIceCandidateInit) => void;
  sendVoiceAudio?: (pcm: string, sampleRate: number, toIds?: string[]) => void;
  sendVoiceRelayRequest?: (toId: string, enable: boolean) => void;
}

export type MicPermissionState = 'granted' | 'prompt' | 'denied' | 'unknown';
export type VoicePeerSummaryState =
  | 'idle'
  | 'waiting'
  | 'connecting'
  | 'connected'
  | 'relay'
  | 'failed'
  | 'disconnected';

export interface VoiceStatusSnapshot {
  active: boolean;
  joining: boolean;
  muted: boolean;
  speaking: boolean;
  channel: VoiceChannel;
  error: string | null;
  connectedPeerCount: number;
  relayActive: boolean;
  playbackBlocked: boolean;
  forceRelay?: boolean;
  autoRelayPeerCount?: number;
  micPermission: MicPermissionState;
  peerState: VoicePeerSummaryState;
  localLevel: number;
  remoteLevel: number;
  turnConfigured: boolean;
}

export type VoiceConnectionType =
  | 'direct'
  | 'relay-grace'
  | 'relay-auto'
  | 'relay-forced'
  | 'connecting'
  | 'none';

export interface VoicePeerDiagnostic {
  id: string;
  iceState: string;
  pcState: string;
  connectionType: VoiceConnectionType;
  webrtcBytesSent: number;
  webrtcBytesReceived: number;
  webrtcPacketsReceived: number;
  relayBytesSent: number;
  relayBytesReceived: number;
  audioPaused: boolean;
  audioMuted: boolean;
  audioVolume: number;
  remoteLevel: number;
  remoteSpeaking: boolean;
  remoteMuted: boolean;
  remoteChannel: VoiceChannel;
  canHear: boolean;
  muteReason: string | null;
}

export interface VoiceDiagnosticsSnapshot {
  active: boolean;
  joining: boolean;
  micTesting: boolean;
  muted: boolean;
  speaking: boolean;
  channel: VoiceChannel;
  forceRelay: boolean;
  relayActive: boolean;
  playbackBlocked: boolean;
  playbackState: string;
  audioCtxState: string;
  sampleRate: number;
  micLevel: number;
  micFramesProcessed: number;
  bytesSentWebrtc: number;
  bytesReceivedWebrtc: number;
  bytesSentRelay: number;
  bytesReceivedRelay: number;
  relayFramesSent: number;
  relayFramesReceived: number;
  relayFramesQueued: number;
  error: string | null;
  micPermission: MicPermissionState;
  peerState: VoicePeerSummaryState;
  turnConfigured: boolean;
  peers: VoicePeerDiagnostic[];
}

function buildRtcConfig(): { config: RTCConfiguration; turnConfigured: boolean } {
  const iceServers: RTCIceServer[] = [
    // Public STUN servers (no https:// prefix — WebRTC requires stun:host:port)
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun.cloudflare.com:3478' },
  ];

  // Optional TURN server config slot (set via .env / Vite build variables for strict mobile NATs)
  const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env ?? {};
  const rawTurnUrls = (env.VITE_TURN_URLS ?? '').trim();
  const turnUsername = (env.VITE_TURN_USERNAME ?? '').trim();
  const turnCredential = (env.VITE_TURN_CREDENTIAL ?? '').trim();
  let turnConfigured = false;

  if (rawTurnUrls) {
    const urls = rawTurnUrls
      .split(',')
      .map((u) => u.trim())
      .filter(Boolean);
    if (urls.length > 0) {
      const turnEntry: RTCIceServer = { urls };
      if (turnUsername) turnEntry.username = turnUsername;
      if (turnCredential) turnEntry.credential = turnCredential;
      iceServers.push(turnEntry);
      turnConfigured = true;
    }
  }

  return {
    config: {
      iceCandidatePoolSize: 4,
      iceServers,
    },
    turnConfigured,
  };
}

const RTC_SETUP = buildRtcConfig();
const RTC_CONFIG: RTCConfiguration = RTC_SETUP.config;

const RELAY_SAMPLE_RATE = 16000;
const RELAY_FRAME_SIZE = 2048; // ~128ms @ 16kHz
const P2P_GRACE_MS = 2800;
const SILENT_P2P_TRIGGER_MS = 2200;
const SILENT_P2P_MAX_WAIT_MS = 4000;
const MAX_QUEUED_RELAY_FRAMES = 5; // ~640ms buffer while AudioContext is suspended
const RELAY_SPEECH_RMS_THRESHOLD = 0.008;
const ANALYSER_FALLBACK_THRESHOLD = 20;

interface PeerStatsState {
  webrtcBytesSent: number;
  webrtcBytesReceived: number;
  webrtcPacketsReceived: number;
  prevBytesReceived: number;
  relayBytesSent: number;
  relayBytesReceived: number;
  lastInboundAdvanceAt: number;
  connectedAt: number;
  remoteSpeakingSince: number;
  remoteLevel: number;
}

interface QueuedRelayFrame {
  floats: Float32Array;
  sampleRate: number;
}

function encodePcm16Base64(samples: Int16Array): string {
  const bytes = new Uint8Array(samples.buffer, samples.byteOffset, samples.byteLength);
  let binary = '';
  const chunk = 0x800;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function decodePcm16ToFloat32(b64: string): Float32Array | null {
  try {
    const binary = atob(b64);
    const len = binary.length & ~1;
    if (len < 2) return null;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    const view = new DataView(bytes.buffer);
    const count = len >> 1;
    const out = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      out[i] = view.getInt16(i * 2, true) / 32768;
    }
    return out;
  } catch {
    return null;
  }
}

function resampleLinear(input: Float32Array, fromRate: number, toRate: number): Float32Array {
  if (!input.length || fromRate <= 0 || toRate <= 0) return input;
  if (Math.abs(fromRate - toRate) < 1) return input;
  const ratio = fromRate / toRate;
  const outLength = Math.max(1, Math.round(input.length / ratio));
  const out = new Float32Array(outLength);
  const lastIdx = input.length - 1;
  for (let i = 0; i < outLength; i++) {
    const pos = i * ratio;
    const idx = Math.floor(pos);
    const frac = pos - idx;
    const s0 = input[Math.min(idx, lastIdx)];
    const s1 = input[Math.min(idx + 1, lastIdx)];
    out[i] = s0 + (s1 - s0) * frac;
  }
  return out;
}

export class IronjawVoiceManager {
  private sender: VoiceSignalSender;
  private onStatus: (status: VoiceStatusSnapshot) => void;
  private localStream: MediaStream | null = null;
  private peers = new Map<string, RTCPeerConnection>();
  private peerJoinedAt = new Map<string, number>();
  private p2pConnected = new Set<string>();
  private forcedRelayPeers = new Set<string>(); // local receiver detected silent P2P and asked sender for relay
  private peerRequestedRelay = new Set<string>(); // remote receiver asked us to send relay frames
  private iceRestarted = new Set<string>();
  private pendingIce = new Map<string, RTCIceCandidateInit[]>();
  private makingOffer = new Set<string>();
  private remoteAudio = new Map<string, HTMLAudioElement>();
  private remoteAnalysers = new Map<
    string,
    { src: MediaStreamAudioSourceNode; analyser: AnalyserNode; buf: Uint8Array<ArrayBuffer> }
  >();
  private peerStates = new Map<string, VoicePeerState>();
  private peerStats = new Map<string, PeerStatsState>();
  private playerTeams = new Map<string, TeamId | null>();
  private selfId: string | null = null;
  private selfTeam: TeamId | null = null;
  private matchMode: MatchMode = 'ffa';
  private active = false;
  private joining = false;
  private joinGen = 0;
  private muted = false;
  private speaking = false;
  private channel: VoiceChannel = 'all';
  private error: string | null = null;
  private playbackBlocked = false;
  private relayActive = false;
  private forceRelay = false;
  private micPermission: MicPermissionState = 'unknown';
  private permissionStatus: PermissionStatus | null = null;
  private lastLevelEmitAt = 0;

  // Unified single AudioContext for mic metering, relay encode, relay playback, and test tone
  private voiceCtx: AudioContext | null = null;
  private playCompressor: DynamicsCompressorNode | null = null;
  private playGain: GainNode | null = null;

  // Mic capture pipeline
  private micSource: MediaStreamAudioSourceNode | null = null;
  private analyser: AnalyserNode | null = null;
  private analyserBuf: Uint8Array<ArrayBuffer> | null = null;
  private relayProcessor: ScriptProcessorNode | null = null;
  private relayMuteGain: GainNode | null = null;
  private meterTimer: ReturnType<typeof setInterval> | null = null;
  private statsTimer: ReturnType<typeof setInterval> | null = null;
  private relayBuf: number[] = [];
  private relayHangover = 0;
  private procSpeakingHangover = 0;
  private lastMicLevel = 0;
  private lastProcAt = 0;
  private micFramesProcessed = 0;

  // Standalone mic test (outside an online room)
  private micTestStream: MediaStream | null = null;
  private micTesting = false;
  private micTestGen = 0;

  // Incoming WebSocket relay playback queue (prevents dropping frames while suspended)
  private nextPlayTime = new Map<string, number>();
  private queuedRelayFrames = new Map<string, QueuedRelayFrame[]>();
  private totalRelayBytesSent = 0;
  private totalRelayBytesReceived = 0;
  private totalRelayFramesSent = 0;
  private totalRelayFramesReceived = 0;

  private gestureHandler: (() => void) | null = null;
  private visibilityHandler: (() => void) | null = null;

  constructor(sender: VoiceSignalSender, onStatus: (status: VoiceStatusSnapshot) => void) {
    this.sender = sender;
    this.onStatus = onStatus;
    this.bindUnlockGestures();
    this.watchMicPermission();
  }

  private watchMicPermission(): void {
    if (typeof navigator === 'undefined' || !navigator.permissions?.query) return;
    void navigator.permissions
      .query({ name: 'microphone' as PermissionName })
      .then((status) => {
        this.permissionStatus = status;
        const mapState = (s: PermissionState): MicPermissionState =>
          s === 'granted' || s === 'prompt' || s === 'denied' ? s : 'unknown';
        this.micPermission = mapState(status.state);
        status.onchange = () => {
          this.micPermission = mapState(status.state);
          this.emit();
        };
        this.emit();
      })
      .catch(() => {
        // Permissions API may not support 'microphone' on all Android WebViews
      });
  }

  private bindUnlockGestures(): void {
    if (typeof window === 'undefined') return;
    const handler = () => {
      this.unlockPlayback();
    };
    const visHandler = () => {
      if (document.visibilityState === 'visible') {
        this.unlockPlayback();
      }
    };
    this.gestureHandler = handler;
    this.visibilityHandler = visHandler;
    window.addEventListener('pointerdown', handler, { passive: true });
    window.addEventListener('touchstart', handler, { passive: true });
    window.addEventListener('click', handler, { passive: true });
    window.addEventListener('keydown', handler, { passive: true });
    document.addEventListener('visibilitychange', visHandler);
  }

  private unbindUnlockGestures(): void {
    if (typeof window === 'undefined') return;
    if (this.gestureHandler) {
      window.removeEventListener('pointerdown', this.gestureHandler);
      window.removeEventListener('touchstart', this.gestureHandler);
      window.removeEventListener('click', this.gestureHandler);
      window.removeEventListener('keydown', this.gestureHandler);
      this.gestureHandler = null;
    }
    if (this.visibilityHandler) {
      document.removeEventListener('visibilitychange', this.visibilityHandler);
      this.visibilityHandler = null;
    }
  }

  private ensureVoiceContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.voiceCtx || this.voiceCtx.state === 'closed') {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      try {
        const ctx = new AudioCtx();
        const compressor = ctx.createDynamicsCompressor();
        compressor.threshold.value = -22;
        compressor.knee.value = 18;
        compressor.ratio.value = 4;
        compressor.attack.value = 0.005;
        compressor.release.value = 0.12;
        const gain = ctx.createGain();
        gain.gain.value = 1.85;
        compressor.connect(gain);
        gain.connect(ctx.destination);

        ctx.onstatechange = () => {
          if (ctx.state === 'running') {
            this.playbackBlocked = false;
            this.flushAllQueuedRelayFrames();
            this.emit();
          } else if (ctx.state === 'suspended' && (this.active || this.remoteAudio.size > 0)) {
            this.playbackBlocked = true;
            this.emit();
          }
        };

        this.voiceCtx = ctx;
        this.playCompressor = compressor;
        this.playGain = gain;
      } catch {
        return null;
      }
    }
    if (this.voiceCtx.state === 'suspended') {
      this.voiceCtx
        .resume()
        .then(() => {
          if (this.voiceCtx?.state === 'running') {
            this.playbackBlocked = false;
            this.flushAllQueuedRelayFrames();
            this.emit();
          }
        })
        .catch(() => {
          this.playbackBlocked = true;
          this.emit();
        });
    }
    return this.voiceCtx;
  }

  private trySetAudioSink(audio: HTMLAudioElement): void {
    const sinkAudio = audio as HTMLAudioElement & { setSinkId?: (id: string) => Promise<void> };
    if (typeof sinkAudio.setSinkId === 'function') {
      void sinkAudio.setSinkId('default').catch(() => {});
    }
  }

  unlockPlayback(): void {
    const ctx = this.voiceCtx;
    if (ctx && ctx.state === 'suspended') {
      ctx
        .resume()
        .then(() => {
          if (ctx.state === 'running') {
            this.playbackBlocked = false;
            this.flushAllQueuedRelayFrames();
            this.emit();
          }
        })
        .catch(() => {
          this.playbackBlocked = true;
          this.emit();
        });
    } else if (ctx && ctx.state === 'running') {
      this.flushAllQueuedRelayFrames();
    }

    let stillBlocked = Boolean(ctx && ctx.state === 'suspended');
    for (const [peerId, audio] of this.remoteAudio) {
      audio.volume = 1;
      audio.muted = !this.canHearPeer(peerId);
      if (audio.paused && audio.srcObject) {
        stillBlocked = true;
        audio
          .play()
          .then(() => {
            if (!this.hasPausedRemoteAudio() && this.voiceCtx?.state !== 'suspended') {
              this.playbackBlocked = false;
              this.emit();
            }
          })
          .catch(() => {
            this.playbackBlocked = true;
            this.emit();
          });
      }
    }
    if (!stillBlocked && this.playbackBlocked) {
      this.playbackBlocked = false;
      this.emit();
    }
  }

  private hasPausedRemoteAudio(): boolean {
    for (const audio of this.remoteAudio.values()) {
      if (audio.paused && audio.srcObject) return true;
    }
    return false;
  }

  private getOrCreatePeerStats(peerId: string): PeerStatsState {
    let st = this.peerStats.get(peerId);
    if (!st) {
      const now = performance.now();
      st = {
        webrtcBytesSent: 0,
        webrtcBytesReceived: 0,
        webrtcPacketsReceived: 0,
        prevBytesReceived: 0,
        relayBytesSent: 0,
        relayBytesReceived: 0,
        lastInboundAdvanceAt: now,
        connectedAt: 0,
        remoteSpeakingSince: 0,
        remoteLevel: 0,
      };
      this.peerStats.set(peerId, st);
    }
    return st;
  }

  private getPeerConnectionType(peerId: string): VoiceConnectionType {
    if (this.forceRelay) return 'relay-forced';
    if (this.forcedRelayPeers.has(peerId) || this.peerRequestedRelay.has(peerId)) {
      return 'relay-auto';
    }
    if (this.p2pConnected.has(peerId)) return 'direct';
    const started = this.peerJoinedAt.get(peerId);
    if (started !== undefined && performance.now() - started >= P2P_GRACE_MS) {
      return 'relay-grace';
    }
    if (this.peers.has(peerId)) return 'connecting';
    return 'none';
  }

  private getRelayTargetIds(): string[] {
    if (!this.active || !this.selfId) return [];
    const now = performance.now();
    const targets: string[] = [];
    for (const [peerId] of this.peerStates) {
      if (peerId === this.selfId) continue;
      if (!this.canRouteToPeer(peerId)) continue;
      if (this.forceRelay) {
        targets.push(peerId);
        continue;
      }
      if (this.peerRequestedRelay.has(peerId) || this.forcedRelayPeers.has(peerId)) {
        targets.push(peerId);
        continue;
      }
      if (this.p2pConnected.has(peerId)) continue;
      const started = this.peerJoinedAt.get(peerId) ?? now;
      if (now - started >= P2P_GRACE_MS) {
        targets.push(peerId);
      }
    }
    return targets;
  }

  private getPeerSummaryState(): VoicePeerSummaryState {
    if (this.joining) return 'connecting';
    if (!this.active) return 'idle';
    let hasRemotePeer = false;
    let hasConnected = false;
    let hasFailed = false;
    let hasDisconnected = false;
    let hasConnecting = false;
    for (const [peerId] of this.peerStates) {
      if (peerId === this.selfId) continue;
      hasRemotePeer = true;
      const pc = this.peers.get(peerId);
      const state = pc?.connectionState ?? 'new';
      const ice = pc?.iceConnectionState ?? 'new';
      if (this.p2pConnected.has(peerId) || state === 'connected' || ice === 'connected' || ice === 'completed') {
        hasConnected = true;
      } else if (state === 'failed' || ice === 'failed') {
        hasFailed = true;
      } else if (state === 'disconnected' || ice === 'disconnected') {
        hasDisconnected = true;
      } else {
        hasConnecting = true;
      }
    }
    if (!hasRemotePeer) return 'waiting';
    if (this.forceRelay || this.relayActive) return hasConnected ? 'connected' : 'relay';
    if (hasConnected) return 'connected';
    if (hasFailed) return 'failed';
    if (hasDisconnected) return 'disconnected';
    if (hasConnecting) return 'connecting';
    return 'waiting';
  }

  private getMaxRemoteLevel(): number {
    let maxLvl = 0;
    for (const [peerId, st] of this.peerStats) {
      if (peerId === this.selfId) continue;
      if (st.remoteLevel > maxLvl) maxLvl = st.remoteLevel;
    }
    return maxLvl;
  }

  private emit(): void {
    let remotePeerCount = 0;
    for (const [id] of this.peerStates) {
      if (id !== this.selfId) remotePeerCount++;
    }
    const nextRelay = this.getRelayTargetIds().length > 0;
    this.relayActive = nextRelay;
    this.lastLevelEmitAt = performance.now();
    this.onStatus({
      active: this.active,
      joining: this.joining,
      muted: this.muted,
      speaking: this.speaking,
      channel: this.channel,
      error: this.error,
      connectedPeerCount: remotePeerCount,
      relayActive: nextRelay,
      playbackBlocked: this.playbackBlocked,
      forceRelay: this.forceRelay,
      autoRelayPeerCount: this.forcedRelayPeers.size,
      micPermission: this.micPermission,
      peerState: this.getPeerSummaryState(),
      localLevel: this.muted ? 0 : this.lastMicLevel,
      remoteLevel: this.getMaxRemoteLevel(),
      turnConfigured: RTC_SETUP.turnConfigured,
    });
  }

  setSelfContext(
    selfId: string | null,
    selfTeam: TeamId | null,
    playerTeams: Map<string, TeamId | null>,
    matchMode: MatchMode = 'ffa',
  ): void {
    this.selfId = selfId;
    this.selfTeam = selfTeam;
    this.playerTeams = playerTeams;
    this.matchMode = matchMode;
    this.applyChannelRouting();
  }

  setForceRelay(enabled: boolean): void {
    if (this.forceRelay === enabled) return;
    this.forceRelay = enabled;
    if (this.active && this.selfId) {
      for (const [peerId] of this.peerStates) {
        if (peerId === this.selfId) continue;
        this.sender.sendVoiceRelayRequest?.(peerId, enabled || this.forcedRelayPeers.has(peerId));
      }
    }
    this.emit();
  }

  handleRelayRequest(fromId: string, enable: boolean): void {
    if (!fromId || fromId === this.selfId) return;
    if (enable) {
      this.peerRequestedRelay.add(fromId);
    } else {
      this.peerRequestedRelay.delete(fromId);
    }
    this.emit();
  }

  async playTestSound(): Promise<{ ok: boolean; state: string; sampleRate: number; error: string | null }> {
    const ctx = this.ensureVoiceContext();
    if (!ctx) {
      return { ok: false, state: 'unavailable', sampleRate: 0, error: 'AudioContext unavailable in this WebView.' };
    }
    try {
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }
      const now = ctx.currentTime + 0.02;
      const notes = [523.25, 659.25, 783.99]; // C5 -> E5 -> G5
      const target = this.playCompressor || ctx.destination;
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const env = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, now + idx * 0.14);
        env.gain.setValueAtTime(0.0001, now + idx * 0.14);
        env.gain.linearRampToValueAtTime(0.28, now + idx * 0.14 + 0.02);
        env.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.14 + 0.24);
        osc.connect(env);
        env.connect(target);
        osc.start(now + idx * 0.14);
        osc.stop(now + idx * 0.14 + 0.26);
      });
      this.playbackBlocked = ctx.state !== 'running';
      this.emit();
      return { ok: ctx.state === 'running', state: ctx.state, sampleRate: ctx.sampleRate, error: null };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Test sound playback failed.';
      return { ok: false, state: ctx.state, sampleRate: ctx.sampleRate, error: msg };
    }
  }

  async startMicTest(): Promise<void> {
    if (this.active || this.micTesting) return;
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      this.error = 'Microphone is unavailable in this browser/app.';
      this.emit();
      return;
    }
    const myGen = ++this.micTestGen;
    this.error = null;
    this.ensureVoiceContext();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          channelCount: 1,
        },
        video: false,
      });
      if (myGen !== this.micTestGen || this.active) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      this.micTestStream = stream;
      this.micTesting = true;
      this.micPermission = 'granted';
      // Re-resume AudioContext after Android mic focus acquisition
      const ctx = this.ensureVoiceContext();
      if (ctx && ctx.state === 'suspended') {
        void ctx.resume().catch(() => {});
      }
      this.startMicPipeline(stream);
      this.emit();
    } catch (err) {
      this.micTesting = false;
      const name = err instanceof Error ? err.name : '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        this.micPermission = 'denied';
        this.error = 'Mic permission denied. Allow microphone in settings to test.';
      } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        this.error = 'No microphone detected on this device.';
      } else {
        this.error = 'Could not start microphone test.';
      }
      this.emit();
    }
  }

  stopMicTest(): void {
    this.micTestGen += 1;
    if (!this.micTesting) return;
    this.micTesting = false;
    if (!this.active) {
      this.stopMicPipeline();
      this.lastMicLevel = 0;
      this.speaking = false;
    }
    if (this.micTestStream) {
      this.micTestStream.getTracks().forEach((t) => t.stop());
      this.micTestStream = null;
    }
    this.emit();
  }

  async join(channel: VoiceChannel = this.channel): Promise<void> {
    if (this.active || this.joining) return;
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      this.error = 'Microphone is unavailable in this browser/app.';
      this.emit();
      return;
    }

    if (this.micTesting) {
      this.stopMicTest();
    }

    this.joining = true;
    const myGen = ++this.joinGen;
    this.error = null;
    this.channel = channel;
    this.playbackBlocked = false;
    this.emit();

    // Create & warm up the unified AudioContext inside the user tap gesture
    this.ensureVoiceContext();
    this.unlockPlayback();

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          channelCount: 1,
        },
        video: false,
      });
      if (myGen !== this.joinGen) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      this.localStream = stream;
      this.micPermission = 'granted';
      this.localStream.getAudioTracks().forEach((track) => {
        track.enabled = !this.muted;
      });
      this.active = true;
      this.joining = false;

      // Android WebView often suspends AudioContext while acquiring mic focus — re-resume now
      const ctx = this.ensureVoiceContext();
      if (ctx && ctx.state === 'suspended') {
        void ctx.resume().catch(() => {});
      }

      this.startMicPipeline(stream);
      this.startStatsPolling();
      this.sender.sendVoiceJoin(this.channel, this.muted);
      this.emit();
    } catch (err) {
      this.joining = false;
      this.active = false;
      const name = err instanceof Error ? err.name : '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        this.micPermission = 'denied';
        this.error = 'Mic permission denied. Allow microphone in settings to talk.';
      } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        this.error = 'No microphone detected on this device.';
      } else {
        this.error = 'Could not start microphone.';
      }
      this.emit();
    }
  }

  leave(notifyServer = true): void {
    this.joinGen += 1;
    this.stopStatsPolling();
    this.stopMicPipeline();
    if (this.micTesting) {
      this.stopMicTest();
    }
    if (notifyServer && this.active) {
      this.sender.sendVoiceLeave();
    }
    for (const peerId of Array.from(this.peers.keys())) {
      this.closePeer(peerId);
    }
    for (const [peerId, audio] of Array.from(this.remoteAudio.entries())) {
      audio.pause();
      audio.srcObject = null;
      audio.remove();
      this.remoteAudio.delete(peerId);
    }
    this.disconnectAllRemoteAnalysers();
    this.peerStates.clear();
    this.peerJoinedAt.clear();
    this.peerStats.clear();
    this.p2pConnected.clear();
    this.forcedRelayPeers.clear();
    this.peerRequestedRelay.clear();
    this.iceRestarted.clear();
    this.pendingIce.clear();
    this.nextPlayTime.clear();
    this.queuedRelayFrames.clear();
    this.relayBuf = [];
    this.relayHangover = 0;
    this.procSpeakingHangover = 0;
    this.lastMicLevel = 0;
    this.micFramesProcessed = 0;
    this.totalRelayBytesSent = 0;
    this.totalRelayBytesReceived = 0;
    this.totalRelayFramesSent = 0;
    this.totalRelayFramesReceived = 0;
    if (this.localStream) {
      this.localStream.getTracks().forEach((t) => t.stop());
      this.localStream = null;
    }
    this.active = false;
    this.joining = false;
    this.speaking = false;
    this.relayActive = false;
    this.playbackBlocked = false;
    this.error = null;
    this.emit();
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (!muted) {
      // Direct user gesture on Unmute: ensure AudioContext & remote <audio> are unlocked
      this.ensureVoiceContext();
      this.unlockPlayback();
    }
    if (this.localStream) {
      this.localStream.getAudioTracks().forEach((t) => {
        t.enabled = !muted;
      });
    }
    if (muted) {
      this.speaking = false;
      this.lastMicLevel = 0;
      this.relayBuf = [];
      this.relayHangover = 0;
      this.procSpeakingHangover = 0;
    }
    if (this.active) {
      this.sender.sendVoiceState({ muted, speaking: this.speaking });
    }
    this.emit();
  }

  toggleMute(): void {
    this.setMuted(!this.muted);
  }

  setChannel(channel: VoiceChannel): void {
    if (this.channel === channel) return;
    this.channel = channel;
    this.applyChannelRouting();
    if (this.active) {
      this.sender.sendVoiceState({ channel });
    }
    this.emit();
  }

  private getMuteReason(peerId: string): string | null {
    const peerState = this.peerStates.get(peerId);
    if (!peerState) return 'Peer not in voice';
    if (peerState.muted) return 'Peer mic is muted';
    if (this.matchMode === 'team' && (this.channel === 'team' || peerState.channel === 'team')) {
      const peerTeam = this.playerTeams.get(peerId) || null;
      if (!this.selfTeam || !peerTeam) return 'Team unknown (channel blocked)';
      if (this.selfTeam !== peerTeam) return `Different team (${peerTeam} vs ${this.selfTeam})`;
    }
    return null;
  }

  private canRouteToPeer(peerId: string): boolean {
    const peerState = this.peerStates.get(peerId);
    if (!peerState) return false;
    if (this.matchMode === 'team' && (this.channel === 'team' || peerState.channel === 'team')) {
      const peerTeam = this.playerTeams.get(peerId) || null;
      if (!this.selfTeam || !peerTeam || this.selfTeam !== peerTeam) return false;
    }
    return true;
  }

  private canHearPeer(peerId: string): boolean {
    const peerState = this.peerStates.get(peerId);
    if (!peerState || peerState.muted) return false;
    return this.canRouteToPeer(peerId);
  }

  private applyChannelRouting(): void {
    for (const [peerId, audio] of this.remoteAudio) {
      audio.muted = !this.canHearPeer(peerId);
    }
  }

  private scheduleRelayFrame(fromId: string, floats: Float32Array, sampleRate: number): boolean {
    const ctx = this.ensureVoiceContext();
    if (!ctx || ctx.state !== 'running') {
      return false;
    }
    try {
      const safeRate = Math.max(8000, Math.min(48000, Math.round(sampleRate || RELAY_SAMPLE_RATE)));
      const resampled = resampleLinear(floats, safeRate, ctx.sampleRate);
      const buffer = ctx.createBuffer(1, resampled.length, ctx.sampleRate);
      buffer.getChannelData(0).set(resampled);

      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.connect(this.playCompressor || ctx.destination);

      const now = ctx.currentTime;
      let startAt = this.nextPlayTime.get(fromId) ?? now + 0.04;
      if (startAt < now || startAt > now + 0.5) {
        startAt = now + 0.04;
      }
      src.start(startAt);
      this.nextPlayTime.set(fromId, startAt + buffer.duration);
      return true;
    } catch {
      return false;
    }
  }

  private flushAllQueuedRelayFrames(): void {
    if (!this.voiceCtx || this.voiceCtx.state !== 'running') return;
    for (const [peerId, queue] of Array.from(this.queuedRelayFrames.entries())) {
      this.queuedRelayFrames.delete(peerId);
      if (!this.canHearPeer(peerId)) continue;
      for (const frame of queue) {
        this.scheduleRelayFrame(peerId, frame.floats, frame.sampleRate);
      }
    }
  }

  handleRelayAudio(fromId: string, pcmBase64: string, sampleRate: number): void {
    if (!this.active || fromId === this.selfId) return;
    if (!this.canHearPeer(fromId)) return;

    // Only skip relay frames when direct WebRTC P2P is genuinely delivering audio bytes
    const st = this.getOrCreatePeerStats(fromId);
    const acceptRelay =
      this.forceRelay ||
      this.forcedRelayPeers.has(fromId) ||
      !this.p2pConnected.has(fromId) ||
      st.webrtcBytesReceived === 0;
    if (!acceptRelay) return;

    const floats = decodePcm16ToFloat32(pcmBase64);
    if (!floats || floats.length === 0) return;

    this.totalRelayFramesReceived += 1;
    const approxBytes = Math.floor((pcmBase64.length * 3) / 4);
    this.totalRelayBytesReceived += approxBytes;
    st.relayBytesReceived += approxBytes;

    // Compute peak for diagnostic meter
    let peak = 0;
    for (let i = 0; i < floats.length; i += 8) {
      const a = Math.abs(floats[i]);
      if (a > peak) peak = a;
    }
    st.remoteLevel = Math.max(st.remoteLevel * 0.65, Math.min(1, peak * 2.2));

    const played = this.scheduleRelayFrame(fromId, floats, sampleRate);
    if (!played) {
      const queue = this.queuedRelayFrames.get(fromId) || [];
      queue.push({ floats, sampleRate });
      while (queue.length > MAX_QUEUED_RELAY_FRAMES) queue.shift();
      this.queuedRelayFrames.set(fromId, queue);
      this.playbackBlocked = true;
      this.emit();
    }
  }

  private startStatsPolling(): void {
    this.stopStatsPolling();
    this.statsTimer = setInterval(() => {
      if (!this.active) return;
      const now = performance.now();
      let changed = false;

      // Update WebRTC analyser levels for live remote diagnostics
      for (const [peerId, entry] of this.remoteAnalysers) {
        entry.analyser.getByteFrequencyData(entry.buf);
        let sum = 0;
        const endBin = Math.min(28, entry.buf.length);
        for (let i = 2; i < endBin; i++) sum += entry.buf[i];
        const avg = sum / Math.max(1, endBin - 2);
        const st = this.getOrCreatePeerStats(peerId);
        st.remoteLevel = Math.max(st.remoteLevel * 0.6, Math.min(1, avg / 160));
      }

      for (const [peerId, pc] of this.peers) {
        const peerState = this.peerStates.get(peerId);
        const st = this.getOrCreatePeerStats(peerId);

        if (peerState?.speaking && !peerState.muted) {
          if (st.remoteSpeakingSince === 0) st.remoteSpeakingSince = now;
        } else {
          st.remoteSpeakingSince = 0;
        }

        void pc
          .getStats()
          .then((report) => {
            if (!this.active || this.peers.get(peerId) !== pc) return;
            let bytesIn = 0;
            let packetsIn = 0;
            let bytesOut = 0;
            let audioLevel = 0;
            report.forEach((stat) => {
              const s = stat as unknown as Record<string, unknown>;
              if (stat.type === 'inbound-rtp' && (s.kind === 'audio' || s.mediaType === 'audio')) {
                if (typeof s.bytesReceived === 'number') bytesIn += s.bytesReceived;
                if (typeof s.packetsReceived === 'number') packetsIn += s.packetsReceived;
                if (typeof s.audioLevel === 'number') audioLevel = Math.max(audioLevel, s.audioLevel);
              } else if (stat.type === 'outbound-rtp' && (s.kind === 'audio' || s.mediaType === 'audio')) {
                if (typeof s.bytesSent === 'number') bytesOut += s.bytesSent;
              }
            });

            if (bytesIn > st.prevBytesReceived) {
              st.lastInboundAdvanceAt = performance.now();
            }
            st.prevBytesReceived = bytesIn;
            st.webrtcBytesReceived = bytesIn;
            st.webrtcPacketsReceived = packetsIn;
            st.webrtcBytesSent = bytesOut;
            if (audioLevel > 0) {
              st.remoteLevel = Math.max(st.remoteLevel * 0.6, Math.min(1, audioLevel * 1.4));
            }

            // Auto-switch to server relay when direct WebRTC is connected yet silent!
            const tNow = performance.now();
            const isConnected = this.p2pConnected.has(peerId);
            const peerTalking = Boolean(peerState?.speaking && !peerState.muted && this.canHearPeer(peerId));
            const silentMs = tNow - st.lastInboundAdvanceAt;
            const speakingDur = st.remoteSpeakingSince > 0 ? tNow - st.remoteSpeakingSince : 0;
            const connectedDur = st.connectedAt > 0 ? tNow - st.connectedAt : 0;

            if (
              isConnected &&
              !this.forcedRelayPeers.has(peerId) &&
              peerTalking &&
              ((silentMs >= SILENT_P2P_TRIGGER_MS && speakingDur >= SILENT_P2P_TRIGGER_MS) ||
                (bytesIn === 0 && connectedDur >= SILENT_P2P_MAX_WAIT_MS))
            ) {
              this.forcedRelayPeers.add(peerId);
              this.sender.sendVoiceRelayRequest?.(peerId, true);
              this.emit();
            }
          })
          .catch(() => {});
      }

      if (changed) this.emit();
    }, 1000);
  }

  private stopStatsPolling(): void {
    if (this.statsTimer) {
      clearInterval(this.statsTimer);
      this.statsTimer = null;
    }
  }

  private startMicPipeline(stream: MediaStream): void {
    this.stopMicPipeline();
    try {
      const ctx = this.ensureVoiceContext();
      if (!ctx) return;

      const source = ctx.createMediaStreamSource(stream);
      this.micSource = source;

      // 1) Analyser node (fallback meter + visual feedback)
      this.analyser = ctx.createAnalyser();
      this.analyser.fftSize = 256;
      this.analyser.smoothingTimeConstant = 0.55;
      source.connect(this.analyser);
      this.analyserBuf = new Uint8Array(new ArrayBuffer(this.analyser.frequencyBinCount));

      // 2) Unified RMS meter + linear-interpolated PCM16 downsampler for WebSocket relay
      if (typeof ctx.createScriptProcessor === 'function') {
        const proc = ctx.createScriptProcessor(2048, 1, 1);
        const muteGain = ctx.createGain();
        muteGain.gain.value = 0;
        const inRate = ctx.sampleRate || 48000;

        proc.onaudioprocess = (ev) => {
          this.lastProcAt = performance.now();
          this.micFramesProcessed += 1;

          const input = ev.inputBuffer.getChannelData(0);
          let energy = 0;
          for (let i = 0; i < input.length; i += 2) {
            const v = input[i];
            energy += v * v;
          }
          const rms = Math.sqrt(energy / Math.max(1, input.length / 2));

          if (this.muted) {
            this.lastMicLevel = 0;
            this.relayBuf = [];
            this.relayHangover = 0;
            this.procSpeakingHangover = 0;
            return;
          }

          // Normalized 0..1 level for diagnostics + UI
          this.lastMicLevel = Math.min(1, rms * 10);

          const voiceActive = rms > RELAY_SPEECH_RMS_THRESHOLD;
          if (voiceActive) {
            this.procSpeakingHangover = 4;
            this.relayHangover = 7;
          } else {
            if (this.procSpeakingHangover > 0) this.procSpeakingHangover -= 1;
            if (this.relayHangover > 0) this.relayHangover -= 1;
          }

          if (!this.active || !this.sender.sendVoiceAudio) return;
          const targets = this.getRelayTargetIds();
          if (targets.length === 0) {
            if (this.relayBuf.length > 0) this.relayBuf = [];
            return;
          }
          if (this.relayHangover <= 0) {
            this.relayBuf = [];
            return;
          }

          const resampled = resampleLinear(input, inRate, RELAY_SAMPLE_RATE);
          for (let i = 0; i < resampled.length; i++) {
            const s = Math.max(-1, Math.min(1, resampled[i] * 1.25));
            this.relayBuf.push(Math.round(s * 32767));
          }

          while (this.relayBuf.length >= RELAY_FRAME_SIZE) {
            const chunk = this.relayBuf.splice(0, RELAY_FRAME_SIZE);
            const pcm16 = Int16Array.from(chunk);
            const b64 = encodePcm16Base64(pcm16);
            this.sender.sendVoiceAudio(b64, RELAY_SAMPLE_RATE, targets);
            this.totalRelayFramesSent += 1;
            const sentBytes = pcm16.byteLength;
            this.totalRelayBytesSent += sentBytes;
            for (const tid of targets) {
              this.getOrCreatePeerStats(tid).relayBytesSent += sentBytes;
            }
          }
        };

        source.connect(proc);
        proc.connect(muteGain);
        muteGain.connect(ctx.destination);
        this.relayProcessor = proc;
        this.relayMuteGain = muteGain;
      }

      let lastRelayState = this.relayActive;
      this.meterTimer = setInterval(() => {
        if (!this.active && !this.micTesting) return;
        if (this.voiceCtx && this.voiceCtx.state === 'suspended') {
          void this.voiceCtx.resume().catch(() => {});
        }

        const procFresh = performance.now() - this.lastProcAt < 500;
        let nextSpeaking = false;

        if (!this.muted && procFresh) {
          // Single source of truth: same RMS gate that drives WebSocket relay audio
          nextSpeaking = this.procSpeakingHangover > 0;
        } else if (!this.muted && this.analyser && this.analyserBuf) {
          // Fallback only if ScriptProcessor isn't firing
          this.analyser.getByteFrequencyData(this.analyserBuf);
          const startBin = 2;
          const endBin = Math.min(28, this.analyserBuf.length);
          let sum = 0;
          for (let i = startBin; i < endBin; i++) sum += this.analyserBuf[i];
          const avg = sum / Math.max(1, endBin - startBin);
          this.lastMicLevel = Math.min(1, avg / 120);
          nextSpeaking = avg > ANALYSER_FALLBACK_THRESHOLD;
        }

        const nextRelay = this.getRelayTargetIds().length > 0;
        const nowMs = performance.now();
        const shouldEmitLevel = nowMs - this.lastLevelEmitAt >= 240;
        if (nextSpeaking !== this.speaking || nextRelay !== lastRelayState) {
          lastRelayState = nextRelay;
          if (nextSpeaking !== this.speaking) {
            this.speaking = nextSpeaking;
            if (this.active) {
              this.sender.sendVoiceState({ speaking: nextSpeaking });
            }
          }
          this.emit();
        } else if (shouldEmitLevel && (this.active || this.micTesting)) {
          this.emit();
        }
      }, 120);
    } catch {
      // Speaking meter / relay pipeline failure shouldn't crash voice join
    }
  }

  private stopMicPipeline(): void {
    if (this.meterTimer) {
      clearInterval(this.meterTimer);
      this.meterTimer = null;
    }
    if (this.relayProcessor) {
      this.relayProcessor.onaudioprocess = null;
      try {
        this.relayProcessor.disconnect();
      } catch {
        // ignore
      }
      this.relayProcessor = null;
    }
    if (this.relayMuteGain) {
      try {
        this.relayMuteGain.disconnect();
      } catch {
        // ignore
      }
      this.relayMuteGain = null;
    }
    if (this.micSource) {
      try {
        this.micSource.disconnect();
      } catch {
        // ignore
      }
      this.micSource = null;
    }
    this.analyser = null;
    this.analyserBuf = null;
  }

  private disconnectRemoteAnalyser(peerId: string): void {
    const entry = this.remoteAnalysers.get(peerId);
    if (!entry) return;
    try {
      entry.src.disconnect();
      entry.analyser.disconnect();
    } catch {
      // ignore
    }
    this.remoteAnalysers.delete(peerId);
  }

  private disconnectAllRemoteAnalysers(): void {
    for (const peerId of Array.from(this.remoteAnalysers.keys())) {
      this.disconnectRemoteAnalyser(peerId);
    }
  }

  handlePeers(peers: VoicePeerState[]): void {
    const nextIds = new Set(peers.map((p) => p.id));
    this.peerStates.clear();
    peers.forEach((p) => this.peerStates.set(p.id, p));

    // Drop state for peers who left voice
    const knownPeerIds = new Set([
      ...this.peerJoinedAt.keys(),
      ...this.peers.keys(),
      ...this.forcedRelayPeers.keys(),
      ...this.peerRequestedRelay.keys(),
    ]);
    for (const peerId of knownPeerIds) {
      if (!nextIds.has(peerId)) {
        this.peerJoinedAt.delete(peerId);
        this.peerStats.delete(peerId);
        this.p2pConnected.delete(peerId);
        this.forcedRelayPeers.delete(peerId);
        this.peerRequestedRelay.delete(peerId);
        this.iceRestarted.delete(peerId);
        this.nextPlayTime.delete(peerId);
        this.queuedRelayFrames.delete(peerId);
        this.pendingIce.delete(peerId);
        this.closePeer(peerId);
      }
    }

    if (this.active && this.selfId) {
      const now = performance.now();
      for (const peer of peers) {
        if (peer.id === this.selfId) continue;
        if (!this.peerJoinedAt.has(peer.id)) {
          this.peerJoinedAt.set(peer.id, now);
        }
        if (this.forceRelay) {
          this.sender.sendVoiceRelayRequest?.(peer.id, true);
        }
        if (typeof RTCPeerConnection !== 'undefined' && !this.peers.has(peer.id)) {
          // Deterministic initiator prevents offer glare
          const shouldOffer = this.selfId.localeCompare(peer.id) > 0;
          const pc = this.ensurePeer(peer.id);
          if (shouldOffer && pc) {
            void this.createAndSendOffer(peer.id, pc);
          }
        }
      }
    }

    this.applyChannelRouting();
    this.emit();
  }

  private ensurePeer(peerId: string): RTCPeerConnection | null {
    const existing = this.peers.get(peerId);
    if (existing) return existing;
    if (!this.localStream || typeof RTCPeerConnection === 'undefined') return null;

    const pc = new RTCPeerConnection(RTC_CONFIG);
    this.peers.set(peerId, pc);
    this.getOrCreatePeerStats(peerId);

    const existingSenders = pc.getSenders();
    this.localStream.getAudioTracks().forEach((track) => {
      track.enabled = !this.muted;
      if (!existingSenders.some((sender) => sender.track === track)) {
        pc.addTrack(track, this.localStream!);
      }
    });

    pc.onicecandidate = (ev) => {
      if (ev.candidate) {
        this.sender.sendVoiceIce(peerId, ev.candidate.toJSON());
      }
    };

    pc.ontrack = (ev) => {
      const remoteStream = ev.streams?.[0] || new MediaStream([ev.track]);
      let audio = this.remoteAudio.get(peerId);
      if (!audio) {
        audio = document.createElement('audio');
        audio.autoplay = true;
        (audio as HTMLAudioElement & { playsInline?: boolean }).playsInline = true;
        audio.volume = 1.0;
        // Offscreen instead of hidden=true (display:none can block playback in some Android WebViews)
        audio.style.position = 'fixed';
        audio.style.left = '-9999px';
        audio.style.top = '-9999px';
        audio.style.width = '1px';
        audio.style.height = '1px';
        audio.style.opacity = '0';
        audio.style.pointerEvents = 'none';
        audio.setAttribute('playsinline', 'true');
        audio.setAttribute('webkit-playsinline', 'true');
        document.body.appendChild(audio);
        this.remoteAudio.set(peerId, audio);
      }
      audio.srcObject = remoteStream;
      audio.autoplay = true;
      (audio as HTMLAudioElement & { playsInline?: boolean }).playsInline = true;
      audio.volume = 1.0;
      audio.muted = !this.canHearPeer(peerId);
      this.trySetAudioSink(audio);

      const attemptPlay = () => {
        if (!audio || !audio.srcObject) return;
        audio.volume = 1.0;
        audio.muted = !this.canHearPeer(peerId);
        audio
          .play()
          .then(() => {
            if (!this.hasPausedRemoteAudio() && this.voiceCtx?.state !== 'suspended') {
              this.playbackBlocked = false;
              this.emit();
            }
          })
          .catch(() => {
            this.playbackBlocked = true;
            this.emit();
          });
      };

      ev.track.onunmute = () => {
        attemptPlay();
      };
      attemptPlay();

      // Attach non-output analyser for remote WebRTC level detection (does NOT connect to destination)
      this.disconnectRemoteAnalyser(peerId);
      const ctx = this.ensureVoiceContext();
      if (ctx) {
        try {
          const src = ctx.createMediaStreamSource(remoteStream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 128;
          analyser.smoothingTimeConstant = 0.55;
          src.connect(analyser);
          this.remoteAnalysers.set(peerId, {
            src,
            analyser,
            buf: new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount)),
          });
        } catch {
          // Non-fatal
        }
      }
    };

    const syncConnection = () => {
      const state = pc.connectionState;
      const ice = pc.iceConnectionState;
      const st = this.getOrCreatePeerStats(peerId);
      if (state === 'connected' || ice === 'connected' || ice === 'completed') {
        if (!this.p2pConnected.has(peerId)) {
          st.connectedAt = performance.now();
          st.lastInboundAdvanceAt = performance.now();
        }
        this.iceRestarted.delete(peerId);
        this.p2pConnected.add(peerId);
        this.emit();
      } else if (state === 'failed' || ice === 'failed') {
        this.p2pConnected.delete(peerId);
        if (!this.iceRestarted.has(peerId) && this.selfId && this.selfId.localeCompare(peerId) > 0) {
          this.iceRestarted.add(peerId);
          void this.createAndSendOffer(peerId, pc, true);
        }
        this.emit();
      } else if (state === 'disconnected' || ice === 'disconnected') {
        this.p2pConnected.delete(peerId);
        this.emit();
      } else if (state === 'closed' || ice === 'closed') {
        this.p2pConnected.delete(peerId);
        this.closePeer(peerId);
        this.emit();
      }
    };

    pc.oniceconnectionstatechange = syncConnection;
    pc.onconnectionstatechange = syncConnection;

    return pc;
  }

  private async flushPendingIce(peerId: string, pc: RTCPeerConnection): Promise<void> {
    const queued = this.pendingIce.get(peerId);
    if (!queued || queued.length === 0) return;
    this.pendingIce.delete(peerId);
    for (const candidate of queued) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch {
        // Ignore stale candidate
      }
    }
  }

  private async createAndSendOffer(
    peerId: string,
    pc: RTCPeerConnection,
    iceRestart = false,
  ): Promise<void> {
    if (this.makingOffer.has(peerId)) return;
    this.makingOffer.add(peerId);
    try {
      const offer = await pc.createOffer({ offerToReceiveAudio: true, iceRestart });
      if (!iceRestart && pc.signalingState !== 'stable') return;
      await pc.setLocalDescription(offer);
      if (pc.localDescription) {
        this.sender.sendVoiceOffer(peerId, pc.localDescription.toJSON());
      }
    } catch {
      // Peer likely left mid-negotiation
    } finally {
      this.makingOffer.delete(peerId);
    }
  }

  async handleOffer(fromId: string, sdp: RTCSessionDescriptionInit): Promise<void> {
    if (!this.active || !this.localStream) return;
    if (!this.peerJoinedAt.has(fromId)) {
      this.peerJoinedAt.set(fromId, performance.now());
    }
    const pc = this.ensurePeer(fromId);
    if (!pc) return;
    const polite = Boolean(this.selfId && this.selfId.localeCompare(fromId) < 0);
    const offerCollision = this.makingOffer.has(fromId) || pc.signalingState !== 'stable';
    if (offerCollision && !polite) {
      return;
    }
    try {
      if (offerCollision && polite) {
        await pc.setLocalDescription({ type: 'rollback' });
      }
      await pc.setRemoteDescription(new RTCSessionDescription(sdp));
      await this.flushPendingIce(fromId, pc);
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      if (pc.localDescription) {
        this.sender.sendVoiceAnswer(fromId, pc.localDescription.toJSON());
      }
    } catch {
      // Ignore stale offer
    }
  }

  async handleAnswer(fromId: string, sdp: RTCSessionDescriptionInit): Promise<void> {
    const pc = this.peers.get(fromId);
    if (!pc || pc.signalingState !== 'have-local-offer') return;
    try {
      await pc.setRemoteDescription(new RTCSessionDescription(sdp));
      await this.flushPendingIce(fromId, pc);
    } catch {
      // Ignore stale answer
    }
  }

  async handleIce(fromId: string, candidate: RTCIceCandidateInit): Promise<void> {
    const pc = this.peers.get(fromId);
    if (!pc || !pc.remoteDescription) {
      const list = this.pendingIce.get(fromId) || [];
      if (list.length < 40) list.push(candidate);
      this.pendingIce.set(fromId, list);
      return;
    }
    try {
      await pc.addIceCandidate(new RTCIceCandidate(candidate));
    } catch {
      // Ignore late ICE candidate
    }
  }

  getDiagnostics(): VoiceDiagnosticsSnapshot {
    let bytesSentWebrtc = 0;
    let bytesReceivedWebrtc = 0;
    let queuedCount = 0;
    for (const q of this.queuedRelayFrames.values()) {
      queuedCount += q.length;
    }

    const peerDiags: VoicePeerDiagnostic[] = [];
    for (const [peerId, ps] of this.peerStates) {
      if (peerId === this.selfId) continue;
      const pc = this.peers.get(peerId);
      const audio = this.remoteAudio.get(peerId);
      const st = this.getOrCreatePeerStats(peerId);
      bytesSentWebrtc += st.webrtcBytesSent;
      bytesReceivedWebrtc += st.webrtcBytesReceived;

      peerDiags.push({
        id: peerId,
        iceState: pc?.iceConnectionState ?? 'none',
        pcState: pc?.connectionState ?? 'none',
        connectionType: this.getPeerConnectionType(peerId),
        webrtcBytesSent: st.webrtcBytesSent,
        webrtcBytesReceived: st.webrtcBytesReceived,
        webrtcPacketsReceived: st.webrtcPacketsReceived,
        relayBytesSent: st.relayBytesSent,
        relayBytesReceived: st.relayBytesReceived,
        audioPaused: audio ? audio.paused : true,
        audioMuted: audio ? audio.muted : true,
        audioVolume: audio ? audio.volume : 0,
        remoteLevel: st.remoteLevel,
        remoteSpeaking: ps.speaking,
        remoteMuted: ps.muted,
        remoteChannel: ps.channel,
        canHear: this.canHearPeer(peerId),
        muteReason: this.getMuteReason(peerId),
      });
    }

    const ctxState = this.voiceCtx?.state ?? 'uninitialized';
    const anyAudioPaused = this.hasPausedRemoteAudio();
    const playbackState =
      this.playbackBlocked || ctxState === 'suspended'
        ? 'blocked/suspended'
        : anyAudioPaused && this.remoteAudio.size > 0
          ? 'paused'
          : ctxState === 'running'
            ? 'running'
            : ctxState;

    return {
      active: this.active,
      joining: this.joining,
      micTesting: this.micTesting,
      muted: this.muted,
      speaking: this.speaking,
      channel: this.channel,
      forceRelay: this.forceRelay,
      relayActive: this.relayActive,
      playbackBlocked: this.playbackBlocked,
      playbackState,
      audioCtxState: ctxState,
      sampleRate: this.voiceCtx?.sampleRate ?? 0,
      micLevel: this.lastMicLevel,
      micFramesProcessed: this.micFramesProcessed,
      bytesSentWebrtc,
      bytesReceivedWebrtc,
      bytesSentRelay: this.totalRelayBytesSent,
      bytesReceivedRelay: this.totalRelayBytesReceived,
      relayFramesSent: this.totalRelayFramesSent,
      relayFramesReceived: this.totalRelayFramesReceived,
      relayFramesQueued: queuedCount,
      error: this.error,
      micPermission: this.micPermission,
      peerState: this.getPeerSummaryState(),
      turnConfigured: RTC_SETUP.turnConfigured,
      peers: peerDiags,
    };
  }

  private closePeer(peerId: string): void {
    this.makingOffer.delete(peerId);
    this.p2pConnected.delete(peerId);
    this.iceRestarted.delete(peerId);
    this.pendingIce.delete(peerId);
    this.disconnectRemoteAnalyser(peerId);
    const pc = this.peers.get(peerId);
    if (pc) {
      pc.onicecandidate = null;
      pc.ontrack = null;
      pc.oniceconnectionstatechange = null;
      pc.onconnectionstatechange = null;
      pc.close();
      this.peers.delete(peerId);
    }
    const audio = this.remoteAudio.get(peerId);
    if (audio) {
      audio.pause();
      audio.srcObject = null;
      audio.remove();
      this.remoteAudio.delete(peerId);
    }
  }

  dispose(): void {
    this.unbindUnlockGestures();
    if (this.permissionStatus) {
      this.permissionStatus.onchange = null;
      this.permissionStatus = null;
    }
    this.leave(true);
    if (this.voiceCtx) {
      this.voiceCtx.close().catch(() => {});
      this.voiceCtx = null;
      this.playCompressor = null;
      this.playGain = null;
    }
  }
}
