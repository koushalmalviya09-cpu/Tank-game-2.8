import React from 'react';
import { BellOff, Check, UserPlus, Users, X } from 'lucide-react';
import { MAP_OPTIONS, type InvitePopupItem } from '../ironjaw/types';

interface NotificationsPopoverProps {
  open: boolean;
  invites: InvitePopupItem[];
  popupsEnabled: boolean;
  onAccept: (invite: InvitePopupItem) => void;
  onReject: (invite: InvitePopupItem) => void;
  onTogglePopups: () => void;
  onClose: () => void;
}

export const NotificationsPopover: React.FC<NotificationsPopoverProps> = ({
  open,
  invites,
  popupsEnabled,
  onAccept,
  onReject,
  onTogglePopups,
  onClose,
}) => {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-40" onClick={onClose}>
      <div
        className="absolute right-[max(0.75rem,env(safe-area-inset-right))] top-[max(3.25rem,calc(env(safe-area-inset-top)+2.75rem))] flex max-h-[calc(100dvh-env(safe-area-inset-top)-env(safe-area-inset-bottom)-3.75rem)] w-[min(320px,92vw)] flex-col overflow-hidden rounded-lg border border-[#425466] bg-[#16202a] text-[#eef3f8] shadow-[0_14px_34px_rgba(0,0,0,0.72)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#344555] bg-[#1c2834] px-3 py-2">
          <span className="font-display text-sm font-extrabold uppercase tracking-wider text-[#f5b82e]">
            Notifications ({invites.length})
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close notifications"
            className="rounded p-1 text-[#9fb0c2] hover:bg-white/10 hover:text-white cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-2 space-y-1.5">
          {invites.length === 0 ? (
            <div className="py-5 text-center text-[11px] text-[#9cb0c4]">
              No pending requests or team invites.
            </div>
          ) : (
            invites.map((inv) => {
              const mapName = MAP_OPTIONS.find((m) => m.id === inv.mapId)?.name || 'Desert Outpost';
              return (
                <div
                  key={inv.id}
                  className="rounded-md border border-[#344555] bg-[#202c38] p-2 space-y-1.5"
                >
                  <div className="flex items-center gap-2">
                    <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded bg-[#141c24] text-[#f5b82e]">
                      {inv.kind === 'friend' ? (
                        <UserPlus className="h-3.5 w-3.5" />
                      ) : (
                        <Users className="h-3.5 w-3.5" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[11px] font-bold text-white">{inv.fromName}</div>
                      <div className="truncate text-[10px] text-[#9fb0c2]">
                        {inv.kind === 'friend'
                          ? 'Friend request'
                          : `${inv.teamSize === 2 ? '2v2' : '4v4'} · ${inv.roomCode} · ${mapName}`}
                      </div>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => onReject(inv)}
                      className="rounded border border-[#4a5f73] bg-[#263442] py-1 text-[10px] font-bold uppercase text-[#d8e1ea] hover:bg-[#314254] cursor-pointer"
                    >
                      Reject
                    </button>
                    <button
                      type="button"
                      onClick={() => onAccept(inv)}
                      className="flex items-center justify-center gap-1 rounded bg-[#f5b82e] py-1 text-[10px] font-black uppercase text-[#111922] hover:bg-[#fbbf24] cursor-pointer"
                    >
                      <Check className="h-3 w-3 stroke-[2.8]" />
                      Accept
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className="flex items-center justify-between border-t border-[#344555] bg-[#121a22] px-3 py-2">
          <div className="flex items-center gap-1.5 text-[10px] font-semibold text-[#b8c4d0]">
            <BellOff className="h-3.5 w-3.5 text-[#f5b82e]" />
            <span>Invite Popups</span>
          </div>
          <button
            type="button"
            onClick={onTogglePopups}
            className={`rounded px-2.5 py-0.5 text-[10px] font-black uppercase cursor-pointer ${
              popupsEnabled
                ? 'bg-[#f5b82e] text-[#111922]'
                : 'border border-[#425466] bg-[#22303e] text-[#9fb0c2]'
            }`}
          >
            {popupsEnabled ? 'On' : 'Off'}
          </button>
        </div>
      </div>
    </div>
  );
};
