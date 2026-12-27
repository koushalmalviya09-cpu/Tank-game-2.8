import React from 'react';
import type { VoiceStatusSnapshot } from '../ironjaw/voice';

interface VoiceDiagnosticsBadgeProps {
  voiceStatus: VoiceStatusSnapshot;
}

function micLabel(perm: VoiceStatusSnapshot['micPermission']): { text: string; tone: string } {
  switch (perm) {
    case 'granted':
      return { text: 'Mic: OK', tone: 'text-emerald-300 border-emerald-500/40 bg-emerald-950/50' };
    case 'denied':
      return { text: 'Mic: Denied', tone: 'text-red-300 border-red-500/45 bg-red-950/60' };
    case 'prompt':
      return { text: 'Mic: Ask', tone: 'text-amber-300 border-amber-500/40 bg-amber-950/50' };
    default:
      return { text: 'Mic: —', tone: 'text-[#9fb0c2] border-[#344555] bg-[#121a22]' };
  }
}

function peerLabel(state: VoiceStatusSnapshot['peerState']): { text: string; tone: string } {
  switch (state) {
    case 'connected':
      return { text: 'Connected', tone: 'text-emerald-300 border-emerald-500/40 bg-emerald-950/50' };
    case 'relay':
      return { text: 'Relay', tone: 'text-sky-200 border-sky-400/45 bg-sky-950/60' };
    case 'connecting':
      return { text: 'Connecting', tone: 'text-amber-300 border-amber-500/40 bg-amber-950/50' };
    case 'waiting':
      return { text: 'Waiting', tone: 'text-sky-300 border-sky-500/35 bg-sky-950/40' };
    case 'failed':
      return { text: 'Failed', tone: 'text-red-300 border-red-500/45 bg-red-950/60' };
    case 'disconnected':
      return { text: 'Disconnected', tone: 'text-amber-300 border-amber-500/45 bg-amber-950/60' };
    default:
      return { text: 'Idle', tone: 'text-[#9fb0c2] border-[#344555] bg-[#121a22]' };
  }
}

export const VoiceDiagnosticsBadge: React.FC<VoiceDiagnosticsBadgeProps> = ({ voiceStatus }) => {
  const mic = micLabel(voiceStatus.micPermission);
  const peer = peerLabel(voiceStatus.peerState);
  const localPct = Math.round(Math.min(100, Math.max(0, voiceStatus.localLevel * 100)));
  const remotePct = Math.round(Math.min(100, Math.max(0, voiceStatus.remoteLevel * 100)));

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-[#344555]/90 bg-[#10161b] px-2.5 py-1.5 text-[10px]">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className={`rounded border px-1.5 py-0.5 font-bold uppercase tracking-wider ${mic.tone}`}>
          {mic.text}
        </span>
        <span className={`rounded border px-1.5 py-0.5 font-bold uppercase tracking-wider ${peer.tone}`}>
          {peer.text}
        </span>
        {voiceStatus.turnConfigured && (
          <span className="rounded border border-sky-500/35 bg-sky-950/40 px-1.5 py-0.5 font-bold uppercase tracking-wider text-sky-300">
            TURN
          </span>
        )}
      </div>

      <div className="flex items-center gap-2.5 tabular-nums">
        <div className="flex items-center gap-1" title={`Local mic level: ${localPct}%`}>
          <span className="font-bold uppercase tracking-wider text-[#9fb0c2]">Mic</span>
          <div className="h-1.5 w-12 overflow-hidden rounded-full bg-[#243240]">
            <div
              className={`h-full transition-[width] duration-100 ${
                localPct > 15 ? 'bg-emerald-400' : localPct > 4 ? 'bg-[#f5b82e]' : 'bg-[#64748b]'
              }`}
              style={{ width: `${localPct}%` }}
            />
          </div>
        </div>
        <div className="flex items-center gap-1" title={`Remote incoming audio level: ${remotePct}%`}>
          <span className="font-bold uppercase tracking-wider text-[#9fb0c2]">In</span>
          <div className="h-1.5 w-12 overflow-hidden rounded-full bg-[#243240]">
            <div
              className={`h-full transition-[width] duration-100 ${
                remotePct > 15 ? 'bg-sky-400' : remotePct > 4 ? 'bg-sky-500/80' : 'bg-[#64748b]'
              }`}
              style={{ width: `${remotePct}%` }}
            />
          </div>
        </div>
      </div>
    </div>
  );
};
