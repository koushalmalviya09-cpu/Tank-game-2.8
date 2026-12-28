import React, { useState } from 'react';
import {
  Bot,
  Check,
  Copy,
  Crown,
  LogOut,
  Mic,
  MicOff,
  PhoneOff,
  Play,
  Scale,
  UserX,
  Users,
  Wrench,
} from 'lucide-react';
import { VoiceDiagnosticsBadge } from './VoiceDiagnosticsBadge';
import {
  MAP_OPTIONS,
  TANK_LOADOUTS,
  TANK_PAINTS,
  type MapId,
  type MatchMode,
  type RoomState,
  type TankLoadoutId,
  type TankPaintId,
  type TeamId,
  type TeamSize,
  type VoiceChannel,
  type VoicePeerState,
} from '../ironjaw/types';
import type { VoiceStatusSnapshot } from '../ironjaw/voice';

interface SquadLobbyOverlayProps {
  room: RoomState;
  selfId: string | null;
  paintId: TankPaintId;
  loadoutId: TankLoadoutId;
  voiceStatus: VoiceStatusSnapshot;
  voicePeers: VoicePeerState[];
  notice: string | null;
  error: string | null;
  onCopyCode: (code: string) => void;
  onToggleReady: (nextReady: boolean) => void;
  onKickPlayer: (targetId: string) => void;
  onSwitchTeam: (team: TeamId) => void;
  onBalanceTeams: () => void;
  onUpdateSettings: (settings: {
    fillBots?: boolean;
    targetKills?: number;
    mapId?: MapId;
    mode?: MatchMode;
    teamSize?: TeamSize;
  }) => void;
  onPaintChange: (id: TankPaintId) => void;
  onOpenCustomize: () => void;
  onVoiceJoin: (channel?: VoiceChannel) => void;
  onVoiceLeave: () => void;
  onVoiceToggleMute: () => void;
  onVoiceChannelChange: (channel: VoiceChannel) => void;
  onOpenVoiceTest?: () => void;
  onStartMatch: () => void;
  onLeaveRoom: () => void;
}

const TARGET_KILL_OPTIONS = [10, 15, 20, 25, 30];

const shortMapLabel = (id: MapId): string => {
  if (id === 'alpine') return 'Arctic';
  if (id === 'valley') return 'Redline';
  return 'Desert';
};

export const SquadLobbyOverlay: React.FC<SquadLobbyOverlayProps> = ({
  room,
  selfId,
  paintId,
  voiceStatus,
  voicePeers,
  notice,
  error,
  onCopyCode,
  onToggleReady,
  onKickPlayer,
  onSwitchTeam,
  onBalanceTeams,
  onUpdateSettings,
  onPaintChange,
  onOpenCustomize,
  onVoiceJoin,
  onVoiceLeave,
  onVoiceToggleMute,
  onVoiceChannelChange,
  onOpenVoiceTest,
  onStartMatch,
  onLeaveRoom,
}) => {
  const [copiedCode, setCopiedCode] = useState(false);

  const isHost = Boolean(selfId && room.hostId === selfId);
  const selfPlayer = room.players.find((p) => p.id === selfId) || null;
  const selfReady = Boolean(selfPlayer?.ready);
  const maxPlayers = room.mode === 'team' ? (room.teamSize === 2 ? 4 : 8) : 8;

  const handleCopy = () => {
    onCopyCode(room.code);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 1800);
  };

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between overflow-hidden pl-[max(0.55rem,env(safe-area-inset-left))] pr-[max(0.55rem,env(safe-area-inset-right))] pt-[max(0.45rem,env(safe-area-inset-top))] pb-[max(0.45rem,env(safe-area-inset-bottom))] gap-1.5">
      {/* TOP BAR: Room Code + Voice Quick Bar + Customize + Leave */}
      <div className="pointer-events-auto flex flex-wrap items-center justify-between gap-1.5 shrink-0">
        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
          {/* Room Code Badge */}
          <button
            type="button"
            onClick={handleCopy}
            className="flex items-center gap-2 rounded-lg border border-[#f5b82e]/60 bg-[#151e27]/94 px-2.5 py-1.5 text-left shadow-lg hover:bg-[#1e2a36] cursor-pointer"
            title="Copy squad room code"
          >
            <Users className="h-3.5 w-3.5 text-[#f5b82e] shrink-0" />
            <span className="font-mono text-sm font-black tracking-[0.14em] text-white">
              {room.code}
            </span>
            {copiedCode ? (
              <Check className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
            ) : (
              <Copy className="h-3.5 w-3.5 text-[#9fb0c2] shrink-0" />
            )}
          </button>

          <span className="rounded-lg border border-[#344555] bg-[#121a22]/92 px-2 py-1.5 text-[10px] font-extrabold uppercase tracking-wider text-[#cfd9e3] tabular-nums">
            {room.players.length}/{maxPlayers}
          </span>

          {/* Voice Join / Channel / Leave (keeps voice chat logic intact) */}
          <div className="flex items-center gap-1 rounded-lg border border-[#344555] bg-[#121a22]/92 px-1.5 py-1 shadow-lg">
            {!voiceStatus.active ? (
              <button
                type="button"
                disabled={voiceStatus.joining}
                onClick={() => onVoiceJoin(room.mode === 'team' ? 'team' : 'all')}
                className="flex items-center gap-1 rounded bg-[#233240] px-2 py-1 text-[10px] font-extrabold uppercase tracking-wider text-[#f5b82e] hover:bg-[#2c3f50] cursor-pointer disabled:opacity-50"
              >
                <Mic className="h-3 w-3" />
                <span>{voiceStatus.joining ? 'Joining...' : 'Join Voice'}</span>
              </button>
            ) : (
              <>
                {room.mode === 'team' && (
                  <div className="flex items-center rounded border border-[#344555] bg-[#0e141a] p-0.5">
                    {(['team', 'all'] as const).map((ch) => (
                      <button
                        key={ch}
                        type="button"
                        onClick={() => onVoiceChannelChange(ch)}
                        className={`rounded px-1.5 py-0.5 text-[9px] font-black uppercase cursor-pointer ${
                          voiceStatus.channel === ch
                            ? 'bg-[#f5b82e] text-[#111922]'
                            : 'text-[#8ea0b2] hover:text-white'
                        }`}
                      >
                        {ch}
                      </button>
                    ))}
                  </div>
                )}
                <button
                  type="button"
                  onClick={onVoiceLeave}
                  title="Leave voice chat"
                  aria-label="Leave voice chat"
                  className="rounded border border-red-500/40 bg-red-950/50 p-1 text-red-300 hover:bg-red-900/60 cursor-pointer"
                >
                  <PhoneOff className="h-3 w-3" />
                </button>
              </>
            )}
            {onOpenVoiceTest && (
              <button
                type="button"
                onClick={onOpenVoiceTest}
                className="rounded px-1.5 py-1 text-[9.5px] font-bold uppercase tracking-wider text-[#9fb0c2] hover:bg-white/10 hover:text-white cursor-pointer"
              >
                Test
              </button>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onOpenCustomize}
            className="flex items-center gap-1.5 rounded-lg border border-[#425466] bg-[#18212a]/94 px-2.5 py-1.5 text-[10px] font-extrabold uppercase tracking-wider text-[#eef3f8] hover:border-[#f5b82e] cursor-pointer shadow-lg"
          >
            <Wrench className="h-3.5 w-3.5 text-[#f5b82e]" />
            <span className="hidden sm:inline">Tank</span>
          </button>
          <button
            type="button"
            onClick={onLeaveRoom}
            className="flex items-center gap-1 rounded-lg border border-red-500/40 bg-[#1f1618]/94 px-2.5 py-1.5 text-[10px] font-extrabold uppercase tracking-wider text-red-300 hover:border-red-400 hover:text-red-200 cursor-pointer shadow-lg"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Leave</span>
          </button>
        </div>
      </div>

      {/* Notices / Errors */}
      {(error || notice) && (
        <div className="flex justify-center shrink-0">
          <div
            className={`max-w-[92vw] rounded-lg border px-3 py-1 text-[11px] font-bold shadow-lg ${
              error
                ? 'border-red-500/55 bg-[#2a1215]/95 text-red-200'
                : 'border-[#f5b82e]/50 bg-[#1a222b]/95 text-[#f5d07a]'
            }`}
          >
            {error || notice}
          </div>
        </div>
      )}

      {/* OPEN CENTER VIEWPORT: 3D desert garage & squad tanks live right here */}
      <div className="flex-1 min-h-0 flex flex-col justify-end pointer-events-none">
        {voiceStatus.active && (
          <div className="pointer-events-auto mb-1.5 hidden sm:block max-w-sm">
            <VoiceDiagnosticsBadge voiceStatus={voiceStatus} />
          </div>
        )}
      </div>

      {/* SQUAD CARDS STRIP: Horizontal scroll on narrow mobile, responsive wrap on desktop */}
      <div className="pointer-events-auto shrink-0 overflow-x-auto pb-0.5">
        <div className="flex flex-nowrap sm:flex-wrap items-stretch justify-start sm:justify-center gap-1.5 min-w-max sm:min-w-0">
          {room.players.map((p) => {
            const isSelf = p.id === selfId;
            const isPlayerHost = p.id === room.hostId;
            const loadout = TANK_LOADOUTS.find((l) => l.id === p.loadoutId) || TANK_LOADOUTS[0];
            const vp = voicePeers.find((v) => v.id === p.id);
            const inVoice = isSelf ? voiceStatus.active : Boolean(vp);
            const isMuted = isSelf ? voiceStatus.muted : Boolean(vp?.muted);
            const isSpeaking = isSelf ? voiceStatus.active && voiceStatus.speaking && !voiceStatus.muted : Boolean(vp?.speaking && !vp?.muted);
            const borderTone = isSpeaking
              ? 'border-emerald-400'
              : p.ready
                ? 'border-emerald-500/60'
                : room.mode === 'team' && p.team === 'blue'
                  ? 'border-sky-500/55'
                  : room.mode === 'team' && p.team === 'red'
                    ? 'border-rose-500/55'
                    : 'border-[#3c4f61]';

            return (
              <div
                key={p.id}
                className={`flex items-center gap-2 rounded-lg border ${borderTone} bg-[#141d26]/92 px-2.5 py-1.5 shadow-[0_8px_20px_rgba(0,0,0,0.5)] min-w-[168px] max-w-[235px]`}
              >
                {/* Paint swatch */}
                <span
                  className="h-7 w-2.5 rounded-sm border border-white/25 shrink-0"
                  style={{ backgroundColor: p.hullColor || loadout.hullColor }}
                  title={loadout.name}
                />

                {/* Name + status */}
                <div className="min-w-0 flex-1 leading-tight">
                  <div className="flex items-center gap-1 min-w-0">
                    {isPlayerHost && <Crown className="h-3 w-3 text-[#f5b82e] shrink-0" />}
                    <span className="truncate text-xs font-extrabold text-white">
                      {p.name}
                    </span>
                    {isSelf && (
                      <span className="text-[8.5px] font-black uppercase text-[#f5b82e] shrink-0">
                        You
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 flex items-center gap-1.5 text-[9.5px] font-bold uppercase tracking-wider">
                    <span className="text-[#9fb0c2] truncate">{loadout.name}</span>
                    <span className={p.ready ? 'text-emerald-400' : 'text-[#7f93a8]'}>
                      {p.ready ? 'Ready' : 'Wait'}
                    </span>
                    {room.mode === 'team' && p.team && (
                      <span className={p.team === 'blue' ? 'text-sky-300' : 'text-rose-300'}>
                        {p.team}
                      </span>
                    )}
                  </div>
                </div>

                {/* Self-mute toggle on OWN card ONLY; other players show mic/speaking indicator only */}
                {isSelf ? (
                  <button
                    type="button"
                    onClick={() => {
                      if (!voiceStatus.active) {
                        onVoiceJoin(room.mode === 'team' ? 'team' : 'all');
                      } else {
                        onVoiceToggleMute();
                      }
                    }}
                    title={!voiceStatus.active ? 'Join voice & unmute' : voiceStatus.muted ? 'Unmute mic' : 'Mute mic'}
                    aria-label={!voiceStatus.active ? 'Join voice chat' : voiceStatus.muted ? 'Unmute microphone' : 'Mute microphone'}
                    className={`flex h-7 w-7 items-center justify-center rounded-md border cursor-pointer shrink-0 transition-colors ${
                      !voiceStatus.active
                        ? 'border-[#3c4f61] bg-[#1e2a36] text-[#9fb0c2] hover:border-[#f5b82e] hover:text-[#f5b82e]'
                        : isMuted
                          ? 'border-red-500/50 bg-red-950/60 text-red-300 hover:bg-red-900/60'
                          : isSpeaking
                            ? 'border-emerald-400 bg-emerald-950/70 text-emerald-300'
                            : 'border-[#f5b82e]/50 bg-[#263329] text-emerald-300 hover:border-emerald-400'
                    }`}
                  >
                    {!voiceStatus.active || isMuted ? (
                      <MicOff className="h-3.5 w-3.5" />
                    ) : (
                      <Mic className="h-3.5 w-3.5" />
                    )}
                  </button>
                ) : (
                  <div
                    className={`flex h-6 w-6 items-center justify-center rounded border shrink-0 ${
                      !inVoice
                        ? 'border-transparent text-[#556778]'
                        : isMuted
                          ? 'border-red-500/35 bg-red-950/40 text-red-300'
                          : isSpeaking
                            ? 'border-emerald-400 bg-emerald-950/60 text-emerald-300'
                            : 'border-[#344555] bg-[#1c2833] text-[#9fb0c2]'
                    }`}
                    title={
                      !inVoice
                        ? 'Not in voice'
                        : isMuted
                          ? 'Muted'
                          : isSpeaking
                            ? 'Speaking'
                            : 'Voice connected'
                    }
                  >
                    {!inVoice || isMuted ? (
                      <MicOff className="h-3 w-3" />
                    ) : (
                      <Mic className="h-3 w-3" />
                    )}
                  </div>
                )}

                {/* Kick button — party leader only, on other members only */}
                {isHost && !isSelf && (
                  <button
                    type="button"
                    onClick={() => onKickPlayer(p.id)}
                    title={`Kick ${p.name}`}
                    aria-label={`Kick ${p.name}`}
                    className="flex h-7 w-7 items-center justify-center rounded-md border border-red-500/40 bg-red-950/40 text-red-300 hover:border-red-400 hover:bg-red-900/60 cursor-pointer shrink-0"
                  >
                    <UserX className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* BOTTOM DOCK: Leader Controls (disabled for non-leaders) + Quick Paint + Ready + Start */}
      <div className="pointer-events-auto shrink-0 rounded-xl border border-[#3c4f61] bg-[#131c24]/95 px-2.5 py-2 shadow-[0_12px_32px_rgba(0,0,0,0.65)]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {/* Left: Mode, Team Size, Map, Bots, Kills, Balance */}
          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
            {/* Game Mode */}
            <div
              className="flex items-center rounded-lg border border-[#344555] bg-[#0e151b] p-0.5"
              title={isHost ? 'Select game mode' : 'Only party leader can change mode'}
            >
              {(
                [
                  ['team', 'Team DM'],
                  ['ffa', 'FFA'],
                ] as const
              ).map(([m, label]) => (
                <button
                  key={m}
                  type="button"
                  disabled={!isHost}
                  onClick={() => onUpdateSettings({ mode: m })}
                  className={`rounded px-2 py-1 text-[10px] font-black uppercase tracking-wider transition-colors ${
                    room.mode === m
                      ? 'bg-[#f5b82e] text-[#111922]'
                      : 'text-[#9fb0c2] hover:text-white'
                  } disabled:cursor-not-allowed disabled:opacity-55 ${isHost ? 'cursor-pointer' : ''}`}
                >
                  {label}
                </button>
              ))}
            </div>

            {/* Team Size when in Team Deathmatch */}
            {room.mode === 'team' && (
              <div
                className="flex items-center rounded-lg border border-[#344555] bg-[#0e151b] p-0.5"
                title={isHost ? 'Select team size' : 'Only party leader can change team size'}
              >
                {([2, 4] as const).map((sz) => (
                  <button
                    key={sz}
                    type="button"
                    disabled={!isHost}
                    onClick={() => onUpdateSettings({ teamSize: sz })}
                    className={`rounded px-1.5 py-1 text-[10px] font-black uppercase tracking-wider ${
                      (room.teamSize ?? 4) === sz
                        ? 'bg-sky-500 text-[#0c141c]'
                        : 'text-[#9fb0c2] hover:text-white'
                    } disabled:cursor-not-allowed disabled:opacity-55 ${isHost ? 'cursor-pointer' : ''}`}
                  >
                    {sz}v{sz}
                  </button>
                ))}
              </div>
            )}

            {/* Map Selector */}
            <div
              className="flex items-center rounded-lg border border-[#344555] bg-[#0e151b] p-0.5"
              title={isHost ? 'Select map' : 'Only party leader can change map'}
            >
              {MAP_OPTIONS.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  disabled={!isHost}
                  onClick={() => onUpdateSettings({ mapId: m.id })}
                  className={`rounded px-2 py-1 text-[10px] font-black uppercase tracking-wider ${
                    room.mapId === m.id
                      ? 'bg-[#f5b82e] text-[#111922]'
                      : 'text-[#9fb0c2] hover:text-white'
                  } disabled:cursor-not-allowed disabled:opacity-55 ${isHost ? 'cursor-pointer' : ''}`}
                >
                  {shortMapLabel(m.id)}
                </button>
              ))}
            </div>

            {/* AI Bots toggle */}
            <button
              type="button"
              disabled={!isHost}
              onClick={() => onUpdateSettings({ fillBots: !room.fillBots })}
              title={isHost ? 'Toggle AI bots' : 'Only party leader can toggle bots'}
              className={`flex items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-extrabold uppercase tracking-wider ${
                room.fillBots
                  ? 'border-emerald-500/50 bg-emerald-950/50 text-emerald-300'
                  : 'border-[#344555] bg-[#0e151b] text-[#8ea0b2]'
              } disabled:cursor-not-allowed disabled:opacity-55 ${isHost ? 'cursor-pointer' : ''}`}
            >
              <Bot className="h-3 w-3" />
              <span>Bots {room.fillBots ? 'On' : 'Off'}</span>
            </button>

            {/* Target kills */}
            <select
              aria-label="Target kills"
              disabled={!isHost}
              value={room.targetKills}
              onChange={(e) => onUpdateSettings({ targetKills: Number(e.target.value) })}
              className="rounded-lg border border-[#344555] bg-[#0e151b] px-2 py-1 text-[10px] font-extrabold uppercase tracking-wider text-[#dce5ee] focus:border-[#f5b82e] focus:outline-none disabled:cursor-not-allowed disabled:opacity-55"
            >
              {TARGET_KILL_OPTIONS.map((k) => (
                <option key={k} value={k}>
                  {k} Kills
                </option>
              ))}
            </select>

            {/* Team Switch (own player) & Auto-Balance (leader) */}
            {room.mode === 'team' && selfPlayer && (
              <button
                type="button"
                onClick={() => onSwitchTeam(selfPlayer.team === 'red' ? 'blue' : 'red')}
                className={`rounded-lg border px-2 py-1 text-[10px] font-extrabold uppercase tracking-wider cursor-pointer ${
                  selfPlayer.team === 'red'
                    ? 'border-rose-500/55 bg-rose-950/50 text-rose-300 hover:bg-rose-900/50'
                    : 'border-sky-500/55 bg-sky-950/50 text-sky-300 hover:bg-sky-900/50'
                }`}
              >
                Team: {selfPlayer.team === 'red' ? 'Red' : 'Blue'}
              </button>
            )}
            {room.mode === 'team' && isHost && (
              <button
                type="button"
                onClick={onBalanceTeams}
                title="Auto-balance teams"
                className="flex items-center gap-1 rounded-lg border border-[#344555] bg-[#1a2530] px-2 py-1 text-[10px] font-extrabold uppercase tracking-wider text-[#dce5ee] hover:border-[#f5b82e] cursor-pointer"
              >
                <Scale className="h-3 w-3 text-[#f5b82e]" />
                <span>Balance</span>
              </button>
            )}
          </div>

          {/* Right: Quick paint swatches + Ready + Start Match */}
          <div className="flex flex-wrap items-center gap-1.5 ml-auto">
            <div className="hidden lg:flex items-center gap-1 rounded-lg border border-[#344555] bg-[#0e151b] px-1.5 py-1">
              {TANK_PAINTS.slice(0, 6).map((paint) => (
                <button
                  key={paint.id}
                  type="button"
                  onClick={() => onPaintChange(paint.id)}
                  title={paint.name}
                  aria-label={`Paint ${paint.name}`}
                  className={`h-4 w-4 rounded-sm border cursor-pointer transition-transform ${
                    paintId === paint.id ? 'border-white scale-110' : 'border-black/50 opacity-80 hover:opacity-100'
                  }`}
                  style={{ backgroundColor: paint.hullColor }}
                />
              ))}
            </div>

            <button
              type="button"
              onClick={() => onToggleReady(!selfReady)}
              className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-black uppercase tracking-wider cursor-pointer transition-colors ${
                selfReady
                  ? 'border-emerald-400 bg-emerald-600 text-white hover:bg-emerald-500'
                  : 'border-[#425466] bg-[#1f2d3b] text-[#eef3f8] hover:border-emerald-400'
              }`}
            >
              <Check className="h-3.5 w-3.5" />
              <span>{selfReady ? 'Ready!' : 'Ready'}</span>
            </button>

            {isHost ? (
              <button
                type="button"
                onClick={onStartMatch}
                className="flex items-center gap-1.5 rounded-lg border border-[#ffd466] bg-[#f5b82e] px-4 py-1.5 font-display text-base font-black uppercase tracking-wider text-[#111922] shadow-[0_6px_18px_rgba(245,184,46,0.35)] hover:bg-[#fbbf24] cursor-pointer"
              >
                <Play className="h-4 w-4 fill-current" />
                <span>Start Match</span>
              </button>
            ) : (
              <span className="rounded-lg border border-[#344555] bg-[#10171f] px-3 py-1.5 text-[10.5px] font-bold uppercase tracking-wider text-[#9fb0c2] whitespace-nowrap">
                Waiting for leader...
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
