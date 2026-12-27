import React, { useEffect, useRef, useState } from 'react';
import {
  Bot,
  Check,
  Copy,
  Map as MapIcon,
  Mic,
  MicOff,
  PhoneOff,
  Play,
  RefreshCw,
  Scale,
  Server,
  Shield,
  Users,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { isPackagedAppOrigin } from '../ironjaw/multiplayer';
import { VoiceDiagnosticsBadge } from './VoiceDiagnosticsBadge';
import {
  computeEffectiveStats,
  DEFAULT_UPGRADES,
  MAP_OPTIONS,
  TANK_LOADOUTS,
  TANK_PAINTS,
  type MapId,
  type MatchMode,
  type RoomPlayer,
  type RoomState,
  type TankLoadoutId,
  type TankPaintId,
  type TankUpgrades,
  type TeamId,
  type TeamSize,
  type VoiceChannel,
  type VoicePeerState,
} from '../ironjaw/types';
import type { VoiceStatusSnapshot } from '../ironjaw/voice';

interface MultiplayerModalProps {
  open: boolean;
  connected: boolean;
  pingMs: number | null;
  room: RoomState | null;
  selfId: string | null;
  error: string | null;
  notice: string | null;
  playerName: string;
  loadoutId: TankLoadoutId;
  paintId: TankPaintId;
  mapId: MapId;
  mode: MatchMode;
  teamSize: TeamSize;
  upgrades?: TankUpgrades;
  serverUrl: string;
  initialJoinCode?: string;
  voiceStatus: VoiceStatusSnapshot;
  voicePeers: VoicePeerState[];
  onNameChange: (name: string) => void;
  onLoadoutChange: (id: TankLoadoutId) => void;
  onPaintChange: (id: TankPaintId) => void;
  onMapChange: (id: MapId) => void;
  onModeChange: (mode: MatchMode) => void;
  onTeamSizeChange: (size: TeamSize) => void;
  onServerUrlSave: (url: string) => boolean;
  onReconnect: () => void;
  onCreateRoom: (createMapId: MapId, createMode: MatchMode, createTeamSize: TeamSize) => void;
  onJoinRoom: (code: string) => void;
  onLeaveRoom: () => void;
  onStartMatch: () => void;
  onSwitchTeam: (team: TeamId) => void;
  onBalanceTeams: () => void;
  onUpdateSettings: (settings: {
    fillBots?: boolean;
    targetKills?: number;
    mapId?: MapId;
    mode?: MatchMode;
    teamSize?: TeamSize;
  }) => void;
  onVoiceJoin: (channel?: VoiceChannel) => void;
  onVoiceLeave: () => void;
  onVoiceToggleMute: () => void;
  onVoiceChannelChange: (channel: VoiceChannel) => void;
  onOpenVoiceTest?: () => void;
  onClose: () => void;
}

const TARGET_KILL_OPTIONS = [10, 15, 20, 25, 30];

const shortMapLabel = (id: MapId): string => {
  if (id === 'alpine') return 'Arctic';
  if (id === 'valley') return 'Valley';
  return 'Desert';
};

export const MultiplayerModal: React.FC<MultiplayerModalProps> = ({
  open,
  connected,
  pingMs,
  room,
  selfId,
  error,
  notice,
  playerName,
  loadoutId,
  paintId,
  mapId,
  mode,
  teamSize,
  upgrades = DEFAULT_UPGRADES,
  serverUrl,
  initialJoinCode = '',
  voiceStatus,
  voicePeers,
  onNameChange,
  onLoadoutChange,
  onPaintChange,
  onMapChange,
  onModeChange,
  onTeamSizeChange,
  onServerUrlSave,
  onReconnect,
  onCreateRoom,
  onJoinRoom,
  onLeaveRoom,
  onStartMatch,
  onSwitchTeam,
  onBalanceTeams,
  onUpdateSettings,
  onVoiceJoin,
  onVoiceLeave,
  onVoiceToggleMute,
  onVoiceChannelChange,
  onOpenVoiceTest,
  onClose,
}) => {
  const [joinCode, setJoinCode] = useState(initialJoinCode.toUpperCase().slice(0, 8));
  const [copied, setCopied] = useState<'none' | 'link' | 'code'>('none');
  const [draftServerUrl, setDraftServerUrl] = useState(serverUrl);
  const [serverError, setServerError] = useState<string | null>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [showServerConfig, setShowServerConfig] = useState(
    () => isPackagedAppOrigin() && !serverUrl,
  );

  useEffect(() => {
    setDraftServerUrl(serverUrl);
  }, [serverUrl]);

  useEffect(() => {
    if (isPackagedAppOrigin() && !connected) {
      setShowServerConfig(true);
    }
  }, [connected]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  if (!open) return null;

  const isHost = Boolean(room && selfId && room.hostId === selfId);
  const isPackaged = isPackagedAppOrigin();
  const activePaint = TANK_PAINTS.find((p) => p.id === paintId) || TANK_PAINTS[0];
  const roomMode: MatchMode = room?.mode === 'team' ? 'team' : 'ffa';
  const roomTeamSize: TeamSize = room?.teamSize === 2 ? 2 : 4;
  const maxRoomPlayers = roomMode === 'team' ? roomTeamSize * 2 : 8;
  const activeRoomMap: MapId = room?.mapId || mapId;
  const selfPlayer = room?.players.find((p) => p.id === selfId) || null;
  const selfTeam: TeamId | null = roomMode === 'team' ? (selfPlayer?.team ?? 'blue') : null;

  const voicePeerMap = new Map<string, VoicePeerState>();
  voicePeers.forEach((vp) => voicePeerMap.set(vp.id, vp));

  const copyInvite = async () => {
    if (!room) return;
    const text = isPackaged
      ? room.code
      : `${window.location.origin}${window.location.pathname}?room=${room.code}`;
    let ok = false;
    try {
      await navigator.clipboard.writeText(text);
      ok = true;
    } catch {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', 'true');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        ok = document.execCommand('copy');
        document.body.removeChild(ta);
      } catch {
        ok = false;
      }
    }
    if (ok) {
      setCopied(isPackaged ? 'code' : 'link');
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopied('none'), 1800);
    } else {
      setCopied('none');
    }
  };

  const handleSaveServer = () => {
    setServerError(null);
    const ok = onServerUrlSave(draftServerUrl);
    if (!ok) {
      setServerError('Enter a valid https:// or wss:// server URL.');
    }
  };

  const renderPlayerCard = (p: RoomPlayer, accentTeam?: TeamId) => {
    const loadout = TANK_LOADOUTS.find((l) => l.id === p.loadoutId) || TANK_LOADOUTS[0];
    const vp = voicePeerMap.get(p.id);
    const isSpeaking = p.id === selfId ? voiceStatus.active && voiceStatus.speaking : Boolean(vp?.speaking && !vp.muted);
    const isVoiceJoined = p.id === selfId ? voiceStatus.active : Boolean(vp);
    const isVoiceMuted = p.id === selfId ? voiceStatus.muted : Boolean(vp?.muted);

    const borderClass = isSpeaking
      ? 'border-emerald-400 bg-[#1a2822]'
      : accentTeam === 'blue'
      ? 'border-sky-500/30 bg-[#15202b]'
      : accentTeam === 'red'
      ? 'border-rose-500/30 bg-[#26171a]'
      : 'border-[#e7e2d5]/12 bg-[#1b2024]';

    return (
      <div
        key={p.id}
        className={`flex items-center justify-between rounded-lg border px-3 py-2 transition-colors ${borderClass}`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <span
            className="w-3.5 h-3.5 rounded-sm border border-black/45 shrink-0"
            style={{ backgroundColor: p.hullColor || loadout.hullColor }}
          />
          <div className="min-w-0">
            <div className="truncate text-sm font-bold text-[#f7f3ea] flex items-center gap-1.5">
              <span className="truncate">{p.name}</span>
              {p.id === selfId && <span className="text-[9px] uppercase text-[#f59e0b] shrink-0">You</span>}
            </div>
            <div className="text-[10px] text-[#9c9586]">{loadout.name}</div>
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {isVoiceJoined && (
            <span
              className={`inline-flex items-center justify-center w-5 h-5 rounded ${
                isSpeaking
                  ? 'bg-emerald-500/25 text-emerald-300 animate-pulse'
                  : isVoiceMuted
                  ? 'bg-black/30 text-[#8e887b]'
                  : 'bg-white/10 text-[#cbd5e1]'
              }`}
              title={isSpeaking ? 'Speaking' : isVoiceMuted ? 'Mic muted' : 'Voice ready'}
            >
              {isVoiceMuted ? <MicOff className="w-3 h-3" /> : <Mic className="w-3 h-3" />}
            </span>
          )}
          {p.id === room?.hostId && (
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#fcd34d]">Host</span>
          )}
        </div>
      </div>
    );
  };

  const bluePlayers = room ? room.players.filter((p) => (p.team ?? 'blue') === 'blue') : [];
  const redPlayers = room ? room.players.filter((p) => p.team === 'red') : [];

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#090e14]/84 pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] pt-[max(0.5rem,env(safe-area-inset-top))] pb-[max(0.5rem,env(safe-area-inset-bottom))]">
      <div className="flex w-full max-w-2xl max-h-full flex-col overflow-hidden rounded-xl border border-[#425466] bg-[#16202a] text-[#f1f5f9] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#e7e2d5]/12 px-4 sm:px-5 py-2.5 [@media(min-height:481px)]:py-3.5 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <Users className="w-5 h-5 text-[#f59e0b] shrink-0" />
            <h2 className="font-display text-2xl font-extrabold uppercase tracking-wide truncate">
              {room ? `Squad Room ${room.code}` : 'Online Tank Room'}
            </h2>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span
              className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-[10px] font-bold uppercase tracking-wider tabular-nums ${
                connected
                  ? 'border-emerald-500/40 bg-emerald-950/50 text-emerald-300'
                  : 'border-amber-500/40 bg-amber-950/50 text-amber-300'
              }`}
            >
              {connected ? <Wifi className="w-3 h-3" /> : <WifiOff className="w-3 h-3" />}
              {connected ? (pingMs !== null ? `${pingMs}ms` : 'Live') : 'Offline'}
            </span>
            <button
              type="button"
              onClick={() => setShowServerConfig((v) => !v)}
              aria-label="Battle server settings"
              title="Battle server settings"
              className="p-2 rounded-lg text-[#c7c0b2] hover:bg-white/10 hover:text-white cursor-pointer"
            >
              <Server className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="p-2 rounded-lg text-[#c7c0b2] hover:bg-white/10 hover:text-white cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-3.5 [@media(min-height:481px)]:p-5 space-y-3.5 [@media(min-height:481px)]:space-y-4">
          {error && (
            <div className="rounded-lg border border-red-500/45 bg-red-950/60 px-3.5 py-2.5 text-sm text-red-200">
              {error}
            </div>
          )}
          {notice && (
            <div className="rounded-lg border border-[#f59e0b]/45 bg-[#2a2318] px-3.5 py-2 text-xs font-semibold text-[#fde68a]">
              {notice}
            </div>
          )}

          {/* Server URL panel */}
          {showServerConfig && (
            <div className="rounded-lg border border-[#f59e0b]/35 bg-[#1b1f22] p-3.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="ij-server-url"
                  className="text-[11px] font-bold uppercase tracking-wider text-[#fcd34d]"
                >
                  Battle Server URL
                </label>
                <button
                  type="button"
                  onClick={onReconnect}
                  className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-[#c7c0b2] hover:text-white cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3" />
                  Retry
                </button>
              </div>
              <div className="flex gap-2">
                <input
                  id="ij-server-url"
                  type="url"
                  value={draftServerUrl}
                  onChange={(e) => setDraftServerUrl(e.target.value)}
                  placeholder="https://your-live-server.run.app"
                  className="flex-1 min-w-0 rounded-lg border border-[#e7e2d5]/20 bg-[#121619] px-3 py-2 text-xs text-[#f7f3ea] placeholder:text-[#6f6a60] focus:border-[#f59e0b] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleSaveServer}
                  className="px-3.5 py-2 rounded-lg bg-[#f59e0b] text-[#14181a] text-xs font-extrabold uppercase tracking-wider hover:bg-[#fbbf24] cursor-pointer"
                >
                  Connect
                </button>
              </div>
              {serverError && <p className="text-[11px] text-red-300">{serverError}</p>}
              <p className="text-[11px] text-[#9c9586]">
                {isPackaged
                  ? 'Standalone APKs need a live hosted Tank Rush! server URL for online rooms with friends. Solo vs Bots works offline anytime.'
                  : 'Leave blank to use this site’s built-in multiplayer server.'}
              </p>
            </div>
          )}

          {!room ? (
            <>
              {/* Callsign */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold uppercase tracking-wider text-[#b8b1a3]" htmlFor="ij-callsign">
                  Callsign
                </label>
                <input
                  id="ij-callsign"
                  type="text"
                  maxLength={14}
                  value={playerName}
                  onChange={(e) => onNameChange(e.target.value)}
                  placeholder="Ranger"
                  className="w-full rounded-lg border border-[#e7e2d5]/20 bg-[#1d2226] px-3.5 py-2.5 text-sm font-semibold text-[#f7f3ea] placeholder:text-[#7e796e] focus:border-[#f59e0b] focus:outline-none"
                />
              </div>

              {/* Pre-room Mode & Battlefield selection */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-lg border border-[#e7e2d5]/12 bg-[#181c20] p-3">
                <div className="space-y-1.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#b8b1a3]">
                    <Shield className="w-3.5 h-3.5 text-[#f59e0b]" />
                    <span>Match Mode</span>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => onModeChange('ffa')}
                      className={`py-2 px-2 rounded-md border text-[11px] font-extrabold uppercase tracking-wider cursor-pointer ${
                        mode === 'ffa'
                          ? 'border-[#f59e0b] bg-[#f59e0b] text-[#14181a]'
                          : 'border-[#e7e2d5]/18 bg-[#121619] text-[#d9d2c5] hover:border-[#e7e2d5]/40'
                      }`}
                    >
                      Free-For-All
                    </button>
                    <button
                      type="button"
                      onClick={() => onModeChange('team')}
                      className={`py-2 px-2 rounded-md border text-[11px] font-extrabold uppercase tracking-wider cursor-pointer ${
                        mode === 'team'
                          ? 'border-sky-400 bg-sky-500 text-[#0c1520]'
                          : 'border-[#e7e2d5]/18 bg-[#121619] text-[#d9d2c5] hover:border-[#e7e2d5]/40'
                      }`}
                    >
                      Team Battle
                    </button>
                  </div>
                  {mode === 'team' && (
                    <div className="grid grid-cols-2 gap-1.5 pt-1">
                      {([2, 4] as const).map((sz) => (
                        <button
                          key={sz}
                          type="button"
                          onClick={() => onTeamSizeChange(sz)}
                          className={`py-1.5 rounded border text-[10px] font-black uppercase tracking-wider cursor-pointer ${
                            teamSize === sz
                              ? 'border-[#f5b82e] bg-[#f5b82e] text-[#111922]'
                              : 'border-[#425466] bg-[#121a22] text-[#c3d0dc] hover:border-[#f5b82e]/60'
                          }`}
                        >
                          {sz}v{sz} ({sz * 2} Players)
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#b8b1a3]">
                    <MapIcon className="w-3.5 h-3.5 text-[#f59e0b]" />
                    <span>Battlefield</span>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {MAP_OPTIONS.map((m) => {
                      const active = mapId === m.id;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => onMapChange(m.id)}
                          className={`py-2 px-1.5 rounded-md border text-[11px] font-extrabold uppercase tracking-wider cursor-pointer ${
                            active
                              ? 'border-[#f59e0b] bg-[#f59e0b] text-[#14181a]'
                              : 'border-[#e7e2d5]/18 bg-[#121619] text-[#d9d2c5] hover:border-[#e7e2d5]/40'
                          }`}
                        >
                          {shortMapLabel(m.id)}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Loadout cards */}
              <div className="space-y-1.5">
                <div className="text-xs font-bold uppercase tracking-wider text-[#b8b1a3]">Armor Chassis</div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {TANK_LOADOUTS.map((l) => {
                    const active = l.id === loadoutId;
                    const eff = computeEffectiveStats(l, upgrades);
                    return (
                      <button
                        key={l.id}
                        type="button"
                        onClick={() => onLoadoutChange(l.id)}
                        className={`text-left rounded-lg border p-3 transition-colors cursor-pointer ${
                          active
                            ? 'border-[#f59e0b] bg-[#2a2419]'
                            : 'border-[#e7e2d5]/15 bg-[#1b2024] hover:border-[#e7e2d5]/35'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-display text-lg font-bold tracking-wide text-[#f7f3ea]">
                            {l.name}
                          </span>
                          <span
                            className="w-3.5 h-3.5 rounded-sm border border-black/40 shrink-0"
                            style={{ backgroundColor: active ? activePaint.hullColor : l.hullColor }}
                          />
                        </div>
                        <div className="text-[11px] font-medium text-[#b8b1a3]">{l.role}</div>
                        <div className="mt-2 grid grid-cols-3 gap-1 text-[11px] tabular-nums text-[#dfd8ca]">
                          <div>
                            <span className="text-[#8e887b] block text-[9px] uppercase">HP</span>
                            {eff.maxHp}
                          </div>
                          <div>
                            <span className="text-[#8e887b] block text-[9px] uppercase">DMG</span>
                            {eff.damage}
                          </div>
                          <div>
                            <span className="text-[#8e887b] block text-[9px] uppercase">SPD</span>
                            {Math.round(eff.speed * 3.1)}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Hull Paint selector */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-[#b8b1a3]">
                  <span>Tank Paint</span>
                  <span className="text-[#fcd34d]">{activePaint.name}</span>
                </div>
                <div className="grid grid-cols-5 sm:grid-cols-10 gap-2">
                  {TANK_PAINTS.map((p) => {
                    const selected = p.id === paintId;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => onPaintChange(p.id)}
                        title={p.name}
                        aria-label={p.name}
                        className={`h-8 rounded-md border-2 transition-transform cursor-pointer ${
                          selected
                            ? 'scale-105 border-[#fbbf24] ring-2 ring-[#f59e0b]/45'
                            : 'border-white/20 hover:border-white/55'
                        }`}
                        style={{ backgroundColor: p.hullColor }}
                      />
                    );
                  })}
                </div>
              </div>

              {/* Create / Join */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => onCreateRoom(mapId, mode, teamSize)}
                  className="py-3 px-4 rounded-lg bg-[#f5b82e] text-[#111922] font-display text-lg font-extrabold uppercase tracking-wider hover:bg-[#fbbf24] transition-colors cursor-pointer"
                >
                  Create {mode === 'team' ? `${teamSize}v${teamSize} ` : ''}Room
                </button>
                <div className="flex gap-2">
                  <input
                    type="text"
                    maxLength={8}
                    value={joinCode}
                    onChange={(e) => setJoinCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                    placeholder="CODE"
                    className="flex-1 min-w-0 rounded-lg border border-[#e7e2d5]/20 bg-[#1d2226] px-3 text-center font-display text-xl font-extrabold uppercase tracking-[0.2em] text-[#f7f3ea] placeholder:text-[#6f6a60] focus:border-[#f59e0b] focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={joinCode.length < 4}
                    onClick={() => onJoinRoom(joinCode)}
                    className="px-4 py-2.5 rounded-lg border border-[#f59e0b]/60 bg-[#272219] text-sm font-extrabold uppercase tracking-wider text-[#fcd34d] hover:bg-[#362e20] disabled:opacity-40 cursor-pointer"
                  >
                    Join
                  </button>
                </div>
              </div>
              {!connected && (
                <p className="text-xs text-[#9c9586]">
                  {isPackaged && !serverUrl
                    ? 'Enter your hosted Battle Server URL above to connect with friends.'
                    : 'Connecting to battle server...'}
                </p>
              )}
            </>
          ) : (
            <>
              {/* Invite & room code */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#e7e2d5]/12 bg-[#1b2024] p-3.5">
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[#a9a295]">Room Code</div>
                  <div className="font-display text-3xl font-black tracking-[0.22em] text-[#f59e0b] tabular-nums">
                    {room.code}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void copyInvite()}
                  className="flex items-center gap-1.5 px-3.5 py-2.5 rounded-lg border border-[#e7e2d5]/20 bg-[#252b30] text-xs font-bold uppercase tracking-wider text-[#f3f0e8] hover:bg-[#2f373d] cursor-pointer"
                >
                  {copied !== 'none' ? <Check className="w-4 h-4 text-[#4ade80]" /> : <Copy className="w-4 h-4 text-[#f59e0b]" />}
                  {copied === 'code' ? 'Copied Code' : copied === 'link' ? 'Copied Link' : isPackaged ? 'Copy Code' : 'Copy Invite'}
                </button>
              </div>

              {/* Voice Chat Bar (optional WebRTC audio) */}
              <div className="rounded-lg border border-[#e7e2d5]/12 bg-[#171c1f] px-3 py-2.5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-[#c7c0b2]">
                    {voiceStatus.active && !voiceStatus.muted ? (
                      <Mic className={`w-3.5 h-3.5 ${voiceStatus.speaking ? 'text-emerald-400 animate-pulse' : 'text-[#f59e0b]'}`} />
                    ) : (
                      <MicOff className="w-3.5 h-3.5 text-[#8e887b]" />
                    )}
                    <span>Squad Voice</span>
                    {voiceStatus.active && (
                      <span className="text-[10px] font-semibold text-emerald-300 tabular-nums">
                        {voiceStatus.connectedPeerCount + 1} in voice
                      </span>
                    )}
                    {voiceStatus.active && voiceStatus.relayActive && (
                      <span
                        className="rounded px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-wider bg-sky-950/90 border border-sky-400/40 text-sky-200"
                        title="Using server audio relay because direct peer-to-peer was blocked or silent on this network"
                      >
                        {voiceStatus.forceRelay ? 'Relay (Forced)' : (voiceStatus.autoRelayPeerCount ?? 0) > 0 ? 'Relay (Auto)' : 'Relay'}
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {onOpenVoiceTest && (
                      <button
                        type="button"
                        onClick={onOpenVoiceTest}
                        className="px-2.5 py-1.5 rounded-md border border-[#425466] bg-[#121a22] text-[10px] font-extrabold uppercase tracking-wider text-[#cbd5e1] hover:border-[#f5b82e] hover:text-[#f5b82e] cursor-pointer"
                      >
                        Voice Test
                      </button>
                    )}
                    {!voiceStatus.active ? (
                      <button
                        type="button"
                        disabled={voiceStatus.joining}
                        onClick={() => onVoiceJoin(roomMode === 'team' ? 'team' : 'all')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-emerald-500/50 bg-emerald-950/60 text-[11px] font-extrabold uppercase tracking-wider text-emerald-200 hover:bg-emerald-900/70 disabled:opacity-50 cursor-pointer"
                      >
                        <Mic className="w-3 h-3" />
                        {voiceStatus.joining ? 'Connecting...' : 'Join Voice'}
                      </button>
                    ) : (
                      <>
                        {roomMode === 'team' && (
                          <div className="inline-flex rounded-md border border-[#e7e2d5]/18 overflow-hidden text-[10px] font-extrabold uppercase tracking-wider">
                            <button
                              type="button"
                              onClick={() => onVoiceChannelChange('team')}
                              className={`px-2 py-1 cursor-pointer ${
                                voiceStatus.channel === 'team'
                                  ? 'bg-sky-500 text-[#0b1622]'
                                  : 'bg-[#121619] text-[#a9a295] hover:text-white'
                              }`}
                            >
                              Team
                            </button>
                            <button
                              type="button"
                              onClick={() => onVoiceChannelChange('all')}
                              className={`px-2 py-1 cursor-pointer ${
                                voiceStatus.channel === 'all'
                                  ? 'bg-[#f59e0b] text-[#14181a]'
                                  : 'bg-[#121619] text-[#a9a295] hover:text-white'
                              }`}
                            >
                              All
                            </button>
                          </div>
                        )}
                        <button
                          type="button"
                          onClick={onVoiceToggleMute}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border text-[10px] font-extrabold uppercase tracking-wider cursor-pointer ${
                            voiceStatus.muted
                              ? 'border-red-500/50 bg-red-950/60 text-red-200'
                              : 'border-emerald-500/50 bg-emerald-950/50 text-emerald-200'
                          }`}
                        >
                          {voiceStatus.muted ? <MicOff className="w-3 h-3" /> : <Mic className="w-3 h-3" />}
                          {voiceStatus.muted ? 'Muted' : 'Mic On'}
                        </button>
                        <button
                          type="button"
                          onClick={onVoiceLeave}
                          aria-label="Leave voice chat"
                          title="Leave voice chat"
                          className="p-1.5 rounded-md border border-[#e7e2d5]/18 bg-[#121619] text-[#b8b1a3] hover:text-red-300 hover:border-red-500/40 cursor-pointer"
                        >
                          <PhoneOff className="w-3 h-3" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
                <VoiceDiagnosticsBadge voiceStatus={voiceStatus} />
                {voiceStatus.error && (
                  <p className="text-[11px] text-amber-300">{voiceStatus.error}</p>
                )}
                {voiceStatus.active && voiceStatus.playbackBlocked && (
                  <p className="text-[11px] text-sky-300">Tap anywhere on screen to enable friend audio.</p>
                )}
              </div>

              {/* Host Match Settings */}
              <div className="space-y-2.5 rounded-lg border border-[#e7e2d5]/12 bg-[#181c20] p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#b8b1a3]">
                    <Shield className="w-3.5 h-3.5 text-[#f59e0b]" />
                    <span>Mode</span>
                  </div>
                  {isHost ? (
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => onUpdateSettings({ mode: 'ffa' })}
                        className={`px-2.5 py-1 rounded border text-[11px] font-bold uppercase tracking-wider cursor-pointer ${
                          roomMode === 'ffa'
                            ? 'border-[#f5b82e] bg-[#f5b82e] text-[#111922]'
                            : 'border-[#425466] bg-[#121a22] text-[#d3dde7] hover:border-[#5a7187]'
                        }`}
                      >
                        FFA
                      </button>
                      <button
                        type="button"
                        disabled={room.players.length > 4}
                        title={room.players.length > 4 ? 'Too many players for 2v2' : 'Switch to 2v2'}
                        onClick={() => onUpdateSettings({ mode: 'team', teamSize: 2 })}
                        className={`px-2.5 py-1 rounded border text-[11px] font-bold uppercase tracking-wider ${
                          room.players.length > 4
                            ? 'border-[#344555] bg-[#121a22]/50 text-[#66798c] cursor-not-allowed'
                            : roomMode === 'team' && roomTeamSize === 2
                              ? 'border-sky-400 bg-sky-500 text-[#0c1520] cursor-pointer'
                              : 'border-[#425466] bg-[#121a22] text-[#d3dde7] hover:border-[#5a7187] cursor-pointer'
                        }`}
                      >
                        2v2
                      </button>
                      <button
                        type="button"
                        onClick={() => onUpdateSettings({ mode: 'team', teamSize: 4 })}
                        className={`px-2.5 py-1 rounded border text-[11px] font-bold uppercase tracking-wider cursor-pointer ${
                          roomMode === 'team' && roomTeamSize === 4
                            ? 'border-sky-400 bg-sky-500 text-[#0c1520]'
                            : 'border-[#425466] bg-[#121a22] text-[#d3dde7] hover:border-[#5a7187]'
                        }`}
                      >
                        4v4
                      </button>
                    </div>
                  ) : (
                    <span className={`text-xs font-bold uppercase tracking-wider ${roomMode === 'team' ? 'text-sky-300' : 'text-[#fde68a]'}`}>
                      {roomMode === 'team' ? `${roomTeamSize}v${roomTeamSize} Team Battle` : 'Free-For-All'}
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#e7e2d5]/8">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#b8b1a3]">
                    <MapIcon className="w-3.5 h-3.5 text-[#f59e0b]" />
                    <span>Battlefield</span>
                  </div>
                  {isHost ? (
                    <div className="flex flex-wrap gap-1.5">
                      {MAP_OPTIONS.map((m) => {
                        const active = activeRoomMap === m.id;
                        return (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => onUpdateSettings({ mapId: m.id })}
                            className={`px-2.5 py-1 rounded border text-[11px] font-bold uppercase tracking-wider cursor-pointer ${
                              active
                                ? 'border-[#f59e0b] bg-[#f59e0b] text-[#14181a]'
                                : 'border-[#e7e2d5]/20 bg-[#121619] text-[#d9d2c5] hover:border-[#e7e2d5]/40'
                            }`}
                          >
                            {shortMapLabel(m.id)}
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <span className="text-xs font-bold text-[#fde68a]">
                      {MAP_OPTIONS.find((m) => m.id === activeRoomMap)?.name || 'Desert Outpost'}
                    </span>
                  )}
                </div>

                {isHost && (
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#e7e2d5]/8">
                    <button
                      type="button"
                      onClick={() => onUpdateSettings({ fillBots: !room.fillBots })}
                      className={`inline-flex items-center gap-2 rounded-md border px-3 py-1.5 text-xs font-bold uppercase tracking-wider cursor-pointer ${
                        room.fillBots
                          ? 'border-[#f59e0b]/65 bg-[#2a2318] text-[#fde68a]'
                          : 'border-[#e7e2d5]/20 bg-[#121619] text-[#a9a295]'
                      }`}
                    >
                      <Bot className="w-3.5 h-3.5" />
                      AI Bots: {room.fillBots ? 'ON' : 'OFF'}
                    </button>
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-[#9c9586] mr-1">Kills</span>
                      {TARGET_KILL_OPTIONS.map((tk) => (
                        <button
                          key={tk}
                          type="button"
                          onClick={() => onUpdateSettings({ targetKills: tk })}
                          className={`px-2.5 py-1 rounded border text-xs font-bold tabular-nums cursor-pointer ${
                            room.targetKills === tk
                              ? 'border-[#f59e0b] bg-[#f59e0b] text-[#14181a]'
                              : 'border-[#e7e2d5]/20 bg-[#121619] text-[#d9d2c5] hover:border-[#e7e2d5]/40'
                          }`}
                        >
                          {tk}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Live paint quick-picker inside lobby */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-[#b8b1a3]">
                  <span>Your Paint</span>
                  <span className="text-[#fcd34d]">{activePaint.name}</span>
                </div>
                <div className="grid grid-cols-5 sm:grid-cols-10 gap-1.5">
                  {TANK_PAINTS.map((p) => {
                    const selected = p.id === paintId;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => onPaintChange(p.id)}
                        title={p.name}
                        aria-label={p.name}
                        className={`h-7 rounded-md border-2 transition-transform cursor-pointer ${
                          selected
                            ? 'scale-105 border-[#fbbf24] ring-1 ring-[#f59e0b]/45'
                            : 'border-white/18 hover:border-white/50'
                        }`}
                        style={{ backgroundColor: p.hullColor }}
                      />
                    );
                  })}
                </div>
              </div>

              {/* Roster */}
              <div>
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs font-bold uppercase tracking-wider text-[#b8b1a3]">
                  <span>Commanders ({room.players.length}/{maxRoomPlayers})</span>
                  <div className="flex items-center gap-2">
                    {roomMode === 'team' && isHost && (
                      <button
                        type="button"
                        onClick={onBalanceTeams}
                        className="inline-flex items-center gap-1 rounded border border-[#425466] bg-[#1d2834] px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-[#f5b82e] hover:border-[#f5b82e]/60 cursor-pointer"
                      >
                        <Scale className="w-3 h-3" />
                        Auto-Balance
                      </button>
                    )}
                    <span className="tabular-nums">First to {room.targetKills} kills</span>
                  </div>
                </div>

                {roomMode === 'team' ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {/* Blue Team */}
                    <div className="rounded-lg border border-sky-500/35 bg-[#111922] p-2.5 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-black uppercase tracking-wider text-sky-400 tabular-nums">
                          Blue Team ({bluePlayers.length}/{roomTeamSize})
                        </span>
                        {selfTeam !== 'blue' && (
                          <button
                            type="button"
                            onClick={() => onSwitchTeam('blue')}
                            className="px-2 py-0.5 rounded bg-sky-500/20 border border-sky-400/50 text-[10px] font-extrabold uppercase tracking-wider text-sky-200 hover:bg-sky-500/35 cursor-pointer"
                          >
                            Join Blue
                          </button>
                        )}
                      </div>
                      <div className="space-y-1.5">
                        {bluePlayers.map((p) => renderPlayerCard(p, 'blue'))}
                        {bluePlayers.length === 0 && (
                          <div className="text-[11px] text-[#7c8a96] py-2 text-center">No players yet</div>
                        )}
                      </div>
                    </div>

                    {/* Red Team */}
                    <div className="rounded-lg border border-rose-500/35 bg-[#201315] p-2.5 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-black uppercase tracking-wider text-rose-400 tabular-nums">
                          Red Team ({redPlayers.length}/{roomTeamSize})
                        </span>
                        {selfTeam !== 'red' && (
                          <button
                            type="button"
                            onClick={() => onSwitchTeam('red')}
                            className="px-2 py-0.5 rounded bg-rose-500/20 border border-rose-400/50 text-[10px] font-extrabold uppercase tracking-wider text-rose-200 hover:bg-rose-500/35 cursor-pointer"
                          >
                            Join Red
                          </button>
                        )}
                      </div>
                      <div className="space-y-1.5">
                        {redPlayers.map((p) => renderPlayerCard(p, 'red'))}
                        {redPlayers.length === 0 && (
                          <div className="text-[11px] text-[#967c80] py-2 text-center">No players yet</div>
                        )}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {room.players.map((p) => renderPlayerCard(p))}
                  </div>
                )}

                {room.fillBots && room.players.length < maxRoomPlayers && (
                  <p className="mt-2 text-xs text-[#9c9586]">
                    {roomMode === 'team'
                      ? 'Empty slots fill with Blue & Red AI teammates so squads stay balanced.'
                      : 'Empty slots fill with AI tanks so matches stay fast and action-packed.'}
                  </p>
                )}
              </div>

              {/* Footer buttons */}
              <div className="flex items-center justify-between gap-3 pt-1">
                <button
                  type="button"
                  onClick={onLeaveRoom}
                  className="px-4 py-2.5 rounded-lg border border-[#e7e2d5]/20 bg-[#1d2226] text-xs font-bold uppercase tracking-wider text-[#d9d2c5] hover:bg-[#293036] cursor-pointer"
                >
                  Leave Room
                </button>
                {isHost ? (
                  <button
                    type="button"
                    onClick={onStartMatch}
                    className="flex items-center gap-2 px-6 py-3 rounded-lg bg-[#f59e0b] text-[#14181a] font-display text-xl font-extrabold uppercase tracking-wider hover:bg-[#fbbf24] cursor-pointer"
                  >
                    <Play className="w-4 h-4 fill-current" />
                    Start Match
                  </button>
                ) : (
                  <span className="text-xs font-semibold uppercase tracking-wider text-[#b8b1a3]">
                    Waiting for host to start
                  </span>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
