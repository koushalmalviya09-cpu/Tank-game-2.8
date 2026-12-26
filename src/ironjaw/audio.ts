export type SoundEffectId =
  | 'kill'
  | '2-kill'
  | '3-kill'
  | 'streak'
  | 'rampage'
  | 'death'
  | 'respawn'
  | 'miss'
  | 'pop'
  | 'win'
  | 'mvp';

const SOUND_PATHS: Record<SoundEffectId, string> = {
  kill: './sounds/kill.mp3',
  '2-kill': './sounds/2-kill.mp3',
  '3-kill': './sounds/3-kill.mp3',
  streak: './sounds/streak.mp3',
  rampage: './sounds/rampage.mp3',
  death: './sounds/death.mp3',
  respawn: './sounds/respawn.mp3',
  miss: './sounds/miss.mp3',
  pop: './sounds/pop.mp3',
  win: './sounds/win.mp3',
  mvp: './sounds/mvp.mp3',
};

const ALL_SOUND_IDS: SoundEffectId[] = [
  'kill',
  '2-kill',
  '3-kill',
  'streak',
  'rampage',
  'death',
  'respawn',
  'miss',
  'pop',
  'win',
  'mvp',
];

const SOUND_GAINS: Record<SoundEffectId, number> = {
  kill: 0.92,
  '2-kill': 0.95,
  '3-kill': 0.95,
  streak: 0.92,
  rampage: 0.96,
  death: 0.85,
  respawn: 0.78,
  miss: 0.65,
  pop: 0.72,
  win: 0.82,
  mvp: 0.86,
};

const STORAGE_MUTED_KEY = 'ironjaw_muted';
const STORAGE_VOLUME_KEY = 'ironjaw_sfx_volume';
const DEFAULT_VOLUME = 0.85;
const VOICE_DUCK_FACTOR = 0.34;
const MISS_COOLDOWN_MS = 5000;
const SYNTH_BUS_GAIN = 0.78;

export class IronjawAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private synthGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private engineOsc: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;
  private volume = DEFAULT_VOLUME;
  private voiceDucking = false;
  private unlocked = false;
  private disposed = false;

  // Preloaded MP3 assets (raw bytes cached before unlock, decoded after unlock)
  private rawBuffers = new Map<SoundEffectId, ArrayBuffer>();
  private decodedBuffers = new Map<SoundEffectId, AudioBuffer>();
  private decodingPromises = new Map<SoundEffectId, Promise<AudioBuffer | null>>();
  private prefetchStarted = false;

  // Announcer channel (strictly non-overlapping)
  private currentAnnouncer: AudioBufferSourceNode | null = null;
  private announcerSeq = 0;

  // One-shot SFX channel
  private currentMiss: AudioBufferSourceNode | null = null;
  private lastMissAt = -MISS_COOLDOWN_MS;
  private activeOneShots = new Set<AudioBufferSourceNode>();

  constructor() {
    try {
      this.muted = localStorage.getItem(STORAGE_MUTED_KEY) === '1';
      const rawVol = localStorage.getItem(STORAGE_VOLUME_KEY);
      if (rawVol !== null) {
        const parsed = Number(rawVol);
        if (Number.isFinite(parsed)) {
          this.volume = Math.max(0, Math.min(1, parsed));
        }
      }
    } catch {
      this.muted = false;
      this.volume = DEFAULT_VOLUME;
    }
    this.preloadAll();
  }

  private getEffectiveMasterGain(): number {
    if (this.muted) return 0;
    return this.volume * (this.voiceDucking ? VOICE_DUCK_FACTOR : 1);
  }

  private applyMasterGain(timeConstant = 0.05): void {
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.getEffectiveMasterGain(), this.ctx.currentTime, timeConstant);
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  getVolume(): number {
    return this.volume;
  }

  setVolume(nextVol: number): number {
    const clamped = Number.isFinite(nextVol) ? Math.max(0, Math.min(1, nextVol)) : DEFAULT_VOLUME;
    this.volume = clamped;
    try {
      localStorage.setItem(STORAGE_VOLUME_KEY, String(clamped));
    } catch {
      // ignore storage errors
    }
    this.applyMasterGain(0.04);
    return this.volume;
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    try {
      localStorage.setItem(STORAGE_MUTED_KEY, this.muted ? '1' : '0');
    } catch {
      // ignore storage errors
    }
    this.applyMasterGain(0.05);
    return this.muted;
  }

  setVoiceDucking(ducking: boolean): void {
    if (this.voiceDucking === ducking) return;
    this.voiceDucking = ducking;
    this.applyMasterGain(ducking ? 0.07 : 0.22);
  }

  preloadAll(): void {
    if (this.prefetchStarted || typeof fetch === 'undefined' || typeof window === 'undefined') return;
    this.prefetchStarted = true;
    for (const id of ALL_SOUND_IDS) {
      void this.fetchRawBuffer(id);
    }
  }

  private async fetchRawBuffer(id: SoundEffectId): Promise<ArrayBuffer | null> {
    const cached = this.rawBuffers.get(id);
    if (cached) return cached;
    try {
      const res = await fetch(SOUND_PATHS[id], { cache: 'force-cache' });
      if (!res.ok) return null;
      const ab = await res.arrayBuffer();
      if (this.disposed) return null;
      this.rawBuffers.set(id, ab);
      if (this.ctx && !this.decodedBuffers.has(id)) {
        void this.ensureDecoded(id);
      }
      return ab;
    } catch {
      return null;
    }
  }

  private ensureDecoded(id: SoundEffectId): Promise<AudioBuffer | null> {
    const existing = this.decodedBuffers.get(id);
    if (existing) return Promise.resolve(existing);
    const inflight = this.decodingPromises.get(id);
    if (inflight) return inflight;

    const promise = (async () => {
      const ctx = this.ctx;
      if (!ctx || this.disposed) return null;
      const raw = await this.fetchRawBuffer(id);
      if (!raw || this.disposed || this.ctx !== ctx) return null;
      try {
        const decoded = await ctx.decodeAudioData(raw.slice(0));
        if (this.disposed || this.ctx !== ctx) return null;
        this.decodedBuffers.set(id, decoded);
        return decoded;
      } catch {
        return null;
      } finally {
        this.decodingPromises.delete(id);
      }
    })();

    this.decodingPromises.set(id, promise);
    return promise;
  }

  unlock(): void {
    if (this.disposed) return;
    if (this.unlocked) {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }
      return;
    }
    const AudioCtx =
      window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    let ctx: AudioContext;
    try {
      ctx = new AudioCtx();
    } catch {
      return;
    }
    this.ctx = ctx;
    this.unlocked = true;

    const master = ctx.createGain();
    master.gain.value = this.getEffectiveMasterGain();
    master.connect(ctx.destination);
    this.masterGain = master;

    const synthBus = ctx.createGain();
    synthBus.gain.value = SYNTH_BUS_GAIN;
    synthBus.connect(master);
    this.synthGain = synthBus;

    const sfxBus = ctx.createGain();
    sfxBus.gain.value = 1;
    sfxBus.connect(master);
    this.sfxGain = sfxBus;

    // Shared white noise buffer for cannon blasts, ricochets, explosions
    const len = Math.floor(ctx.sampleRate * 1.6);
    const nb = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = nb.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    this.noiseBuffer = nb;

    // Heavy diesel tank engine rumble pitched by throttle
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.value = 38;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 115;
    const g = ctx.createGain();
    g.gain.value = 0;
    osc.connect(filter);
    filter.connect(g);
    g.connect(synthBus);
    osc.start();
    this.engineOsc = osc;
    this.engineGain = g;

    // Decode all preloaded MP3s into AudioBuffers so combat playback has zero latency
    for (const id of ALL_SOUND_IDS) {
      void this.ensureDecoded(id);
    }
  }

  private stopCurrentNode(node: AudioBufferSourceNode | null): void {
    if (!node) return;
    node.onended = null;
    try {
      node.stop();
    } catch {
      // already stopped
    }
    try {
      node.disconnect();
    } catch {
      // ignore
    }
  }

  stopAnnouncer(): void {
    this.announcerSeq += 1;
    this.stopCurrentNode(this.currentAnnouncer);
    this.currentAnnouncer = null;
  }

  private playAnnouncer(id: SoundEffectId, onComplete?: () => void, fallback?: () => void): void {
    this.stopAnnouncer();
    const mySeq = this.announcerSeq;
    const ctx = this.ctx;
    const bus = this.sfxGain;
    if (!ctx || !bus || this.disposed) return;

    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }

    const startWithBuffer = (buffer: AudioBuffer) => {
      if (this.disposed || mySeq !== this.announcerSeq || this.ctx !== ctx || !this.sfxGain) return;
      if (this.currentMiss) {
        this.stopCurrentNode(this.currentMiss);
        this.currentMiss = null;
      }
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      const gain = ctx.createGain();
      gain.gain.value = SOUND_GAINS[id];
      src.connect(gain);
      gain.connect(this.sfxGain);
      src.onended = () => {
        if (this.currentAnnouncer === src) {
          this.currentAnnouncer = null;
        }
        try {
          src.disconnect();
          gain.disconnect();
        } catch {
          // ignore
        }
        if (mySeq === this.announcerSeq && onComplete) {
          onComplete();
        }
      };
      this.currentAnnouncer = src;
      src.start(0);
    };

    const cached = this.decodedBuffers.get(id);
    if (cached) {
      startWithBuffer(cached);
      return;
    }

    void this.ensureDecoded(id).then((decoded) => {
      if (this.disposed || mySeq !== this.announcerSeq) return;
      if (decoded) {
        startWithBuffer(decoded);
      } else if (fallback) {
        fallback();
        if (onComplete) onComplete();
      }
    });
  }

  private playOneShot(id: SoundEffectId, trackAsMiss = false): void {
    const ctx = this.ctx;
    const bus = this.sfxGain;
    if (!ctx || !bus || this.disposed) return;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }

    const startWithBuffer = (buffer: AudioBuffer) => {
      if (this.disposed || this.ctx !== ctx || !this.sfxGain) return;
      if (trackAsMiss && this.currentAnnouncer) return;
      if (trackAsMiss && this.currentMiss) {
        this.stopCurrentNode(this.currentMiss);
        this.currentMiss = null;
      }
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      const gain = ctx.createGain();
      gain.gain.value = SOUND_GAINS[id];
      src.connect(gain);
      gain.connect(this.sfxGain);
      src.onended = () => {
        this.activeOneShots.delete(src);
        if (this.currentMiss === src) this.currentMiss = null;
        try {
          src.disconnect();
          gain.disconnect();
        } catch {
          // ignore
        }
      };
      this.activeOneShots.add(src);
      if (trackAsMiss) this.currentMiss = src;
      src.start(0);
    };

    const cached = this.decodedBuffers.get(id);
    if (cached) {
      startWithBuffer(cached);
      return;
    }
    void this.ensureDecoded(id).then((decoded) => {
      if (decoded) startWithBuffer(decoded);
    });
  }

  /**
   * Plays exactly one kill announcer sound with priority:
   * rampage (5+ without dying) > streak (4 without dying) > 3-kill (3 in 10s) > 2-kill (2 in 10s) > kill.
   */
  playKillAnnouncement(multiKillCount: number, killStreak: number): void {
    let id: SoundEffectId = 'kill';
    if (killStreak >= 5) {
      id = 'rampage';
    } else if (killStreak === 4) {
      id = 'streak';
    } else if (multiKillCount >= 3) {
      id = '3-kill';
    } else if (multiKillCount === 2) {
      id = '2-kill';
    }
    this.playAnnouncer(id, undefined, () => {
      if (id === 'kill') this.playKillConfirm();
      else this.playStreakChime(id === '2-kill' ? 2 : id === '3-kill' ? 3 : 4);
    });
  }

  playDeath(): void {
    this.playAnnouncer('death');
  }

  playRespawn(): void {
    this.playAnnouncer('respawn');
  }

  playMiss(): void {
    if (!this.ctx || !this.sfxGain || this.disposed) return;
    if (this.muted || this.volume <= 0) return;
    if (this.currentAnnouncer) return;
    const now = performance.now();
    if (now - this.lastMissAt < MISS_COOLDOWN_MS) return;
    this.lastMissAt = now;
    this.playOneShot('miss', true);
  }

  playPop(): void {
    if (this.disposed) return;
    if (!this.unlocked) this.unlock();
    this.playOneShot('pop', false);
  }

  playMatchEnd(didWin: boolean, isMvp: boolean): void {
    if (this.disposed) return;
    if (!this.unlocked) this.unlock();
    if (didWin && isMvp) {
      this.playAnnouncer('win', () => {
        this.playAnnouncer('mvp');
      });
    } else if (didWin) {
      this.playAnnouncer('win');
    } else if (isMvp) {
      this.playAnnouncer('mvp');
    } else {
      this.stopAnnouncer();
    }
  }

  updateEngine(speedNorm: number, active: boolean): void {
    if (!this.ctx || !this.engineOsc || !this.engineGain || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    this.engineOsc.frequency.setTargetAtTime(36 + speedNorm * 44, now, 0.09);
    this.engineGain.gain.setTargetAtTime(active ? 0.055 + speedNorm * 0.055 : 0, now, 0.14);
  }

  setBackgrounded(paused: boolean): void {
    if (!this.ctx || this.disposed) return;
    if (paused) {
      if (this.engineGain) {
        this.engineGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.02);
      }
      if (this.ctx.state === 'running') {
        void this.ctx.suspend().catch(() => {});
      }
    } else if (this.unlocked && this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
  }

  playCannon(overcharge = false): void {
    if (!this.ctx || !this.synthGain || !this.noiseBuffer || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;

    // Sub-bass thump
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(overcharge ? 155 : 135, now);
    osc.frequency.exponentialRampToValueAtTime(32, now + 0.32);
    const og = this.ctx.createGain();
    og.gain.setValueAtTime(overcharge ? 0.48 : 0.38, now);
    og.gain.exponentialRampToValueAtTime(0.0001, now + 0.38);
    osc.connect(og);
    og.connect(this.synthGain);
    osc.start(now);
    osc.stop(now + 0.4);

    // Filtered blast crackle
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(overcharge ? 2600 : 1900, now);
    filter.frequency.exponentialRampToValueAtTime(220, now + 0.42);
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.42, now);
    ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.46);
    src.connect(filter);
    filter.connect(ng);
    ng.connect(this.synthGain);
    src.start(now);
    src.stop(now + 0.5);
  }

  playImpact(isArmor: boolean): void {
    if (!this.ctx || !this.synthGain || !this.noiseBuffer || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    if (isArmor) {
      // Crisp metallic ping + hit-marker click
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(980, now);
      osc.frequency.exponentialRampToValueAtTime(360, now + 0.12);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.18, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);
      osc.connect(g);
      g.connect(this.synthGain);
      osc.start(now);
      osc.stop(now + 0.15);
    } else {
      // Concrete dust thud
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 620;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.14, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);
      src.connect(filter);
      filter.connect(g);
      g.connect(this.synthGain);
      src.start(now);
      src.stop(now + 0.2);
    }
  }

  playExplosion(): void {
    if (!this.ctx || !this.synthGain || !this.noiseBuffer || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1400, now);
    filter.frequency.exponentialRampToValueAtTime(120, now + 0.9);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.48, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.95);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.synthGain);
    src.start(now);
    src.stop(now + 1.0);
  }

  playRepair(): void {
    if (!this.ctx || !this.synthGain || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    [523.25, 659.25, 880].forEach((f, i) => {
      const osc = this.ctx!.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = f;
      const g = this.ctx!.createGain();
      g.gain.setValueAtTime(0.001, now + i * 0.06);
      g.gain.exponentialRampToValueAtTime(0.14, now + i * 0.06 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.06 + 0.28);
      osc.connect(g);
      g.connect(this.synthGain!);
      osc.start(now + i * 0.06);
      osc.stop(now + i * 0.06 + 0.3);
    });
  }

  playKillConfirm(): void {
    if (!this.ctx || !this.synthGain || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    [659.25, 987.77].forEach((f, i) => {
      const osc = this.ctx!.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = f;
      const g = this.ctx!.createGain();
      g.gain.setValueAtTime(0.18, now + i * 0.07);
      g.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.07 + 0.26);
      osc.connect(g);
      g.connect(this.synthGain!);
      osc.start(now + i * 0.07);
      osc.stop(now + i * 0.07 + 0.28);
    });
  }

  playStreakChime(streak: number): void {
    if (!this.ctx || !this.synthGain || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const notes = streak >= 4 ? [587.33, 783.99, 1046.5, 1318.5] : streak === 3 ? [587.33, 783.99, 1174.66] : [587.33, 880];
    notes.forEach((f, i) => {
      const osc = this.ctx!.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = f;
      const g = this.ctx!.createGain();
      g.gain.setValueAtTime(0.16, now + i * 0.065);
      g.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.065 + 0.3);
      osc.connect(g);
      g.connect(this.synthGain!);
      osc.start(now + i * 0.065);
      osc.stop(now + i * 0.065 + 0.32);
    });
  }

  playTick(isGo: boolean): void {
    if (!this.ctx || !this.synthGain || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = isGo ? 880 : 440;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(isGo ? 0.2 : 0.12, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + (isGo ? 0.36 : 0.16));
    osc.connect(g);
    g.connect(this.synthGain);
    osc.start(now);
    osc.stop(now + 0.4);
  }

  dispose(): void {
    this.disposed = true;
    this.stopAnnouncer();
    for (const src of this.activeOneShots) {
      this.stopCurrentNode(src);
    }
    this.activeOneShots.clear();
    this.currentMiss = null;
    this.decodedBuffers.clear();
    this.rawBuffers.clear();
    this.decodingPromises.clear();
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
      this.masterGain = null;
      this.synthGain = null;
      this.sfxGain = null;
      this.engineOsc = null;
      this.engineGain = null;
      this.noiseBuffer = null;
      this.unlocked = false;
    }
  }
}
