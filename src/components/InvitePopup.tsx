import React, { useEffect, useState } from 'react';
import { Check, UserPlus, Users, X } from 'lucide-react';
import { MAP_OPTIONS, type InvitePopupItem } from '../ironjaw/types';

interface InvitePopupProps {
  invite: InvitePopupItem | null;
  onAccept: (invite: InvitePopupItem) => void;
  onReject: (invite: InvitePopupItem) => void;
  onDisablePopups: () => void;
}

export const InvitePopup: React.FC<InvitePopupProps> = ({
  invite,
  onAccept,
  onReject,
  onDisablePopups,
}) => {
  const [nowMs, setNowMs] = useState(Date.now());
  const [disableChecked, setDisableChecked] = useState(false);

  useEffect(() => {
    setDisableChecked(false);
    setNowMs(Date.now());
    if (!invite) return;
    const timer = window.setInterval(() => setNowMs(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, [invite?.id, invite?.expiresAtMs]);

  if (!invite) return null;

  const remainMs = Math.max(0, invite.expiresAtMs - nowMs);
  if (remainMs <= 0) return null;
  const totalMs = Math.max(remainMs, invite.expiresAtMs - invite.createdAtMs, 1000);
  const pct = Math.max(0, Math.min(100, (remainMs / totalMs) * 100));
  const remainSec = Math.ceil(remainMs / 1000);
  const mapName = MAP_OPTIONS.find((m) => m.id === invite.mapId)?.name || 'Desert Outpost';

  const handleReject = () => {
    if (disableChecked) onDisablePopups();
    onReject(invite);
  };

  const handleAccept = () => {
    if (disableChecked) onDisablePopups();
    onAccept(invite);
  };

  return (
    <div className="fixed bottom-[max(0.75rem,env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 sm:left-auto sm:translate-x-0 sm:right-[max(0.75rem,env(safe-area-inset-right))] sm:top-[max(3.25rem,calc(env(safe-area-inset-top)+2.75rem))] sm:bottom-auto z-50 w-[min(336px,92vw)] overflow-hidden rounded-lg border-2 border-[#f5b82e]/85 bg-[#151e27] text-[#f1f5f9] shadow-[0_14px_38px_rgba(0,0,0,0.75)]">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-[#344555] bg-[#1e2a36] px-3 py-1.5">
        <div className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-[0.1em] text-[#f5b82e]">
          {invite.kind === 'friend' ? (
            <>
              <UserPlus className="h-3.5 w-3.5" />
              <span>Friend Request</span>
            </>
          ) : (
            <>
              <Users className="h-3.5 w-3.5" />
              <span>Team Invite · {invite.teamSize === 2 ? '2v2' : '4v4'}</span>
            </>
          )}
        </div>
        <span className="text-[10px] font-bold tabular-nums text-[#b8c4d0]">
          {remainSec}s
        </span>
      </div>

      {/* Body */}
      <div className="p-3 space-y-2.5">
        <div className="flex items-center gap-2.5">
          {invite.fromPhoto ? (
            <img
              src={invite.fromPhoto}
              alt={invite.fromName}
              referrerPolicy="no-referrer"
              className="h-10 w-10 rounded-md border border-[#f5b82e]/60 object-cover bg-[#0f161d]"
            />
          ) : (
            <div className="flex h-10 w-10 items-center justify-center rounded-md border border-[#f5b82e]/60 bg-[#2a3947] text-xs font-black text-[#f5b82e]">
              {invite.fromName.slice(0, 2).toUpperCase()}
            </div>
          )}
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-extrabold text-white">{invite.fromName}</div>
            <div className="text-[11px] text-[#b4c2d0]">
              {invite.kind === 'friend'
                ? 'wants to add you as a friend.'
                : `invited you · Room ${invite.roomCode} · ${mapName}`}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={handleReject}
            className="flex items-center justify-center gap-1 rounded border border-[#4a5f73] bg-[#243240] py-2 text-xs font-extrabold uppercase tracking-wider text-[#dce6ef] hover:bg-[#2f4052] cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
            Reject
          </button>
          <button
            type="button"
            onClick={handleAccept}
            className="flex items-center justify-center gap-1 rounded bg-[#f5b82e] py-2 text-xs font-black uppercase tracking-wider text-[#111922] hover:bg-[#fbbf24] cursor-pointer"
          >
            <Check className="h-3.5 w-3.5 stroke-[2.8]" />
            Accept
          </button>
        </div>

        <label className="flex items-center gap-1.5 text-[10px] text-[#9cb0c4] cursor-pointer select-none">
          <input
            type="checkbox"
            checked={disableChecked}
            onChange={(e) => setDisableChecked(e.target.checked)}
            className="h-3 w-3 accent-[#f5b82e]"
          />
          <span>Turn off invite popups (still in bell menu)</span>
        </label>
      </div>

      {/* Live Expiry Countdown Bar */}
      <div className="h-1 w-full bg-[#0d141b]">
        <div
          className="h-full bg-[#f5b82e] transition-all duration-200 ease-linear"
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
};
