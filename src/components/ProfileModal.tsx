import React, { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertTriangle,
  Check,
  Copy,
  Link2,
  LogOut,
  Mail,
  ShieldCheck,
  Trash2,
  User as UserIcon,
  X,
} from 'lucide-react';
import { AuthSignInError, getSignInMethodLabel, type SignInMethodLabel } from '../firebase/social';

interface ProfileModalProps {
  open: boolean;
  user: User | null;
  displayName: string;
  onUpdateDisplayName: (nextName: string) => Promise<void>;
  onLinkGoogle: () => void;
  onSignOut: () => Promise<void>;
  onDeleteAccount: () => Promise<void>;
  onReauthenticate: () => void;
  onClose: () => void;
}

const METHOD_META: Record<SignInMethodLabel, { label: string; tone: string }> = {
  google: {
    label: 'Google',
    tone: 'border-emerald-500/45 bg-emerald-950/60 text-emerald-300',
  },
  email: {
    label: 'Email',
    tone: 'border-sky-500/45 bg-sky-950/60 text-sky-300',
  },
  guest: {
    label: 'Guest',
    tone: 'border-amber-500/45 bg-amber-950/60 text-amber-300',
  },
};

export const ProfileModal: React.FC<ProfileModalProps> = ({
  open,
  user,
  displayName,
  onUpdateDisplayName,
  onLinkGoogle,
  onSignOut,
  onDeleteAccount,
  onReauthenticate,
  onClose,
}) => {
  const [nameInput, setNameInput] = useState(displayName);
  const [nameSaving, setNameSaving] = useState(false);
  const [nameSaved, setNameSaved] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);
  const [copiedUid, setCopiedUid] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  // Separate Delete Account confirmation state
  const [deleteStep, setDeleteStep] = useState<'idle' | 'confirm'>('idle');
  const [deletePhrase, setDeletePhrase] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<{ code: string; message: string } | null>(null);

  useEffect(() => {
    if (!open) return;
    setNameInput(displayName);
    setNameError(null);
    setNameSaved(false);
    setCopiedUid(false);
    setDeleteStep('idle');
    setDeletePhrase('');
    setDeleteError(null);
  }, [open, displayName]);

  if (!open || !user) return null;

  const method: SignInMethodLabel = getSignInMethodLabel(user) ?? 'guest';
  const methodMeta = METHOD_META[method];
  const trimmedName = nameInput.trim();
  const nameChanged = trimmedName !== displayName.trim();
  const nameValid = trimmedName.length >= 1 && trimmedName.length <= 24;

  const handleCopyUid = async () => {
    try {
      await navigator.clipboard.writeText(user.uid);
      setCopiedUid(true);
      setTimeout(() => setCopiedUid(false), 1800);
    } catch {
      // Fallback for restricted WebViews
      const el = document.createElement('textarea');
      el.value = user.uid;
      el.style.position = 'fixed';
      el.style.opacity = '0';
      document.body.appendChild(el);
      el.select();
      try {
        document.execCommand('copy');
        setCopiedUid(true);
        setTimeout(() => setCopiedUid(false), 1800);
      } catch {
        // ignore
      }
      document.body.removeChild(el);
    }
  };

  const handleSaveName = async (e: React.FormEvent) => {
    e.preventDefault();
    setNameError(null);
    setNameSaved(false);
    if (!nameValid) {
      setNameError('Display name must be 1 to 24 characters.');
      return;
    }
    setNameSaving(true);
    try {
      await onUpdateDisplayName(trimmedName);
      setNameSaved(true);
      setTimeout(() => setNameSaved(false), 2200);
    } catch (err) {
      const code = err instanceof AuthSignInError ? err.code : '';
      const msg = err instanceof Error ? err.message : 'Could not update display name.';
      setNameError(code ? `${msg} (${code})` : msg);
    } finally {
      setNameSaving(false);
    }
  };

  const handleLogoutClick = async () => {
    setSigningOut(true);
    try {
      await onSignOut();
      onClose();
    } finally {
      setSigningOut(false);
    }
  };

  const handleDeleteConfirm = async () => {
    if (deletePhrase !== 'DELETE') return;
    setDeleteError(null);
    setDeleting(true);
    try {
      await onDeleteAccount();
      onClose();
    } catch (err) {
      if (err instanceof AuthSignInError) {
        setDeleteError({ code: err.code, message: err.message });
      } else {
        const anyErr = err as { code?: string; message?: string };
        setDeleteError({
          code: anyErr?.code || 'delete-failed',
          message: anyErr?.message || 'Could not delete account.',
        });
      }
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0a0f14]/82 pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))]"
      role="dialog"
      aria-modal="true"
      aria-label="Player Profile"
    >
      <div className="relative flex w-full max-w-md max-h-full flex-col overflow-hidden rounded-xl border border-[#425466] bg-[#151e27] text-[#eef3f8] shadow-[0_24px_60px_rgba(0,0,0,0.75)]">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#344555] bg-[#10171f] px-4 py-3 shrink-0">
          <div className="flex items-center gap-2.5">
            {user.photoURL ? (
              <img
                src={user.photoURL}
                alt={displayName}
                referrerPolicy="no-referrer"
                className="h-9 w-9 rounded-lg border border-[#f5b82e]/70 object-cover shrink-0"
              />
            ) : (
              <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#f5b82e]/70 bg-[#233140] text-sm font-black text-[#f5b82e] shrink-0">
                {(displayName || 'C').slice(0, 2).toUpperCase()}
              </div>
            )}
            <div className="min-w-0 leading-tight">
              <div className="font-display text-lg font-black uppercase tracking-wider text-white truncate">
                Profile
              </div>
              <div className="flex items-center gap-1.5 mt-0.5">
                <span
                  className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[9.5px] font-extrabold uppercase tracking-wider ${methodMeta.tone}`}
                >
                  {method === 'email' ? (
                    <Mail className="h-2.5 w-2.5" />
                  ) : method === 'google' ? (
                    <ShieldCheck className="h-2.5 w-2.5" />
                  ) : (
                    <UserIcon className="h-2.5 w-2.5" />
                  )}
                  {methodMeta.label}
                </span>
                {user.email && (
                  <span className="truncate text-[10px] font-semibold text-[#9fb0c2] max-w-[175px]">
                    {user.email}
                  </span>
                )}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close profile"
            className="rounded-lg p-1.5 text-[#9fb0c2] hover:bg-white/10 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-4 py-3.5 space-y-4">
          {deleteStep === 'idle' ? (
            <>
              {/* UID with Copy */}
              <div className="space-y-1">
                <label className="block text-[10px] font-extrabold uppercase tracking-[0.12em] text-[#9fb0c2]">
                  Player UID
                </label>
                <div className="flex items-center gap-1.5 rounded-lg border border-[#344555] bg-[#0f151c] px-2.5 py-2">
                  <code className="flex-1 min-w-0 truncate font-mono text-[11px] text-[#dce5ee] select-all">
                    {user.uid}
                  </code>
                  <button
                    type="button"
                    onClick={() => void handleCopyUid()}
                    className="flex items-center gap-1 rounded border border-[#425466] bg-[#1e2a36] px-2 py-1 text-[10px] font-extrabold uppercase tracking-wider text-[#f5b82e] hover:border-[#f5b82e] cursor-pointer shrink-0"
                  >
                    {copiedUid ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                    <span>{copiedUid ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
              </div>

              {/* Edit Display Name */}
              <form onSubmit={(e) => void handleSaveName(e)} className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="profile-display-name"
                    className="text-[10px] font-extrabold uppercase tracking-[0.12em] text-[#9fb0c2]"
                  >
                    Display Name
                  </label>
                  <span
                    className={`text-[10px] font-bold tabular-nums ${
                      trimmedName.length > 24 || trimmedName.length === 0 ? 'text-red-400' : 'text-[#8ea0b2]'
                    }`}
                  >
                    {nameInput.length}/24
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    id="profile-display-name"
                    type="text"
                    value={nameInput}
                    maxLength={24}
                    onChange={(e) => {
                      setNameInput(e.target.value);
                      setNameError(null);
                      setNameSaved(false);
                    }}
                    placeholder="Enter display name"
                    className="flex-1 min-w-0 rounded-lg border border-[#3c4f61] bg-[#0f151c] px-3 py-2 text-sm font-bold text-white placeholder-[#5d7184] focus:border-[#f5b82e] focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={nameSaving || !nameValid || !nameChanged}
                    className={`rounded-lg px-3.5 py-2 text-xs font-black uppercase tracking-wider transition-colors shrink-0 ${
                      nameSaving || !nameValid || !nameChanged
                        ? 'cursor-not-allowed border border-[#344555] bg-[#1b2631] text-[#6d8094]'
                        : 'cursor-pointer border border-[#ffd466] bg-[#f5b82e] text-[#111922] hover:bg-[#fbbf24]'
                    }`}
                  >
                    {nameSaving ? 'Saving...' : 'Save'}
                  </button>
                </div>
                {nameError && <p className="text-[11px] font-semibold text-red-400">{nameError}</p>}
                {nameSaved && (
                  <p className="flex items-center gap-1 text-[11px] font-semibold text-emerald-400">
                    <Check className="h-3.5 w-3.5" />
                    Display name updated.
                  </p>
                )}
              </form>

              {/* Guest account upgrade option */}
              {method === 'guest' && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onLinkGoogle();
                  }}
                  className="flex w-full items-center justify-center gap-2 rounded-lg border border-[#f5b82e]/55 bg-[#2a2314] px-3 py-2 text-xs font-extrabold uppercase tracking-wider text-[#f5b82e] hover:bg-[#382e18] cursor-pointer"
                >
                  <Link2 className="h-3.5 w-3.5" />
                  Link Google Account
                </button>
              )}

              {/* Log Out */}
              <div className="pt-1 flex justify-end">
                <button
                  type="button"
                  disabled={signingOut}
                  onClick={() => void handleLogoutClick()}
                  className="flex items-center gap-2 rounded-lg border border-[#425466] bg-[#202c38] px-4 py-2 text-xs font-extrabold uppercase tracking-wider text-[#eef3f8] hover:border-[#f5b82e] hover:bg-[#2a3948] cursor-pointer disabled:opacity-50"
                >
                  <LogOut className="h-3.5 w-3.5 text-[#f5b82e]" />
                  <span>{signingOut ? 'Logging out...' : 'Log Out'}</span>
                </button>
              </div>
            </>
          ) : (
            /* Confirmation view for Delete Account */
            <div className="space-y-3 rounded-lg border border-red-500/45 bg-red-950/25 p-3.5">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="h-5 w-5 text-red-400 shrink-0 mt-0.5" />
                <div className="space-y-1 text-xs leading-relaxed text-[#f0dede]">
                  <div className="font-extrabold uppercase tracking-wider text-red-300">
                    Delete Account Permanently?
                  </div>
                  <p className="text-[#d6b8b8]">
                    This removes your profile, friends list, recent players, pending friend requests, team invites, and login account. This cannot be undone.
                  </p>
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="delete-account-confirm"
                  className="block text-[10px] font-extrabold uppercase tracking-wider text-red-200"
                >
                  Type <span className="font-mono text-white">DELETE</span> to confirm
                </label>
                <input
                  id="delete-account-confirm"
                  type="text"
                  value={deletePhrase}
                  autoComplete="off"
                  onChange={(e) => {
                    setDeletePhrase(e.target.value);
                    setDeleteError(null);
                  }}
                  placeholder="DELETE"
                  className="w-full rounded-lg border border-red-500/50 bg-[#120d0e] px-3 py-2 font-mono text-sm font-bold text-white placeholder-[#704a4d] focus:border-red-400 focus:outline-none"
                />
              </div>

              {deleteError && (
                <div className="rounded border border-red-500/50 bg-red-950/60 px-2.5 py-2 text-[11px] text-red-200 space-y-1.5">
                  <div className="font-bold">
                    {deleteError.message}
                  </div>
                  <div className="font-mono text-[10px] text-red-300/90">
                    Error code: {deleteError.code}
                  </div>
                  {deleteError.code === 'auth/requires-recent-login' && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onReauthenticate();
                      }}
                      className="mt-1 rounded border border-[#f5b82e]/60 bg-[#2a2314] px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wider text-[#f5b82e] hover:bg-[#382e18] cursor-pointer"
                    >
                      Sign In Again
                    </button>
                  )}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => {
                    setDeleteStep('idle');
                    setDeletePhrase('');
                    setDeleteError(null);
                  }}
                  className="rounded-lg border border-[#425466] bg-[#1d2833] px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider text-[#dce5ee] hover:bg-[#273645] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={deleting || deletePhrase !== 'DELETE'}
                  onClick={() => void handleDeleteConfirm()}
                  className="flex items-center gap-1.5 rounded-lg border border-red-400/70 bg-red-600 px-3 py-1.5 text-[11px] font-black uppercase tracking-wider text-white hover:bg-red-500 cursor-pointer disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>{deleting ? 'Deleting...' : 'Confirm Delete'}</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Footer — Delete Account stays small and isolated in the bottom-left corner */}
        <div className="flex items-center justify-between border-t border-[#2c3b49] bg-[#10171f] px-3.5 py-2 shrink-0">
          {deleteStep === 'idle' ? (
            <button
              type="button"
              onClick={() => {
                setDeleteStep('confirm');
                setDeletePhrase('');
                setDeleteError(null);
              }}
              className="flex items-center gap-1 rounded px-1.5 py-1 text-[10px] font-bold uppercase tracking-wider text-red-400/75 hover:bg-red-950/40 hover:text-red-300 cursor-pointer transition-colors"
            >
              <Trash2 className="h-3 w-3" />
              <span>Delete Account</span>
            </button>
          ) : (
            <span className="text-[10px] font-semibold text-red-300/80">Confirmation required</span>
          )}
          <span className="text-[9.5px] font-bold uppercase tracking-widest text-[#5d7184]">
            Tank Rush
          </span>
        </div>
      </div>
    </div>
  );
};
