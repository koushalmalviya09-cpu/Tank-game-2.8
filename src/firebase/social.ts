import {
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  linkWithCredential,
  linkWithPopup,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInAnonymously,
  signInWithCredential,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import { isPackagedAppOrigin } from '../ironjaw/multiplayer';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  DEFAULT_UPGRADES,
  getPaintById,
  sanitizeUpgrades,
  type FriendProfile,
  type InvitePopupItem,
  type MapId,
  type MatchMode,
  type RecentPlayerEntry,
  type TankLoadoutId,
  type TankPaintId,
  type TankUpgrades,
  type TeamSize,
} from '../ironjaw/types';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from './client';

export interface StoredUserSettings {
  displayName: string;
  callsign: string;
  invitePopupsEnabled: boolean;
  loadoutId: TankLoadoutId;
  paintId: TankPaintId;
  upgrades: TankUpgrades;
}

const VALID_LOADOUTS: TankLoadoutId[] = ['sandstorm', 'viper', 'ironclad'];
const VALID_PAINTS: TankPaintId[] = [
  'sand',
  'olive',
  'slate',
  'crimson',
  'cobalt',
  'amber',
  'arctic',
  'emerald',
  'rust',
  'obsidian',
];

function cleanName(raw: string | null | undefined, fallback = 'Commander'): string {
  const cleaned = (raw || '').replace(/[^\p{L}\p{N} @._\-]/gu, '').trim().slice(0, 24);
  return cleaned || fallback;
}

function cleanCallsign(raw: string | null | undefined): string {
  const cleaned = (raw || '').trim().slice(0, 14);
  return cleaned || 'Commander';
}

function cleanPhoto(raw: string | null | undefined): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (trimmed.length > 512) return '';
  return trimmed.startsWith('https://') ? trimmed : '';
}

function cleanRoomCode(raw: string | null | undefined): string {
  const code = (raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
  return code.length >= 4 ? code : '';
}

function makePairId(a: string, b: string): string {
  return [a, b].sort().join('__').slice(0, 128);
}

function toMillis(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (val && typeof (val as { toMillis?: () => number }).toMillis === 'function') {
    return (val as { toMillis: () => number }).toMillis();
  }
  return Date.now();
}

export class AuthSignInError extends Error {
  code: string;
  isPackagedUnsupported: boolean;

  constructor(code: string, message: string, isPackagedUnsupported = false) {
    super(message);
    this.name = 'AuthSignInError';
    this.code = code;
    this.isPackagedUnsupported = isPackagedUnsupported;
  }
}

export function formatAuthError(error: unknown): { code: string; message: string } {
  const code =
    error && typeof error === 'object' && 'code' in error && typeof (error as { code: unknown }).code === 'string' && (error as { code: string }).code
      ? (error as { code: string }).code
      : 'auth/unknown';
  switch (code) {
    case 'auth/email-already-in-use':
      return {
        code,
        message: 'An account with this email already exists. Switch to Sign In instead.',
      };
    case 'auth/credential-already-in-use':
      return {
        code,
        message: 'This Google account is already linked to another player. Sign out and use Google Sign-In directly.',
      };
    case 'auth/account-exists-with-different-credential':
      return {
        code,
        message: 'An account already exists with this email using a different sign-in method.',
      };
    case 'auth/provider-already-linked':
      return {
        code,
        message: 'Google is already linked to this account.',
      };
    case 'auth/requires-recent-login':
      return {
        code,
        message: 'Please sign in again before linking or updating your account.',
      };
    case 'auth/invalid-email':
      return {
        code,
        message: 'Please enter a valid email address.',
      };
    case 'auth/weak-password':
      return {
        code,
        message: 'Password must be at least 6 characters long.',
      };
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return {
        code,
        message: 'Incorrect email or password. Double-check your details or create a new account.',
      };
    case 'auth/user-disabled':
      return {
        code,
        message: 'This account has been disabled.',
      };
    case 'auth/too-many-requests':
      return {
        code,
        message: 'Too many attempts. Wait a minute and try again.',
      };
    case 'auth/popup-blocked':
      return {
        code,
        message: 'Sign-in pop-up was blocked by the browser. Allow pop-ups for this site and try again.',
      };
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return { code, message: 'Sign-in cancelled.' };
    case 'auth/unauthorized-domain':
      return {
        code,
        message:
          'This domain is not allowlisted for Google Sign-In. Add it in Firebase Console → Authentication → Settings → Authorized domains, or sign in with Email above.',
      };
    case 'auth/operation-not-allowed':
      return {
        code,
        message:
          'This sign-in method is not enabled yet in Firebase Console. Enable it under Authentication → Sign-in method.',
      };
    case 'auth/network-request-failed':
      return {
        code,
        message: 'Network error while signing in. Check your internet connection and try again.',
      };
    case 'auth/web-storage-unsupported':
      return {
        code,
        message: 'Browser storage is blocked. Enable cookies/storage and try again.',
      };
    case 'auth/admin-restricted-operation':
      return {
        code,
        message: 'Guest/anonymous sign-in is disabled in Firebase Console. Enable Anonymous under Authentication → Sign-in method.',
      };
    default: {
      const raw = error instanceof Error ? error.message : '';
      if (raw && raw.includes('requested action is invalid')) {
        return {
          code,
          message:
            'Google pop-up cannot complete inside the Android APK. Use Email & Password above to sign in or create your account.',
        };
      }
      return {
        code,
        message: raw && raw.length <= 140 ? raw : 'Sign-in failed. Please try again.',
      };
    }
  }
}

interface NativeGoogleSignInResult {
  credential?: {
    idToken?: string | null;
    accessToken?: string | null;
  } | null;
  idToken?: string | null;
}

interface CapacitorPluginHeader {
  name?: string;
}

interface CapacitorGlobal {
  Plugins?: {
    FirebaseAuthentication?: {
      signInWithGoogle?: (options?: Record<string, unknown>) => Promise<NativeGoogleSignInResult>;
      signOut?: () => Promise<void>;
    };
  };
  PluginHeaders?: CapacitorPluginHeader[];
  nativePromise?: <T = unknown>(
    pluginName: string,
    methodName: string,
    options?: Record<string, unknown>,
  ) => Promise<T>;
}

function getCapacitorGlobal(): CapacitorGlobal | null {
  if (typeof window === 'undefined') return null;
  const cap = (window as unknown as { Capacitor?: CapacitorGlobal }).Capacitor;
  return cap && typeof cap === 'object' ? cap : null;
}

export function hasNativeGoogleSignIn(): boolean {
  const cap = getCapacitorGlobal();
  if (!cap) return false;
  if (typeof cap.Plugins?.FirebaseAuthentication?.signInWithGoogle === 'function') {
    return true;
  }
  const hasHeader = Array.isArray(cap.PluginHeaders)
    && cap.PluginHeaders.some((h) => h?.name === 'FirebaseAuthentication');
  return hasHeader && typeof cap.nativePromise === 'function';
}

async function callNativeGoogleSignIn(): Promise<NativeGoogleSignInResult> {
  const cap = getCapacitorGlobal();
  const plugin = cap?.Plugins?.FirebaseAuthentication;
  if (plugin && typeof plugin.signInWithGoogle === 'function') {
    return plugin.signInWithGoogle({});
  }
  if (cap && typeof cap.nativePromise === 'function') {
    return cap.nativePromise<NativeGoogleSignInResult>(
      'FirebaseAuthentication',
      'signInWithGoogle',
      {},
    );
  }
  throw new AuthSignInError(
    'app/native-google-unsupported',
    'Native Google Sign-In is not bundled in this APK build yet. Use Email & Password above.',
    true,
  );
}

async function callNativeSignOut(): Promise<void> {
  const cap = getCapacitorGlobal();
  if (!cap) return;
  try {
    const plugin = cap.Plugins?.FirebaseAuthentication;
    if (plugin && typeof plugin.signOut === 'function') {
      await plugin.signOut();
      return;
    }
    const hasHeader = Array.isArray(cap.PluginHeaders)
      && cap.PluginHeaders.some((h) => h?.name === 'FirebaseAuthentication');
    if (hasHeader && typeof cap.nativePromise === 'function') {
      await cap.nativePromise('FirebaseAuthentication', 'signOut', {});
    }
  } catch {
    // non-fatal best-effort native cleanup
  }
}

function mapNativeGoogleError(error: unknown): AuthSignInError {
  if (error instanceof AuthSignInError) return error;
  const objCode =
    error && typeof error === 'object' && 'code' in error && (typeof (error as { code: unknown }).code === 'string' || typeof (error as { code: unknown }).code === 'number')
      ? String((error as { code: string | number }).code)
      : '';
  const raw = error instanceof Error ? error.message : String(error || '');
  const lower = `${objCode} ${raw}`.toLowerCase();
  if (lower.includes('cancel') || lower.includes('dismiss') || lower.includes('12501')) {
    return new AuthSignInError('auth/popup-closed-by-user (12501)', 'Sign-in cancelled.');
  }
  if (lower.includes('12500')) {
    return new AuthSignInError(
      'auth/native-12500',
      'Google Play Services sign-in error (code 12500). Check OAuth consent screen, support email, and SHA-1 in Firebase Console.',
    );
  }
  if (lower.includes('developer_error') || lower.includes('28444') || /\b10\b/.test(lower)) {
    const tag = lower.includes('28444') ? '28444' : '10';
    return new AuthSignInError(
      `auth/developer-error (${tag})`,
      'Google Sign-In SHA-1 mismatch. Register this APK’s SHA-1 fingerprint in Firebase Console and update google-services.json.',
    );
  }
  if (lower.includes('no credential')) {
    return new AuthSignInError(
      'auth/no-credential',
      'No Google account available on this device. Add one in Android Settings or sign in with Email.',
    );
  }
  const { code, message } = formatAuthError(error);
  const finalCode = code === 'auth/unknown' && objCode ? `native/${objCode}` : code;
  return new AuthSignInError(finalCode, message);
}

export async function signInAsGuest(): Promise<User> {
  try {
    const cred = await signInAnonymously(auth);
    return cred.user;
  } catch (error) {
    const { code, message } = formatAuthError(error);
    throw new AuthSignInError(code, message);
  }
}

export async function signInWithGoogle(): Promise<User> {
  if (isPackagedAppOrigin()) {
    if (!hasNativeGoogleSignIn()) {
      throw new AuthSignInError(
        'app/native-google-unsupported',
        'Native Google Sign-In plugin is not bundled in this APK build yet. Rebuild with GOOGLE_SERVICES_JSON or use Email / Guest sign-in.',
        true,
      );
    }
    try {
      const result = await callNativeGoogleSignIn();
      const idToken = result?.credential?.idToken || result?.idToken || '';
      if (!idToken) {
        throw new AuthSignInError(
          'auth/missing-id-token',
          'Google Sign-In did not return a valid token. Check google-services.json and SHA-1 in Firebase Console.',
        );
      }
      const cred = await signInWithCredential(auth, GoogleAuthProvider.credential(idToken));
      return cred.user;
    } catch (error) {
      throw mapNativeGoogleError(error);
    }
  }
  try {
    const cred = await signInWithPopup(auth, googleProvider);
    return cred.user;
  } catch (error) {
    const { code, message } = formatAuthError(error);
    throw new AuthSignInError(code, message);
  }
}

export async function linkGuestWithGoogle(): Promise<User> {
  const current = auth.currentUser;
  if (!current) {
    throw new AuthSignInError('auth/user-not-found', 'No signed-in guest account to link.');
  }
  if (!current.isAnonymous) {
    throw new AuthSignInError('app/not-guest-account', 'This account is already permanent.');
  }
  if (isPackagedAppOrigin()) {
    if (!hasNativeGoogleSignIn()) {
      throw new AuthSignInError(
        'app/native-google-unsupported',
        'Native Google Sign-In plugin is not bundled in this APK build yet. Rebuild with GOOGLE_SERVICES_JSON to link Google.',
        true,
      );
    }
    try {
      const result = await callNativeGoogleSignIn();
      const idToken = result?.credential?.idToken || result?.idToken || '';
      if (!idToken) {
        throw new AuthSignInError(
          'auth/missing-id-token',
          'Google Sign-In did not return a valid token. Check google-services.json and SHA-1 in Firebase Console.',
        );
      }
      const linked = await linkWithCredential(current, GoogleAuthProvider.credential(idToken));
      return linked.user;
    } catch (error) {
      throw mapNativeGoogleError(error);
    }
  }
  try {
    const linked = await linkWithPopup(current, googleProvider);
    return linked.user;
  } catch (error) {
    const { code, message } = formatAuthError(error);
    throw new AuthSignInError(code, message);
  }
}

export async function signUpWithEmail(
  email: string,
  password: string,
  callsign: string,
): Promise<User> {
  const safeEmail = email.trim();
  const safeCallsign = cleanCallsign(callsign);
  if (!safeEmail || !safeEmail.includes('@')) {
    throw new AuthSignInError('auth/invalid-email', 'Please enter a valid email address.');
  }
  if (password.length < 6) {
    throw new AuthSignInError('auth/weak-password', 'Password must be at least 6 characters long.');
  }
  try {
    const cred = await createUserWithEmailAndPassword(auth, safeEmail, password);
    try {
      await updateProfile(cred.user, { displayName: safeCallsign });
    } catch {
      // non-fatal; callsign is still saved in Firestore users/{uid} & playerProfiles/{uid}
    }
    try {
      await sendEmailVerification(cred.user);
    } catch {
      // non-fatal; account still works immediately for gameplay & friends
    }
    return cred.user;
  } catch (error) {
    const { code, message } = formatAuthError(error);
    throw new AuthSignInError(code, message);
  }
}

export async function signInWithEmail(email: string, password: string): Promise<User> {
  const safeEmail = email.trim();
  if (!safeEmail || !safeEmail.includes('@')) {
    throw new AuthSignInError('auth/invalid-email', 'Please enter a valid email address.');
  }
  if (!password) {
    throw new AuthSignInError('auth/invalid-credential', 'Please enter your password.');
  }
  try {
    const cred = await signInWithEmailAndPassword(auth, safeEmail, password);
    return cred.user;
  } catch (error) {
    const { code, message } = formatAuthError(error);
    throw new AuthSignInError(code, message);
  }
}

export async function sendPasswordReset(email: string): Promise<void> {
  const safeEmail = email.trim();
  if (!safeEmail || !safeEmail.includes('@')) {
    throw new AuthSignInError('auth/invalid-email', 'Enter your email address first to reset your password.');
  }
  try {
    await sendPasswordResetEmail(auth, safeEmail);
  } catch (error) {
    const { code, message } = formatAuthError(error);
    throw new AuthSignInError(code, message);
  }
}

export async function signOutUser(uid?: string): Promise<void> {
  if (uid) {
    try {
      await updateDoc(doc(db, 'playerProfiles', uid), {
        online: false,
        currentRoomCode: '',
        lastSeen: serverTimestamp(),
        lastActive: serverTimestamp(),
      });
    } catch {
      // ignore if profile does not exist yet
    }
  }
  await callNativeSignOut();
  try {
    await signOut(auth);
  } catch (error) {
    const { code, message } = formatAuthError(error);
    throw new AuthSignInError(code, message);
  }
}

export async function loadUserSettings(
  uid: string,
  isAnonymous = false,
): Promise<StoredUserSettings | null> {
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (!snap.exists()) return null;
    const d = snap.data();
    const loadoutId = VALID_LOADOUTS.includes(d.loadoutId) ? (d.loadoutId as TankLoadoutId) : 'sandstorm';
    const paintId = VALID_PAINTS.includes(d.paintId) ? (d.paintId as TankPaintId) : 'sand';
    return {
      displayName: cleanName(d.displayName, 'Commander'),
      callsign: cleanCallsign(d.callsign),
      invitePopupsEnabled: typeof d.invitePopupsEnabled === 'boolean' ? d.invitePopupsEnabled : true,
      loadoutId,
      paintId,
      upgrades: sanitizeUpgrades(d.upgrades),
    };
  } catch (error) {
    if (isAnonymous && isPermissionDenied(error)) {
      console.warn(
        `Guest settings read blocked by live Firestore rules for ${path}. Publish updated firestore.rules to enable guest sync.`,
      );
      return null;
    }
    handleFirestoreError(error, OperationType.GET, path);
    return null;
  }
}

function isPermissionDenied(error: unknown): boolean {
  const code =
    error && typeof error === 'object' && 'code' in error
      ? String((error as { code?: unknown }).code || '')
      : '';
  const msg = error instanceof Error ? error.message : String(error || '');
  return code === 'permission-denied' || msg.toLowerCase().includes('missing or insufficient permissions');
}

export async function saveUserSettingsAndProfile(
  user: User,
  settings: {
    callsign: string;
    invitePopupsEnabled: boolean;
    loadoutId: TankLoadoutId;
    paintId: TankPaintId;
    upgrades: TankUpgrades;
    currentRoomCode?: string;
    online?: boolean;
  },
): Promise<boolean> {
  const uid = user.uid;
  const safeCallsign = cleanCallsign(settings.callsign);
  const safeDisplayName = cleanName(safeCallsign || user.displayName, 'Commander');
  const safeLoadout = VALID_LOADOUTS.includes(settings.loadoutId) ? settings.loadoutId : 'sandstorm';
  const safePaint = VALID_PAINTS.includes(settings.paintId) ? settings.paintId : 'sand';
  const safeUpgrades = sanitizeUpgrades(settings.upgrades ?? DEFAULT_UPGRADES);
  const paint = getPaintById(safePaint);
  const safeRoom = cleanRoomCode(settings.currentRoomCode);

  try {
    await setDoc(doc(db, 'users', uid), {
      uid,
      displayName: cleanName(user.displayName || safeDisplayName, 'Commander'),
      callsign: safeCallsign,
      invitePopupsEnabled: Boolean(settings.invitePopupsEnabled),
      loadoutId: safeLoadout,
      paintId: safePaint,
      upgrades: safeUpgrades,
      updatedAt: serverTimestamp(),
      lastActive: serverTimestamp(),
    });
  } catch (error) {
    if (user.isAnonymous && isPermissionDenied(error)) {
      console.warn(
        `Guest cloud save blocked by live Firestore rules for users/${uid}. Publish updated firestore.rules to enable guest sync and lastActive.`,
      );
      return false;
    }
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}`);
    return false;
  }

  try {
    await setDoc(doc(db, 'playerProfiles', uid), {
      uid,
      displayName: safeDisplayName,
      displayNameLower: safeDisplayName.toLowerCase(),
      photoURL: cleanPhoto(user.photoURL),
      loadoutId: safeLoadout,
      hullColor: paint.hullColor,
      upgrades: safeUpgrades,
      online: settings.online !== false,
      searchable: !user.isAnonymous,
      currentRoomCode: safeRoom,
      lastSeen: serverTimestamp(),
      lastActive: serverTimestamp(),
    });
  } catch (error) {
    if (user.isAnonymous && isPermissionDenied(error)) {
      console.warn(
        `Guest profile save blocked by live Firestore rules for playerProfiles/${uid}. Publish updated firestore.rules to enable guest sync and lastActive.`,
      );
      return false;
    }
    handleFirestoreError(error, OperationType.WRITE, `playerProfiles/${uid}`);
    return false;
  }
  return true;
}

export async function updatePresence(
  uid: string,
  online: boolean,
  currentRoomCode?: string,
  isAnonymous = false,
): Promise<void> {
  const path = `playerProfiles/${uid}`;
  try {
    await updateDoc(doc(db, 'playerProfiles', uid), {
      online,
      currentRoomCode: cleanRoomCode(currentRoomCode),
      lastSeen: serverTimestamp(),
      lastActive: serverTimestamp(),
    });
  } catch (error) {
    if (isAnonymous && isPermissionDenied(error)) {
      console.warn(`Guest presence update blocked by live Firestore rules for ${path}.`);
      return;
    }
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function touchLastActive(
  uid: string,
  online = true,
  isAnonymous = false,
): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', uid), {
      lastActive: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    if (isAnonymous && isPermissionDenied(error)) {
      console.warn(`Guest lastActive update blocked by live Firestore rules for users/${uid}.`);
      return;
    }
    handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
  }
  try {
    await updateDoc(doc(db, 'playerProfiles', uid), {
      lastActive: serverTimestamp(),
      lastSeen: serverTimestamp(),
      ...(online ? { online: true } : {}),
    });
  } catch (error) {
    if (isAnonymous && isPermissionDenied(error)) {
      console.warn(`Guest lastActive update blocked by live Firestore rules for playerProfiles/${uid}.`);
      return;
    }
    handleFirestoreError(error, OperationType.UPDATE, `playerProfiles/${uid}`);
  }
}

export async function searchPlayersByName(
  term: string,
  selfUid: string,
): Promise<FriendProfile[]> {
  const qTerm = term.trim().toLowerCase();
  const path = 'playerProfiles';
  const collect = (snap: Awaited<ReturnType<typeof getDocs>>) => {
    const results: FriendProfile[] = [];
    snap.forEach((docSnap) => {
      const d = docSnap.data() as Record<string, unknown>;
      const uid = String(d.uid || '');
      if (!uid || uid === selfUid) return;
      const lower = String(d.displayNameLower || d.displayName || '').toLowerCase();
      if (qTerm && !lower.includes(qTerm) && !uid.toLowerCase().startsWith(qTerm)) {
        return;
      }
      const loadout = String(d.loadoutId || 'sandstorm');
      results.push({
        uid,
        displayName: cleanName(typeof d.displayName === 'string' ? d.displayName : '', 'Commander'),
        photoURL: cleanPhoto(typeof d.photoURL === 'string' ? d.photoURL : ''),
        online: Boolean(d.online),
        loadoutId: VALID_LOADOUTS.includes(loadout as TankLoadoutId) ? (loadout as TankLoadoutId) : 'sandstorm',
        hullColor: typeof d.hullColor === 'string' ? d.hullColor : '#b5986f',
        currentRoomCode: cleanRoomCode(typeof d.currentRoomCode === 'string' ? d.currentRoomCode : ''),
      });
    });
    return results.slice(0, 12);
  };

  try {
    const q = query(
      collection(db, 'playerProfiles'),
      where('searchable', '==', true),
      limit(100),
    );
    const snap = await getDocs(q);
    return collect(snap);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
    throw error;
  }
}

export async function sendFriendRequest(
  sender: User,
  senderCallsign: string,
  target: { uid: string; displayName: string },
): Promise<'sent' | 'error'> {
  if (sender.isAnonymous) return 'error';
  if (!target.uid || target.uid === sender.uid) return 'error';
  const reqId = makePairId(sender.uid, target.uid);
  const path = `friendRequests/${reqId}`;
  const expiresAt = Timestamp.fromMillis(Date.now() + 23 * 60 * 60 * 1000);
  try {
    const ref = doc(db, 'friendRequests', reqId);
    const existing = await getDoc(ref);
    if (existing.exists()) {
      const d = existing.data();
      if (d.status === 'accepted') return 'sent';
      if (d.fromUid === sender.uid) {
        await updateDoc(ref, {
          fromName: cleanName(senderCallsign || sender.displayName, 'Commander'),
          fromPhoto: cleanPhoto(sender.photoURL),
          toName: cleanName(target.displayName, 'Commander'),
          status: 'pending',
          expiresAt,
          updatedAt: serverTimestamp(),
        });
        return 'sent';
      }
      if (d.toUid === sender.uid && d.status === 'pending') {
        await updateDoc(ref, {
          status: 'accepted',
          updatedAt: serverTimestamp(),
        });
        let friendPhoto = cleanPhoto(d.fromPhoto);
        let friendName = cleanName(d.fromName || target.displayName, 'Commander');
        try {
          const prof = await getDoc(doc(db, 'playerProfiles', target.uid));
          if (prof.exists()) {
            const pd = prof.data();
            friendPhoto = cleanPhoto(pd.photoURL) || friendPhoto;
            friendName = cleanName(pd.displayName, friendName);
          }
        } catch {
          // fallback to request metadata
        }
        await setDoc(doc(db, 'users', sender.uid, 'friends', target.uid), {
          ownerId: sender.uid,
          friendUid: target.uid,
          displayName: friendName,
          photoURL: friendPhoto,
          addedAt: serverTimestamp(),
        });
        return 'sent';
      }
      await deleteDoc(ref);
    }
    await setDoc(ref, {
      fromUid: sender.uid,
      fromName: cleanName(senderCallsign || sender.displayName, 'Commander'),
      fromPhoto: cleanPhoto(sender.photoURL),
      toUid: target.uid,
      toName: cleanName(target.displayName, 'Commander'),
      status: 'pending',
      createdAt: serverTimestamp(),
      expiresAt,
      updatedAt: serverTimestamp(),
    });
    return 'sent';
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
    return 'error';
  }
}

export async function respondFriendRequest(
  user: User,
  requestId: string,
  action: 'accepted' | 'rejected',
  peer: { uid: string; displayName: string; photoURL: string },
): Promise<boolean> {
  if (user.isAnonymous) return false;
  const path = `friendRequests/${requestId}`;
  try {
    const ref = doc(db, 'friendRequests', requestId);
    const snap = await getDoc(ref);
    if (!snap.exists() || snap.data().status !== 'pending') {
      return false;
    }
    await updateDoc(ref, {
      status: action,
      updatedAt: serverTimestamp(),
    });
    if (action === 'accepted' && peer.uid && peer.uid !== user.uid) {
      await setDoc(doc(db, 'users', user.uid, 'friends', peer.uid), {
        ownerId: user.uid,
        friendUid: peer.uid,
        displayName: cleanName(peer.displayName, 'Commander'),
        photoURL: cleanPhoto(peer.photoURL),
        addedAt: serverTimestamp(),
      });
    }
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
    return false;
  }
}

export async function removeFriend(uid: string, friendUid: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'users', uid, 'friends', friendUid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `users/${uid}/friends/${friendUid}`);
  }
  try {
    const reqId = makePairId(uid, friendUid);
    await deleteDoc(doc(db, 'friendRequests', reqId));
  } catch {
    // best-effort cleanup so auto-mirror does not re-add an unfriended player
  }
}

export async function sendTeamInvite(
  sender: User,
  senderCallsign: string,
  toUid: string,
  roomCode: string,
  teamSize: TeamSize,
  mapId: MapId,
): Promise<boolean> {
  if (sender.isAnonymous) return false;
  const code = cleanRoomCode(roomCode);
  if (!toUid || toUid === sender.uid || !code) return false;
  const inviteId = `${sender.uid.slice(0, 28)}_${toUid.slice(0, 28)}_${code}`;
  const path = `teamInvites/${inviteId}`;
  const expiresAt = Timestamp.fromMillis(Date.now() + 90 * 1000);
  try {
    const ref = doc(db, 'teamInvites', inviteId);
    const existing = await getDoc(ref);
    if (existing.exists() && existing.data().fromUid === sender.uid) {
      try {
        await deleteDoc(ref);
      } catch {
        await updateDoc(ref, {
          fromName: cleanName(senderCallsign || sender.displayName, 'Commander'),
          fromPhoto: cleanPhoto(sender.photoURL),
          roomCode: code,
          teamSize,
          mapId,
          status: 'pending',
          expiresAt,
          updatedAt: serverTimestamp(),
        });
        return true;
      }
    }
    await setDoc(ref, {
      fromUid: sender.uid,
      fromName: cleanName(senderCallsign || sender.displayName, 'Commander'),
      fromPhoto: cleanPhoto(sender.photoURL),
      toUid,
      roomCode: code,
      teamSize,
      mapId,
      status: 'pending',
      createdAt: serverTimestamp(),
      expiresAt,
      updatedAt: serverTimestamp(),
    });
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
    return false;
  }
}

export async function respondTeamInvite(
  inviteId: string,
  action: 'accepted' | 'rejected' | 'expired',
): Promise<boolean> {
  const path = `teamInvites/${inviteId}`;
  try {
    const ref = doc(db, 'teamInvites', inviteId);
    const snap = await getDoc(ref);
    if (!snap.exists() || snap.data().status !== 'pending') {
      return false;
    }
    await updateDoc(ref, {
      status: action,
      updatedAt: serverTimestamp(),
    });
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
    return false;
  }
}

export async function recordRecentPlayer(
  uid: string,
  entry: {
    peerUid: string;
    displayName: string;
    photoURL?: string;
    hullColor: string;
    loadoutId: TankLoadoutId;
    lastMode: MatchMode;
  },
): Promise<void> {
  if (!entry.peerUid || entry.peerUid === uid) return;
  const safePeerId = entry.peerUid.replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, 128);
  if (!safePeerId) return;
  const safeHex = /^#[0-9a-fA-F]{6}$/.test(entry.hullColor) ? entry.hullColor : '#b5986f';
  const safeLoadout = VALID_LOADOUTS.includes(entry.loadoutId) ? entry.loadoutId : 'sandstorm';
  const path = `users/${uid}/recentPlayers/${safePeerId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'recentPlayers', safePeerId), {
      ownerId: uid,
      peerUid: safePeerId,
      displayName: cleanName(entry.displayName, 'Commander'),
      photoURL: cleanPhoto(entry.photoURL),
      hullColor: safeHex,
      loadoutId: safeLoadout,
      lastMode: entry.lastMode,
      playedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export interface SocialSubscriptionHandlers {
  onFriends: (friends: FriendProfile[]) => void;
  onRecent: (recent: RecentPlayerEntry[]) => void;
  onInvites: (invites: InvitePopupItem[]) => void;
  onOutgoingFriendUids: (uids: Set<string>) => void;
}

export function subscribeSocialState(
  user: User,
  handlers: SocialSubscriptionHandlers,
): Unsubscribe {
  const uid = user.uid;
  let friendBase: Array<{ uid: string; displayName: string; photoURL: string }> = [];
  let profileCache = new Map<string, FriendProfile>();
  let incomingFriendInvites: InvitePopupItem[] = [];
  let incomingTeamInvites: InvitePopupItem[] = [];
  let profileUnsubs = new Map<string, Unsubscribe>();
  let active = true;

  const emitFriends = () => {
    if (!active) return;
    const list: FriendProfile[] = friendBase.map((f) => {
      const live = profileCache.get(f.uid);
      if (live) return live;
      return {
        uid: f.uid,
        displayName: f.displayName,
        photoURL: f.photoURL,
        online: false,
        loadoutId: 'sandstorm',
        hullColor: '#b5986f',
        currentRoomCode: '',
      };
    });
    list.sort((a, b) => Number(b.online) - Number(a.online) || a.displayName.localeCompare(b.displayName));
    handlers.onFriends(list);
  };

  const emitInvites = () => {
    if (!active) return;
    const now = Date.now();
    const merged = [...incomingTeamInvites, ...incomingFriendInvites]
      .filter((item) => item.expiresAtMs > now)
      .sort((a, b) => b.createdAtMs - a.createdAtMs);
    handlers.onInvites(merged);
  };

  const syncProfileListeners = () => {
    const wanted = new Set(friendBase.map((f) => f.uid));
    for (const [fuid, unsub] of profileUnsubs.entries()) {
      if (!wanted.has(fuid)) {
        unsub();
        profileUnsubs.delete(fuid);
        profileCache.delete(fuid);
      }
    }
    for (const f of friendBase) {
      if (profileUnsubs.has(f.uid)) continue;
      const unsub = onSnapshot(
        doc(db, 'playerProfiles', f.uid),
        (snap) => {
          if (snap.exists()) {
            const d = snap.data();
            profileCache.set(f.uid, {
              uid: f.uid,
              displayName: cleanName(d.displayName, f.displayName),
              photoURL: cleanPhoto(d.photoURL) || f.photoURL,
              online: Boolean(d.online),
              loadoutId: VALID_LOADOUTS.includes(d.loadoutId) ? (d.loadoutId as TankLoadoutId) : 'sandstorm',
              hullColor: typeof d.hullColor === 'string' ? d.hullColor : '#b5986f',
              currentRoomCode: cleanRoomCode(d.currentRoomCode),
            });
            emitFriends();
          }
        },
        (error) => {
          handleFirestoreError(error, OperationType.GET, `playerProfiles/${f.uid}`);
        },
      );
      profileUnsubs.set(f.uid, unsub);
    }
    emitFriends();
  };

  const unsubs: Unsubscribe[] = [];

  let friendsLoaded = false;
  let flushMirrors = () => {};

  // 1. Friends subcollection
  unsubs.push(
    onSnapshot(
      query(collection(db, 'users', uid, 'friends'), where('ownerId', '==', uid), limit(30)),
      (snap) => {
        friendBase = snap.docs.map((docSnap) => {
          const d = docSnap.data();
          return {
            uid: String(d.friendUid),
            displayName: cleanName(d.displayName, 'Commander'),
            photoURL: cleanPhoto(d.photoURL),
          };
        });
        friendsLoaded = true;
        syncProfileListeners();
        flushMirrors();
      },
      (error) => {
        friendsLoaded = true;
        handleFirestoreError(error, OperationType.LIST, `users/${uid}/friends`);
      },
    ),
  );

  // 2. Recent players subcollection
  unsubs.push(
    onSnapshot(
      query(collection(db, 'users', uid, 'recentPlayers'), where('ownerId', '==', uid), limit(25)),
      (snap) => {
        const list: RecentPlayerEntry[] = snap.docs.map((docSnap) => {
          const d = docSnap.data();
          const peerUid = String(d.peerUid);
          return {
            peerUid,
            displayName: cleanName(d.displayName, 'Commander'),
            photoURL: cleanPhoto(d.photoURL),
            hullColor: typeof d.hullColor === 'string' ? d.hullColor : '#b5986f',
            loadoutId: VALID_LOADOUTS.includes(d.loadoutId) ? (d.loadoutId as TankLoadoutId) : 'sandstorm',
            lastMode: d.lastMode === 'team' ? 'team' : 'ffa',
            playedAtMs: toMillis(d.playedAt),
            isFirebaseUser: !peerUid.startsWith('ws_'),
          };
        });
        list.sort((a, b) => b.playedAtMs - a.playedAtMs);
        handlers.onRecent(list);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, `users/${uid}/recentPlayers`);
      },
    ),
  );

  // 3. Incoming pending friend requests
  unsubs.push(
    onSnapshot(
      query(
        collection(db, 'friendRequests'),
        where('toUid', '==', uid),
        limit(30),
      ),
      (snap) => {
        incomingFriendInvites = [];
        snap.forEach((docSnap) => {
          const d = docSnap.data();
          if (d.status !== 'pending') return;
          incomingFriendInvites.push({
            id: docSnap.id,
            kind: 'friend',
            fromUid: String(d.fromUid),
            fromName: cleanName(d.fromName, 'Commander'),
            fromPhoto: cleanPhoto(d.fromPhoto),
            createdAtMs: toMillis(d.createdAt),
            expiresAtMs: toMillis(d.expiresAt),
          });
        });
        emitInvites();
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'friendRequests(in)');
      },
    ),
  );

  // 4. Outgoing friend requests (track pending & auto-mirror newly accepted into own friends subcollection)
  const syncedAccepted = new Set<string>();
  let pendingMirrorDocs: Array<{ toUid: string; toName: string }> = [];

  flushMirrors = () => {
    if (!active || !friendsLoaded) return;
    const existingFriendUids = new Set(friendBase.map((f) => f.uid));
    const remaining: Array<{ toUid: string; toName: string }> = [];
    for (const item of pendingMirrorDocs) {
      if (existingFriendUids.has(item.toUid) || syncedAccepted.has(item.toUid)) {
        syncedAccepted.add(item.toUid);
        continue;
      }
      syncedAccepted.add(item.toUid);
      void (async () => {
        let photoURL = '';
        let displayName = cleanName(item.toName, 'Commander');
        try {
          const prof = await getDoc(doc(db, 'playerProfiles', item.toUid));
          if (prof.exists()) {
            const pd = prof.data();
            photoURL = cleanPhoto(pd.photoURL);
            displayName = cleanName(pd.displayName, displayName);
          }
        } catch {
          // fallback to request name
        }
        if (!active) return;
        await setDoc(doc(db, 'users', uid, 'friends', item.toUid), {
          ownerId: uid,
          friendUid: item.toUid,
          displayName,
          photoURL,
          addedAt: serverTimestamp(),
        });
      })().catch((err) => {
        syncedAccepted.delete(item.toUid);
        handleFirestoreError(err, OperationType.WRITE, `users/${uid}/friends/${item.toUid}`);
      });
    }
    pendingMirrorDocs = remaining;
  };

  unsubs.push(
    onSnapshot(
      query(collection(db, 'friendRequests'), where('fromUid', '==', uid), limit(30)),
      (snap) => {
        const outgoingPending = new Set<string>();
        const accepted: Array<{ toUid: string; toName: string }> = [];
        snap.forEach((docSnap) => {
          const d = docSnap.data();
          const toUid = String(d.toUid || '');
          if (d.status === 'pending' && toUid) {
            outgoingPending.add(toUid);
          } else if (d.status === 'accepted' && toUid && !syncedAccepted.has(toUid)) {
            accepted.push({ toUid, toName: String(d.toName || '') });
          }
        });
        pendingMirrorDocs = accepted;
        flushMirrors();
        handlers.onOutgoingFriendUids(outgoingPending);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'friendRequests(out)');
      },
    ),
  );

  // 5. Incoming pending team invites
  unsubs.push(
    onSnapshot(
      query(
        collection(db, 'teamInvites'),
        where('toUid', '==', uid),
        limit(30),
      ),
      (snap) => {
        incomingTeamInvites = [];
        snap.forEach((docSnap) => {
          const d = docSnap.data();
          if (d.status !== 'pending') return;
          const mapId: MapId =
            d.mapId === 'alpine' || d.mapId === 'valley' ? d.mapId : 'desert';
          const teamSize: TeamSize = Number(d.teamSize) === 4 ? 4 : 2;
          incomingTeamInvites.push({
            id: docSnap.id,
            kind: 'team',
            fromUid: String(d.fromUid),
            fromName: cleanName(d.fromName, 'Commander'),
            fromPhoto: cleanPhoto(d.fromPhoto),
            roomCode: cleanRoomCode(d.roomCode),
            teamSize,
            mapId,
            createdAtMs: toMillis(d.createdAt),
            expiresAtMs: toMillis(d.expiresAt),
          });
        });
        emitInvites();
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'teamInvites(in)');
      },
    ),
  );

  return () => {
    active = false;
    unsubs.forEach((u) => u());
    profileUnsubs.forEach((u) => u());
    profileUnsubs.clear();
  };
}
