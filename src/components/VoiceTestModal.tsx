import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  Mic,
  MicOff,
  Radio,
  Volume2,
  X,
} from 'lucide-react';
import type { RoomPlayer } from '../ironjaw/types';
import type { VoiceDiagnosticsSnapshot } from '../ironjaw/voice';

interface VoiceTestModalProps {
  open: boolean;
  players: RoomPlayer[];
  getDiagnostics: () => VoiceDiagnosticsSnapshot | null;
  onPlayTestSound: () => Promise<{ ok: boolean; state: string; sampleRate: number; error: string | null }>;
  onStartMicTest: () => Promise<void>;
  onStopMicTest: () => void;
  onToggleForceRelay: (enabled: boolean) => void;
  onUnlockAudio: () => void;
  onClose: () => void;
}

function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

function connLabel(type: string): string {
  switch (type) {
    case 'direct':
      return 'Direct WebRTC';
    case 'relay-auto':
      return 'Server Relay (Auto)';
    case 'relay-forced':
      return 'Server Relay (Forced)';
    case 'relay-grace':
      return 'Server Relay';
    case 'connecting':
      return 'Connecting...';
    default:
      return 'None';
  }
}

export const VoiceTestModal: React.FC<VoiceTestModalProps> = ({
  open,
  players,
  getDiagnostics,
  onPlayTestSound,
  onStartMicTest,
  onStopMicTest,
  onToggleForceRelay,
  onUnlockAudio,
  onClose,
}) => {
  const [diag, setDiag] = useState<VoiceDiagnosticsSnapshot | null>(null);
  const [testResult, setTestResult] = useState<string | null>(null);
  const [testingSound, setTestingSound] = useState(false);
  const getDiagRef = useRef(getDiagnostics);
  const onStopMicRef = useRef(onStopMicTest);
  getDiagRef.current = getDiagnostics;
  onStopMicRef.current = onStopMicTest;

  useEffect(() => {
    if (!open) return;
    setTestResult(null);
    const refresh = () => {
      setDiag(getDiagRef.current());
    };
    refresh();
    const id = window.setInterval(refresh, 150);
    return () => {
      window.clearInterval(id);
      onStopMicRef.current();
    };
  }, [open]);

  if (!open) return null;

  const micPct = Math.round(Math.min(100, Math.max(0, (diag?.micLevel ?? 0) * 100)));
  const totalSent = (diag?.bytesSentWebrtc ?? 0) + (diag?.bytesSentRelay ?? 0);
  const totalRecv = (diag?.bytesReceivedWebrtc ?? 0) + (diag?.bytesReceivedRelay ?? 0);

  const primaryConn = diag?.forceRelay
    ? 'Server Relay (Forced)'
    : diag && diag.peers.length > 0
      ? diag.peers.map((p) => connLabel(p.connectionType)).join(', ')
      : diag?.active
        ? 'Waiting for peer'
        : 'Not in voice room';

  const handlePlayTest = async () => {
    if (testingSound) return;
    setTestingSound(true);
    setTestResult(null);
    try {
      const res = await onPlayTestSound();
      if (res.ok) {
        setTestResult(`Played chime (${res.state}, ${res.sampleRate} Hz)`);
      } else {
        setTestResult(`Blocked/failed: ${res.error || res.state}`);
      }
    } finally {
      setTestingSound(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-[#090e14]/84 pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] pt-[max(0.5rem,env(safe-area-inset-top))] pb-[max(0.5rem,env(safe-area-inset-bottom))]"
      onClick={onClose}
    >
      <div
        className="flex w-full max-w-lg max-h-full flex-col overflow-hidden rounded-xl border border-[#425466] bg-[#16202a] text-[#f1f5f9] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#344555] bg-[#121a22] px-4 py-2.5 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Activity className="h-4 w-4 text-[#f5b82e] shrink-0" />
            <h2 className="font-display text-xl font-extrabold uppercase tracking-wide text-[#f5b82e] truncate">
              Voice Test
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close voice test"
            className="rounded-lg p-1.5 text-[#9fb0c2] hover:bg-white/10 hover:text-white cursor-pointer shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="min-h-0 flex-1 overflow-y-auto p-3.5 space-y-3 text-xs">
          {diag?.error && (
            <div className="rounded-lg border border-amber-500/45 bg-amber-950/55 px-3 py-2 text-[11px] font-semibold text-amber-200">
              {diag.error}
            </div>
          )}

          {/* Mic Level & Controls */}
          <div className="rounded-lg border border-[#344555] bg-[#111922] p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 font-bold uppercase tracking-wider text-[#b0c0d0]">
                {diag?.muted ? (
                  <MicOff className="h-3.5 w-3.5 text-red-400" />
                ) : (
                  <Mic className={`h-3.5 w-3.5 ${diag?.speaking ? 'text-emerald-400' : 'text-[#f5b82e]'}`} />
                )}
                <span>Mic Level</span>
              </div>
              <span className="font-mono font-bold text-[#f5b82e] tabular-nums">
                {micPct}% {diag?.speaking ? '· SPEAKING' : diag?.muted ? '· MUTED' : ''}
              </span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded bg-[#243240]">
              <div
                className={`h-full transition-[width] duration-75 ${
                  micPct > 15 ? 'bg-emerald-400' : micPct > 4 ? 'bg-[#f5b82e]' : 'bg-[#64748b]'
                }`}
                style={{ width: `${micPct}%` }}
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-[#9fb0c2] tabular-nums">
              <span>
                Perm: {diag?.micPermission ?? 'unknown'} · Peer: {diag?.peerState ?? 'idle'} · TURN: {diag?.turnConfigured ? 'ON' : 'STUN only'} · Frames: {diag?.micFramesProcessed ?? 0}
              </span>
              {!diag?.active && (
                <button
                  type="button"
                  onClick={() => (diag?.micTesting ? onStopMicTest() : void onStartMicTest())}
                  className={`rounded border px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wider cursor-pointer ${
                    diag?.micTesting
                      ? 'border-red-500/50 bg-red-950/60 text-red-200'
                      : 'border-emerald-500/50 bg-emerald-950/60 text-emerald-200'
                  }`}
                >
                  {diag?.micTesting ? 'Stop Mic Test' : 'Start Mic Test'}
                </button>
              )}
            </div>
          </div>

          {/* Stats Grid */}
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-lg border border-[#344555] bg-[#1a242f] p-2.5 space-y-0.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#8ea0b2]">Bytes Sent</div>
              <div className="font-mono text-sm font-bold text-white tabular-nums">{formatBytes(totalSent)}</div>
              <div className="text-[9px] text-[#9fb0c2] tabular-nums">
                WebRTC: {formatBytes(diag?.bytesSentWebrtc ?? 0)} · Relay: {formatBytes(diag?.bytesSentRelay ?? 0)} ({diag?.relayFramesSent ?? 0}f)
              </div>
            </div>
            <div className="rounded-lg border border-[#344555] bg-[#1a242f] p-2.5 space-y-0.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#8ea0b2]">Bytes Received</div>
              <div className="font-mono text-sm font-bold text-white tabular-nums">{formatBytes(totalRecv)}</div>
              <div className="text-[9px] text-[#9fb0c2] tabular-nums">
                WebRTC: {formatBytes(diag?.bytesReceivedWebrtc ?? 0)} · Relay: {formatBytes(diag?.bytesReceivedRelay ?? 0)} ({diag?.relayFramesReceived ?? 0}f)
              </div>
            </div>
            <div className="rounded-lg border border-[#344555] bg-[#1a242f] p-2.5 space-y-0.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#8ea0b2]">Connection Type</div>
              <div className="font-mono text-[11px] font-bold text-sky-300 truncate">{primaryConn}</div>
              <div className="text-[9px] text-[#9fb0c2]">Queued relay frames: {diag?.relayFramesQueued ?? 0}</div>
            </div>
            <div className="rounded-lg border border-[#344555] bg-[#1a242f] p-2.5 space-y-0.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#8ea0b2]">Playback State</div>
              <div
                className={`font-mono text-[11px] font-bold ${
                  diag?.playbackState === 'running'
                    ? 'text-emerald-300'
                    : diag?.playbackState === 'blocked/suspended'
                      ? 'text-amber-300'
                      : 'text-[#d3dde7]'
                }`}
              >
                {diag?.playbackState ?? 'uninitialized'}
              </div>
              <div className="text-[9px] text-[#9fb0c2] tabular-nums">
                Ctx: {diag?.audioCtxState ?? 'uninitialized'} · {diag?.sampleRate ? `${diag.sampleRate} Hz` : '—'}
              </div>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={testingSound}
              onClick={() => void handlePlayTest()}
              className="flex-1 min-w-[140px] inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#f5b82e] px-3 py-2 text-xs font-extrabold uppercase tracking-wider text-[#111922] hover:bg-[#fbbf24] disabled:opacity-60 cursor-pointer"
            >
              <Volume2 className="h-3.5 w-3.5" />
              <span>Play Test Sound</span>
            </button>
            <button
              type="button"
              onClick={() => onToggleForceRelay(!diag?.forceRelay)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-[11px] font-extrabold uppercase tracking-wider cursor-pointer ${
                diag?.forceRelay
                  ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                  : 'border-[#425466] bg-[#1a242f] text-[#cbd5e1] hover:border-sky-400/60'
              }`}
            >
              <Radio className="h-3.5 w-3.5" />
              <span>{diag?.forceRelay ? 'Force Relay: ON' : 'Force Relay: OFF'}</span>
            </button>
            <button
              type="button"
              onClick={onUnlockAudio}
              className="rounded-lg border border-[#425466] bg-[#1a242f] px-3 py-2 text-[11px] font-bold uppercase tracking-wider text-[#cbd5e1] hover:text-white cursor-pointer"
            >
              Unlock Audio
            </button>
          </div>
          {testResult && (
            <div className="rounded border border-[#425466] bg-[#111922] px-2.5 py-1.5 font-mono text-[10px] text-[#fde68a]">
              {testResult}
            </div>
          )}

          {/* Per-peer breakdown */}
          {diag && diag.peers.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#8ea0b2]">
                Connected Voice Peers ({diag.peers.length})
              </div>
              <div className="space-y-1.5">
                {diag.peers.map((peer) => {
                  const name = players.find((pl) => pl.id === peer.id)?.name || peer.id.slice(0, 8);
                  return (
                    <div
                      key={peer.id}
                      className="rounded-lg border border-[#344555] bg-[#111922] px-3 py-2 space-y-1 text-[10px]"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-white truncate">{name}</span>
                        <span className="font-mono text-sky-300 shrink-0">{connLabel(peer.connectionType)}</span>
                      </div>
                      <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[#9fb0c2] tabular-nums">
                        <span>ICE: {peer.iceState}</span>
                        <span>Audio: {peer.audioPaused ? 'paused' : 'playing'}{peer.audioMuted ? '/muted' : ''} vol={peer.audioVolume}</span>
                        <span>In: {formatBytes(peer.webrtcBytesReceived + peer.relayBytesReceived)}</span>
                        <span>Out: {formatBytes(peer.webrtcBytesSent + peer.relayBytesSent)}</span>
                        <span>Lvl: {Math.round(peer.remoteLevel * 100)}%</span>
                      </div>
                      {peer.muteReason && (
                        <div className="text-amber-300 font-semibold">Reason muted: {peer.muteReason}</div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
