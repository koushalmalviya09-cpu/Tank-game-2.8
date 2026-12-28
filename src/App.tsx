import React, { useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  Bell,
  Crosshair,
  LayoutGrid,
  LogIn,
  LogOut,
  Mic,
  MicOff,
  Play,
  RotateCcw,
  RotateCw,
  Settings,
  Shield,
  Signal,
  SlidersHorizontal,
  Smartphone,
  Trophy,
  Users,
  Volume2,
  VolumeX,
  Wrench,
  X,
} from 'lucide-react';
import { AuthModal } from './components/AuthModal';
import { CustomizeModal, type CustomizeTab } from './components/CustomizeModal';
import { FriendsPanel } from './components/FriendsPanel';
import { InvitePopup } from './components/InvitePopup';
import { IronjawLogo } from './components/IronjawLogo';
import { MultiplayerModal } from './components/MultiplayerModal';
import { NotificationsPopover } from './components/NotificationsPopover';
import { ProfileModal } from './components/ProfileModal';
import { PWAInstallButton } from './components/PWAInstallButton';
import { SettingsModal } from './components/SettingsModal';
import { SquadLobbyOverlay } from './components/SquadLobbyOverlay';
import { TacticalMinimap } from './components/TacticalMinimap';
import { TankTouchControls } from './components/TankTouchControls';
import { VoiceTestModal } from './components/VoiceTestModal';
import { auth } from './firebase/client';
import {
  AuthSignInError,
  completeGoogleRedirectIfPending,
  deleteAccountDataAndUser,
  linkGuestWithGoogle,
  loadUserSettings,
  recordRecentPlayer,
  respondFriendRequest,
  respondTeamInvite,
  saveUserSettingsAndProfile,
  searchPlayersByName,
  sendFriendRequest,
  sendPasswordReset,
  sendTeamInvite,
  signInAsGuest,
  signInWithEmail,
  signInWithGoogle,
  signOutUser,
  signUpWithEmail,
  subscribeSocialState,
  touchLastActive,
  updateDisplayName,
  updatePresence,
} from './firebase/social';
import { IronjawEngine } from './ironjaw/engine';
import { getDefaultServerUrl, getSavedServerUrl, IronjawMultiplayerClient } from './ironjaw/multiplayer';
import {
  DEFAULT_UPGRADES,
  getPaintById,
  MAP_OPTIONS,
  normalizeQuality,
  sanitizeUpgrades,
  TANK_LOADOUTS,
  TANK_PAINTS,
  type CameraMode,
  type FriendProfile,
  type GamePhase,
  type GraphicsQuality,
  type HudSnapshot,
  type InvitePopupItem,
  type LightingPreset,
  type MapId,
  type MatchMode,
  type RecentPlayerEntry,
  type RoomPlayer,
  type RoomState,
  type ScoreboardEntry,
  type TankLoadoutId,
  type TankPaintId,
  type TankUpgrades,
  type TeamId,
  type TeamSize,
  type VoiceChannel,
  type VoicePeerState,
} from './ironjaw/types';
import { IronjawVoiceManager, type VoiceStatusSnapshot } from './ironjaw/voice';

const INITIAL_VOICE_STATUS: VoiceStatusSnapshot = {
  active: false,
  joining: false,
  muted: false,
  speaking: false,
  channel: 'all',
  error: null,
  connectedPeerCount: 0,
  relayActive: false,
  playbackBlocked: false,
  micPermission: 'unknown',
  peerState: 'idle',
  localLevel: 0,
  remoteLevel: 0,
  turnConfigured: false,
};

const INITIAL_HUD: HudSnapshot = {
  timeRemaining: 180,
  targetKills: 15,
  hp: 120,
  maxHp: 120,
  reloadProgress: 1,
  boostEnergy: 1,
  boostActive: false,
  repairCharge: 1,
  overchargeTimer: 0,
  speedKmh: 0,
  kills: 0,
  deaths: 0,
  score: 0,
  alive: true,
  respawnIn: 0,
  reticleLocked: false,
  aimScreenX: 0.5,
  aimScreenY: 0.5,
  cameraMode: 'chase',
  hitMarkerSeq: 0,
  hitMarkerKill: false,
  damageFlashSeq: 0,
  banner: null,
  killFeed: [],
  scoreboard: [],
  minimap: [],
  mapId: 'desert',
  matchMode: 'ffa',
  selfTeam: null,
  teamKills: { blue: 0, red: 0 },
  pingMs: null,
};

const CAMERA_ORDER: CameraMode[] = ['chase', 'tactical', 'overhead'];
const LIGHTING_ORDER: LightingPreset[] = ['golden', 'midday', 'duststorm'];

function formatClock(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, '0')}`;
}

function getInitialRoomCode(): string {
  try {
    const params = new URLSearchParams(window.location.search);
    return (params.get('room') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
  } catch {
    return '';
  }
}

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const reticleRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<IronjawEngine | null>(null);
  const mpRef = useRef<IronjawMultiplayerClient | null>(null);
  const voiceRef = useRef<IronjawVoiceManager | null>(null);
  const roomRef = useRef<RoomState | null>(null);
  const selfIdRef = useRef<string | null>(null);
  const lastRoomCodeRef = useRef<string | null>(null);
  const lastSettingsVersionRef = useRef<number>(-1);
  const optimisticMapRef = useRef<{ roomCode: string | null; mapId: MapId; until: number } | null>(null);
  const mapIdRef = useRef<MapId>('desert');

  const [phase, setPhase] = useState<GamePhase>('TITLE');
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [results, setResults] = useState<ScoreboardEntry[]>([]);
  const [roundMeta, setRoundMeta] = useState<{
    mode: MatchMode;
    teamKills: { blue: number; red: number };
    winningTeam: TeamId | null;
  }>({ mode: 'ffa', teamKills: { blue: 0, red: 0 }, winningTeam: null });
  const [lighting, setLighting] = useState<LightingPreset>(() => {
    try {
      const saved = localStorage.getItem('ironjaw_lighting') as LightingPreset | null;
      if (saved && LIGHTING_ORDER.includes(saved)) return saved;
    } catch {
      // ignore
    }
    return 'golden';
  });
  const [cameraMode, setCameraMode] = useState<CameraMode>(() => {
    try {
      const saved = localStorage.getItem('ironjaw_cam') as CameraMode | null;
      if (saved && CAMERA_ORDER.includes(saved)) return saved;
    } catch {
      // ignore
    }
    return 'chase';
  });
  const [muted, setMuted] = useState<boolean>(() => {
    try {
      return localStorage.getItem('ironjaw_muted') === '1';
    } catch {
      return false;
    }
  });
  const [sfxVolume, setSfxVolume] = useState<number>(() => {
    try {
      const raw = localStorage.getItem('ironjaw_sfx_volume');
      if (raw !== null) {
        const parsed = Number(raw);
        if (Number.isFinite(parsed)) return Math.max(0, Math.min(1, parsed));
      }
    } catch {
      // ignore
    }
    return 0.85;
  });
  const [touchMode] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return (
      window.matchMedia('(pointer: coarse)').matches ||
      (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0 && window.innerWidth <= 1100)
    );
  });
  const [isPortrait, setIsPortrait] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.innerHeight > window.innerWidth && window.innerWidth < 900;
  });
  const [portraitDismissed, setPortraitDismissed] = useState(false);

  // Profile & Multiplayer state
  const [playerName, setPlayerName] = useState<string>(() => {
    try {
      return localStorage.getItem('ironjaw_name') || 'Ranger';
    } catch {
      return 'Ranger';
    }
  });
  const [loadoutId, setLoadoutId] = useState<TankLoadoutId>(() => {
    try {
      const saved = localStorage.getItem('ironjaw_loadout') as TankLoadoutId | null;
      if (saved && TANK_LOADOUTS.some((l) => l.id === saved)) return saved;
    } catch {
      // ignore storage errors
    }
    return 'sandstorm';
  });
  const [paintId, setPaintId] = useState<TankPaintId>(() => {
    try {
      const saved = localStorage.getItem('ironjaw_paint') as TankPaintId | null;
      if (saved && TANK_PAINTS.some((p) => p.id === saved)) return saved;
    } catch {
      // ignore
    }
    return 'sand';
  });
  const [mapId, setMapId] = useState<MapId>(() => {
    try {
      const saved = localStorage.getItem('ironjaw_map');
      if (saved === 'desert' || saved === 'alpine' || saved === 'valley') return saved;
    } catch {
      // ignore
    }
    return 'desert';
  });
  const [quality, setQuality] = useState<GraphicsQuality>(() => {
    try {
      return normalizeQuality(localStorage.getItem('ironjaw_quality'));
    } catch {
      return 'high';
    }
  });
  const [showFps, setShowFps] = useState<boolean>(() => {
    try {
      return localStorage.getItem('ironjaw_show_fps') === '1';
    } catch {
      return false;
    }
  });
  const [upgrades, setUpgrades] = useState<TankUpgrades>(() => {
    try {
      const raw = localStorage.getItem('ironjaw_upgrades');
      if (raw) return sanitizeUpgrades(JSON.parse(raw));
    } catch {
      // ignore
    }
    return { ...DEFAULT_UPGRADES };
  });
  const [invitePopupsEnabled, setInvitePopupsEnabled] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('ironjaw_invite_popups');
      if (saved === '0') return false;
    } catch {
      // ignore
    }
    return true;
  });
  const [teamSizePref, setTeamSizePref] = useState<TeamSize>(() => {
    try {
      return localStorage.getItem('ironjaw_team_size') === '2' ? 2 : 4;
    } catch {
      return 4;
    }
  });
  const [boardOpen, setBoardOpen] = useState(false);
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const [customizeTab, setCustomizeTab] = useState<CustomizeTab>('upgrade');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [voiceTestOpen, setVoiceTestOpen] = useState(false);
  const [friendsCollapsed, setFriendsCollapsed] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [serverUrl, setServerUrl] = useState<string>(() => getSavedServerUrl() || getDefaultServerUrl());
  const [mpOpen, setMpOpen] = useState<boolean>(() => Boolean(getInitialRoomCode()));
  const [connected, setConnected] = useState(false);
  const [pingMs, setPingMs] = useState<number | null>(null);
  const [room, setRoom] = useState<RoomState | null>(null);
  const [selfId, setSelfId] = useState<string | null>(null);
  const [mpError, setMpError] = useState<string | null>(null);
  const [roomNotice, setRoomNotice] = useState<string | null>(null);
  const [matchModePref, setMatchModePref] = useState<MatchMode>('team');
  const [voiceStatus, setVoiceStatus] = useState<VoiceStatusSnapshot>(INITIAL_VOICE_STATUS);
  const [voicePeers, setVoicePeers] = useState<VoicePeerState[]>([]);
  const [countdownNum, setCountdownNum] = useState<number | null>(null);

  // Firebase Auth & Social state
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [friends, setFriends] = useState<FriendProfile[]>([]);
  const [fbRecentPlayers, setFbRecentPlayers] = useState<RecentPlayerEntry[]>([]);
  const [localRecentPlayers, setLocalRecentPlayers] = useState<RecentPlayerEntry[]>(() => {
    try {
      const raw = localStorage.getItem('ironjaw_recent');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed.slice(0, 20);
      }
    } catch {
      // ignore
    }
    return [];
  });
  const [invites, setInvites] = useState<InvitePopupItem[]>([]);
  const [dismissedInviteIds, setDismissedInviteIds] = useState<Set<string>>(() => new Set());
  const [outgoingFriendUids, setOutgoingFriendUids] = useState<Set<string>>(() => new Set());
  const [invitedUids, setInvitedUids] = useState<Set<string>>(() => new Set());
  const [pendingTeamInviteUid, setPendingTeamInviteUid] = useState<string | null>(null);
  const [lobbyToast, setLobbyToast] = useState<string | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authRedirectError, setAuthRedirectError] = useState<{ code: string; message: string } | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const countdownTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const noticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cloudSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingInviteTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const profileReadyUidRef = useRef<string | null>(null);
  const socialUnsubRef = useRef<(() => void) | null>(null);
  const upgradesRef = useRef<TankUpgrades>(upgrades);
  const authUserRef = useRef<User | null>(null);
  const profileRef = useRef({ playerName, loadoutId, paintId, invitePopupsEnabled });
  const prevRoomPlayerIdsRef = useRef<Set<string>>(new Set());
  const initialJoinCode = useMemo(() => getInitialRoomCode(), []);

  const showLobbyToast = (msg: string) => {
    setLobbyToast(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setLobbyToast(null), 2800);
  };

  useEffect(() => {
    upgradesRef.current = upgrades;
  }, [upgrades]);

  useEffect(() => {
    authUserRef.current = authUser;
  }, [authUser]);

  useEffect(() => {
    profileRef.current = { playerName, loadoutId, paintId, invitePopupsEnabled };
  }, [playerName, loadoutId, paintId, invitePopupsEnabled]);

  // Firebase Auth listener + social subscriptions
  useEffect(() => {
    let authGen = 0;
    let disposed = false;
    void completeGoogleRedirectIfPending().then(({ user: redirectUser, error: redirectErr }) => {
      if (disposed) return;
      if (redirectErr) {
        setAuthRedirectError({ code: redirectErr.code || 'auth/unknown', message: redirectErr.message });
        setAuthModalOpen(true);
      } else if (redirectUser) {
        setAuthRedirectError(null);
        showLobbyToast('Signed in');
      }
    });

    const unsubAuth = onAuthStateChanged(auth, (user) => {
      const gen = ++authGen;
      if (socialUnsubRef.current) {
        socialUnsubRef.current();
        socialUnsubRef.current = null;
      }
      profileReadyUidRef.current = null;
      setAuthUser(user);
      setAuthReady(true);
      authUserRef.current = user;
      if (!user) {
        setFriends([]);
        setFbRecentPlayers([]);
        setInvites([]);
        setOutgoingFriendUids(new Set());
        return;
      }
      void (async () => {
        const stored = await loadUserSettings(user.uid, user.isAnonymous);
        if (disposed || gen !== authGen) return;
        let saved = false;
        if (stored) {
          setPlayerName(stored.callsign);
          setLoadoutId(stored.loadoutId);
          setPaintId(stored.paintId);
          setUpgrades(stored.upgrades);
          setInvitePopupsEnabled(stored.invitePopupsEnabled);
          upgradesRef.current = stored.upgrades;
          profileRef.current = {
            playerName: stored.callsign,
            loadoutId: stored.loadoutId,
            paintId: stored.paintId,
            invitePopupsEnabled: stored.invitePopupsEnabled,
          };
          engineRef.current?.setProfile(stored.callsign, stored.loadoutId, stored.paintId, stored.upgrades);
          saved = await saveUserSettingsAndProfile(user, {
            callsign: stored.callsign,
            invitePopupsEnabled: stored.invitePopupsEnabled,
            loadoutId: stored.loadoutId,
            paintId: stored.paintId,
            upgrades: stored.upgrades,
            currentRoomCode: roomRef.current?.code || '',
            online: true,
          });
        } else {
          const cur = profileRef.current;
          saved = await saveUserSettingsAndProfile(user, {
            callsign: cur.playerName || user.displayName || 'Ranger',
            invitePopupsEnabled: cur.invitePopupsEnabled,
            loadoutId: cur.loadoutId,
            paintId: cur.paintId,
            upgrades: upgradesRef.current,
            currentRoomCode: roomRef.current?.code || '',
            online: true,
          });
        }
        if (disposed || gen !== authGen) return;
        if (!saved) {
          if (user.isAnonymous) {
            showLobbyToast('Guest saved locally (publish Firestore rules for cloud sync)');
          }
          return;
        }
        profileReadyUidRef.current = user.uid;
        void updatePresence(user.uid, true, roomRef.current?.code || '', user.isAnonymous);
        if (!user.isAnonymous) {
          socialUnsubRef.current = subscribeSocialState(user, {
            onFriends: setFriends,
            onRecent: setFbRecentPlayers,
            onInvites: setInvites,
            onOutgoingFriendUids: setOutgoingFriendUids,
          });
        } else {
          setFriends([]);
          setFbRecentPlayers([]);
          setInvites([]);
          setOutgoingFriendUids(new Set());
        }
      })();
    });

    return () => {
      disposed = true;
      authGen += 1;
      unsubAuth();
      if (socialUnsubRef.current) {
        socialUnsubRef.current();
        socialUnsubRef.current = null;
      }
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      if (cloudSaveTimerRef.current) clearTimeout(cloudSaveTimerRef.current);
      if (pendingInviteTimerRef.current) clearTimeout(pendingInviteTimerRef.current);
    };
  }, []);

  // Periodic lastActive heartbeat (10 min while visible) + resume touch (2 min debounce)
  useEffect(() => {
    if (!authUser) return;
    let lastTouchAt = Date.now();
    const maybeTouch = () => {
      if (profileReadyUidRef.current !== authUser.uid) return;
      if (document.visibilityState !== 'visible') return;
      const now = Date.now();
      if (now - lastTouchAt < 2 * 60 * 1000) return;
      lastTouchAt = now;
      void touchLastActive(authUser.uid, true, authUser.isAnonymous);
    };
    const intervalId = window.setInterval(maybeTouch, 10 * 60 * 1000);
    const onVis = () => {
      if (document.visibilityState === 'visible') {
        maybeTouch();
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [authUser]);

  // Tick clock only while invites exist so expired invites disappear promptly
  useEffect(() => {
    if (invites.length === 0) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [invites.length]);

  // Update presence when room code changes (only after initial profile save completes)
  useEffect(() => {
    if (!authUser || profileReadyUidRef.current !== authUser.uid) return;
    void updatePresence(authUser.uid, true, room?.code || '', authUser.isAnonymous);
  }, [authUser, room?.code]);

  // Flush queued friend team-invite once the newly created room arrives
  useEffect(() => {
    if (!pendingTeamInviteUid || !room?.code || !authUser || authUser.isAnonymous) return;
    if (pendingInviteTimerRef.current) {
      clearTimeout(pendingInviteTimerRef.current);
      pendingInviteTimerRef.current = null;
    }
    const toUid = pendingTeamInviteUid;
    setPendingTeamInviteUid(null);
    const sz: TeamSize = room.teamSize === 2 ? 2 : 4;
    void sendTeamInvite(authUser, playerName, toUid, room.code, sz, room.mapId).then((ok) => {
      if (ok) {
        setInvitedUids((prev) => new Set(prev).add(toUid));
        showLobbyToast(`Team invite sent (${room.code})`);
      }
    });
  }, [pendingTeamInviteUid, room?.code, room?.teamSize, room?.mapId, authUser, playerName]);

  useEffect(() => {
    mapIdRef.current = mapId;
  }, [mapId]);

  useEffect(() => {
    roomRef.current = room;
    const playerTeams = new Map<string, TeamId | null>();
    if (room) {
      for (const p of room.players) {
        playerTeams.set(p.id, room.mode === 'team' ? (p.team ?? 'blue') : null);
      }
    }
    const selfTeam = room && selfId && room.mode === 'team' ? (playerTeams.get(selfId) ?? 'blue') : null;
    voiceRef.current?.setSelfContext(selfId, selfTeam, playerTeams, room?.mode || 'ffa');
  }, [room, selfId]);

  useEffect(() => {
    selfIdRef.current = selfId;
  }, [selfId]);

  // Keep 3D desert garage showcase synced in real time with local tank or active squad
  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;
    const inSquadLobby = Boolean(room && room.phase === 'lobby');
    engine.setLobbyViewportMode(inSquadLobby ? 'squad' : 'title');
    if (inSquadLobby && room) {
      engine.setLobbySquad(
        room.players.map((p) => ({
          id: p.id,
          name: p.name,
          loadoutId: p.loadoutId,
          hullColor: p.hullColor,
          team: p.team ?? null,
          ready: Boolean(p.ready),
          isSelf: p.id === selfId,
        })),
        room.mode,
      );
    } else {
      const paint = getPaintById(paintId);
      engine.setLobbySquad(
        [
          {
            id: 'self',
            name: playerName,
            loadoutId,
            hullColor: paint.hullColor,
            ready: false,
            isSelf: true,
          },
        ],
        'ffa',
      );
    }
  }, [room, selfId, playerName, loadoutId, paintId, phase]);

  // Lower sound effects while someone is talking in voice chat
  useEffect(() => {
    const someoneTalking =
      voicePeers.some((p) => p.speaking && !p.muted && p.id !== selfId) ||
      (voiceStatus.active && voiceStatus.speaking && !voiceStatus.muted);
    engineRef.current?.audio.setVoiceDucking(someoneTalking);
  }, [voicePeers, voiceStatus.active, voiceStatus.speaking, voiceStatus.muted, selfId]);

  useEffect(() => {
    const checkOrientation = () => {
      const portrait = window.innerHeight > window.innerWidth && window.innerWidth < 900;
      setIsPortrait(portrait);
      if (!portrait) setPortraitDismissed(false);
    };
    const onPtrMove = (e: PointerEvent) => {
      const curCam = phase === 'PLAYING' ? hud.cameraMode : cameraMode;
      if (touchMode || curCam === 'chase' || phase !== 'PLAYING') return;
      const el = reticleRef.current;
      if (!el) return;
      el.style.left = `${e.clientX}px`;
      el.style.top = `${e.clientY}px`;
    };
    const onKeyTab = (e: KeyboardEvent) => {
      if (e.code === 'Tab' && phase === 'PLAYING') {
        e.preventDefault();
        setBoardOpen((v) => !v);
      } else if (e.code === 'Escape') {
        setBoardOpen(false);
        setCustomizeOpen(false);
        setSettingsOpen(false);
        setProfileOpen(false);
        setNotifOpen(false);
        if (!roomRef.current) setMpOpen(false);
      }
    };
    window.addEventListener('resize', checkOrientation);
    window.addEventListener('orientationchange', checkOrientation);
    window.addEventListener('pointermove', onPtrMove);
    window.addEventListener('keydown', onKeyTab);
    return () => {
      window.removeEventListener('resize', checkOrientation);
      window.removeEventListener('orientationchange', checkOrientation);
      window.removeEventListener('pointermove', onPtrMove);
      window.removeEventListener('keydown', onKeyTab);
    };
  }, [touchMode, cameraMode, hud.cameraMode, phase]);

  // Keep React state & localStorage synced when player presses C in-game
  useEffect(() => {
    if (phase !== 'PLAYING' || hud.cameraMode === cameraMode) return;
    setCameraMode(hud.cameraMode);
    try {
      localStorage.setItem('ironjaw_cam', hud.cameraMode);
    } catch {
      // ignore
    }
  }, [phase, hud.cameraMode, cameraMode]);

  // Mount WebSocket multiplayer client + Three.js engine once
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const clearCountdownTimer = () => {
      if (countdownTimerRef.current) {
        clearInterval(countdownTimerRef.current);
        countdownTimerRef.current = null;
      }
      setCountdownNum(null);
    };

    const mp = new IronjawMultiplayerClient({
      onConnected: (id) => {
        setSelfId(id);
        selfIdRef.current = id;
      },
      onConnectionChange: (isUp) => {
        setConnected(isUp);
        if (!isUp) {
          setPingMs(null);
          engineRef.current?.setPingMs(null);
        }
      },
      onPing: (rtt) => {
        setPingMs(rtt);
        engineRef.current?.setPingMs(rtt);
      },
      onSnap: (snap) => {
        engineRef.current?.applyNetcodeSnapshot(snap);
      },
      onRoomState: (nextRoom) => {
        // Track monotonic settingsVersion per room so stale packets never revert map/mode
        if (nextRoom.code !== lastRoomCodeRef.current) {
          lastRoomCodeRef.current = nextRoom.code;
          lastSettingsVersionRef.current = -1;
          optimisticMapRef.current = null;
          prevRoomPlayerIdsRef.current = new Set(nextRoom.players.map((p) => p.id));
        } else {
          if (nextRoom.phase === 'lobby') {
            const friendJoined = nextRoom.players.some(
              (p) => p.id !== selfIdRef.current && !prevRoomPlayerIdsRef.current.has(p.id),
            );
            if (friendJoined) {
              engineRef.current?.audio.playPop();
            }
          }
          prevRoomPlayerIdsRef.current = new Set(nextRoom.players.map((p) => p.id));
        }
        const incomingVer = typeof nextRoom.settingsVersion === 'number' ? nextRoom.settingsVersion : 0;
        const isStale = incomingVer < lastSettingsVersionRef.current;
        if (!isStale) {
          lastSettingsVersionRef.current = incomingVer;
        }

        const opt = optimisticMapRef.current;
        const optMatchesRoom = Boolean(opt && (opt.roomCode === null || opt.roomCode === nextRoom.code));
        const hasFreshOptimisticMap = Boolean(opt && optMatchesRoom && opt.until > Date.now() && nextRoom.hostId === selfIdRef.current);
        let effectiveRoom = nextRoom;
        if (isStale && roomRef.current && roomRef.current.code === nextRoom.code) {
          effectiveRoom = {
            ...nextRoom,
            mapId: roomRef.current.mapId,
            mode: roomRef.current.mode,
            teamSize: roomRef.current.teamSize,
            fillBots: roomRef.current.fillBots,
            targetKills: roomRef.current.targetKills,
            settingsVersion: roomRef.current.settingsVersion,
          };
        } else if (hasFreshOptimisticMap && opt && nextRoom.mapId !== opt.mapId) {
          // Wait briefly for host's own map update echo before letting server revert it
          effectiveRoom = { ...nextRoom, mapId: opt.mapId };
        } else if (opt && nextRoom.mapId === opt.mapId) {
          optimisticMapRef.current = null;
        }

        setRoom(effectiveRoom);
        roomRef.current = effectiveRoom;
        setMpError(null);
        if (
          (effectiveRoom.mapId === 'desert' || effectiveRoom.mapId === 'alpine' || effectiveRoom.mapId === 'valley') &&
          !isStale
        ) {
          setMapId(effectiveRoom.mapId);
          mapIdRef.current = effectiveRoom.mapId;
          engineRef.current?.setMap(effectiveRoom.mapId);
        }
        if (effectiveRoom.phase === 'lobby') {
          clearCountdownTimer();
          setMpOpen(false);
          setBoardOpen(false);
          engineRef.current?.setPhase('LOBBY');
        }
      },
      onRoomError: (msg) => {
        setMpError(msg);
        setPendingTeamInviteUid(null);
        optimisticMapRef.current = null;
        if (pendingInviteTimerRef.current) {
          clearTimeout(pendingInviteTimerRef.current);
          pendingInviteTimerRef.current = null;
        }
      },
      onRoomNotice: (msg) => {
        if (!msg) return;
        setRoomNotice(msg);
        if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
        noticeTimerRef.current = setTimeout(() => setRoomNotice(null), 4000);
      },
      onKicked: (msg) => {
        voiceRef.current?.leave(true);
        setVoicePeers([]);
        setRoom(null);
        roomRef.current = null;
        lastRoomCodeRef.current = null;
        lastSettingsVersionRef.current = -1;
        optimisticMapRef.current = null;
        prevRoomPlayerIdsRef.current = new Set();
        setPendingTeamInviteUid(null);
        setInvitedUids(new Set());
        setMpOpen(false);
        setMpError(null);
        setRoomNotice(null);
        setCountdownNum(null);
        engineRef.current?.setPhase('TITLE');
        showLobbyToast(msg || 'You were kicked from the squad.');
      },
      onCountdown: ({ endsAt, mapId: nextMapId }) => {
        setMpOpen(false);
        setBoardOpen(false);
        setCustomizeOpen(false);
        setSettingsOpen(false);
        setNotifOpen(false);
        const resolvedMap: MapId =
          nextMapId === 'desert' || nextMapId === 'alpine' || nextMapId === 'valley'
            ? nextMapId
            : roomRef.current?.mapId || mapIdRef.current;
        setMapId(resolvedMap);
        mapIdRef.current = resolvedMap;
        engineRef.current?.setMap(resolvedMap);
        engineRef.current?.setPhase('COUNTDOWN');
        const tick = () => {
          const left = Math.ceil((endsAt - Date.now()) / 1000);
          if (left <= 0) {
            clearCountdownTimer();
          } else {
            setCountdownNum(left);
            engineRef.current?.audio.playTick(left <= 1);
          }
        };
        clearCountdownTimer();
        tick();
        countdownTimerRef.current = setInterval(tick, 180);
      },
      onRoundStart: ({ roundSeconds, targetKills, fillBots, mapId: nextMapId, mode: nextMode, teamKills, teamSize }) => {
        clearCountdownTimer();
        setMpOpen(false);
        setBoardOpen(false);
        setCustomizeOpen(false);
        setSettingsOpen(false);
        setNotifOpen(false);
        const curRoom = roomRef.current;
        const myId = selfIdRef.current || mp.getId() || 'self';
        const resolvedMap: MapId =
          nextMapId === 'alpine' || nextMapId === 'desert' || nextMapId === 'valley'
            ? nextMapId
            : curRoom?.mapId || mapIdRef.current;
        const resolvedMode: MatchMode =
          nextMode === 'team' || nextMode === 'ffa'
            ? nextMode
            : curRoom?.mode || 'ffa';
        const resolvedTeamSize: TeamSize =
          teamSize === 2 || teamSize === 4 ? teamSize : curRoom?.teamSize === 2 ? 2 : 4;
        setRoundMeta({
          mode: resolvedMode,
          teamKills: teamKills ? { ...teamKills } : { blue: 0, red: 0 },
          winningTeam: null,
        });
        if (curRoom && engineRef.current) {
          setMapId(resolvedMap);
          mapIdRef.current = resolvedMap;
          engineRef.current.startOnlineMatch(
            curRoom.players,
            myId,
            roundSeconds,
            targetKills,
            fillBots ?? curRoom.fillBots ?? true,
            resolvedMap,
            resolvedMode,
            teamKills,
            resolvedTeamSize,
          );
        }
      },
      onRoundEnd: (roomPlayers: RoomPlayer[], meta) => {
        clearCountdownTimer();
        const myId = selfIdRef.current;
        const endMode: MatchMode = meta?.mode === 'team' ? 'team' : roomRef.current?.mode || 'ffa';
        const endTeamKills = meta?.teamKills || { blue: 0, red: 0 };
        setRoundMeta({
          mode: endMode,
          teamKills: endTeamKills,
          winningTeam: meta?.winningTeam ?? null,
        });
        const mapped: ScoreboardEntry[] = roomPlayers
          .map((p) => {
            const loadout = TANK_LOADOUTS.find((l) => l.id === p.loadoutId) || TANK_LOADOUTS[0];
            return {
              id: p.id,
              name: p.name,
              loadoutName: loadout.name,
              hullColor: p.hullColor || loadout.hullColor,
              team: endMode === 'team' ? (p.team ?? 'blue') : null,
              isBot: false,
              isSelf: p.id === myId,
              kills: p.kills,
              deaths: p.deaths,
              damageDealt: p.damageDealt,
              score: p.score,
              alive: p.alive,
            };
          })
          .sort((a, b) => b.kills - a.kills || b.score - a.score);
        setResults(mapped);
        // Record recent opponents & teammates locally (and in Firestore if signed in)
        const others = roomPlayers.filter((p) => p.id !== myId);
        if (others.length > 0) {
          const now = Date.now();
          const localAdds: RecentPlayerEntry[] = others.map((p) => ({
            peerUid: `ws_${p.id}`,
            displayName: p.name,
            photoURL: '',
            hullColor: p.hullColor || '#b5986f',
            loadoutId: p.loadoutId,
            lastMode: endMode,
            playedAtMs: now,
            isFirebaseUser: false,
          }));
          setLocalRecentPlayers((prev) => {
            const seen = new Set(localAdds.map((a) => a.peerUid));
            const next = [...localAdds, ...prev.filter((r) => !seen.has(r.peerUid))].slice(0, 20);
            try {
              localStorage.setItem('ironjaw_recent', JSON.stringify(next));
            } catch {
              // ignore
            }
            return next;
          });
          const u = authUserRef.current;
          if (u && !u.isAnonymous) {
            others.slice(0, 7).forEach((p) => {
              void recordRecentPlayer(u.uid, {
                peerUid: `ws_${p.id}`,
                displayName: p.name,
                hullColor: p.hullColor || '#b5986f',
                loadoutId: p.loadoutId,
                lastMode: endMode,
              });
            });
          }
        }
        engineRef.current?.setPhase('ROUND_OVER');
        const isMvp = mapped.length > 0 && mapped[0].isSelf;
        const selfEntry = mapped.find((r) => r.isSelf);
        const didWin = endMode === 'team' ? Boolean(meta?.winningTeam && selfEntry?.team === meta.winningTeam) : isMvp;
        engineRef.current?.audio.playMatchEnd(didWin, isMvp);
      },
      onTankState: (p) => engineRef.current?.applyRemoteTank(p),
      onPlayerLeft: (id) => engineRef.current?.removeRemoteTank(id),
      onShellFire: (shell) => engineRef.current?.spawnRemoteShell(shell),
      onTankHit: ({ fromId, damage }) => engineRef.current?.applyRemoteHit(fromId, damage),
      onKill: (item) => engineRef.current?.pushKillEvent(item),
      onVoicePeers: (peers) => {
        setVoicePeers(peers);
        voiceRef.current?.handlePeers(peers);
      },
      onVoiceOffer: (fromId, sdp) => {
        void voiceRef.current?.handleOffer(fromId, sdp);
      },
      onVoiceAnswer: (fromId, sdp) => {
        void voiceRef.current?.handleAnswer(fromId, sdp);
      },
      onVoiceIce: (fromId, candidate) => {
        void voiceRef.current?.handleIce(fromId, candidate);
      },
      onVoiceAudio: (fromId, pcm, sampleRate) => {
        voiceRef.current?.handleRelayAudio(fromId, pcm, sampleRate);
      },
      onVoiceRelayRequest: (fromId, enable) => {
        voiceRef.current?.handleRelayRequest(fromId, enable);
      },
    });

    const voice = new IronjawVoiceManager(mp, (status) => {
      setVoiceStatus(status);
    });
    voiceRef.current = voice;

    const engine = new IronjawEngine(
      container,
      mp,
      {
        onHudUpdate: (snap) => setHud(snap),
        onPhaseChange: (nextPhase) => setPhase(nextPhase),
        onRoundEnd: (finalBoard) => {
          setRoundMeta({ mode: 'ffa', teamKills: { blue: 0, red: 0 }, winningTeam: null });
          setResults(finalBoard);
          setPhase('ROUND_OVER');
          const isMvp = finalBoard.length > 0 && finalBoard[0].isSelf;
          engineRef.current?.audio.playMatchEnd(isMvp, isMvp);
        },
      },
      mapId,
    );

    mpRef.current = mp;
    engineRef.current = engine;
    engine.setProfile(playerName, loadoutId, paintId, upgradesRef.current);
    engine.setCameraMode(cameraMode);
    engine.setQuality(quality);
    engine.setShowFps(showFps);
    engine.applyLighting(lighting);
    engine.setMap(mapId);
    engine.setLobbyViewportMode(roomRef.current?.phase === 'lobby' ? 'squad' : 'title');
    if (roomRef.current?.phase === 'lobby') {
      engine.setLobbySquad(
        roomRef.current.players.map((p) => ({
          id: p.id,
          name: p.name,
          loadoutId: p.loadoutId,
          hullColor: p.hullColor,
          team: p.team ?? null,
          ready: Boolean(p.ready),
          isSelf: p.id === selfIdRef.current,
        })),
        roomRef.current.mode,
      );
    }
    mp.connect();

    return () => {
      clearCountdownTimer();
      if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
      voice.dispose();
      engine.dispose();
      mp.dispose();
      voiceRef.current = null;
      engineRef.current = null;
      mpRef.current = null;
    };
    // Mount once
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const syncSettingsToCloud = (
    next: {
      callsign?: string;
      loadoutId?: TankLoadoutId;
      paintId?: TankPaintId;
      upgrades?: TankUpgrades;
      invitePopupsEnabled?: boolean;
    },
    debounceMs = 0,
  ) => {
    const u = authUserRef.current;
    if (!u) return;
    if (u.isAnonymous && profileReadyUidRef.current !== u.uid) return;
    const merged = {
      playerName: next.callsign ?? profileRef.current.playerName,
      loadoutId: next.loadoutId ?? profileRef.current.loadoutId,
      paintId: next.paintId ?? profileRef.current.paintId,
      invitePopupsEnabled: next.invitePopupsEnabled ?? profileRef.current.invitePopupsEnabled,
    };
    profileRef.current = merged;
    if (next.upgrades) upgradesRef.current = next.upgrades;

    const flush = () => {
      const curUser = authUserRef.current;
      if (!curUser) return;
      void saveUserSettingsAndProfile(curUser, {
        callsign: profileRef.current.playerName,
        loadoutId: profileRef.current.loadoutId,
        paintId: profileRef.current.paintId,
        upgrades: upgradesRef.current,
        invitePopupsEnabled: profileRef.current.invitePopupsEnabled,
        currentRoomCode: roomRef.current?.code || '',
        online: true,
      });
    };

    if (cloudSaveTimerRef.current) {
      clearTimeout(cloudSaveTimerRef.current);
      cloudSaveTimerRef.current = null;
    }
    if (debounceMs > 0) {
      cloudSaveTimerRef.current = setTimeout(flush, debounceMs);
    } else {
      flush();
    }
  };

  // Persist & push profile updates to engine + active room lobby + Firestore
  const handleNameChange = (name: string) => {
    setPlayerName(name);
    try {
      localStorage.setItem('ironjaw_name', name);
    } catch {
      // ignore
    }
    const paint = getPaintById(paintId);
    engineRef.current?.setProfile(name, loadoutId, paintId, upgrades);
    mpRef.current?.updateProfile(name.trim() || 'Ranger', loadoutId, paint.hullColor, upgrades);
    syncSettingsToCloud({ callsign: name }, 900);
  };

  const handleLoadoutChange = (id: TankLoadoutId) => {
    setLoadoutId(id);
    try {
      localStorage.setItem('ironjaw_loadout', id);
    } catch {
      // ignore
    }
    const paint = getPaintById(paintId);
    engineRef.current?.setProfile(playerName, id, paintId, upgrades);
    mpRef.current?.updateProfile(playerName.trim() || 'Ranger', id, paint.hullColor, upgrades);
    syncSettingsToCloud({ loadoutId: id });
  };

  const handlePaintChange = (id: TankPaintId) => {
    setPaintId(id);
    try {
      localStorage.setItem('ironjaw_paint', id);
    } catch {
      // ignore
    }
    const paint = getPaintById(id);
    engineRef.current?.setProfile(playerName, loadoutId, id, upgrades);
    mpRef.current?.updateProfile(playerName.trim() || 'Ranger', loadoutId, paint.hullColor, upgrades);
    syncSettingsToCloud({ paintId: id });
  };

  const handleUpgradesChange = (nextRaw: TankUpgrades) => {
    const next = sanitizeUpgrades(nextRaw);
    setUpgrades(next);
    upgradesRef.current = next;
    try {
      localStorage.setItem('ironjaw_upgrades', JSON.stringify(next));
    } catch {
      // ignore
    }
    const paint = getPaintById(paintId);
    engineRef.current?.setProfile(playerName, loadoutId, paintId, next);
    mpRef.current?.updateProfile(playerName.trim() || 'Ranger', loadoutId, paint.hullColor, next);
    syncSettingsToCloud({ upgrades: next });
  };

  const handleToggleInvitePopups = () => {
    const next = !invitePopupsEnabled;
    setInvitePopupsEnabled(next);
    try {
      localStorage.setItem('ironjaw_invite_popups', next ? '1' : '0');
    } catch {
      // ignore
    }
    syncSettingsToCloud({ invitePopupsEnabled: next });
  };

  const handleTeamSizeChange = (size: TeamSize) => {
    setTeamSizePref(size);
    try {
      localStorage.setItem('ironjaw_team_size', String(size));
    } catch {
      // ignore
    }
  };

  const handleSignIn = () => {
    setAuthModalOpen(true);
  };

  const handleEmailSignIn = async (email: string, password: string) => {
    setSigningIn(true);
    try {
      await signInWithEmail(email, password);
      showLobbyToast('Signed in');
    } finally {
      setSigningIn(false);
    }
  };

  const handleEmailSignUp = async (email: string, password: string, callsign: string) => {
    setSigningIn(true);
    const prevName = profileRef.current.playerName;
    const safeCallsign = callsign.trim().slice(0, 24) || 'Ranger';
    setPlayerName(safeCallsign);
    profileRef.current = { ...profileRef.current, playerName: safeCallsign };
    engineRef.current?.setProfile(safeCallsign, loadoutId, paintId, upgradesRef.current);
    try {
      await signUpWithEmail(email, password, safeCallsign);
      try {
        localStorage.setItem('ironjaw_name', safeCallsign);
      } catch {
        // ignore
      }
      showLobbyToast('Account created');
    } catch (err) {
      setPlayerName(prevName);
      profileRef.current = { ...profileRef.current, playerName: prevName };
      engineRef.current?.setProfile(prevName, loadoutId, paintId, upgradesRef.current);
      throw err;
    } finally {
      setSigningIn(false);
    }
  };

  const handleGoogleSignIn = async (): Promise<'redirect' | void> => {
    setSigningIn(true);
    try {
      const res = await signInWithGoogle();
      if (res === 'redirect') return 'redirect';
      showLobbyToast('Signed in');
    } finally {
      setSigningIn(false);
    }
  };

  const handleGuestSignIn = async () => {
    setSigningIn(true);
    try {
      await signInAsGuest();
      showLobbyToast('Signed in as Guest');
    } finally {
      setSigningIn(false);
    }
  };

  const handleLinkGuestToGoogle = async (): Promise<'redirect' | void> => {
    setSigningIn(true);
    try {
      const linked = await linkGuestWithGoogle();
      if (linked === 'redirect') return 'redirect';
      const refreshed = auth.currentUser || linked;
      try {
        await refreshed.getIdToken(true);
      } catch {
        // continue with current token
      }
      setAuthUser(refreshed);
      authUserRef.current = refreshed;
      const cur = profileRef.current;
      const saved = await saveUserSettingsAndProfile(refreshed, {
        callsign: cur.playerName || refreshed.displayName || 'Ranger',
        invitePopupsEnabled: cur.invitePopupsEnabled,
        loadoutId: cur.loadoutId,
        paintId: cur.paintId,
        upgrades: upgradesRef.current,
        currentRoomCode: roomRef.current?.code || '',
        online: true,
      });
      if (saved) {
        profileReadyUidRef.current = refreshed.uid;
        if (socialUnsubRef.current) {
          socialUnsubRef.current();
          socialUnsubRef.current = null;
        }
        if (!refreshed.isAnonymous) {
          socialUnsubRef.current = subscribeSocialState(refreshed, {
            onFriends: setFriends,
            onRecent: setFbRecentPlayers,
            onInvites: setInvites,
            onOutgoingFriendUids: setOutgoingFriendUids,
          });
        }
      }
      showLobbyToast('Guest linked to Google');
    } finally {
      setSigningIn(false);
    }
  };

  const clearLocalSessionState = (clearStoredIdentity = false) => {
    voiceRef.current?.leave(true);
    setVoicePeers([]);
    if (roomRef.current) {
      mpRef.current?.leaveRoom();
    }
    setRoom(null);
    roomRef.current = null;
    lastRoomCodeRef.current = null;
    lastSettingsVersionRef.current = -1;
    optimisticMapRef.current = null;
    prevRoomPlayerIdsRef.current = new Set();
    setPendingTeamInviteUid(null);
    setInvitedUids(new Set());
    setFriends([]);
    setFbRecentPlayers([]);
    setInvites([]);
    setDismissedInviteIds(new Set());
    setOutgoingFriendUids(new Set());
    setMpOpen(false);
    setNotifOpen(false);
    setBoardOpen(false);
    setCustomizeOpen(false);
    setProfileOpen(false);
    setSettingsOpen(false);
    setRoomNotice(null);
    setMpError(null);
    setCountdownNum(null);
    profileReadyUidRef.current = null;
    if (phase === 'LOBBY') {
      engineRef.current?.setPhase('TITLE');
    }
    if (clearStoredIdentity) {
      try {
        localStorage.removeItem('ironjaw_name');
        localStorage.removeItem('ironjaw_recent');
        localStorage.removeItem('ironjaw_upgrades');
      } catch {
        // ignore
      }
      setLocalRecentPlayers([]);
      setPlayerName('Ranger');
      profileRef.current = { ...profileRef.current, playerName: 'Ranger' };
      engineRef.current?.setProfile('Ranger', loadoutId, paintId, { ...DEFAULT_UPGRADES });
    }
  };

  const handleUpdateDisplayName = async (nextName: string) => {
    const clean = nextName.trim().slice(0, 24);
    if (!clean) throw new AuthSignInError('invalid-name', 'Display name must be 1 to 24 characters.');
    if (authUser) {
      await updateDisplayName(authUser, clean);
    }
    setPlayerName(clean);
    profileRef.current = { ...profileRef.current, playerName: clean };
    try {
      localStorage.setItem('ironjaw_name', clean);
    } catch {
      // ignore
    }
    const paint = getPaintById(paintId);
    engineRef.current?.setProfile(clean, loadoutId, paintId, upgrades);
    mpRef.current?.updateProfile(clean, loadoutId, paint.hullColor, upgrades);
  };

  const handleSignOut = async () => {
    try {
      await signOutUser(authUser?.uid);
      clearLocalSessionState(false);
      showLobbyToast('Signed out');
    } catch (err) {
      const code = err instanceof AuthSignInError ? err.code : 'auth/unknown';
      showLobbyToast(`Sign out failed (${code})`);
      throw err;
    }
  };

  const handleDeleteAccount = async () => {
    const u = authUserRef.current;
    if (!u) return;
    if (roomRef.current) {
      voiceRef.current?.leave(true);
      mpRef.current?.leaveRoom();
    }
    await deleteAccountDataAndUser(u);
    clearLocalSessionState(true);
    showLobbyToast('Account deleted');
  };

  const handleInviteFriend = (friend: FriendProfile) => {
    if (!authUser || authUser.isAnonymous) {
      showLobbyToast('Sign in with Google to invite friends');
      void handleSignIn();
      return;
    }
    if (roomRef.current?.code) {
      const sz: TeamSize = roomRef.current.teamSize === 2 ? 2 : 4;
      void sendTeamInvite(authUser, playerName, friend.uid, roomRef.current.code, sz, roomRef.current.mapId).then(
        (ok) => {
          if (ok) {
            setInvitedUids((prev) => new Set(prev).add(friend.uid));
            showLobbyToast(`Invited ${friend.displayName}`);
          }
        },
      );
      return;
    }
    if (!mpRef.current?.getResolvedWsUrl()) {
      showLobbyToast('Set Battle Server URL first');
      setMpOpen(true);
      return;
    }
    setPendingTeamInviteUid(friend.uid);
    if (pendingInviteTimerRef.current) clearTimeout(pendingInviteTimerRef.current);
    pendingInviteTimerRef.current = setTimeout(() => {
      setPendingTeamInviteUid((cur) => (cur === friend.uid ? null : cur));
      pendingInviteTimerRef.current = null;
    }, 10000);
    setMatchModePref('team');
    setMpOpen(true);
    optimisticMapRef.current = { roomCode: null, mapId, until: Date.now() + 2000 };
    mpRef.current.createRoom(
      playerName.trim() || 'Ranger',
      loadoutId,
      getPaintById(paintId).hullColor,
      mapId,
      'team',
      teamSizePref,
      upgrades,
    );
  };

  const handleAcceptInvite = async (inv: InvitePopupItem) => {
    if (!authUser || authUser.isAnonymous) {
      showLobbyToast('Sign in with Google to accept invites');
      return;
    }
    if (inv.expiresAtMs <= Date.now()) {
      setDismissedInviteIds((prev) => new Set(prev).add(inv.id));
      showLobbyToast('Invite expired');
      return;
    }
    setDismissedInviteIds((prev) => new Set(prev).add(inv.id));
    if (inv.kind === 'friend') {
      const ok = await respondFriendRequest(authUser, inv.id, 'accepted', {
        uid: inv.fromUid,
        displayName: inv.fromName,
        photoURL: inv.fromPhoto,
      });
      if (ok) showLobbyToast(`Added ${inv.fromName}`);
    } else if (inv.roomCode) {
      await respondTeamInvite(inv.id, 'accepted');
      if (roomRef.current && roomRef.current.code !== inv.roomCode) {
        voiceRef.current?.leave(true);
        setVoicePeers([]);
        lastRoomCodeRef.current = null;
        lastSettingsVersionRef.current = -1;
        optimisticMapRef.current = null;
      }
      setNotifOpen(false);
      setCustomizeOpen(false);
      setSettingsOpen(false);
      setMpOpen(true);
      mpRef.current?.joinRoom(
        inv.roomCode,
        playerName.trim() || 'Ranger',
        loadoutId,
        getPaintById(paintId).hullColor,
        upgrades,
      );
    }
  };

  const handleRejectInvite = async (inv: InvitePopupItem) => {
    setDismissedInviteIds((prev) => new Set(prev).add(inv.id));
    if (inv.kind === 'friend' && authUser && !authUser.isAnonymous) {
      await respondFriendRequest(authUser, inv.id, 'rejected', {
        uid: inv.fromUid,
        displayName: inv.fromName,
        photoURL: inv.fromPhoto,
      });
    } else if (inv.kind === 'team' && authUser && !authUser.isAnonymous) {
      await respondTeamInvite(inv.id, 'rejected');
    }
  };

  const handleServerUrlSave = (url: string): boolean => {
    const mp = mpRef.current;
    if (!mp) return false;
    const ok = mp.setServerUrl(url);
    if (ok) {
      voiceRef.current?.leave(true);
      setVoicePeers([]);
      setRoom(null);
      roomRef.current = null;
      lastRoomCodeRef.current = null;
      lastSettingsVersionRef.current = -1;
      optimisticMapRef.current = null;
      setPendingTeamInviteUid(null);
      setServerUrl(mp.getServerUrl());
      setMpError(null);
    }
    return ok;
  };

  const requestAndroidFullscreen = () => {
    try {
      if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
        void document.documentElement.requestFullscreen().catch(() => {});
      }
      const orient = screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> };
      orient?.lock?.('landscape').catch(() => {});
    } catch {
      // ignore unsupported fullscreen/orientation locks
    }
  };

  const handleMapChange = (next: MapId, syncRoomIfHost = true) => {
    setMapId(next);
    mapIdRef.current = next;
    try {
      localStorage.setItem('ironjaw_map', next);
    } catch {
      // ignore
    }
    engineRef.current?.setMap(next);
    const curRoom = roomRef.current;
    if (syncRoomIfHost && curRoom && selfIdRef.current && curRoom.hostId === selfIdRef.current) {
      optimisticMapRef.current = { roomCode: curRoom.code, mapId: next, until: Date.now() + 1800 };
      setRoom((prev) => (prev ? { ...prev, mapId: next } : prev));
      roomRef.current = { ...curRoom, mapId: next };
      mpRef.current?.updateSettings({ mapId: next });
    }
  };

  const handleQualityChange = (next: GraphicsQuality) => {
    setQuality(next);
    try {
      localStorage.setItem('ironjaw_quality', next);
    } catch {
      // ignore
    }
    engineRef.current?.setQuality(next);
  };

  const handleToggleShowFps = () => {
    setShowFps((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('ironjaw_show_fps', next ? '1' : '0');
      } catch {
        // ignore
      }
      engineRef.current?.setShowFps(next);
      return next;
    });
  };

  const handlePlaySolo = () => {
    requestAndroidFullscreen();
    if (countdownTimerRef.current) {
      clearInterval(countdownTimerRef.current);
      countdownTimerRef.current = null;
      setCountdownNum(null);
    }
    if (roomRef.current) {
      voiceRef.current?.leave(true);
      setVoicePeers([]);
      mpRef.current?.leaveRoom();
      setRoom(null);
      roomRef.current = null;
      lastRoomCodeRef.current = null;
      lastSettingsVersionRef.current = -1;
      optimisticMapRef.current = null;
    }
    setMpOpen(false);
    setCustomizeOpen(false);
    setSettingsOpen(false);
    setNotifOpen(false);
    setBoardOpen(false);
    setPendingTeamInviteUid(null);
    setResults([]);
    engineRef.current?.setMap(mapId);
    engineRef.current?.setProfile(playerName, loadoutId, paintId, upgrades);
    engineRef.current?.startSoloMatch();
  };

  const handleCameraChange = (next: CameraMode) => {
    setCameraMode(next);
    try {
      localStorage.setItem('ironjaw_cam', next);
    } catch {
      // ignore
    }
    engineRef.current?.setCameraMode(next);
  };

  const handleLightingChange = (next: LightingPreset) => {
    setLighting(next);
    try {
      localStorage.setItem('ironjaw_lighting', next);
    } catch {
      // ignore
    }
    engineRef.current?.applyLighting(next);
  };

  const handleToggleMute = () => {
    const engine = engineRef.current;
    if (!engine) return;
    const next = engine.audio.toggleMute();
    setMuted(next);
  };

  const handleSfxVolumeChange = (nextVol: number) => {
    const clamped = Math.max(0, Math.min(1, nextVol));
    setSfxVolume(clamped);
    engineRef.current?.audio.setVolume(clamped);
  };

  const handleLeaveToTitle = () => {
    if (countdownTimerRef.current) {
      clearInterval(countdownTimerRef.current);
      countdownTimerRef.current = null;
    }
    setCountdownNum(null);
    setRoomNotice(null);
    setMpError(null);
    setPendingTeamInviteUid(null);
    setInvitedUids(new Set());
    voiceRef.current?.leave(true);
    setVoicePeers([]);
    if (roomRef.current || room) {
      mpRef.current?.leaveRoom();
      setRoom(null);
      roomRef.current = null;
      lastRoomCodeRef.current = null;
      lastSettingsVersionRef.current = -1;
      optimisticMapRef.current = null;
      prevRoomPlayerIdsRef.current = new Set();
    }
    setMpOpen(false);
    setCustomizeOpen(false);
    setSettingsOpen(false);
    setNotifOpen(false);
    setBoardOpen(false);
    setResults([]);
    engineRef.current?.returnToTitle();
  };

  const activeInvites = invites.filter((i) => i.expiresAtMs > nowMs);
  const activeCameraMode = phase === 'PLAYING' ? hud.cameraMode : cameraMode;
  const selectedPaint = getPaintById(paintId);
  const isRoomHost = Boolean(room && selfId && room.hostId === selfId);
  const hpPct = Math.max(0, Math.min(100, (hud.hp / Math.max(1, hud.maxHp)) * 100));
  const reloadPct = Math.max(0, Math.min(100, hud.reloadProgress * 100));
  const boostPct = Math.max(0, Math.min(100, hud.boostEnergy * 100));

  return (
    <div className="relative w-full h-[100dvh] overflow-hidden bg-[#181512] text-[#f3f0e8] select-none">
      {/* Isolated WebGL canvas host */}
      <div ref={mountRef} className="absolute inset-0" />

      {/* Damage radial flash */}
      {phase === 'PLAYING' && hud.damageFlashSeq > 0 && (
        <div
          key={hud.damageFlashSeq}
          className="pointer-events-none fixed inset-0 z-10 animate-iron-hit"
          style={{
            boxShadow: 'inset 0 0 90px 28px rgba(220, 38, 38, 0.58)',
          }}
        />
      )}

      {/* TITLE OVERLAY (no active squad room) */}
      {phase === 'TITLE' && !room && !mpOpen && !customizeOpen && (
        <div className="pointer-events-none fixed inset-0 z-20 flex flex-col overflow-hidden pl-[max(0.625rem,env(safe-area-inset-left))] pr-[max(0.625rem,env(safe-area-inset-right))] pt-[max(0.4rem,env(safe-area-inset-top))] pb-[max(0.4rem,env(safe-area-inset-bottom))] gap-1.5 [@media(min-height:481px)]:gap-2">
          {/* Top Bar */}
          <div className="shrink-0 flex items-center justify-between gap-2">
            {/* Top-left: Tank Rush Logo + Compact Profile / Sign-In Card */}
            <div className="pointer-events-auto flex flex-nowrap items-center gap-2 sm:gap-3 min-w-0">
              <IronjawLogo lobby />
              {!authReady ? (
                <div className="rounded-lg border border-[#425466] bg-[#18212a]/92 px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-wider text-[#9fb0c2] shadow-lg shrink-0">
                  ...
                </div>
              ) : authUser ? (
                <div className="flex items-center gap-1.5 rounded-lg border border-[#425466] bg-[#18212a]/92 px-2 py-1 [@media(min-height:481px)]:py-1.5 shadow-lg min-w-0">
                  <button
                    type="button"
                    onClick={() => setProfileOpen(true)}
                    title="Open profile"
                    className="flex items-center gap-1.5 min-w-0 text-left hover:opacity-90 cursor-pointer"
                  >
                    {authUser.photoURL ? (
                      <img
                        src={authUser.photoURL}
                        alt={playerName}
                        referrerPolicy="no-referrer"
                        className="h-6 w-6 [@media(min-height:481px)]:h-7 [@media(min-height:481px)]:w-7 rounded border border-[#f5b82e]/70 object-cover shrink-0"
                      />
                    ) : (
                      <div className="flex h-6 w-6 [@media(min-height:481px)]:h-7 [@media(min-height:481px)]:w-7 items-center justify-center rounded border border-[#f5b82e]/70 bg-[#2a3947] text-[10px] font-black text-[#f5b82e] shrink-0">
                        {(playerName || 'C').slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0 leading-tight pr-0.5 hidden sm:block">
                      <div className="max-w-[116px] truncate text-xs font-extrabold text-white">
                        {playerName || authUser.displayName || 'Commander'}
                      </div>
                      <div className={`text-[9px] font-bold uppercase tracking-wider ${authUser.isAnonymous ? 'text-amber-300' : 'text-emerald-400'}`}>
                        {authUser.isAnonymous ? 'Guest' : 'Profile'}
                      </div>
                    </div>
                  </button>
                  {authUser.isAnonymous && (
                    <button
                      type="button"
                      onClick={() => setAuthModalOpen(true)}
                      className="rounded border border-[#f5b82e]/60 bg-[#2a2314] px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-wider text-[#f5b82e] hover:bg-[#382e18] cursor-pointer shrink-0"
                    >
                      Link
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleSignOut().catch(() => {})}
                    title="Log out"
                    aria-label="Log out"
                    className="rounded p-1 text-[#9fb0c2] hover:bg-white/10 hover:text-white cursor-pointer shrink-0"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={signingIn}
                  onClick={() => void handleSignIn()}
                  className="flex items-center gap-1.5 rounded-lg border border-[#425466] bg-[#18212a]/92 px-2 py-1.5 [@media(min-height:481px)]:px-2.5 [@media(min-height:481px)]:py-2 text-[10px] [@media(min-height:481px)]:text-[11px] font-extrabold uppercase tracking-wider text-[#f1f5f9] hover:border-[#f5b82e] hover:text-[#f5b82e] shadow-lg cursor-pointer shrink-0 whitespace-nowrap"
                >
                  <LogIn className="h-3.5 w-3.5 text-[#f5b82e] shrink-0" />
                  <span>{signingIn ? 'Signing in...' : 'Sign In'}</span>
                </button>
              )}
            </div>

            {/* Top-right: Settings, Sound Mute, Notification Bell, Real Ping */}
            <div className="pointer-events-auto flex items-center gap-1 sm:gap-2 shrink-0">
              <PWAInstallButton />
              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                className="flex items-center gap-1.5 rounded-lg border border-[#425466] bg-[#18212a]/92 p-1.5 [@media(min-height:481px)]:p-2 sm:px-2.5 text-[11px] font-extrabold uppercase tracking-wider text-[#f1f5f9] hover:border-[#f5b82e] shadow-lg cursor-pointer"
                aria-label="Open settings"
              >
                <Settings className="h-4 w-4 text-[#f5b82e]" />
                <span className="hidden md:inline">Settings</span>
              </button>
              <button
                type="button"
                onClick={handleToggleMute}
                className="rounded-lg border border-[#425466] bg-[#18212a]/92 p-1.5 [@media(min-height:481px)]:p-2 text-[#f1f5f9] hover:border-[#f5b82e] shadow-lg cursor-pointer"
                aria-label={muted ? 'Unmute audio' : 'Mute audio'}
              >
                {muted ? <VolumeX className="h-4 w-4 text-[#8ea0b2]" /> : <Volume2 className="h-4 w-4 text-[#f5b82e]" />}
              </button>
              <button
                type="button"
                onClick={() => setNotifOpen((v) => !v)}
                className="relative rounded-lg border border-[#425466] bg-[#18212a]/92 p-1.5 [@media(min-height:481px)]:p-2 text-[#f1f5f9] hover:border-[#f5b82e] shadow-lg cursor-pointer"
                aria-label="Notifications"
              >
                <Bell className="h-4 w-4 text-[#f5b82e]" />
                {activeInvites.length > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[9px] font-black text-white">
                    {activeInvites.length}
                  </span>
                )}
              </button>
              <div
                className="flex items-center gap-1 rounded-lg border border-[#425466] bg-[#18212a]/92 px-1.5 py-1.5 [@media(min-height:481px)]:px-2 [@media(min-height:481px)]:py-2 text-[10px] [@media(min-height:481px)]:text-[11px] font-extrabold tabular-nums shadow-lg whitespace-nowrap"
                title={connected ? 'Live server ping' : 'Offline'}
              >
                <Signal
                  className={`h-3.5 w-3.5 shrink-0 ${
                    !connected
                      ? 'text-[#8ea0b2]'
                      : pingMs !== null && pingMs < 90
                        ? 'text-emerald-400'
                        : pingMs !== null && pingMs < 180
                          ? 'text-amber-300'
                          : 'text-red-400'
                  }`}
                />
                <span
                  className={
                    !connected
                      ? 'text-[#8ea0b2]'
                      : pingMs !== null && pingMs < 90
                        ? 'text-emerald-400'
                        : pingMs !== null && pingMs < 180
                          ? 'text-amber-300'
                          : 'text-red-400'
                  }
                >
                  {connected ? (pingMs !== null ? `${pingMs}ms` : 'LIVE') : 'OFF'}
                </span>
              </div>
            </div>
          </div>

          {/* Center row: Left Collapsible Friends Panel | Open 3D Tank Showcase | Right Customize Panel */}
          <div className="flex-1 min-h-0 flex items-center justify-between gap-2 overflow-hidden">
            <FriendsPanel
              collapsed={friendsCollapsed}
              onToggleCollapse={() => setFriendsCollapsed((v) => !v)}
              signedIn={Boolean(authUser && !authUser.isAnonymous)}
              signingIn={signingIn}
              friends={friends}
              recentPlayers={[
                ...fbRecentPlayers,
                ...localRecentPlayers.filter(
                  (lr) => !fbRecentPlayers.some((fr) => fr.peerUid === lr.peerUid),
                ),
              ].slice(0, 20)}
              outgoingFriendUids={outgoingFriendUids}
              onSignIn={() => void handleSignIn()}
              onInviteFriend={handleInviteFriend}
              onAddFriendByProfile={async (target) => {
                if (!authUser || authUser.isAnonymous) {
                  showLobbyToast('Sign in with Google to add friends');
                  await handleSignIn();
                  return;
                }
                const res = await sendFriendRequest(authUser, playerName, target);
                if (res === 'sent') showLobbyToast(`Friend request sent to ${target.displayName}`);
              }}
              onSearchPlayers={async (term) => {
                if (!authUser || authUser.isAnonymous) return [];
                return searchPlayersByName(term, authUser.uid);
              }}
              onInviteToTeam={() => {
                setMpError(null);
                setMatchModePref('team');
                setMpOpen(true);
                if (!roomRef.current) {
                  optimisticMapRef.current = { roomCode: null, mapId, until: Date.now() + 2000 };
                  mpRef.current?.createRoom(
                    playerName.trim() || 'Ranger',
                    loadoutId,
                    selectedPaint.hullColor,
                    mapId,
                    'team',
                    teamSizePref,
                    upgrades,
                  );
                }
              }}
              invitedUids={invitedUids}
            />

            {/* Right: Customize Panel with Tank Upgrade, Garage, Loadout */}
            <div className="pointer-events-auto flex flex-col gap-2 shrink-0">
              <div className="w-[172px] sm:w-[216px] overflow-hidden rounded-lg border border-[#425466] bg-[#18212a]/92 shadow-[0_10px_28px_rgba(0,0,0,0.58)]">
                <div className="flex items-center justify-between border-b border-[#344555] bg-[#131b23]/95 px-2.5 py-1 [@media(min-height:481px)]:py-1.5">
                  <span className="font-display text-xs font-extrabold uppercase tracking-[0.12em] text-[#f5b82e]">
                    Customize
                  </span>
                  <span
                    className="h-2.5 w-2.5 rounded-[2px] border border-white/30"
                    style={{ backgroundColor: selectedPaint.hullColor }}
                    title={selectedPaint.name}
                  />
                </div>
                <div className="grid grid-cols-3 gap-1 [@media(min-height:481px)]:gap-1.5 p-1.5 [@media(min-height:481px)]:p-2">
                  <button
                    type="button"
                    onClick={() => {
                      setCustomizeTab('upgrade');
                      setCustomizeOpen(true);
                    }}
                    className="flex flex-col items-center justify-center gap-0.5 [@media(min-height:481px)]:gap-1 rounded border border-[#3c4f61] bg-[#202c38] px-1 py-1.5 [@media(min-height:481px)]:py-2 text-[#eef3f8] hover:border-[#f5b82e] hover:bg-[#2a3948] cursor-pointer transition-colors"
                  >
                    <SlidersHorizontal className="h-3.5 w-3.5 [@media(min-height:481px)]:h-4 [@media(min-height:481px)]:w-4 text-[#f5b82e]" />
                    <span className="text-[8.5px] [@media(min-height:481px)]:text-[9px] font-extrabold uppercase leading-tight text-center">
                      Tank Upgrade
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCustomizeTab('garage');
                      setCustomizeOpen(true);
                    }}
                    className="flex flex-col items-center justify-center gap-0.5 [@media(min-height:481px)]:gap-1 rounded border border-[#3c4f61] bg-[#202c38] px-1 py-1.5 [@media(min-height:481px)]:py-2 text-[#eef3f8] hover:border-[#f5b82e] hover:bg-[#2a3948] cursor-pointer transition-colors"
                  >
                    <Wrench className="h-3.5 w-3.5 [@media(min-height:481px)]:h-4 [@media(min-height:481px)]:w-4 text-[#f5b82e]" />
                    <span className="text-[8.5px] [@media(min-height:481px)]:text-[9px] font-extrabold uppercase leading-tight text-center">
                      Garage
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCustomizeTab('loadout');
                      setCustomizeOpen(true);
                    }}
                    className="flex flex-col items-center justify-center gap-0.5 [@media(min-height:481px)]:gap-1 rounded border border-[#3c4f61] bg-[#202c38] px-1 py-1.5 [@media(min-height:481px)]:py-2 text-[#eef3f8] hover:border-[#f5b82e] hover:bg-[#2a3948] cursor-pointer transition-colors"
                  >
                    <LayoutGrid className="h-3.5 w-3.5 [@media(min-height:481px)]:h-4 [@media(min-height:481px)]:w-4 text-[#f5b82e]" />
                    <span className="text-[8.5px] [@media(min-height:481px)]:text-[9px] font-extrabold uppercase leading-tight text-center">
                      Loadout
                    </span>
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Bottom Bar: "Game by K@ushal" bottom-left | Play Online (2v2/4v4) & Play Offline bottom-right */}
          <div className="shrink-0 flex items-end justify-between gap-2">
            <div className="pb-0.5 text-[9.5px] sm:text-[11px] font-bold uppercase tracking-[0.16em] text-[#e6edf5]/90 drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)] whitespace-nowrap shrink-0">
              Game by <span className="text-[#f5b82e]">K@ushal</span>
            </div>

            <div className="pointer-events-auto flex flex-nowrap items-stretch justify-end gap-1.5 sm:gap-2 shrink-0">
              {/* Play Online with horizontal 2v2 / 4v4 selector so nothing clips on short screens */}
              <div className="flex items-stretch overflow-hidden rounded-lg border border-[#4a6075] bg-[#18212a]/94 shadow-[0_8px_22px_rgba(0,0,0,0.6)]">
                <button
                  type="button"
                  onClick={() => {
                    setMpError(null);
                    setCustomizeOpen(false);
                    setMatchModePref('team');
                    setMpOpen(true);
                  }}
                  className="flex items-center gap-1.5 sm:gap-2 px-2.5 py-1.5 [@media(min-height:481px)]:py-2 sm:px-3.5 text-left hover:bg-[#233140] transition-colors cursor-pointer"
                >
                  <Users className="h-4 w-4 sm:h-5 sm:w-5 text-[#f5b82e] shrink-0" />
                  <div className="leading-none">
                    <div className="font-display text-base sm:text-xl font-black uppercase tracking-wider text-white whitespace-nowrap">
                      Play Online
                    </div>
                    <div className="mt-0.5 hidden [@media(min-height:400px)]:block text-[8.5px] sm:text-[9px] font-bold uppercase tracking-wider text-[#9cb0c4] whitespace-nowrap">
                      Multiplayer Arena
                    </div>
                  </div>
                </button>
                <div className="flex flex-row items-center border-l border-[#344555] bg-[#121a22] px-1 [@media(min-height:481px)]:px-1.5 gap-1">
                  {([2, 4] as const).map((sz) => (
                    <button
                      key={sz}
                      type="button"
                      onClick={() => handleTeamSizeChange(sz)}
                      className={`rounded px-1.5 sm:px-2 py-1 [@media(min-height:481px)]:py-1.5 text-[10px] font-black uppercase tracking-wider cursor-pointer transition-colors whitespace-nowrap ${
                        teamSizePref === sz
                          ? 'bg-[#f5b82e] text-[#111922]'
                          : 'text-[#9cb0c4] hover:text-white'
                      }`}
                    >
                      {sz}v{sz}
                    </button>
                  ))}
                </div>
              </div>

              {/* Play Offline Yellow Primary CTA with Active Map Name */}
              <button
                type="button"
                onClick={handlePlaySolo}
                className="flex items-center gap-1.5 sm:gap-2.5 rounded-lg border border-[#ffd466] bg-[#f5b82e] px-3 py-1.5 [@media(min-height:481px)]:py-2 sm:px-6 text-left text-[#111922] shadow-[0_8px_24px_rgba(245,184,46,0.4)] hover:bg-[#fbbf24] transition-colors cursor-pointer shrink-0"
              >
                <Play className="h-4 w-4 sm:h-5 sm:w-5 fill-current shrink-0" />
                <div className="leading-none">
                  <div className="font-display text-lg sm:text-2xl font-black uppercase tracking-wider whitespace-nowrap">
                    Play Offline
                  </div>
                  <div className="mt-0.5 flex items-center gap-1 text-[8.5px] sm:text-[9px] font-black uppercase tracking-[0.06em] text-[#2a210c] whitespace-nowrap">
                    <Shield className="h-2.5 w-2.5 shrink-0" />
                    <span>{MAP_OPTIONS.find((m) => m.id === mapId)?.name || 'Desert Outpost'}</span>
                  </div>
                </div>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 3D SQUAD LOBBY OVERLAY (desert garage multi-tank showcase) */}
      {(phase === 'TITLE' || phase === 'LOBBY') && room && room.phase === 'lobby' && !customizeOpen && !mpOpen && (
        <SquadLobbyOverlay
          room={room}
          selfId={selfId}
          paintId={paintId}
          loadoutId={loadoutId}
          voiceStatus={voiceStatus}
          voicePeers={voicePeers}
          notice={roomNotice}
          error={mpError}
          onCopyCode={(code) => {
            navigator.clipboard?.writeText(code).catch(() => {});
            showLobbyToast(`Copied code ${code}`);
          }}
          onToggleReady={(nextReady) => {
            mpRef.current?.setReady(nextReady);
          }}
          onKickPlayer={(targetId) => {
            mpRef.current?.kickPlayer(targetId);
          }}
          onSwitchTeam={(team) => {
            mpRef.current?.switchTeam(team);
          }}
          onBalanceTeams={() => {
            mpRef.current?.balanceTeams();
          }}
          onUpdateSettings={(settings) => {
            if (settings.mapId) {
              setMapId(settings.mapId);
              mapIdRef.current = settings.mapId;
              optimisticMapRef.current = { roomCode: roomRef.current?.code ?? null, mapId: settings.mapId, until: Date.now() + 1800 };
              try {
                localStorage.setItem('ironjaw_map', settings.mapId);
              } catch {
                // ignore
              }
              engineRef.current?.setMap(settings.mapId);
            }
            if (settings.teamSize) {
              handleTeamSizeChange(settings.teamSize);
            }
            setRoom((prev) =>
              prev
                ? {
                    ...prev,
                    ...(settings.mapId ? { mapId: settings.mapId } : {}),
                    ...(settings.mode ? { mode: settings.mode } : {}),
                    ...(settings.teamSize ? { teamSize: settings.teamSize } : {}),
                    ...(settings.fillBots !== undefined ? { fillBots: settings.fillBots } : {}),
                    ...(settings.targetKills !== undefined ? { targetKills: settings.targetKills } : {}),
                  }
                : prev,
            );
            if (roomRef.current) {
              roomRef.current = {
                ...roomRef.current,
                ...(settings.mapId ? { mapId: settings.mapId } : {}),
                ...(settings.mode ? { mode: settings.mode } : {}),
                ...(settings.teamSize ? { teamSize: settings.teamSize } : {}),
                ...(settings.fillBots !== undefined ? { fillBots: settings.fillBots } : {}),
                ...(settings.targetKills !== undefined ? { targetKills: settings.targetKills } : {}),
              };
            }
            mpRef.current?.updateSettings(settings);
          }}
          onPaintChange={handlePaintChange}
          onOpenCustomize={() => {
            setCustomizeTab('garage');
            setCustomizeOpen(true);
          }}
          onVoiceJoin={(channel) => {
            voiceRef.current?.unlockPlayback();
            void voiceRef.current?.join(channel);
          }}
          onVoiceLeave={() => {
            voiceRef.current?.leave(true);
          }}
          onVoiceToggleMute={() => {
            voiceRef.current?.unlockPlayback();
            voiceRef.current?.toggleMute();
          }}
          onVoiceChannelChange={(channel) => {
            voiceRef.current?.setChannel(channel);
          }}
          onOpenVoiceTest={() => setVoiceTestOpen(true)}
          onStartMatch={() => {
            requestAndroidFullscreen();
            mpRef.current?.startMatch();
          }}
          onLeaveRoom={() => {
            voiceRef.current?.leave(true);
            setVoicePeers([]);
            mpRef.current?.leaveRoom();
            setRoom(null);
            roomRef.current = null;
            lastRoomCodeRef.current = null;
            lastSettingsVersionRef.current = -1;
            optimisticMapRef.current = null;
            prevRoomPlayerIdsRef.current = new Set();
            setPendingTeamInviteUid(null);
            setInvitedUids(new Set());
            setMpError(null);
            setRoomNotice(null);
            setCountdownNum(null);
            engineRef.current?.setPhase('TITLE');
          }}
        />
      )}

      {/* Subtle Toast (visible across lobby & modals) */}
      {lobbyToast && (
        <div className="pointer-events-none fixed left-1/2 top-[max(3rem,calc(env(safe-area-inset-top)+2.75rem))] z-[60] -translate-x-1/2 max-w-[90vw] rounded-lg border border-[#f5b82e]/70 bg-[#151e27] px-3.5 py-1.5 text-center text-xs font-extrabold text-[#f5b82e] shadow-xl">
          {lobbyToast}
        </div>
      )}

      {/* Player Profile Modal (UID + edit display name + sign-in method + Log Out + Delete Account) */}
      <ProfileModal
        open={profileOpen}
        user={authUser}
        displayName={playerName}
        onUpdateDisplayName={handleUpdateDisplayName}
        onLinkGoogle={() => setAuthModalOpen(true)}
        onSignOut={handleSignOut}
        onDeleteAccount={handleDeleteAccount}
        onReauthenticate={() => setAuthModalOpen(true)}
        onClose={() => setProfileOpen(false)}
      />

      {/* Sign In / Create Account Modal (works inside Android APK & web) */}
      <AuthModal
        open={authModalOpen}
        defaultCallsign={playerName}
        isGuest={Boolean(authUser?.isAnonymous)}
        externalError={authRedirectError}
        onClearExternalError={() => setAuthRedirectError(null)}
        onEmailSignIn={handleEmailSignIn}
        onEmailSignUp={handleEmailSignUp}
        onPasswordReset={sendPasswordReset}
        onGoogleSignIn={handleGoogleSignIn}
        onGuestSignIn={handleGuestSignIn}
        onLinkGoogle={handleLinkGuestToGoogle}
        onSignOut={handleSignOut}
        onClose={() => {
          setAuthRedirectError(null);
          setAuthModalOpen(false);
        }}
      />

      {/* Notification Bell Popover */}
      <NotificationsPopover
        open={notifOpen}
        invites={activeInvites}
        popupsEnabled={invitePopupsEnabled}
        onAccept={(inv) => void handleAcceptInvite(inv)}
        onReject={(inv) => void handleRejectInvite(inv)}
        onTogglePopups={handleToggleInvitePopups}
        onClose={() => setNotifOpen(false)}
      />

      {/* Live Invite Popup (respects invitePopupsEnabled) */}
      {invitePopupsEnabled && !mpOpen && phase !== 'PLAYING' && (
        <InvitePopup
          invite={activeInvites.find((i) => !dismissedInviteIds.has(i.id)) || null}
          onAccept={(inv) => void handleAcceptInvite(inv)}
          onReject={(inv) => void handleRejectInvite(inv)}
          onDisablePopups={handleToggleInvitePopups}
        />
      )}

      {/* COUNTDOWN OVERLAY */}
      {phase === 'COUNTDOWN' && countdownNum !== null && (
        <div className="pointer-events-none fixed inset-0 z-30 flex items-center justify-center">
          <div
            key={countdownNum}
            className="animate-iron-pop font-display text-9xl font-black text-[#f59e0b] drop-shadow-[0_8px_24px_rgba(0,0,0,0.85)] tabular-nums"
          >
            {countdownNum}
          </div>
        </div>
      )}

      {/* COMBAT HUD */}
      {phase === 'PLAYING' && (
        <>
          {/* Dynamic tactical reticle + hit marker (center in Chase, 120Hz cursor-locked in Tactical/Top) */}
          <div className="pointer-events-none fixed inset-0 z-10 overflow-hidden">
            <div
              key={`${activeCameraMode}-${touchMode}`}
              ref={reticleRef}
              className="absolute -translate-x-1/2 -translate-y-1/2 flex items-center justify-center"
              style={{ left: '50%', top: '50%' }}
            >
              <Crosshair
                className={`w-9 h-9 transition-colors duration-100 drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)] ${
                  hud.reticleLocked ? 'text-[#ef4444]' : 'text-[#f7f3ea]/85'
                }`}
                strokeWidth={hud.reticleLocked ? 2.4 : 1.75}
              />
              {hud.hitMarkerSeq > 0 && (
                <div
                  key={hud.hitMarkerSeq}
                  className={`animate-iron-pop absolute font-sans text-2xl font-black leading-none ${
                    hud.hitMarkerKill ? 'text-[#ef4444]' : 'text-[#fbbf24]'
                  }`}
                >
                  ×
                </div>
              )}
            </div>
          </div>

          {/* Top bar — unboxed, flat readability with Android safe-area insets */}
          <div className="pointer-events-none fixed top-0 left-0 right-0 z-[25] flex items-start justify-between pl-[max(0.625rem,env(safe-area-inset-left))] pr-[max(0.625rem,env(safe-area-inset-right))] pt-[max(0.45rem,env(safe-area-inset-top))] gap-2 sm:gap-3">
            {/* Top-left: Kills / Score + Compact Tactical Minimap */}
            <div className="flex flex-col gap-1.5 [@media(min-height:481px)]:gap-2 leading-none drop-shadow-[0_2px_6px_rgba(0,0,0,0.92)]">
              <div>
                <div className="flex items-baseline gap-2 tabular-nums">
                  <span className="font-display text-2xl [@media(min-height:481px)]:text-3xl sm:text-4xl font-black text-[#f7f3ea]">
                    {hud.kills}
                    <span className="text-base [@media(min-height:481px)]:text-lg font-bold text-[#f59e0b]">/{hud.targetKills}</span>
                  </span>
                  <span className="text-[10px] [@media(min-height:481px)]:text-[11px] font-bold uppercase tracking-widest text-[#e6dfd1]/85">Kills</span>
                </div>
                <div className="mt-1 flex items-center gap-2.5 text-xs font-bold text-[#e6dfd1]/85 tabular-nums">
                  <span>{hud.score} PTS</span>
                  {room && <span className="text-[#fbbf24]">RM {room.code}</span>}
                  {room && hud.pingMs !== null && (
                    <span className={hud.pingMs < 90 ? 'text-emerald-400' : hud.pingMs < 180 ? 'text-amber-300' : 'text-red-400'}>
                      {hud.pingMs}ms
                    </span>
                  )}
                </div>
              </div>

              {/* Upgraded tap-to-expand tactical radar minimap synced to current battlefield */}
              <TacticalMinimap
                mapId={hud.mapId}
                matchMode={hud.matchMode}
                selfTeam={hud.selfTeam}
                points={hud.minimap}
              />
            </div>

            {/* Top-center: Clock + Team Score Strip + slim kill feed + live speakers */}
            <div className="flex flex-col items-center gap-1.5">
              {hud.matchMode === 'team' ? (
                <div className="flex items-center gap-2 rounded-lg border border-[#e7e2d5]/20 bg-[#14181a]/88 px-3 py-1 shadow-lg tabular-nums">
                  <span className="font-display text-xl sm:text-2xl font-black text-sky-400">
                    {hud.teamKills.blue}
                  </span>
                  <div className="flex flex-col items-center leading-none px-1.5">
                    <span className="font-display text-lg sm:text-xl font-black tracking-wider text-[#f7f3ea]">
                      {formatClock(hud.timeRemaining)}
                    </span>
                    <span className="text-[9px] font-bold uppercase tracking-widest text-[#9c9586]">
                      to {hud.targetKills}
                    </span>
                  </div>
                  <span className="font-display text-xl sm:text-2xl font-black text-rose-400">
                    {hud.teamKills.red}
                  </span>
                </div>
              ) : (
                <div className="font-display text-2xl sm:text-3xl font-black tracking-wider text-[#f7f3ea] drop-shadow-[0_2px_6px_rgba(0,0,0,0.95)] tabular-nums">
                  {formatClock(hud.timeRemaining)}
                </div>
              )}

              {/* Live speaking names indicator (respects Team vs All voice channel) */}
              {room &&
                (() => {
                  const speakers: string[] = [];
                  if (voiceStatus.active && voiceStatus.speaking && !voiceStatus.muted) {
                    speakers.push(playerName || 'You');
                  }
                  for (const p of voicePeers) {
                    if (!p.speaking || p.muted || p.id === selfId) continue;
                    const rp = room.players.find((pl) => pl.id === p.id);
                    if (room.mode === 'team' && (voiceStatus.channel === 'team' || p.channel === 'team')) {
                      if (!hud.selfTeam || !rp?.team || rp.team !== hud.selfTeam) continue;
                    }
                    speakers.push(rp?.name || 'Mate');
                  }
                  if (speakers.length === 0) return null;
                  return (
                    <div className="flex items-center gap-1.5 rounded bg-emerald-950/88 border border-emerald-500/45 px-2 py-0.5 text-[10px] font-bold text-emerald-200">
                      <Mic className="w-3 h-3 text-emerald-400 animate-pulse" />
                      <span className="truncate max-w-[200px]">{speakers.join(', ')}</span>
                    </div>
                  );
                })()}

              {hud.killFeed.length > 0 && (
                <div className="flex flex-col items-center gap-0.5 max-w-[260px]">
                  {hud.killFeed.slice(0, 3).map((item) => (
                    <div
                      key={item.id}
                      className="animate-iron-slide rounded bg-[#14181a]/78 px-2 py-0.5 text-[11px] font-bold tracking-wide text-[#f3f0e8] whitespace-nowrap"
                    >
                      <span
                        style={{
                          color: item.killerTeam === 'blue' ? '#38bdf8' : item.killerTeam === 'red' ? '#fb7185' : item.killerColor,
                        }}
                      >
                        {item.killerName}
                      </span>
                      <span className="mx-1.5 text-[#f59e0b]">KO</span>
                      <span
                        style={{
                          color: item.victimTeam === 'blue' ? '#38bdf8' : item.victimTeam === 'red' ? '#fb7185' : item.victimColor,
                        }}
                      >
                        {item.victimName}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Top-right: compact utility controls */}
            <div className="pointer-events-auto flex items-center gap-1 sm:gap-1.5">
              {room && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      voiceRef.current?.unlockPlayback();
                      if (!voiceStatus.active) {
                        void voiceRef.current?.join(hud.matchMode === 'team' ? 'team' : 'all');
                      } else {
                        voiceRef.current?.toggleMute();
                      }
                    }}
                    className={`flex items-center gap-1 p-2 [@media(min-height:481px)]:p-2.5 sm:px-2.5 rounded-lg border text-[11px] font-bold uppercase tracking-wider cursor-pointer ${
                      voiceStatus.active && !voiceStatus.muted
                        ? voiceStatus.speaking
                          ? 'bg-emerald-950/90 border-emerald-400 text-emerald-200'
                          : 'bg-[#17261f]/90 border-emerald-500/50 text-emerald-300'
                        : 'bg-[#14181a]/82 border-[#e7e2d5]/20 text-[#b8b1a3] hover:bg-[#23292d]'
                    }`}
                    aria-label={voiceStatus.active ? (voiceStatus.muted ? 'Unmute mic' : 'Mute mic') : 'Join voice chat'}
                    title={
                      voiceStatus.error
                        ? voiceStatus.error
                        : voiceStatus.active
                        ? voiceStatus.muted
                          ? 'Unmute voice mic'
                          : 'Mute voice mic'
                        : 'Join squad voice'
                    }
                  >
                    {voiceStatus.active && !voiceStatus.muted ? (
                      <Mic className="w-4 h-4" />
                    ) : (
                      <MicOff className="w-4 h-4" />
                    )}
                    <span className="hidden md:inline">
                      {voiceStatus.active ? (voiceStatus.muted ? 'Muted' : voiceStatus.channel === 'team' ? 'Team' : 'All') : 'Voice'}
                    </span>
                  </button>
                  {voiceStatus.active && hud.matchMode === 'team' && (
                    <button
                      type="button"
                      onClick={() =>
                        voiceRef.current?.setChannel(voiceStatus.channel === 'team' ? 'all' : 'team')
                      }
                      className={`hidden sm:inline-flex px-2 py-2 [@media(min-height:481px)]:py-2.5 rounded-lg border text-[10px] font-black uppercase tracking-wider cursor-pointer ${
                        voiceStatus.channel === 'team'
                          ? 'bg-sky-950/90 border-sky-400/60 text-sky-200'
                          : 'bg-[#2a2318]/90 border-[#f59e0b]/60 text-[#fde68a]'
                      }`}
                      title="Toggle Team / All voice channel"
                    >
                      {voiceStatus.channel === 'team' ? 'TM' : 'ALL'}
                    </button>
                  )}
                </>
              )}
              <button
                type="button"
                onClick={() => setBoardOpen((v) => !v)}
                className={`p-2 [@media(min-height:481px)]:p-2.5 rounded-lg border text-[#f3f0e8] cursor-pointer ${
                  boardOpen
                    ? 'bg-[#2a2318] border-[#f59e0b]'
                    : 'bg-[#14181a]/82 border-[#e7e2d5]/20 hover:bg-[#23292d]'
                }`}
                aria-label="Toggle live scoreboard"
                title="Scoreboard (Tab)"
              >
                <Trophy className="w-4 h-4 text-[#f59e0b]" />
              </button>
              <button
                type="button"
                onClick={() => {
                  if (document.pointerLockElement) document.exitPointerLock?.();
                  setBoardOpen(false);
                  setSettingsOpen((v) => !v);
                }}
                className={`p-2 [@media(min-height:481px)]:p-2.5 rounded-lg border text-[#f3f0e8] cursor-pointer ${
                  settingsOpen
                    ? 'bg-[#2a2318] border-[#f59e0b]'
                    : 'bg-[#14181a]/82 border-[#e7e2d5]/20 hover:bg-[#23292d]'
                }`}
                aria-label="Open settings"
                title="Settings (Graphics, Daylight, Camera)"
              >
                <Settings className="w-4 h-4 text-[#f59e0b]" />
              </button>
              <button
                type="button"
                onClick={handleLeaveToTitle}
                className="p-2 [@media(min-height:481px)]:p-2.5 rounded-lg bg-[#14181a]/82 border border-[#e7e2d5]/20 text-[#f3f0e8] hover:bg-red-950/85 hover:border-red-500/50 cursor-pointer"
                aria-label="Leave match"
                title="Leave match"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Live Scoreboard Drawer */}
          {boardOpen && (
            <div className="fixed inset-x-0 top-[max(3.5rem,calc(env(safe-area-inset-top)+3rem))] z-30 flex justify-center pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] pointer-events-none">
              <div className="pointer-events-auto w-full max-w-md max-h-[calc(100dvh-env(safe-area-inset-top)-env(safe-area-inset-bottom)-5rem)] overflow-y-auto rounded-xl border border-[#f59e0b]/45 bg-[#14181a]/95 shadow-2xl">
                <div className="flex items-center justify-between border-b border-[#e7e2d5]/12 px-4 py-2.5">
                  <div className="flex items-center gap-2">
                    <Trophy className="w-4 h-4 text-[#f59e0b]" />
                    <span className="font-display text-lg font-extrabold uppercase tracking-wider">Live Standings</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setBoardOpen(false)}
                    className="p-1 rounded text-[#b8b1a3] hover:text-white cursor-pointer"
                    aria-label="Close scoreboard"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <table className="w-full text-left text-xs tabular-nums">
                  <thead>
                    <tr className="border-b border-[#e7e2d5]/10 text-[10px] font-bold uppercase tracking-wider text-[#9c9586]">
                      <th className="py-1.5 pl-4 pr-2">#</th>
                      <th className="py-1.5 pr-2">Commander</th>
                      <th className="py-1.5 px-2 text-right">K</th>
                      <th className="py-1.5 px-2 text-right">D</th>
                      <th className="py-1.5 pl-2 pr-4 text-right">PTS</th>
                    </tr>
                  </thead>
                  <tbody>
                    {hud.scoreboard.map((entry, idx) => (
                      <tr
                        key={entry.id}
                        className={`border-b border-[#e7e2d5]/6 ${entry.isSelf ? 'bg-[#2a2318] text-[#fffbeb]' : 'text-[#e2dcd0]'}`}
                      >
                        <td className="py-1.5 pl-4 pr-2 font-display text-sm font-black text-[#f59e0b]">{idx + 1}</td>
                        <td className="py-1.5 pr-2">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span
                              className="w-2.5 h-2.5 rounded-[2px] border border-black/40 shrink-0"
                              style={{ backgroundColor: entry.hullColor }}
                            />
                            <span className="font-bold truncate">{entry.name}</span>
                            {entry.team && (
                              <span
                                className={`text-[9px] font-black uppercase px-1 rounded ${
                                  entry.team === 'blue' ? 'bg-sky-500/25 text-sky-300' : 'bg-rose-500/25 text-rose-300'
                                }`}
                              >
                                {entry.team}
                              </span>
                            )}
                            {entry.isBot && <span className="text-[9px] uppercase text-[#8e887b]">AI</span>}
                          </div>
                        </td>
                        <td className="py-1.5 px-2 text-right font-bold">{entry.kills}</td>
                        <td className="py-1.5 px-2 text-right text-[#aba394]">{entry.deaths}</td>
                        <td className="py-1.5 pl-2 pr-4 text-right font-bold text-[#fbbf24]">{entry.score}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Room notice toast (e.g. host transfer) */}
          {roomNotice && (
            <div className="pointer-events-none fixed bottom-[max(5.25rem,calc(env(safe-area-inset-bottom)+4.5rem))] left-1/2 -translate-x-1/2 z-30 max-w-[85vw] rounded-lg border border-[#f59e0b]/50 bg-[#14181a]/92 px-3.5 py-1.5 text-center text-xs font-bold text-[#fde68a] shadow-lg">
              {roomNotice}
            </div>
          )}

          {/* Center-top transient action banner */}
          {hud.banner && (
            <div
              key={hud.banner.seq}
              className="pointer-events-none fixed top-[max(4.5rem,calc(env(safe-area-inset-top)+3.75rem))] left-1/2 -translate-x-1/2 z-20 text-center animate-iron-pop"
            >
              <div className="font-display text-3xl sm:text-4xl font-black uppercase tracking-wider text-[#fbbf24] drop-shadow-[0_3px_10px_rgba(0,0,0,0.95)]">
                {hud.banner.text}
              </div>
              {hud.banner.sub && (
                <div className="text-xs font-bold uppercase tracking-widest text-[#f3f0e8] drop-shadow-[0_2px_6px_rgba(0,0,0,0.95)]">
                  {hud.banner.sub}
                </div>
              )}
            </div>
          )}

          {/* Respawn countdown */}
          {!hud.alive && (
            <div className="pointer-events-none fixed inset-0 z-20 flex flex-col items-center justify-center bg-[#0d0e10]/45">
              <div className="font-display text-4xl font-black uppercase tracking-wider text-[#ef4444] drop-shadow-[0_4px_12px_rgba(0,0,0,0.95)]">
                Armor Destroyed
              </div>
              <div className="mt-1 font-display text-2xl font-bold text-[#f7f3ea] tabular-nums">
                Respawning in {Math.max(1, Math.ceil(hud.respawnIn))}
              </div>
            </div>
          )}

          {/* Tank Rush turbo edge vignette (World of Tanks Blitz boost feel) */}
          {hud.boostActive && hud.alive && (
            <div
              className="pointer-events-none fixed inset-0 z-10 transition-opacity duration-150"
              style={{
                background:
                  'radial-gradient(ellipse at center, rgba(56,189,248,0) 58%, rgba(56,189,248,0.16) 88%, rgba(14,165,233,0.28) 100%)',
              }}
            />
          )}

          {/* Bottom-center slim vehicle telemetry strip */}
          <div className="pointer-events-none fixed bottom-[max(0.45rem,env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 z-20 flex flex-col items-center gap-1 w-[172px] sm:w-[230px] md:w-[280px]">
            {hud.overchargeTimer > 0 && (
              <div className="text-[10px] font-black uppercase tracking-[0.2em] text-[#fb923c] drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)] tabular-nums">
                Overcharge {hud.overchargeTimer.toFixed(1)}s
              </div>
            )}
            <div className={`w-full rounded-md bg-[#14181a]/86 border px-2 py-1 [@media(min-height:481px)]:px-2.5 [@media(min-height:481px)]:py-1.5 space-y-1 transition-colors ${hud.boostActive ? 'border-sky-400/70' : 'border-[#e7e2d5]/20'}`}>
              <div className="flex items-center justify-between text-[10px] [@media(min-height:481px)]:text-[11px] font-bold tabular-nums">
                <span className="uppercase tracking-wider text-[#dfd8ca]">Hull</span>
                <span className={hpPct < 30 ? 'text-[#f87171]' : 'text-[#4ade80]'}>
                  {Math.max(0, Math.round(hud.hp))}/{hud.maxHp}
                </span>
                <span className={hud.boostActive ? 'text-sky-300' : 'text-[#f59e0b]'}>{hud.speedKmh} km/h</span>
              </div>
              <div className="h-2 w-full rounded-[2px] bg-[#2a2f33] overflow-hidden">
                <div
                  className={`h-full transition-[width] duration-75 ${
                    hpPct < 30 ? 'bg-[#ef4444]' : hpPct < 60 ? 'bg-[#f59e0b]' : 'bg-[#22c55e]'
                  }`}
                  style={{ width: `${hpPct}%` }}
                />
              </div>
              <div className="grid grid-cols-2 gap-1.5 pt-0.5">
                <div className="h-1 rounded-[2px] bg-[#2a2f33] overflow-hidden" title="Reload">
                  <div className="h-full bg-[#fbbf24]" style={{ width: `${reloadPct}%` }} />
                </div>
                <div className="h-1 rounded-[2px] bg-[#2a2f33] overflow-hidden" title="Boost">
                  <div className={`h-full ${hud.boostActive ? 'bg-sky-300' : 'bg-[#38bdf8]'}`} style={{ width: `${boostPct}%` }} />
                </div>
              </div>
            </div>
          </div>

          {/* Dual-thumb Android landscape controls */}
          <TankTouchControls
            visible={touchMode && hud.alive}
            cameraMode={activeCameraMode}
            reloadProgress={hud.reloadProgress}
            boostEnergy={hud.boostEnergy}
            repairCharge={hud.repairCharge}
            hp={hud.hp}
            maxHp={hud.maxHp}
            onDrive={(x, y) => engineRef.current?.setDriveInput(x, y)}
            onAimDelta={(dx, dy) => engineRef.current?.addTurretDelta(dx, dy)}
            onAimStick={(x, y, active) => engineRef.current?.setAimStick(x, y, active)}
            onFireChange={(f) => engineRef.current?.setTouchFiring(f)}
            onBoostChange={(b) => engineRef.current?.setTouchBoost(b)}
            onRepair={() => engineRef.current?.triggerRepair()}
          />

          {/* Fullscreen landscape lock prompt when phone is held vertically */}
          {isPortrait && !portraitDismissed && (
            <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#101214]/96 pl-[max(1.5rem,env(safe-area-inset-left))] pr-[max(1.5rem,env(safe-area-inset-right))] pt-[max(1.5rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))] text-center">
              <div className="w-16 h-16 rounded-2xl border-2 border-[#f59e0b] bg-[#1e1b16] flex items-center justify-center">
                <Smartphone className="w-8 h-8 text-[#f59e0b] -rotate-90" />
              </div>
              <h2 className="mt-5 font-display text-3xl font-black uppercase tracking-wide text-[#f7f3ea]">
                Rotate to Landscape
              </h2>
              <p className="mt-2 max-w-xs text-sm text-[#c7c0b2]">
                Tank Rush! is built for wide horizontal dual-thumb play. Turn your phone sideways or tap below to lock fullscreen landscape.
              </p>
              <button
                type="button"
                onClick={() => {
                  requestAndroidFullscreen();
                  setPortraitDismissed(true);
                }}
                className="mt-6 flex items-center gap-2 px-6 py-3.5 rounded-lg bg-[#f59e0b] text-[#14181a] font-display text-xl font-extrabold uppercase tracking-wider cursor-pointer"
              >
                <RotateCw className="w-5 h-5" />
                Enter Landscape Fullscreen
              </button>
              <button
                type="button"
                onClick={() => setPortraitDismissed(true)}
                className="mt-4 text-xs font-semibold uppercase tracking-wider text-[#9c9586] underline underline-offset-4 cursor-pointer"
              >
                Continue anyway
              </button>
            </div>
          )}
        </>
      )}

      {/* Landscape nudge on Title screen if opened vertically on a phone */}
      {phase === 'TITLE' && isPortrait && !portraitDismissed && (
        <div className="pointer-events-auto fixed top-[max(0.75rem,env(safe-area-inset-top))] left-1/2 -translate-x-1/2 z-40 flex items-center gap-2.5 rounded-lg bg-[#14181a]/95 border border-[#f59e0b]/55 px-3.5 py-2 shadow-xl">
          <RotateCw className="w-4 h-4 text-[#f59e0b] shrink-0" />
          <span className="text-xs font-bold uppercase tracking-wider text-[#fde68a] whitespace-nowrap">
            Best in landscape
          </span>
          <button
            type="button"
            onClick={() => {
              requestAndroidFullscreen();
              setPortraitDismissed(true);
            }}
            className="px-2.5 py-1 rounded bg-[#f59e0b] text-[10px] font-black uppercase tracking-wider text-[#14181a] cursor-pointer"
          >
            Lock
          </button>
        </div>
      )}

      {/* ROUND OVER / SCOREBOARD */}
      {phase === 'ROUND_OVER' && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#0d0e10]/85 pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] pt-[max(0.5rem,env(safe-area-inset-top))] pb-[max(0.5rem,env(safe-area-inset-bottom))]">
          <div className="w-full max-w-2xl max-h-full overflow-y-auto rounded-xl border border-[#f59e0b]/40 bg-[#14181a] text-[#f3f0e8] shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#e7e2d5]/12 px-5 py-4">
              <div className="flex items-center gap-3">
                <Trophy className="w-7 h-7 text-[#f59e0b]" />
                <div>
                  <h2 className="font-display text-3xl font-black uppercase tracking-wide leading-none">
                    {roundMeta.mode === 'team'
                      ? roundMeta.winningTeam === 'blue'
                        ? 'Blue Team Victory'
                        : roundMeta.winningTeam === 'red'
                        ? 'Red Team Victory'
                        : 'Draw Battle'
                      : results[0]?.isSelf
                      ? 'Victory'
                      : 'Battle Complete'}
                  </h2>
                  <div className="mt-0.5 text-xs font-semibold uppercase tracking-wider text-[#b8b1a3]">
                    {roundMeta.mode === 'team'
                      ? `Blue ${roundMeta.teamKills.blue} — ${roundMeta.teamKills.red} Red`
                      : results[0]
                      ? `Top Commander: ${results[0].name}`
                      : 'Final Standings'}
                  </div>
                </div>
              </div>
              <span className="font-display text-xl font-extrabold text-[#f59e0b] tabular-nums">
                {results.find((r) => r.isSelf)?.kills ?? hud.kills} Kills
              </span>
            </div>

            <div className="p-4 sm:p-5 space-y-4">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm tabular-nums">
                  <thead>
                    <tr className="border-b border-[#e7e2d5]/12 text-[11px] font-bold uppercase tracking-wider text-[#9c9586]">
                      <th className="py-2 pr-2">#</th>
                      <th className="py-2 pr-2">Commander</th>
                      <th className="py-2 px-2 text-right">K</th>
                      <th className="py-2 px-2 text-right">D</th>
                      <th className="py-2 px-2 text-right">DMG</th>
                      <th className="py-2 pl-2 text-right">Score</th>
                    </tr>
                  </thead>
                  <tbody>
                    {results.map((entry, idx) => (
                      <tr
                        key={entry.id}
                        className={`border-b border-[#e7e2d5]/8 ${
                          entry.isSelf ? 'bg-[#2a2318] text-[#fffbeb]' : 'text-[#e2dcd0]'
                        }`}
                      >
                        <td className="py-2.5 pr-2 font-display text-lg font-black text-[#f59e0b]">{idx + 1}</td>
                        <td className="py-2.5 pr-2">
                          <div className="flex items-center gap-2">
                            <span
                              className="w-3 h-3 rounded-[2px] border border-black/40 shrink-0"
                              style={{ backgroundColor: entry.hullColor }}
                            />
                            <span className="font-bold">{entry.name}</span>
                            {entry.team && (
                              <span
                                className={`text-[9px] font-black uppercase px-1.5 py-0.5 rounded ${
                                  entry.team === 'blue' ? 'bg-sky-500/25 text-sky-300' : 'bg-rose-500/25 text-rose-300'
                                }`}
                              >
                                {entry.team}
                              </span>
                            )}
                            {entry.isSelf && (
                              <span className="text-[10px] font-bold uppercase text-[#fbbf24]">You</span>
                            )}
                            {entry.isBot && (
                              <span className="text-[10px] font-semibold uppercase text-[#8e887b]">AI</span>
                            )}
                          </div>
                        </td>
                        <td className="py-2.5 px-2 text-right font-bold">{entry.kills}</td>
                        <td className="py-2.5 px-2 text-right text-[#aba394]">{entry.deaths}</td>
                        <td className="py-2.5 px-2 text-right text-[#aba394]">{Math.round(entry.damageDealt)}</td>
                        <td className="py-2.5 pl-2 text-right font-bold text-[#fbbf24]">{entry.score}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={handleLeaveToTitle}
                  className="px-4 py-2.5 rounded-lg border border-[#e7e2d5]/20 bg-[#1d2226] text-xs font-bold uppercase tracking-wider text-[#dfd8ca] hover:bg-[#2a3137] cursor-pointer"
                >
                  Title
                </button>
                {room ? (
                  isRoomHost ? (
                    <button
                      type="button"
                      onClick={() => {
                        mpRef.current?.returnToLobby();
                        setMpOpen(false);
                      }}
                      className="flex items-center gap-2 px-6 py-2.5 rounded-lg bg-[#f59e0b] text-[#14181a] font-display text-lg font-extrabold uppercase tracking-wider hover:bg-[#fbbf24] cursor-pointer"
                    >
                      <Users className="w-4 h-4" />
                      Back to Lobby
                    </button>
                  ) : (
                    <span className="px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-[#b8b1a3]">
                      Waiting for host to start next match
                    </span>
                  )
                ) : (
                  <button
                    type="button"
                    onClick={handlePlaySolo}
                    className="flex items-center gap-2 px-6 py-2.5 rounded-lg bg-[#f59e0b] text-[#14181a] font-display text-lg font-extrabold uppercase tracking-wider hover:bg-[#fbbf24] cursor-pointer"
                  >
                    <RotateCcw className="w-4 h-4" />
                    Play Again
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* CUSTOMIZE GARAGE MODAL */}
      <CustomizeModal
        open={customizeOpen}
        initialTab={customizeTab}
        playerName={playerName}
        loadoutId={loadoutId}
        paintId={paintId}
        mapId={mapId}
        upgrades={upgrades}
        onNameChange={handleNameChange}
        onLoadoutChange={handleLoadoutChange}
        onPaintChange={handlePaintChange}
        onMapChange={handleMapChange}
        onUpgradesChange={handleUpgradesChange}
        onClose={() => setCustomizeOpen(false)}
      />

      {/* MULTIPLAYER MODAL */}
      <MultiplayerModal
        open={mpOpen}
        connected={connected}
        pingMs={pingMs}
        room={room}
        selfId={selfId}
        error={mpError}
        notice={roomNotice}
        playerName={playerName}
        loadoutId={loadoutId}
        paintId={paintId}
        mapId={mapId}
        mode={matchModePref}
        teamSize={teamSizePref}
        upgrades={upgrades}
        serverUrl={serverUrl}
        initialJoinCode={initialJoinCode}
        voiceStatus={voiceStatus}
        voicePeers={voicePeers}
        onNameChange={handleNameChange}
        onLoadoutChange={handleLoadoutChange}
        onPaintChange={handlePaintChange}
        onMapChange={(nextMap) => handleMapChange(nextMap)}
        onModeChange={(nextMode) => setMatchModePref(nextMode)}
        onTeamSizeChange={handleTeamSizeChange}
        onServerUrlSave={handleServerUrlSave}
        onReconnect={() => {
          setMpError(null);
          mpRef.current?.reconnectNow();
        }}
        onCreateRoom={(createMapId, createMode, createTeamSize) => {
          setMpError(null);
          handleMapChange(createMapId, false);
          optimisticMapRef.current = { roomCode: null, mapId: createMapId, until: Date.now() + 2000 };
          mpRef.current?.createRoom(
            playerName.trim() || 'Ranger',
            loadoutId,
            selectedPaint.hullColor,
            createMapId,
            createMode,
            createTeamSize,
            upgrades,
          );
        }}
        onJoinRoom={(code) => {
          setMpError(null);
          if (roomRef.current && roomRef.current.code !== code) {
            voiceRef.current?.leave(true);
            setVoicePeers([]);
          }
          lastRoomCodeRef.current = null;
          lastSettingsVersionRef.current = -1;
          optimisticMapRef.current = null;
          mpRef.current?.joinRoom(
            code,
            playerName.trim() || 'Ranger',
            loadoutId,
            selectedPaint.hullColor,
            upgrades,
          );
        }}
        onSwitchTeam={(team) => {
          mpRef.current?.switchTeam(team);
        }}
        onBalanceTeams={() => {
          mpRef.current?.balanceTeams();
        }}
        onUpdateSettings={(settings) => {
          if (settings.mapId) {
            setMapId(settings.mapId);
            mapIdRef.current = settings.mapId;
            optimisticMapRef.current = { roomCode: roomRef.current?.code ?? null, mapId: settings.mapId, until: Date.now() + 1800 };
            try {
              localStorage.setItem('ironjaw_map', settings.mapId);
            } catch {
              // ignore
            }
            engineRef.current?.setMap(settings.mapId);
          }
          if (settings.teamSize) {
            handleTeamSizeChange(settings.teamSize);
          }
          setRoom((prev) =>
            prev
              ? {
                  ...prev,
                  ...(settings.mapId ? { mapId: settings.mapId } : {}),
                  ...(settings.mode ? { mode: settings.mode } : {}),
                  ...(settings.teamSize ? { teamSize: settings.teamSize } : {}),
                  ...(settings.fillBots !== undefined ? { fillBots: settings.fillBots } : {}),
                  ...(settings.targetKills !== undefined ? { targetKills: settings.targetKills } : {}),
                }
              : prev,
          );
          if (roomRef.current) {
            roomRef.current = {
              ...roomRef.current,
              ...(settings.mapId ? { mapId: settings.mapId } : {}),
              ...(settings.mode ? { mode: settings.mode } : {}),
              ...(settings.teamSize ? { teamSize: settings.teamSize } : {}),
              ...(settings.fillBots !== undefined ? { fillBots: settings.fillBots } : {}),
              ...(settings.targetKills !== undefined ? { targetKills: settings.targetKills } : {}),
            };
          }
          mpRef.current?.updateSettings(settings);
        }}
        onVoiceJoin={(channel) => {
          voiceRef.current?.unlockPlayback();
          void voiceRef.current?.join(channel);
        }}
        onVoiceLeave={() => {
          voiceRef.current?.leave(true);
        }}
        onVoiceToggleMute={() => {
          voiceRef.current?.unlockPlayback();
          voiceRef.current?.toggleMute();
        }}
        onVoiceChannelChange={(channel) => {
          voiceRef.current?.setChannel(channel);
        }}
        onOpenVoiceTest={() => setVoiceTestOpen(true)}
        onLeaveRoom={() => {
          voiceRef.current?.leave(true);
          setVoicePeers([]);
          mpRef.current?.leaveRoom();
          setRoom(null);
          roomRef.current = null;
          lastRoomCodeRef.current = null;
          lastSettingsVersionRef.current = -1;
          optimisticMapRef.current = null;
          prevRoomPlayerIdsRef.current = new Set();
          setPendingTeamInviteUid(null);
          setInvitedUids(new Set());
          setMpError(null);
          setRoomNotice(null);
          setCountdownNum(null);
          if (phase === 'LOBBY') {
            engineRef.current?.setPhase('TITLE');
          }
        }}
        onStartMatch={() => {
          requestAndroidFullscreen();
          mpRef.current?.startMatch();
        }}
        onClose={() => {
          setMpOpen(false);
          if (phase === 'LOBBY') {
            engineRef.current?.setPhase('TITLE');
          }
        }}
      />
      <SettingsModal
        open={settingsOpen}
        quality={quality}
        lighting={lighting}
        cameraMode={activeCameraMode}
        muted={muted}
        sfxVolume={sfxVolume}
        invitePopupsEnabled={invitePopupsEnabled}
        showFps={showFps}
        fps={showFps ? hud?.fps : undefined}
        onQualityChange={handleQualityChange}
        onLightingChange={handleLightingChange}
        onCameraChange={handleCameraChange}
        onToggleMute={handleToggleMute}
        onSfxVolumeChange={handleSfxVolumeChange}
        onToggleInvitePopups={handleToggleInvitePopups}
        onToggleShowFps={handleToggleShowFps}
        onOpenVoiceTest={() => setVoiceTestOpen(true)}
        onClose={() => setSettingsOpen(false)}
      />
      <VoiceTestModal
        open={voiceTestOpen}
        players={room?.players || []}
        getDiagnostics={() => voiceRef.current?.getDiagnostics() || null}
        onPlayTestSound={() =>
          voiceRef.current?.playTestSound() ||
          Promise.resolve({ ok: false, state: 'unavailable', sampleRate: 0, error: 'Voice manager unavailable.' })
        }
        onStartMicTest={() => voiceRef.current?.startMicTest() || Promise.resolve()}
        onStopMicTest={() => voiceRef.current?.stopMicTest()}
        onToggleForceRelay={(enabled) => voiceRef.current?.setForceRelay(enabled)}
        onUnlockAudio={() => voiceRef.current?.unlockPlayback()}
        onClose={() => setVoiceTestOpen(false)}
      />
    </div>
  );
}
