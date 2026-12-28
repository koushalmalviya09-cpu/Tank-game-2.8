import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, KeyRound, Link2, LogIn, LogOut, Mail, User as UserIcon, UserPlus, X } from 'lucide-react';
import { AuthSignInError } from '../firebase/social';

type AuthMode = 'signin' | 'signup' | 'reset';

interface AuthErrorState {
  code: string;
  message: string;
}

interface AuthModalProps {
  open: boolean;
  defaultCallsign: string;
  isGuest?: boolean;
  onEmailSignIn: (email: string, password: string) => Promise<void>;
  onEmailSignUp: (email: string, password: string, callsign: string) => Promise<void>;
  onPasswordReset: (email: string) => Promise<void>;
  onGoogleSignIn: () => Promise<'redirect' | void>;
  onGuestSignIn: () => Promise<void>;
  onLinkGoogle?: () => Promise<'redirect' | void>;
  onSignOut?: () => Promise<void>;
  externalError?: AuthErrorState | null;
  onClearExternalError?: () => void;
  onClose: () => void;
}

function toErrorState(err: unknown, fallbackMessage: string): AuthErrorState {
  if (err instanceof AuthSignInError) {
    return { code: err.code || 'auth/unknown', message: err.message };
  }
  if (err && typeof err === 'object' && 'code' in err && typeof (err as { code: unknown }).code === 'string') {
    const code = (err as { code: string }).code;
    const msg = err instanceof Error ? err.message : fallbackMessage;
    return { code, message: msg || fallbackMessage };
  }
  return {
    code: 'auth/unknown',
    message: err instanceof Error && err.message ? err.message : fallbackMessage,
  };
}

export const AuthModal: React.FC<AuthModalProps> = ({
  open,
  defaultCallsign,
  isGuest = false,
  onEmailSignIn,
  onEmailSignUp,
  onPasswordReset,
  onGoogleSignIn,
  onGuestSignIn,
  onLinkGoogle,
  onSignOut,
  externalError = null,
  onClearExternalError,
  onClose,
}) => {
  const [mode, setMode] = useState<AuthMode>('signin');
  const [callsign, setCallsign] = useState(defaultCallsign || 'Ranger');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AuthErrorState | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setError(externalError || null);
      setInfo(null);
      setPassword('');
      setCallsign(defaultCallsign || 'Ranger');
    }
  }, [open, defaultCallsign, externalError]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setError(null);
    setInfo(null);
    setBusy(true);
    try {
      if (mode === 'signup') {
        await onEmailSignUp(email, password, callsign.trim() || 'Ranger');
        onClose();
      } else if (mode === 'signin') {
        await onEmailSignIn(email, password);
        onClose();
      } else {
        await onPasswordReset(email);
        setInfo('Password reset email sent. Check your inbox and spam folder.');
      }
    } catch (err) {
      setError(toErrorState(err, 'Could not complete sign-in. Please try again.'));
    } finally {
      setBusy(false);
    }
  };

  const handleGoogle = async () => {
    if (busy) return;
    setError(null);
    onClearExternalError?.();
    setInfo(null);
    setBusy(true);
    try {
      const outcome = await onGoogleSignIn();
      if (outcome === 'redirect') {
        setInfo('Redirecting to Google Sign-In...');
        return;
      }
      onClose();
    } catch (err) {
      setError(toErrorState(err, 'Google Sign-In failed. Please try again or use Email / Guest sign-in.'));
    } finally {
      setBusy(false);
    }
  };

  const handleGuest = async () => {
    if (busy) return;
    setError(null);
    onClearExternalError?.();
    setInfo(null);
    setBusy(true);
    try {
      await onGuestSignIn();
      onClose();
    } catch (err) {
      setError(toErrorState(err, 'Guest sign-in failed. Please try again.'));
    } finally {
      setBusy(false);
    }
  };

  const handleLink = async () => {
    if (busy || !onLinkGoogle) return;
    setError(null);
    onClearExternalError?.();
    setInfo(null);
    setBusy(true);
    try {
      const outcome = await onLinkGoogle();
      if (outcome === 'redirect') {
        setInfo('Redirecting to Google to link your account...');
        return;
      }
      onClose();
    } catch (err) {
      setError(toErrorState(err, 'Could not link Google account. Please try again.'));
    } finally {
      setBusy(false);
    }
  };

  const handleSignOutClick = async () => {
    if (busy || !onSignOut) return;
    setError(null);
    onClearExternalError?.();
    setInfo(null);
    setBusy(true);
    try {
      await onSignOut();
      onClose();
    } catch (err) {
      setError(toErrorState(err, 'Could not sign out. Please try again.'));
    } finally {
      setBusy(false);
    }
  };

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setError(null);
    onClearExternalError?.();
    setInfo(null);
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-[#090e14]/82 pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] pt-[max(0.5rem,env(safe-area-inset-top))] pb-[max(0.5rem,env(safe-area-inset-bottom))]"
      onClick={onClose}
    >
      <div
        className="flex w-full max-w-sm sm:max-w-md max-h-full flex-col overflow-hidden rounded-xl border border-[#425466] bg-[#16202a] text-[#f1f5f9] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#344555] bg-[#121a22] px-4 py-2 [@media(min-height:481px)]:py-3 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            {isGuest ? (
              <Link2 className="h-4 w-4 text-[#f5b82e] shrink-0" />
            ) : mode === 'signup' ? (
              <UserPlus className="h-4 w-4 text-[#f5b82e] shrink-0" />
            ) : mode === 'reset' ? (
              <KeyRound className="h-4 w-4 text-[#f5b82e] shrink-0" />
            ) : (
              <LogIn className="h-4 w-4 text-[#f5b82e] shrink-0" />
            )}
            <h2 className="font-display text-xl [@media(min-height:481px)]:text-2xl font-extrabold uppercase tracking-wide text-[#f5b82e] truncate">
              {isGuest
                ? 'Link Guest Account'
                : mode === 'signup'
                  ? 'Create Account'
                  : mode === 'reset'
                    ? 'Reset Password'
                    : 'Commander Sign In'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sign-in modal"
            className="rounded-lg p-1.5 text-[#9fb0c2] hover:bg-white/10 hover:text-white cursor-pointer shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Mode Tabs (Sign In / Create Account) */}
        {!isGuest && mode !== 'reset' && (
          <div className="grid grid-cols-2 border-b border-[#344555] bg-[#141d26] shrink-0">
            <button
              type="button"
              onClick={() => switchMode('signin')}
              className={`relative py-2 text-xs font-extrabold uppercase tracking-wider cursor-pointer transition-colors ${
                mode === 'signin' ? 'text-[#f5b82e] bg-[#1d2a38]' : 'text-[#9cb0c4] hover:text-white'
              }`}
            >
              Sign In
              {mode === 'signin' && (
                <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-[#f5b82e]" />
              )}
            </button>
            <button
              type="button"
              onClick={() => switchMode('signup')}
              className={`relative py-2 text-xs font-extrabold uppercase tracking-wider cursor-pointer transition-colors ${
                mode === 'signup' ? 'text-[#f5b82e] bg-[#1d2a38]' : 'text-[#9cb0c4] hover:text-white'
              }`}
            >
              Sign Up
              {mode === 'signup' && (
                <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-[#f5b82e]" />
              )}
            </button>
          </div>
        )}

        {/* Body */}
        {isGuest ? (
          <div className="min-h-0 flex-1 overflow-y-auto p-4 space-y-3">
            {error && (
              <div className="rounded-lg border border-red-500/45 bg-red-950/60 px-3 py-2 text-[11px] font-semibold leading-snug text-red-200 space-y-1">
                <div>{error.message}</div>
                <div className="font-mono text-[10px] text-red-300 break-all">Error code: {error.code}</div>
              </div>
            )}
            <p className="text-xs text-[#cbd5e1] leading-relaxed">
              You are playing as a <span className="font-bold text-[#f5b82e]">Guest</span>. Link your Google account to keep your tank loadout, paint, and upgrades permanently and unlock friends & team invites.
            </p>
            {onLinkGoogle && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleLink()}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#f5b82e] py-2.5 text-xs font-extrabold uppercase tracking-wider text-[#111922] hover:bg-[#fbbf24] disabled:opacity-60 transition-colors cursor-pointer"
              >
                <Link2 className="h-4 w-4" />
                <span>{busy ? 'Linking...' : 'Link Google Account'}</span>
              </button>
            )}
            {onSignOut && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleSignOutClick()}
                className="flex w-full items-center justify-center gap-2 rounded-lg border border-[#4a6075] bg-[#202c38] py-2 text-xs font-extrabold uppercase tracking-wider text-[#cbd5e1] hover:border-red-400/60 hover:text-red-200 disabled:opacity-60 transition-colors cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Sign Out of Guest</span>
              </button>
            )}
            <p className="rounded-lg border border-[#344555]/80 bg-[#121a22] px-3 py-2 text-[10px] leading-snug text-[#9fb0c2]">
              Accounts inactive for <span className="font-bold text-[#e2e8f0]">60 days</span> are scheduled for automatic deletion (profile, friends, requests, and invites). Accounts without a recorded <span className="font-mono text-[#e2e8f0]">lastActive</span> date start their 60 days from the first cleanup run.
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="min-h-0 flex-1 overflow-y-auto p-3.5 [@media(min-height:481px)]:p-4 space-y-2.5 [@media(min-height:481px)]:space-y-3">
            {error && (
              <div className="rounded-lg border border-red-500/45 bg-red-950/60 px-3 py-2 text-[11px] font-semibold leading-snug text-red-200 space-y-1">
                <div>{error.message}</div>
                <div className="font-mono text-[10px] text-red-300 break-all">Error code: {error.code}</div>
              </div>
            )}
            {info && (
              <div className="rounded-lg border border-emerald-500/45 bg-emerald-950/60 px-3 py-2 text-[11px] font-semibold leading-snug text-emerald-200">
                {info}
              </div>
            )}

            <div className={`grid gap-2.5 ${mode === 'signup' ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1'}`}>
              {mode === 'signup' && (
                <div className="space-y-1">
                  <label
                    htmlFor="tr-auth-callsign"
                    className="block text-[10px] font-bold uppercase tracking-wider text-[#b0c0d0]"
                  >
                    Callsign
                  </label>
                  <div className="relative">
                    <UserIcon className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#7f93a6]" />
                    <input
                      id="tr-auth-callsign"
                      type="text"
                      required
                      maxLength={14}
                      value={callsign}
                      onChange={(e) => setCallsign(e.target.value)}
                      placeholder="Ranger"
                      autoComplete="nickname"
                      className="w-full rounded-lg border border-[#425466] bg-[#111922] py-2 pl-8 pr-3 text-xs font-semibold text-white placeholder:text-[#6f8295] focus:border-[#f5b82e] focus:outline-none"
                    />
                  </div>
                </div>
              )}

              <div className="space-y-1">
                <label
                  htmlFor="tr-auth-email"
                  className="block text-[10px] font-bold uppercase tracking-wider text-[#b0c0d0]"
                >
                  Email
                </label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#7f93a6]" />
                  <input
                    id="tr-auth-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    autoComplete="email"
                    className="w-full rounded-lg border border-[#425466] bg-[#111922] py-2 pl-8 pr-3 text-xs font-semibold text-white placeholder:text-[#6f8295] focus:border-[#f5b82e] focus:outline-none"
                  />
                </div>
              </div>
            </div>

            {mode !== 'reset' && (
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="tr-auth-password"
                    className="block text-[10px] font-bold uppercase tracking-wider text-[#b0c0d0]"
                  >
                    Password {mode === 'signup' ? '(6+ chars)' : ''}
                  </label>
                  {mode === 'signin' && (
                    <button
                      type="button"
                      onClick={() => switchMode('reset')}
                      className="text-[10px] font-bold text-[#f5b82e] hover:underline cursor-pointer"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <input
                    id="tr-auth-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={mode === 'signup' ? 6 : 1}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={mode === 'signup' ? 'Create a password' : 'Enter your password'}
                    autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                    className="w-full rounded-lg border border-[#425466] bg-[#111922] py-2 pl-3 pr-9 text-xs font-semibold text-white placeholder:text-[#6f8295] focus:border-[#f5b82e] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-[#8ea0b2] hover:text-white cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  </button>
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-lg bg-[#f5b82e] py-2 font-display text-lg font-extrabold uppercase tracking-wider text-[#111922] hover:bg-[#fbbf24] disabled:opacity-60 transition-colors cursor-pointer"
            >
              {busy
                ? 'Please wait...'
                : mode === 'signup'
                  ? 'Create Account'
                  : mode === 'reset'
                    ? 'Send Reset Link'
                    : 'Sign In'}
            </button>

            {mode === 'reset' ? (
              <button
                type="button"
                onClick={() => switchMode('signin')}
                className="w-full text-center text-[11px] font-bold text-[#9cb0c4] hover:text-white cursor-pointer"
              >
                Back to Sign In
              </button>
            ) : (
              <>
                <div className="flex items-center gap-2 py-0.5">
                  <div className="h-px flex-1 bg-[#344555]" />
                  <span className="text-[9px] font-bold uppercase tracking-widest text-[#7f93a6]">or</span>
                  <div className="h-px flex-1 bg-[#344555]" />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleGoogle()}
                    className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#4a6075] bg-[#202c38] py-2 text-[11px] font-extrabold uppercase tracking-wider text-[#f1f5f9] hover:border-[#f5b82e] hover:bg-[#2a3948] disabled:opacity-60 transition-colors cursor-pointer"
                  >
                    <LogIn className="h-3.5 w-3.5 text-[#f5b82e] shrink-0" />
                    <span>Google</span>
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleGuest()}
                    className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#4a6075] bg-[#1a242f] py-2 text-[11px] font-extrabold uppercase tracking-wider text-[#cbd5e1] hover:border-[#f5b82e] hover:text-white disabled:opacity-60 transition-colors cursor-pointer"
                  >
                    <UserIcon className="h-3.5 w-3.5 text-[#9fb0c2] shrink-0" />
                    <span>Guest</span>
                  </button>
                </div>
              </>
            )}

            <p className="rounded-lg border border-[#344555]/80 bg-[#121a22] px-3 py-2 text-[10px] leading-snug text-[#9fb0c2]">
              Accounts inactive for <span className="font-bold text-[#e2e8f0]">60 days</span> are scheduled for automatic deletion (profile, friends, requests, and invites). Accounts without a recorded <span className="font-mono text-[#e2e8f0]">lastActive</span> date start their 60 days from the first cleanup run.
            </p>
          </form>
        )}
      </div>
    </div>
  );
};
