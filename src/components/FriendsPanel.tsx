import React, { useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  LogIn,
  Plus,
  Search,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type { FriendProfile, RecentPlayerEntry } from '../ironjaw/types';

interface FriendsPanelProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  signedIn: boolean;
  signingIn: boolean;
  friends: FriendProfile[];
  recentPlayers: RecentPlayerEntry[];
  outgoingFriendUids: Set<string>;
  onSignIn: () => void;
  onInviteFriend: (friend: FriendProfile) => void;
  onAddFriendByProfile: (target: { uid: string; displayName: string }) => Promise<void>;
  onSearchPlayers: (term: string) => Promise<FriendProfile[]>;
  onInviteToTeam: () => void;
  invitedUids: Set<string>;
}

const PlayerAvatar: React.FC<{
  name: string;
  photoURL: string;
  hullColor?: string;
  online?: boolean;
  showDot?: boolean;
}> = ({ name, photoURL, hullColor = '#4f6272', online = false, showDot = false }) => {
  const initials = (name || 'C').trim().slice(0, 2).toUpperCase();
  return (
    <div className="relative h-8 w-8 shrink-0">
      {photoURL ? (
        <img
          src={photoURL}
          alt={name}
          referrerPolicy="no-referrer"
          className="h-full w-full rounded-md border border-[#566b80] object-cover bg-[#0f161d]"
        />
      ) : (
        <div
          className="flex h-full w-full items-center justify-center rounded-md border border-[#566b80] text-[10px] font-black text-white shadow-inner"
          style={{ backgroundColor: hullColor }}
        >
          {initials}
        </div>
      )}
      {showDot && (
        <span
          className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border border-[#141c24] ${
            online ? 'bg-emerald-400' : 'bg-slate-500'
          }`}
          title={online ? 'Online' : 'Offline'}
        />
      )}
    </div>
  );
};

export const FriendsPanel: React.FC<FriendsPanelProps> = ({
  collapsed,
  onToggleCollapse,
  signedIn,
  signingIn,
  friends,
  recentPlayers,
  outgoingFriendUids,
  onSignIn,
  onInviteFriend,
  onAddFriendByProfile,
  onSearchPlayers,
  onInviteToTeam,
  invitedUids,
}) => {
  const [tab, setTab] = useState<'friends' | 'recent'>('friends');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchText, setSearchText] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<FriendProfile[]>([]);
  const [searchedOnce, setSearchedOnce] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [busyUid, setBusyUid] = useState<string | null>(null);

  const friendUidSet = new Set(friends.map((f) => f.uid));

  const runSearch = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!signedIn) return;
    setSearching(true);
    setSearchedOnce(true);
    setSearchError(null);
    try {
      const found = await onSearchPlayers(searchText);
      setSearchResults(found);
    } catch {
      setSearchResults([]);
      setSearchError('Search failed. Please try again.');
    } finally {
      setSearching(false);
    }
  };

  const handleAdd = async (target: { uid: string; displayName: string }) => {
    setBusyUid(target.uid);
    try {
      await onAddFriendByProfile(target);
    } finally {
      setBusyUid(null);
    }
  };

  return (
    <div className="relative flex h-full max-h-full min-h-0 items-center pointer-events-auto">
      {!collapsed && (
        <aside className="flex w-[204px] sm:w-[238px] max-h-full flex-col overflow-hidden rounded-lg border border-[#425466] bg-[#18212a]/92 text-[#eef3f8] shadow-[0_10px_30px_rgba(0,0,0,0.6)]">
          {/* Header */}
          <div className="flex items-center justify-between border-b border-[#344555] bg-[#131b23]/95 px-2.5 py-1.5 [@media(min-height:481px)]:py-2 shrink-0">
            <div className="flex items-center gap-1.5 min-w-0">
              <Users className="h-3.5 w-3.5 text-[#f5b82e] shrink-0" />
              <span className="font-display text-sm font-extrabold uppercase tracking-[0.06em] truncate">
                Friends List
              </span>
            </div>
            <div className="flex items-center gap-1">
              {signedIn && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchOpen((v) => !v);
                    setSearchedOnce(false);
                  }}
                  title="Add Friend"
                  aria-label="Search and add friend"
                  className={`flex h-6 w-6 items-center justify-center rounded border cursor-pointer transition-colors ${
                    searchOpen
                      ? 'border-[#f5b82e] bg-[#f5b82e] text-[#111922]'
                      : 'border-[#425466] bg-[#212d3a] text-[#d3dde7] hover:border-[#f5b82e]'
                  }`}
                >
                  <UserPlus className="h-3.5 w-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={onToggleCollapse}
                title="Collapse panel"
                aria-label="Collapse friends panel"
                className="flex h-6 w-6 items-center justify-center rounded text-[#9fb0c2] hover:bg-white/10 hover:text-white cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* Tabs: Friends & Recent ONLY */}
          <div className="grid grid-cols-2 border-b border-[#344555] bg-[#151e27] shrink-0">
            <button
              type="button"
              onClick={() => setTab('friends')}
              className={`relative py-1.5 [@media(min-height:481px)]:py-2 text-[10px] [@media(min-height:481px)]:text-[11px] font-extrabold uppercase tracking-[0.08em] cursor-pointer transition-colors ${
                tab === 'friends' ? 'text-[#f5b82e]' : 'text-[#9cb0c4] hover:text-white'
              }`}
            >
              Friends
              {tab === 'friends' && (
                <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-[#f5b82e]" />
              )}
            </button>
            <button
              type="button"
              onClick={() => setTab('recent')}
              className={`relative py-1.5 [@media(min-height:481px)]:py-2 text-[10px] [@media(min-height:481px)]:text-[11px] font-extrabold uppercase tracking-[0.08em] cursor-pointer transition-colors ${
                tab === 'recent' ? 'text-[#f5b82e]' : 'text-[#9cb0c4] hover:text-white'
              }`}
            >
              Recent
              {tab === 'recent' && (
                <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-[#f5b82e]" />
              )}
            </button>
          </div>

          {/* Optional Add Friend Search Drawer */}
          {signedIn && searchOpen && (
            <div className="border-b border-[#344555] bg-[#121a22] p-2 space-y-2 shrink-0">
              <form onSubmit={runSearch} className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={searchText}
                  onChange={(e) => setSearchText(e.target.value)}
                  placeholder="Find commander..."
                  maxLength={24}
                  className="min-w-0 flex-1 rounded border border-[#425466] bg-[#1d2834] px-2 py-1 text-[11px] font-medium text-white placeholder:text-[#7f93a6] focus:border-[#f5b82e] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={searching}
                  aria-label="Search players"
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded bg-[#f5b82e] text-[#111922] hover:bg-[#fbbf24] disabled:opacity-60 cursor-pointer"
                >
                  <Search className="h-3.5 w-3.5" />
                </button>
              </form>
              {searching && (
                <div className="text-[10px] text-[#9fb0c2] text-center py-1">Searching...</div>
              )}
              {!searching && searchError && (
                <div className="text-[10px] text-red-300 text-center py-1">{searchError}</div>
              )}
              {!searching && !searchError && searchedOnce && searchResults.length === 0 && (
                <div className="text-[10px] text-[#9fb0c2] text-center py-1">No matching players found.</div>
              )}
              {!searching && searchResults.length > 0 && (
                <div className="max-h-28 space-y-1 overflow-y-auto pr-0.5">
                  {searchResults.map((p) => {
                    const isFriend = friendUidSet.has(p.uid);
                    const isPending = outgoingFriendUids.has(p.uid);
                    return (
                      <div
                        key={p.uid}
                        className="flex items-center gap-2 rounded border border-[#2f3f4f] bg-[#1a242f] px-1.5 py-1"
                      >
                        <PlayerAvatar
                          name={p.displayName}
                          photoURL={p.photoURL}
                          hullColor={p.hullColor}
                          online={p.online}
                          showDot
                        />
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-[11px] font-bold text-[#f1f5f9]">
                            {p.displayName}
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={isFriend || isPending || busyUid === p.uid}
                          onClick={() => handleAdd({ uid: p.uid, displayName: p.displayName })}
                          className={`rounded px-2 py-0.5 text-[9px] font-extrabold uppercase tracking-wider shrink-0 cursor-pointer ${
                            isFriend
                              ? 'bg-[#2a3947] text-emerald-300 cursor-default'
                              : isPending
                                ? 'bg-[#2a3947] text-[#f5b82e] cursor-default'
                                : 'bg-[#f5b82e] text-[#111922] hover:bg-[#fbbf24]'
                          }`}
                        >
                          {isFriend ? 'Friend' : isPending ? 'Sent' : 'Add'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Body */}
          <div className="min-h-0 flex-1 overflow-y-auto p-1.5 [@media(min-height:481px)]:p-2 space-y-1.5">
            {tab === 'friends' ? (
              !signedIn ? (
                <div className="flex flex-col items-center justify-center py-2.5 [@media(min-height:481px)]:py-5 px-2 text-center">
                  <div className="mb-1.5 flex h-8 w-8 [@media(min-height:481px)]:h-9 [@media(min-height:481px)]:w-9 items-center justify-center rounded-lg border border-[#425466] bg-[#212d3a] text-[#f5b82e]">
                    <LogIn className="h-4 w-4" />
                  </div>
                  <div className="text-[10.5px] [@media(min-height:481px)]:text-[11px] font-bold leading-snug text-[#e2e8f0]">
                    Sign in to add friends & send invites
                  </div>
                  <button
                    type="button"
                    disabled={signingIn}
                    onClick={onSignIn}
                    className="mt-2 [@media(min-height:481px)]:mt-3 w-full rounded bg-[#f5b82e] px-2.5 py-1.5 text-[10.5px] [@media(min-height:481px)]:text-[11px] font-black uppercase tracking-wider text-[#111922] hover:bg-[#fbbf24] disabled:opacity-60 cursor-pointer"
                  >
                    {signingIn ? 'Opening...' : 'Sign In / Sign Up'}
                  </button>
                </div>
              ) : friends.length === 0 ? (
                <div className="py-3 [@media(min-height:481px)]:py-6 px-2 text-center text-[11px] text-[#9cb0c4]">
                  No friends yet. Tap <span className="font-bold text-[#f5b82e]">+</span> above to search players or add from Recent.
                </div>
              ) : (
                friends.map((f) => {
                  const invited = invitedUids.has(f.uid);
                  return (
                    <div
                      key={f.uid}
                      className="flex items-center gap-2 rounded-md border border-[#344555] bg-[#202c38]/90 px-2 py-1.5 hover:border-[#526980] transition-colors"
                    >
                      <PlayerAvatar
                        name={f.displayName}
                        photoURL={f.photoURL}
                        hullColor={f.hullColor}
                        online={f.online}
                        showDot
                      />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[12px] font-bold text-[#f1f5f9] leading-tight">
                          {f.displayName}
                        </div>
                        <div className={`text-[10px] font-semibold ${f.online ? 'text-emerald-400' : 'text-[#8ea0b2]'}`}>
                          {f.online ? (f.currentRoomCode ? `Room ${f.currentRoomCode}` : 'Online') : 'Offline'}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onInviteFriend(f)}
                        title={invited ? 'Invited' : 'Invite to Team'}
                        aria-label={`Invite ${f.displayName} to team`}
                        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded border cursor-pointer transition-colors ${
                          invited
                            ? 'border-emerald-400/60 bg-emerald-600/30 text-emerald-300'
                            : 'border-[#53c173]/60 bg-[#3a9c5a] text-white hover:bg-[#45b268]'
                        }`}
                      >
                        {invited ? <Check className="h-3.5 w-3.5" /> : <Plus className="h-4 w-4 stroke-[2.6]" />}
                      </button>
                    </div>
                  );
                })
              )
            ) : recentPlayers.length === 0 ? (
              <div className="py-6 px-2 text-center text-[11px] text-[#9cb0c4]">
                No recent players yet. Finish an online match to see opponents & teammates here.
              </div>
            ) : (
              recentPlayers.map((rp) => {
                const isFriend = friendUidSet.has(rp.peerUid);
                const isPending = outgoingFriendUids.has(rp.peerUid);
                const canAdd = signedIn && rp.isFirebaseUser && !isFriend && !isPending;
                return (
                  <div
                    key={rp.peerUid}
                    className="flex items-center gap-2 rounded-md border border-[#344555] bg-[#202c38]/90 px-2 py-1.5"
                  >
                    <PlayerAvatar
                      name={rp.displayName}
                      photoURL={rp.photoURL}
                      hullColor={rp.hullColor}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[12px] font-bold text-[#f1f5f9] leading-tight">
                        {rp.displayName}
                      </div>
                      <div className="text-[10px] font-semibold uppercase tracking-wide text-[#94a8bc]">
                        {rp.lastMode === 'team' ? 'Team' : 'FFA'}
                      </div>
                    </div>
                    {isFriend ? (
                      <span className="rounded bg-[#283846] px-2 py-1 text-[9px] font-bold uppercase text-emerald-300 shrink-0">
                        Friend
                      </span>
                    ) : isPending ? (
                      <span className="rounded bg-[#283846] px-2 py-1 text-[9px] font-bold uppercase text-[#f5b82e] shrink-0">
                        Sent
                      </span>
                    ) : canAdd ? (
                      <button
                        type="button"
                        disabled={busyUid === rp.peerUid}
                        onClick={() => handleAdd({ uid: rp.peerUid, displayName: rp.displayName })}
                        className="rounded border border-[#f5b82e]/60 bg-[#f5b82e] px-2 py-1 text-[9px] font-black uppercase tracking-wider text-[#111922] hover:bg-[#fbbf24] shrink-0 cursor-pointer"
                      >
                        Add Friend
                      </button>
                    ) : !signedIn ? (
                      <button
                        type="button"
                        onClick={onSignIn}
                        className="rounded border border-[#425466] bg-[#263442] px-2 py-1 text-[9px] font-bold uppercase text-[#dce6ef] hover:border-[#f5b82e] shrink-0 cursor-pointer"
                      >
                        Add
                      </button>
                    ) : (
                      <span className="rounded bg-[#24303c] px-1.5 py-0.5 text-[9px] font-semibold text-[#8ea0b2] shrink-0">
                        Guest
                      </span>
                    )}
                  </div>
                );
              })
            )}
          </div>

          {/* Footer: Invite to Team ONLY (no Local Team, no Chat) */}
          <div className="border-t border-[#344555] bg-[#141c24] p-1.5 [@media(min-height:481px)]:p-2 shrink-0">
            <button
              type="button"
              onClick={onInviteToTeam}
              className="flex w-full items-center justify-center gap-1.5 rounded border border-[#526980] bg-[#233140] px-2.5 py-1.5 [@media(min-height:481px)]:py-2 text-[10.5px] [@media(min-height:481px)]:text-[11px] font-extrabold uppercase tracking-[0.06em] text-[#f1f5f9] hover:border-[#f5b82e] hover:bg-[#2b3c4e] transition-colors cursor-pointer"
            >
              <UserPlus className="h-3.5 w-3.5 text-[#f5b82e]" />
              <span>Invite to Team</span>
            </button>
          </div>
        </aside>
      )}

      {/* Collapse / Expand Edge Handle */}
      <button
        type="button"
        onClick={onToggleCollapse}
        aria-label={collapsed ? 'Expand friends panel' : 'Collapse friends panel'}
        className={`flex h-16 w-6 items-center justify-center rounded-r-md border border-l-0 border-[#425466] bg-[#18212a]/92 text-[#dce6ef] hover:border-[#f5b82e] hover:text-[#f5b82e] shadow-lg cursor-pointer transition-colors ${
          collapsed ? 'border-l rounded-l-md' : ''
        }`}
      >
        {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
      </button>
    </div>
  );
};
