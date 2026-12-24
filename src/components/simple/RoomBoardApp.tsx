import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import {
  ArrowLeft,
  BedDouble,
  BellOff,
  BellRing,
  Building2,
  CalendarClock,
  Check,
  ChevronRight,
  Clock,
  Cloud,
  Coffee,
  History,
  Home,
  Lock,
  LogOut,
  MessageCircle,
  MessageSquare,
  MoreHorizontal,
  Pencil,
  Phone,
  Plus,
  Printer,
  QrCode,
  Search,
  Settings,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Volume2,
  VolumeX,
  Wallet,
  Waves,
  Wrench,
  X,
} from 'lucide-react';
import {
  isAlarmRinging,
  playGentleReminder,
  playTimeUpAlarm,
  startContinuousAlarm,
  stopContinuousAlarm,
  unlockAudio,
} from '../../lib/alarmSound';
import {
  DomainBinding,
  GLOBAL_WORKSPACE_KEY,
  GuestExtensionRequest,
  HotelMember,
  SyncCollectionName,
  SyncDiffCache,
  bindDomainToHotel,
  buildGuestStayUrl,
  createSyncDiffCache,
  deleteGuestExtensionRequest,
  getCurrentDomainHostname,
  getCurrentDomainKey,
  mirrorPublicGalleryImage,
  publishPublicStayPass,
  pullHotelWorkspace,
  pushHotelWorkspace,
  pushHotelWorkspaceDiff,
  removeHotelMember,
  requestHotelAccess,
  signInHotelCloud,
  signOutHotelCloud,
  subscribeDomainBinding,
  subscribeHotelGallery,
  subscribeHotelMembers,
  subscribeHotelWorkspace,
  subscribeIncomingExtensionRequests,
  subscribeIncomingPublicRequests,
  subscribeMyMembership,
  subscribePublicHotelCatalog,
  updateHotelMemberRole,
  uploadHotelGalleryImage,
} from '../../lib/cloudSync';
import {
  CustomGalleryImage,
  extractCustomImageId,
  isCustomImageRef,
  loadCustomGalleryImages,
  saveCustomGalleryImage,
} from '../../lib/customGallery';
import { auth, isBootstrapAdminEmail, isFirestoreUnavailableError } from '../../lib/firebase';
import { formatFCFA, formatTimeShort, safeId } from '../../lib/format';
import { getSessionPinUnlocked, setSessionPinUnlocked } from '../../lib/pinAuth';
import {
  buildSmsHref,
  buildSmsReminderMessage,
  fetchSmsGatewayStatus,
  getSmsLeadMinutes,
  sendSmsViaGateway,
} from '../../lib/smsReminder';
import { BRAND_IMAGES } from '../../lib/seedData';
import {
  ActiveStay,
  AuditLogCategory,
  CashShift,
  ClientProfile,
  ExpenseItem,
  FneInvoiceType,
  PaymentMethodSimple,
  PoolSpaceSettings,
  SimpleReservation,
  SimpleRoom,
  SimpleSettings,
  SimpleState,
  SimpleUnitType,
  StaffMember,
  StayConsumption,
  StockProduct,
  buildClientDirectory,
  buildReminderWhatsAppMessage,
  buildTelHref,
  buildWhatsAppHref,
  calculateRoomPrice,
  computeAdjustedRoomPrice,
  createAuditEntry,
  formatFneReference,
  formatEntryUnitLabel,
  formatTimerHMS,
  generateGuestToken,
  generateReceiptNumber,
  getBalanceBreakdown,
  getStaffRoleLabel,
  isSameLocalDay,
  loadSimpleState,
  parseBackupJson,
  saveSimpleState,
  sumConsumptions,
} from '../../lib/simpleStore';
import { AdminDashboardOverview } from './AdminDashboardOverview';
import { CashRegisterView } from './CashRegisterView';
import { CheckInDialog } from './CheckInDialog';
import { InstallAppMobileBar, OfflineBadge } from './InstallAppBanner';
import { GuestStayPage } from './GuestStayPage';
import { MoneyInput } from './MoneyInput';
import { PoolSpaceView } from './PoolSpaceView';
import { PublicBookingPage } from './PublicBookingPage';
import { RoomEditorModal } from './RoomEditorModal';
import { SimpleHistoryView } from './SimpleHistoryView';
import { ActiveStaffSession, SimplePinGate } from './SimplePinGate';
import { ReceiptData, SimpleReceiptModal } from './SimpleReceiptModal';
import { SimpleReservationsView } from './SimpleReservationsView';
import { SimpleSettingsView } from './SimpleSettingsView';
import { StayEditModal } from './StayEditModal';
import { TimeUpAlertOverlay } from './TimeUpAlertOverlay';
import { UnitQrCodesModal } from './UnitQrCodesModal';
import {
  ScanPreferences,
  findUnitByScannedCode,
  getDurationLabelForMinutes,
  loadScanPreferences,
  saveScanPreferences,
} from '../../lib/unitBarcode';

type ViewTab =
  | 'home'
  | 'rooms'
  | 'apartments'
  | 'pool'
  | 'reservations'
  | 'cash'
  | 'history'
  | 'settings';
type FilterMode = 'all' | 'libre' | 'occupee' | 'overdue' | 'a_nettoyer' | 'maintenance';

const STAFF_SESSION_KEY = 'lecrin_staff_session_v1';
const DEFAULT_STAFF_SESSION: ActiveStaffSession = {
  id: 'admin-default',
  name: 'Admin',
  role: 'gerant',
};

function loadStaffSession(): ActiveStaffSession {
  try {
    const raw = sessionStorage.getItem(STAFF_SESSION_KEY);
    if (!raw) return DEFAULT_STAFF_SESSION;
    const parsed = JSON.parse(raw) as Partial<ActiveStaffSession>;
    if (
      parsed &&
      typeof parsed.id === 'string' &&
      typeof parsed.name === 'string' &&
      (parsed.role === 'gerant' || parsed.role === 'reception' || parsed.role === 'menage')
    ) {
      const validServices = Array.isArray(parsed.allowedServices)
        ? parsed.allowedServices.filter(
            (s): s is 'rooms' | 'apartments' | 'pool' =>
              s === 'rooms' || s === 'apartments' || s === 'pool'
          )
        : undefined;
      return {
        id: parsed.id,
        name: parsed.name,
        role: parsed.role,
        ...(validServices && validServices.length > 0 ? { allowedServices: validServices } : {}),
      };
    }
  } catch {
    // ignore storage errors
  }
  return DEFAULT_STAFF_SESSION;
}

function saveStaffSession(session: ActiveStaffSession): void {
  try {
    sessionStorage.setItem(STAFF_SESSION_KEY, JSON.stringify(session));
  } catch {
    // ignore storage errors
  }
}

interface InlineToast {
  id: string;
  text: string;
  tone: 'ok' | 'err' | 'warn';
  action?: { label: string; onClick: () => void };
}

const SHARED_TARGET_KEY = 'lecrin_shared_target_hotel_v1';
const CORE_SERVER_COLS: SyncCollectionName[] = [
  'rooms',
  'stays',
  'reservations',
  'history',
  'expenses',
  'shifts',
  'clients',
];

export function RoomBoardApp() {
  const [state, setState] = useState<SimpleState>(() => loadSimpleState());
  const [domainHostname] = useState<string>(() => getCurrentDomainHostname());
  const [domainKey] = useState<string>(() => getCurrentDomainKey());
  const [domainBinding, setDomainBinding] = useState<DomainBinding | null>(null);
  const [domainBindingState, setDomainBindingState] = useState<
    'loading' | 'found' | 'missing' | 'error'
  >('loading');
  const [explicitUrlHotelId] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    const params = new URLSearchParams(window.location.search);
    const fromUrl = params.get('h');
    if (!fromUrl) return null;
    const isPublic = params.get('reserver') === '1' || params.get('suivi') === '1';
    if (!isPublic) {
      try {
        localStorage.setItem(SHARED_TARGET_KEY, fromUrl);
        sessionStorage.setItem(SHARED_TARGET_KEY, fromUrl);
      } catch {
        // ignore
      }
    }
    return fromUrl;
  });
  const [savedTargetHotelId, setSavedTargetHotelId] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    try {
      return (
        localStorage.getItem(SHARED_TARGET_KEY) || sessionStorage.getItem(SHARED_TARGET_KEY)
      );
    } catch {
      return null;
    }
  });
  const [publicView, setPublicView] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('reserver') === '1';
  });
  const [staffSession, setStaffSession] = useState<ActiveStaffSession>(() => loadStaffSession());
  const [unlocked, setUnlocked] = useState<boolean>(() => {
    const initial = loadSimpleState();
    return !initial.settings.pinEnabled || getSessionPinUnlocked();
  });
  const [cloudUserUid, setCloudUserUid] = useState<string | null>(null);
  const [cloudUserEmail, setCloudUserEmail] = useState<string | null>(null);
  const [cloudUserVerified, setCloudUserVerified] = useState<boolean>(false);
  const [cloudSyncing, setCloudSyncing] = useState(false);
  const [cloudLiveActive, setCloudLiveActive] = useState(false);
  const [cloudOffline, setCloudOffline] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [publicLiveRoomsActive, setPublicLiveRoomsActive] = useState(false);
  const [cloudMembers, setCloudMembers] = useState<HotelMember[]>([]);
  const [myMembership, setMyMembership] = useState<HotelMember | null | 'loading' | 'unavailable'>(
    null
  );
  const [isGuestTrackingView] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('suivi') === '1';
  });
  const [pendingExtRequests, setPendingExtRequests] = useState<GuestExtensionRequest[]>([]);
  const knownPendingExtIdsRef = useRef<Set<string>>(new Set());
  const syncCacheRef = useRef<SyncDiffCache | null>(null);
  const liveReadyRef = useRef(false);
  const cloudWorkspaceExistsRef = useRef(false);
  const workspaceServerSeenRef = useRef(false);
  const initialServerColsRef = useRef<Set<SyncCollectionName>>(new Set());
  const stateRef = useRef(state);
  const knownPendingMembersRef = useRef<Set<string>>(new Set());
  const cloudSyncErrorShownRef = useRef(false);
  const applyingExternalStorageRef = useRef(false);
  const [tab, setTab] = useState<ViewTab>(() => {
    const initial = loadSimpleState();
    const isAutoUnlocked = !initial.settings.pinEnabled || getSessionPinUnlocked();
    const sess = loadStaffSession();
    if (isAutoUnlocked && sess.role === 'menage') return 'rooms';
    return 'home';
  });
  const [filter, setFilter] = useState<FilterMode>('all');
  const [roomSearch, setRoomSearch] = useState('');
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [checkInOpen, setCheckInOpen] = useState(false);
  const [preselectedRoomId, setPreselectedRoomId] = useState<string | null>(null);
  const [roomEditorOpen, setRoomEditorOpen] = useState(false);
  const [editingRoom, setEditingRoom] = useState<SimpleRoom | null>(null);
  const [editorDefaultUnitType, setEditorDefaultUnitType] = useState<SimpleUnitType>('chambre');
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [scanPrefs, setScanPrefs] = useState<ScanPreferences>(() => loadScanPreferences());
  const scanPrefsRef = useRef<ScanPreferences>(scanPrefs);
  scanPrefsRef.current = scanPrefs;
  const [focusRoomPrice, setFocusRoomPrice] = useState(false);
  const [stayToEdit, setStayToEdit] = useState<ActiveStay | null>(null);
  const [inlinePriceRoomId, setInlinePriceRoomId] = useState<string | null>(null);
  const [inlinePriceDraft, setInlinePriceDraft] = useState('');
  const [inlineAutoRecalc, setInlineAutoRecalc] = useState(true);
  const inlinePriceInputRef = useRef<HTMLInputElement | null>(null);
  const [activeReceipt, setActiveReceipt] = useState<ReceiptData | null>(null);
  const [customImages, setCustomImages] = useState<CustomGalleryImage[]>([]);
  const customImagesRef = useRef<CustomGalleryImage[]>([]);
  const uploadedGalleryIdsRef = useRef<Set<string>>(new Set());
  const mirroredPublicGalleryRef = useRef<Set<string>>(new Set());
  const [toasts, setToasts] = useState<InlineToast[]>([]);
  const lastAlarmRef = useRef<Map<string, number>>(new Map());
  const preAlertedRef = useRef<Set<string>>(new Set());
  const smsAttemptedRef = useRef<Set<string>>(new Set());
  const [smsGatewayReady, setSmsGatewayReady] = useState(false);
  const wakeLockRef = useRef<{ release: () => Promise<void> } | null>(null);

  useEffect(() => {
    let active = true;
    fetchSmsGatewayStatus().then((st) => {
      if (active) setSmsGatewayReady(st.configured);
    });
    return () => {
      active = false;
    };
  }, []);

  const isManager = !state.settings.pinEnabled || staffSession.role === 'gerant';
  const isHousekeeping = state.settings.pinEnabled && staffSession.role === 'menage';
  const validAllowedServices = (
    staffSession.allowedServices || []
  ).filter(
    (s): s is 'rooms' | 'apartments' | 'pool' =>
      s === 'rooms' || s === 'apartments' || s === 'pool'
  );
  const restrictedServices =
    !isManager && !isHousekeeping && validAllowedServices.length > 0
      ? validAllowedServices
      : null;
  const isSingleServiceStaff = Boolean(restrictedServices && restrictedServices.length === 1);
  const canAccessService = (svc: 'rooms' | 'apartments' | 'pool') =>
    !restrictedServices || restrictedServices.includes(svc);

  const pushToast = useCallback(
    (
      text: string,
      tone: InlineToast['tone'] = 'ok',
      action?: InlineToast['action']
    ) => {
      const id = safeId('t');
      setToasts((prev) => [...prev.slice(-2), { id, text, tone, action }]);
      setTimeout(
        () => {
          setToasts((prev) => prev.filter((item) => item.id !== id));
        },
        action ? 6500 : 3800
      );
    },
    []
  );

  // Keep live refs for debounced auto-sync and gallery sync
  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  useEffect(() => {
    customImagesRef.current = customImages;
  }, [customImages]);

  // Persist every state change automatically on this device
  useEffect(() => {
    if (applyingExternalStorageRef.current) {
      applyingExternalStorageRef.current = false;
      return;
    }
    saveSimpleState(state);
  }, [state]);

  // Same-device cross-tab sync when operating locally before Google sign-in
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== 'lecrin_simple_board_v1' || !e.newValue) return;
      if (liveReadyRef.current) return;
      try {
        const next = loadSimpleState();
        applyingExternalStorageRef.current = true;
        setState(next);
      } catch {
        // ignore malformed storage event
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  // Load user-uploaded custom images from IndexedDB
  useEffect(() => {
    let active = true;
    loadCustomGalleryImages().then((imgs) => {
      if (active) setCustomImages(imgs);
    });
    return () => {
      active = false;
    };
  }, []);

  // Stop alarm cleanly on unmount
  useEffect(() => {
    return () => stopContinuousAlarm();
  }, []);

  // Unlock Web Audio on first user interaction anywhere
  useEffect(() => {
    const onFirstTouch = () => {
      unlockAudio();
      window.removeEventListener('pointerdown', onFirstTouch);
    };
    window.addEventListener('pointerdown', onFirstTouch, { once: true });
    return () => window.removeEventListener('pointerdown', onFirstTouch);
  }, []);

  // 1-second master clock driving all live countdowns and expiration alerts
  useEffect(() => {
    const interval = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  // Screen Wake Lock to keep reception tablet/phone awake while monitoring timers
  useEffect(() => {
    if (!state.settings.wakeLockEnabled) {
      if (wakeLockRef.current) {
        wakeLockRef.current.release().catch(() => {});
        wakeLockRef.current = null;
      }
      return;
    }

    let cancelled = false;
    const nav = navigator as Navigator & {
      wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> };
    };

    const requestLock = async () => {
      if (!nav.wakeLock || document.visibilityState !== 'visible' || cancelled) return;
      try {
        const sentinel = await nav.wakeLock.request('screen');
        if (cancelled) {
          sentinel.release().catch(() => {});
        } else {
          wakeLockRef.current = sentinel;
        }
      } catch {
        // Unsupported or blocked by battery saver / iframe policy
      }
    };

    requestLock();
    const onVisibility = () => {
      if (document.visibilityState === 'visible') requestLock();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisibility);
      if (wakeLockRef.current) {
        wakeLockRef.current.release().catch(() => {});
        wakeLockRef.current = null;
      }
    };
  }, [state.settings.wakeLockEnabled]);

  // Subscribe in real time to the canonical hotel bound to this domain (even before login)
  useEffect(() => {
    if (isGuestTrackingView) return;
    let cancelled = false;
    const unsub = subscribeDomainBinding(
      domainKey,
      (binding, meta) => {
        if (cancelled) return;
        if (binding) {
          setDomainBinding(binding);
          setDomainBindingState('found');
          if (!explicitUrlHotelId && !publicView) {
            setSavedTargetHotelId(binding.hotelId);
            try {
              localStorage.setItem(SHARED_TARGET_KEY, binding.hotelId);
              sessionStorage.setItem(SHARED_TARGET_KEY, binding.hotelId);
            } catch {
              // ignore storage errors
            }
          }
          return;
        }
        // Wait for server confirmation before declaring domain unbound
        if (!meta.fromCache) {
          setDomainBinding(null);
          setDomainBindingState('missing');
        }
      },
      () => {
        if (cancelled) return;
        setDomainBindingState('error');
      }
    );
    return () => {
      cancelled = true;
      unsub();
    };
  }, [domainKey, explicitUrlHotelId, publicView, isGuestTrackingView]);

  // Firebase Auth listener
  useEffect(() => {
    const unsubAuth = onAuthStateChanged(auth, (user) => {
      if (!user) {
        setCloudUserUid(null);
        setCloudUserEmail(null);
        setCloudUserVerified(false);
        setCloudLiveActive(false);
        setCloudMembers([]);
        setMyMembership(null);
        syncCacheRef.current = null;
        liveReadyRef.current = false;
        return;
      }
      setCloudUserUid(user.uid);
      setCloudUserEmail(user.email || user.displayName || 'Compte connecté');
      setCloudUserVerified(Boolean(user.emailVerified));
    });
    return () => {
      unsubAuth();
    };
  }, []);

  const isCloudBootstrapAdmin = Boolean(cloudUserVerified && isBootstrapAdminEmail(cloudUserEmail));
  const targetSharedHotelId = explicitUrlHotelId || domainBinding?.hotelId || savedTargetHotelId;
  const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;

  // Wait for domain server check when online and no explicit ?h= param is present so a second
  // device never accidentally creates a separate workspace before discovering the domain binding.
  const waitingForDomainCheck = Boolean(
    !publicView &&
      !isOffline &&
      cloudUserUid &&
      !explicitUrlHotelId &&
      domainBindingState === 'loading'
  );

  // Determine whether this device targets its own workspace or the shared domain hotel
  const isJoiningSharedHotel = Boolean(
    !publicView &&
      cloudUserUid &&
      targetSharedHotelId &&
      targetSharedHotelId !== cloudUserUid &&
      !isCloudBootstrapAdmin
  );
  const sharedAccessApproved =
    isJoiningSharedHotel &&
    myMembership !== null &&
    myMembership !== 'loading' &&
    myMembership !== 'unavailable' &&
    (myMembership.role === 'reception' || myMembership.role === 'gerant');
  const activeHotelId = publicView || waitingForDomainCheck
    ? null
    : cloudUserUid
    ? isJoiningSharedHotel
      ? sharedAccessApproved
        ? targetSharedHotelId
        : null
      : targetSharedHotelId || cloudUserUid
    : null;
  const cloudIsOwner = Boolean(
    activeHotelId && cloudUserUid && (activeHotelId === cloudUserUid || isCloudBootstrapAdmin)
  );
  const cloudCanManage =
    cloudIsOwner ||
    (myMembership !== null &&
      myMembership !== 'loading' &&
      myMembership !== 'unavailable' &&
      myMembership.role === 'gerant');

  // When joining another Google account's hotel on this domain, subscribe to membership approval status
  useEffect(() => {
    if (!isJoiningSharedHotel || !cloudUserUid || !targetSharedHotelId) {
      setMyMembership(null);
      return;
    }
    setMyMembership('loading');
    const unsub = subscribeMyMembership(
      targetSharedHotelId,
      cloudUserUid,
      (member) => setMyMembership(member),
      () => setMyMembership('unavailable')
    );
    return () => unsub();
  }, [isJoiningSharedHotel, cloudUserUid, targetSharedHotelId]);

  // Immediate zero-click live room board sync (read-only non-PII catalog) so phone,
  // computer, and AI Studio display the exact same live room statuses & rates on open,
  // even before the device completes its one-time Google sign-in.
  useEffect(() => {
    if (publicView || isGuestTrackingView || activeHotelId || !targetSharedHotelId) {
      setPublicLiveRoomsActive(false);
      return;
    }
    const unsub = subscribePublicHotelCatalog(targetSharedHotelId, {
      onHotelMeta: (meta) => {
        setState((prev) => ({
          ...prev,
          settings: {
            ...prev.settings,
            hotelName: meta.hotelName || prev.settings.hotelName,
            hotelPhone: meta.hotelPhone || prev.settings.hotelPhone,
            hotelAddress: meta.hotelAddress || prev.settings.hotelAddress,
            cloudHotelId: meta.hotelId,
          },
        }));
      },
      onRooms: (pubRooms) => {
        if (pubRooms.length === 0) return;
        setPublicLiveRoomsActive(true);
        setState((prev) => {
          const existingById = new Map(prev.rooms.map((r) => [r.id, r]));
          const merged = pubRooms.map((pr) => {
            const existing = existingById.get(pr.id);
            if (!existing) return pr;
            return {
              ...pr,
              imageUrl: isCustomImageRef(existing.imageUrl) ? existing.imageUrl : pr.imageUrl,
              ...(existing.notes ? { notes: existing.notes } : {}),
              ...(existing.cleaningAssignedTo
                ? { cleaningAssignedTo: existing.cleaningAssignedTo }
                : {}),
              ...(existing.cleaningStartedAt
                ? { cleaningStartedAt: existing.cleaningStartedAt }
                : {}),
              ...(existing.cleaningTargetMinutes
                ? { cleaningTargetMinutes: existing.cleaningTargetMinutes }
                : {}),
            };
          });
          return { ...prev, rooms: merged };
        });
      },
    });
    return () => unsub();
  }, [publicView, isGuestTrackingView, activeHotelId, targetSharedHotelId]);

  // Auto-bind the single global workspace key (`domains/primary`) so phone,
  // computer, Vercel, and AI Studio all converge on the exact same live hotel.
  const autoBindAttemptedRef = useRef<string | null>(null);
  useEffect(() => {
    if (!activeHotelId || !cloudLiveActive || !isCloudBootstrapAdmin) return;
    const isUnboundPrimary =
      domainKey === GLOBAL_WORKSPACE_KEY &&
      (!domainBinding || domainBinding.domainKey !== GLOBAL_WORKSPACE_KEY);
    if (!isUnboundPrimary && (domainBindingState !== 'missing' || domainBinding)) return;
    const attemptKey = `${domainKey}:${activeHotelId}`;
    if (autoBindAttemptedRef.current === attemptKey) return;
    autoBindAttemptedRef.current = attemptKey;
    bindDomainToHotel({
      domainKey,
      hostname: domainHostname || 'hotelsk-topaz.vercel.app',
      hotelId: activeHotelId,
      hotelName: stateRef.current.settings.hotelName,
    }).catch(() => {
      autoBindAttemptedRef.current = null;
    });
  }, [
    activeHotelId,
    cloudLiveActive,
    isCloudBootstrapAdmin,
    domainBindingState,
    domainBinding,
    domainKey,
    domainHostname,
  ]);

  // Real-time workspace subscription (onSnapshot) across all connected devices
  useEffect(() => {
    if (!activeHotelId) {
      setCloudLiveActive(false);
      liveReadyRef.current = false;
      syncCacheRef.current = null;
      return;
    }

    cloudSyncErrorShownRef.current = false;
    liveReadyRef.current = false;
    cloudWorkspaceExistsRef.current = false;
    workspaceServerSeenRef.current = false;
    initialServerColsRef.current = new Set();
    const cache = createSyncDiffCache(activeHotelId);
    syncCacheRef.current = cache;

    const maybeUnlockAutoPush = () => {
      if (liveReadyRef.current) return;
      if (!workspaceServerSeenRef.current || !cloudWorkspaceExistsRef.current) return;
      const allCoreSeen = CORE_SERVER_COLS.every((col) =>
        initialServerColsRef.current.has(col)
      );
      if (allCoreSeen) {
        liveReadyRef.current = true;
        setCloudLiveActive(true);
      }
    };

    setState((prev) =>
      prev.settings.cloudHotelId === activeHotelId
        ? prev
        : { ...prev, settings: { ...prev.settings, cloudHotelId: activeHotelId } }
    );

    const unsubWorkspace = subscribeHotelWorkspace(activeHotelId, cache, {
      onWorkspaceSettings: (patch, exists, meta) => {
        if (!exists) {
          // Never treat an empty local IndexedDB cache as a missing server workspace!
          if (meta.fromCache) return;
          workspaceServerSeenRef.current = true;
          cloudWorkspaceExistsRef.current = false;
          if (cloudIsOwner) {
            pushHotelWorkspaceDiff(activeHotelId, stateRef.current, cache, { isManager: true })
              .then(() => {
                cloudWorkspaceExistsRef.current = true;
                liveReadyRef.current = true;
                setCloudLiveActive(true);
                setState((prev) => ({
                  ...prev,
                  settings: {
                    ...prev.settings,
                    cloudHotelId: activeHotelId,
                    cloudLastSyncAt: new Date().toISOString(),
                  },
                }));
              })
              .catch(() => {
                if (!cloudSyncErrorShownRef.current) {
                  cloudSyncErrorShownRef.current = true;
                  pushToast(
                    'Synchro refusée. Vérifiez le déploiement de firestore.rules.',
                    'warn'
                  );
                }
              });
          }
          return;
        }
        cloudWorkspaceExistsRef.current = true;
        if (!meta.fromCache) {
          workspaceServerSeenRef.current = true;
          cloudSyncErrorShownRef.current = false;
          setCloudLiveActive(true);
          setCloudOffline(false);
          setLastSyncedAt(
            new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
          );
          maybeUnlockAutoPush();
        }
        setState((prev) => ({
          ...prev,
          settings: {
            ...prev.settings,
            ...patch,
          },
        }));
      },
      onCollectionUpdate: (name: SyncCollectionName, items: unknown[], meta) => {
        if (!meta.fromCache) {
          initialServerColsRef.current.add(name);
          maybeUnlockAutoPush();
        }
        // Avoid overwriting local rooms/history with an empty unconfirmed cache snapshot
        if (meta.fromCache && items.length === 0 && !cloudWorkspaceExistsRef.current) {
          return;
        }
        if (!cloudWorkspaceExistsRef.current && items.length === 0) {
          return;
        }
        if (name === 'rooms') {
          const sorted = [...(items as SimpleRoom[])].sort((a, b) =>
            String(a.number || '').localeCompare(String(b.number || ''), 'fr', { numeric: true })
          );
          if (sorted.length > 0 || (cloudWorkspaceExistsRef.current && !meta.fromCache)) {
            setState((prev) => ({ ...prev, rooms: sorted }));
          }
        } else if (name === 'stays') {
          setState((prev) => ({ ...prev, stays: items as ActiveStay[] }));
        } else if (name === 'reservations') {
          const sorted = [...(items as SimpleReservation[])].sort(
            (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
          );
          setState((prev) => ({ ...prev, reservations: sorted }));
        } else if (name === 'history') {
          const sorted = [...(items as SimpleState['history'])].sort(
            (a, b) => new Date(b.endedAt).getTime() - new Date(a.endedAt).getTime()
          );
          setState((prev) => ({ ...prev, history: sorted }));
        } else if (name === 'expenses') {
          const sorted = [...(items as ExpenseItem[])].sort(
            (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
          );
          setState((prev) => ({ ...prev, expenses: sorted }));
        } else if (name === 'shifts') {
          const sorted = [...(items as CashShift[])].sort(
            (a, b) => new Date(b.openedAt).getTime() - new Date(a.openedAt).getTime()
          );
          setState((prev) => ({ ...prev, cashShifts: sorted }));
        } else if (name === 'clients') {
          setState((prev) => ({ ...prev, clients: items as ClientProfile[] }));
        } else if (name === 'staff') {
          const staffItems = items as StaffMember[];
          if (staffItems.length > 0) {
            setState((prev) => ({ ...prev, staff: staffItems }));
          }
        } else if (name === 'products') {
          const prodItems = items as StockProduct[];
          if (prodItems.length > 0 || (cloudWorkspaceExistsRef.current && !meta.fromCache)) {
            const sorted = [...prodItems].sort((a, b) =>
              String(a.name || '').localeCompare(String(b.name || ''), 'fr')
            );
            setState((prev) => ({ ...prev, products: sorted }));
          }
        }
      },
      onError: (error) => {
        if (isFirestoreUnavailableError(error)) {
          setCloudOffline(true);
        }
        if (!cloudSyncErrorShownRef.current) {
          cloudSyncErrorShownRef.current = true;
          setCloudLiveActive(false);
          if (isFirestoreUnavailableError(error)) {
            pushToast('Mode hors ligne actif — reconnexion automatique en cours.', 'warn');
          } else {
            pushToast(
              'Synchro temps réel indisponible (règles Firestore non autorisées).',
              'warn'
            );
          }
        }
      },
    });

    let unsubRequests: (() => void) | null = null;
    try {
      unsubRequests = subscribeIncomingPublicRequests(activeHotelId, (incoming) => {
        setState((prev) => {
          const existingIds = new Set(prev.reservations.map((r) => r.id));
          const fresh = incoming.filter((item) => !existingIds.has(item.id));
          if (fresh.length === 0) return prev;
          return {
            ...prev,
            reservations: [...fresh, ...prev.reservations],
          };
        });
        if (incoming.length > 0) {
          pushToast(
            incoming.length === 1
              ? `Nouvelle réservation en ligne : ${incoming[0].guestName}.`
              : `${incoming.length} nouvelles réservations en ligne reçues.`
          );
        }
      });
    } catch {
      // Ignore gracefully if Firestore rules are not yet deployed
    }

    let unsubExtensions: (() => void) | null = null;
    try {
      unsubExtensions = subscribeIncomingExtensionRequests(activeHotelId, (pending) => {
        setPendingExtRequests(pending);
        const curState = stateRef.current;
        for (const req of pending) {
          if (knownPendingExtIdsRef.current.has(req.id)) continue;
          knownPendingExtIdsRef.current.add(req.id);

          if (curState.settings.soundEnabled) {
            playGentleReminder(curState.settings.alarmVolume);
          }
          pushToast(
            `Demande de prolongation Ch. ${req.roomNumber} (${req.durationLabel} · +${formatFCFA(req.extraAmount)}) en attente de validation.`,
            'warn'
          );

          if (
            curState.settings.browserPushEnabled &&
            typeof window !== 'undefined' &&
            'Notification' in window &&
            Notification.permission === 'granted'
          ) {
            const title = `Demande de prolongation — Ch. ${req.roomNumber}`;
            const body = `${req.durationLabel} (+${formatFCFA(req.extraAmount)}) — Validez ou refusez dans l’app.`;
            try {
              const notif = new Notification(title, {
                body,
                icon: '/pwa-192x192.png',
                tag: `ext-req-${req.id}`,
                requireInteraction: true,
              });
              notif.onclick = () => {
                window.focus();
                notif.close();
              };
            } catch {
              if ('serviceWorker' in navigator) {
                navigator.serviceWorker.ready
                  .then((reg) =>
                    reg.showNotification(title, {
                      body,
                      icon: '/pwa-192x192.png',
                      tag: `ext-req-${req.id}`,
                      requireInteraction: true,
                    })
                  )
                  .catch(() => {});
              }
            }
          }
        }
      });
    } catch {
      // Ignore gracefully if updated firestore.rules are not yet deployed
    }

    let unsubMembers: (() => void) | null = null;
    if (cloudIsOwner) {
      unsubMembers = subscribeHotelMembers(activeHotelId, (members) => {
        setCloudMembers(members);
        for (const m of members) {
          if (m.role === 'pending' && !knownPendingMembersRef.current.has(m.uid)) {
            knownPendingMembersRef.current.add(m.uid);
            pushToast(`Nouvelle demande d’accès : ${m.displayName} (voir Réglages).`, 'warn');
          }
        }
      });
    } else {
      setCloudMembers([]);
    }

    const unsubGallery = subscribeHotelGallery(activeHotelId, (remoteImages, meta) => {
      const remoteIds = new Set(remoteImages.map((img) => img.id));
      for (const img of remoteImages) {
        uploadedGalleryIdsRef.current.add(img.id);
        void saveCustomGalleryImage(img).catch(() => {});
        if (cloudIsOwner && !mirroredPublicGalleryRef.current.has(img.id)) {
          mirroredPublicGalleryRef.current.add(img.id);
          void mirrorPublicGalleryImage(activeHotelId, img);
        }
      }
      if (remoteImages.length > 0) {
        setCustomImages((prev) => {
          const merged = new Map<string, CustomGalleryImage>();
          for (const item of prev) merged.set(item.id, item);
          for (const item of remoteImages) merged.set(item.id, item);
          return Array.from(merged.values()).sort((a, b) =>
            b.createdAt.localeCompare(a.createdAt)
          );
        });
      }
      if (!meta.fromCache) {
        for (const localImg of customImagesRef.current) {
          if (
            !remoteIds.has(localImg.id) &&
            !uploadedGalleryIdsRef.current.has(localImg.id) &&
            localImg.dataUrl &&
            localImg.dataUrl.length <= 240000
          ) {
            uploadedGalleryIdsRef.current.add(localImg.id);
            void uploadHotelGalleryImage(activeHotelId, localImg);
          }
        }
      }
    });

    return () => {
      unsubWorkspace();
      unsubGallery();
      if (unsubRequests) unsubRequests();
      if (unsubExtensions) unsubExtensions();
      if (unsubMembers) unsubMembers();
    };
  }, [activeHotelId, cloudIsOwner, pushToast]);

  // Debounced diff-based auto-push (1s) so every local change syncs live with zero write loops
  const autoPushErrorShownRef = useRef(false);
  useEffect(() => {
    if (!activeHotelId || !cloudLiveActive || !liveReadyRef.current || !syncCacheRef.current) {
      return;
    }
    const cache = syncCacheRef.current;
    const timer = window.setTimeout(() => {
      if (!liveReadyRef.current || syncCacheRef.current !== cache) return;
      pushHotelWorkspaceDiff(activeHotelId, stateRef.current, cache, {
        isManager: cloudCanManage,
      })
        .then(() => {
          autoPushErrorShownRef.current = false;
        })
        .catch(() => {
          if (!autoPushErrorShownRef.current) {
            autoPushErrorShownRef.current = true;
            pushToast(
              'Échec d’envoi temps réel vers le cloud. Vérifiez votre connexion ou les règles Firebase.',
              'warn'
            );
          }
        });
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [
    activeHotelId,
    cloudLiveActive,
    cloudCanManage,
    state.rooms,
    state.stays,
    state.reservations,
    state.history,
    state.expenses,
    state.cashShifts,
    state.clients,
    state.staff,
    state.settings.hotelName,
    state.settings.hotelPhone,
    state.settings.hotelAddress,
    state.settings.wifiName,
    state.settings.wifiPassword,
    state.settings.receiptFooterNote,
    state.settings.nextReceiptSeq,
    state.settings.defaultPaymentMethod,
    state.settings.autoOpenReceiptOnQuickStart,
    state.settings.wakeLockEnabled,
  ]);

  // Flush any pending local diff automatically when reconnecting or returning to foreground
  useEffect(() => {
    if (!activeHotelId || !cloudLiveActive) return;
    const flushPending = () => {
      if (!liveReadyRef.current || !syncCacheRef.current) return;
      if (document.visibilityState !== 'visible') return;
      pushHotelWorkspaceDiff(activeHotelId, stateRef.current, syncCacheRef.current, {
        isManager: cloudCanManage,
      }).catch(() => {
        // Retried automatically on next connectivity event
      });
    };
    window.addEventListener('online', flushPending);
    document.addEventListener('visibilitychange', flushPending);
    return () => {
      window.removeEventListener('online', flushPending);
      document.removeEventListener('visibilitychange', flushPending);
    };
  }, [activeHotelId, cloudLiveActive, cloudCanManage]);

  // Derived overdue / alert lists
  const overdueStays = useMemo(
    () => state.stays.filter((s) => new Date(s.endsAt).getTime() <= nowMs),
    [state.stays, nowMs]
  );

  const preAlertLeadMinutes = Math.max(1, state.settings.preAlertMinutes || 10);

  const preAlertStays = useMemo(
    () =>
      state.settings.warn5MinBefore
        ? state.stays.filter((s) => {
            if (s.preAlertPlayed) return false;
            const remaining = new Date(s.endsAt).getTime() - nowMs;
            return remaining > 0 && remaining <= preAlertLeadMinutes * 60 * 1000;
          })
        : [],
    [state.stays, state.settings.warn5MinBefore, preAlertLeadMinutes, nowMs]
  );

  const unacknowledgedOverdue = useMemo(
    () =>
      overdueStays.filter((s) => {
        if (s.alertDismissed) return false;
        if (s.snoozedUntil && s.snoozedUntil > nowMs) return false;
        return true;
      }),
    [overdueStays, nowMs]
  );

  // Continuous alarm controller (rings nonstop like an alarm clock until user acts)
  useEffect(() => {
    const { soundEnabled, continuousAlarm, alarmSound, alarmVolume } = state.settings;
    const shouldContinuouslyRing =
      !isHousekeeping && soundEnabled && continuousAlarm && unacknowledgedOverdue.length > 0;

    if (shouldContinuouslyRing) {
      if (!isAlarmRinging()) {
        startContinuousAlarm(alarmSound, alarmVolume);
      }
    } else if (isAlarmRinging()) {
      stopContinuousAlarm();
    }
  }, [
    isHousekeeping,
    unacknowledgedOverdue.length,
    state.settings.soundEnabled,
    state.settings.continuousAlarm,
    state.settings.alarmSound,
    state.settings.alarmVolume,
  ]);

  // 5-min reminder, initial notification & non-continuous repeat watcher
  useEffect(() => {
    if (isHousekeeping) return;
    const {
      soundEnabled,
      continuousAlarm,
      alarmSound,
      alarmVolume,
      browserPushEnabled,
      warn5MinBefore,
      repeatMinutes,
    } = state.settings;

    for (const stay of state.stays) {
      const endMs = new Date(stay.endsAt).getTime();
      const remainingMs = endMs - nowMs;

      // Configurable pre-expiry client reminder (default 10 min before end)
      if (
        warn5MinBefore &&
        remainingMs > 0 &&
        remainingMs <= preAlertLeadMinutes * 60 * 1000 &&
        !stay.preAlertPlayed &&
        !preAlertedRef.current.has(stay.id)
      ) {
        preAlertedRef.current.add(stay.id);
        const minsLeft = Math.max(1, Math.ceil(remainingMs / 60000));
        if (soundEnabled) playGentleReminder(alarmVolume);
        pushToast(
          `Chambre ${stay.roomNumber} : ${minsLeft} min restantes — prêt pour rappel WhatsApp.`,
          'warn'
        );
        if (
          browserPushEnabled &&
          typeof window !== 'undefined' &&
          'Notification' in window &&
          Notification.permission === 'granted'
        ) {
          const title = `Chambre ${stay.roomNumber} — ${minsLeft} min restantes`;
          const body = `Fin prévue à ${formatTimeShort(stay.endsAt)}. Ouvrez l’app pour envoyer le rappel WhatsApp.`;
          try {
            const notif = new Notification(title, {
              body,
              icon: '/pwa-192x192.png',
              tag: `pre-${stay.id}`,
            });
            notif.onclick = () => {
              window.focus();
              notif.close();
            };
              } catch {
            if ('serviceWorker' in navigator) {
              navigator.serviceWorker.ready
                .then((reg) =>
                  reg.showNotification(title, {
                    body,
                    icon: '/pwa-192x192.png',
                    tag: `pre-${stay.id}`,
                  })
                )
                .catch(() => {});
            }
          }
        }
      }

      // Automatic SMS reminder trigger (runs once per stay when gateway is configured)
      const smsEnabled = Boolean(state.settings.smsReminder?.enabled);
      const smsLeadMs = getSmsLeadMinutes(state.settings) * 60 * 1000;
      const validPhone = Boolean(stay.guestPhone && stay.guestPhone.replace(/\D/g, '').length >= 7);
      if (
        smsEnabled &&
        smsGatewayReady &&
        validPhone &&
        stay.guestPhone &&
        remainingMs > 0 &&
        remainingMs <= smsLeadMs &&
        !stay.smsReminderSentAt &&
        !smsAttemptedRef.current.has(stay.id)
      ) {
        smsAttemptedRef.current.add(stay.id);
        const minsLeftSms = Math.max(1, Math.ceil(remainingMs / 60000));
        const roomForSms = state.rooms.find((r) => r.id === stay.roomId);
        const guestPassUrl = stay.guestToken
          ? buildGuestStayUrl({
              hotelId: activeHotelId || '',
              stay,
              room: roomForSms,
              hotelName: state.settings.hotelName,
              hotelPhone: state.settings.hotelPhone,
            })
          : undefined;
        const smsText = buildSmsReminderMessage({
          template: state.settings.smsReminder?.template,
          hotelName: state.settings.hotelName,
          stay,
          minutesLeft: minsLeftSms,
          endTimeLabel: formatTimeShort(stay.endsAt),
          guestPassUrl,
        });
        void sendSmsViaGateway({
          to: stay.guestPhone,
          message: smsText,
          stayId: stay.id,
          roomNumber: stay.roomNumber,
        }).then((res) => {
          const sentAt = new Date().toISOString();
          setState((prev) => ({
            ...prev,
            stays: prev.stays.map((s) =>
              s.id === stay.id
                ? {
                    ...s,
                    smsReminderSentAt: sentAt,
                    smsReminderStatus: res.ok ? 'sent' : 'failed',
                    smsReminderError: res.ok ? undefined : res.message,
                  }
                : s
            ),
          }));
          if (res.ok) {
            pushToast(`SMS de rappel envoyé (Ch. ${stay.roomNumber}).`);
          } else {
            pushToast(`SMS auto non envoyé (Ch. ${stay.roomNumber}) : ${res.message}`, 'warn');
          }
        });
      }

      // Expired timer handling + clickable reminder notification to stop the alarm
      if (remainingMs <= 0) {
        const isSnoozed = Boolean(stay.snoozedUntil && stay.snoozedUntil > nowMs);
        if (isSnoozed) continue;

        const lastRang = lastAlarmRef.current.get(stay.id) || 0;
        const shouldNotifyInitial = lastRang === 0;
        const repeatMs = repeatMinutes > 0 ? repeatMinutes * 60 * 1000 : Infinity;
        const shouldRepeat =
          !stay.alertDismissed &&
          repeatMs !== Infinity &&
          nowMs - lastRang >= repeatMs;

        if (shouldNotifyInitial || shouldRepeat) {
          lastAlarmRef.current.set(stay.id, nowMs);
          if (soundEnabled && !continuousAlarm) {
            playTimeUpAlarm(alarmSound, alarmVolume);
          }
          if (shouldNotifyInitial) {
            pushToast(`Temps écoulé — Chambre ${stay.roomNumber} ! Cliquez « Arrêter l’alarme ».`, 'err');
          } else if (shouldRepeat && !stay.alertDismissed) {
            pushToast(`Rappel — Chambre ${stay.roomNumber} dépassée. Arrêtez l’alarme ou libérez.`, 'warn');
          }
          if (
            browserPushEnabled &&
            typeof window !== 'undefined' &&
            'Notification' in window &&
            Notification.permission === 'granted'
          ) {
            const title = `Temps écoulé — Chambre ${stay.roomNumber}`;
            const body = `${stay.guestName} (${stay.durationLabel}) est arrivé à échéance. Cliquez ici pour arrêter l’alarme.`;
            try {
              const notif = new Notification(title, {
                body,
                icon: '/pwa-192x192.png',
                tag: `alarm-${stay.id}`,
                requireInteraction: true,
              });
              notif.onclick = () => {
                window.focus();
                stopContinuousAlarm();
                setState((prev) => ({
                  ...prev,
                  stays: prev.stays.map((s) =>
                    s.id === stay.id ? { ...s, alertDismissed: true, snoozedUntil: undefined } : s
                  ),
                }));
                notif.close();
              };
            } catch {
              // Fallback for mobile PWAs where Notification constructor is restricted
              if ('serviceWorker' in navigator) {
                navigator.serviceWorker.ready
                  .then((reg) =>
                    reg.showNotification(title, {
                      body,
                      icon: '/pwa-192x192.png',
                      tag: `alarm-${stay.id}`,
                      requireInteraction: true,
                    })
                  )
                  .catch(() => {});
              }
            }
          }
        }
      }
    }
  }, [isHousekeeping, nowMs, state.stays, state.settings, pushToast]);

  const customImageMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const img of customImages) map.set(img.id, img.dataUrl);
    return map;
  }, [customImages]);

  const resolveUrl = useCallback(
    (url?: string) => {
      if (!url) return undefined;
      if (isCustomImageRef(url)) return customImageMap.get(extractCustomImageId(url));
      return url;
    },
    [customImageMap]
  );

  const stayByRoomId = useMemo(() => {
    const map = new Map<string, ActiveStay>();
    for (const s of state.stays) map.set(s.roomId, s);
    return map;
  }, [state.stays]);

  const upcomingReservations = useMemo(
    () =>
      state.reservations
        .filter((r) => r.status === 'en_attente' || r.status === 'prete')
        .sort((a, b) => new Date(a.arrivalAt).getTime() - new Date(b.arrivalAt).getTime()),
    [state.reservations]
  );

  const nextReservationByRoomId = useMemo(() => {
    const map = new Map<string, SimpleReservation>();
    for (const res of upcomingReservations) {
      if (res.roomId && !map.has(res.roomId)) {
        map.set(res.roomId, res);
      }
    }
    return map;
  }, [upcomingReservations]);

  // Reservations arriving within 30 min (or slightly past arrival) not yet marked ready
  const soonToPrepareReservations = useMemo(() => {
    return upcomingReservations.filter((r) => {
      if (r.status === 'prete') return false;
      const diffMs = new Date(r.arrivalAt).getTime() - nowMs;
      return diffMs <= 30 * 60 * 1000 && diffMs >= -60 * 60 * 1000;
    });
  }, [upcomingReservations, nowMs]);

  const clients = useMemo(() => buildClientDirectory(state), [state]);

  const sectionUnits = useMemo(() => {
    if (tab === 'apartments') {
      return state.rooms.filter((r) => r.unitType === 'appartement');
    }
    return state.rooms.filter((r) => r.unitType !== 'appartement');
  }, [state.rooms, tab]);

  const hubStats = useMemo(() => {
    const roomsList = state.rooms.filter((r) => r.unitType !== 'appartement');
    const aptsList = state.rooms.filter((r) => r.unitType === 'appartement');
    const roomIds = new Set(roomsList.map((r) => r.id));
    const aptIds = new Set(aptsList.map((r) => r.id));
    let poolTodayTotal = 0;
    let poolTodayCount = 0;
    let cashTodayTotal = 0;
    for (const h of state.history) {
      if (!isSameLocalDay(h.endedAt, nowMs)) continue;
      const paid = getBalanceBreakdown(h.amount, h.depositAmount).paid;
      cashTodayTotal += paid;
      if (h.roomNumber === 'PISC' || h.roomNumber === 'ESP' || h.roomNumber === 'EVT') {
        poolTodayTotal += paid;
        poolTodayCount += 1;
      }
    }
    return {
      roomsTotal: roomsList.length,
      roomsFree: roomsList.filter((r) => r.status === 'libre').length,
      roomsOccupied: state.stays.filter((s) => roomIds.has(s.roomId)).length,
      aptsTotal: aptsList.length,
      aptsFree: aptsList.filter((r) => r.status === 'libre').length,
      aptsOccupied: state.stays.filter((s) => aptIds.has(s.roomId)).length,
      poolTodayTotal,
      poolTodayCount,
      cashTodayTotal,
      historyCount: state.history.length,
    };
  }, [state.rooms, state.stays, state.history, nowMs]);

  const stats = useMemo(() => {
    const sectionIds = new Set(sectionUnits.map((r) => r.id));
    const sectionNumbers = new Set(sectionUnits.map((r) => r.number));
    const free = sectionUnits.filter((r) => r.status === 'libre').length;
    const occupied = state.stays.filter((s) => sectionIds.has(s.roomId)).length;
    const overdue = overdueStays.filter((s) => sectionIds.has(s.roomId)).length;
    const cleaning = sectionUnits.filter((r) => r.status === 'a_nettoyer').length;
    const maintenance = sectionUnits.filter((r) => r.status === 'maintenance').length;
    const todayDone = state.history.filter(
      (h) => isSameLocalDay(h.endedAt, nowMs) && sectionNumbers.has(h.roomNumber)
    );
    const todayCount = todayDone.length;
    const todayRevenue = todayDone.reduce(
      (sum, h) => sum + getBalanceBreakdown(h.amount, h.depositAmount).paid,
      0
    );
    return { free, occupied, overdue, cleaning, maintenance, todayCount, todayRevenue };
  }, [sectionUnits, state.stays, state.history, overdueStays, nowMs]);

  const filteredRooms = useMemo(() => {
    const q = roomSearch.trim().toLowerCase();
    return sectionUnits.filter((r) => {
      const stay = stayByRoomId.get(r.id);
      if (q) {
        const hay = `${r.number} ${r.name} ${stay?.guestName || ''} ${stay?.guestPhone || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      const isOverdue = Boolean(stay && new Date(stay.endsAt).getTime() <= nowMs);
      switch (filter) {
        case 'libre':
          return r.status === 'libre';
        case 'occupee':
          return Boolean(stay);
        case 'overdue':
          return isOverdue;
        case 'a_nettoyer':
          return r.status === 'a_nettoyer';
        case 'maintenance':
          return r.status === 'maintenance';
        default:
          return true;
      }
    });
  }, [sectionUnits, stayByRoomId, filter, roomSearch, nowMs]);

  const buildStayReceipt = (stay: ActiveStay): ReceiptData => {
    const token = stay.guestToken || generateGuestToken();
    const stayWithToken: ActiveStay = stay.guestToken ? stay : { ...stay, guestToken: token };
    const room = state.rooms.find((r) => r.id === stay.roomId);
    const targetHotelId = activeHotelId || state.settings.cloudHotelId;

    if (!stay.guestToken) {
      setState((prev) => ({
        ...prev,
        stays: prev.stays.map((s) => (s.id === stay.id ? { ...s, guestToken: token } : s)),
      }));
    }
    if (targetHotelId) {
      publishPublicStayPass(targetHotelId, stayWithToken, state.settings, room, 'en_cours');
    }

    const guestPassUrl = buildGuestStayUrl({
      hotelId: targetHotelId,
      hotelName: state.settings.hotelName,
      hotelPhone: state.settings.hotelPhone,
      stay: stayWithToken,
      room,
    });

    return {
      receiptNumber: stay.receiptNumber || `REC-${stay.id.slice(-4).toUpperCase()}`,
      roomNumber: stay.roomNumber,
      roomName: stay.roomName,
      guestName: stay.guestName,
      ...(stay.guestPhone ? { guestPhone: stay.guestPhone } : {}),
      durationLabel: stay.durationLabel,
      startedAt: stay.startedAt,
      endedAt: stay.endsAt,
      amount: stay.amount,
      ...(stay.depositAmount !== undefined ? { depositAmount: stay.depositAmount } : {}),
      paymentMethod: stay.paymentMethod || 'Espèces',
      ...(stay.paymentDetail ? { paymentDetail: stay.paymentDetail } : {}),
      ...(stay.paymentRef ? { paymentRef: stay.paymentRef } : {}),
      ...(stay.fneReference ? { fneReference: stay.fneReference } : {}),
      ...(stay.fneInvoiceType ? { fneInvoiceType: stay.fneInvoiceType } : {}),
      ...(stay.clientNcc ? { clientNcc: stay.clientNcc } : {}),
      ...(stay.cashierName ? { cashierName: stay.cashierName } : {}),
      ...(stay.consumptions && stay.consumptions.length > 0
        ? { extras: stay.consumptions }
        : {}),
      statusLabel: 'En cours',
      guestPassUrl,
    };
  };

  const withAudit = (
    prev: SimpleState,
    category: AuditLogCategory,
    action: string,
    target?: string,
    details?: string
  ) =>
    [
      createAuditEntry({
        actorName: staffSession.name,
        actorRole: staffSession.role,
        category,
        action,
        target,
        details,
      }),
      ...prev.auditLog,
    ].slice(0, 500);

  const handleCheckIn = (payload: {
    room: SimpleRoom;
    guestName: string;
    guestPhone?: string;
    durationMinutes: number;
    durationLabel: string;
    amount: number;
    depositAmount?: number;
    paymentMethod?: PaymentMethodSimple;
    paymentDetail?: string;
    paymentRef?: string;
    fneInvoiceType?: FneInvoiceType;
    clientNcc?: string;
    notes?: string;
    appliedPricingNote?: string;
    openReceiptAfter?: boolean;
  }) => {
    const now = new Date();
    const nowIso = now.toISOString();
    const endsAt = new Date(now.getTime() + payload.durationMinutes * 60 * 1000).toISOString();
    const seq = Math.max(1, state.settings.nextReceiptSeq || 1);
    const receiptNumber = generateReceiptNumber(seq);
    const fneEnabled = Boolean(state.settings.fne?.enabled);
    const fneSeq = Math.max(1, state.settings.fne?.nextFneSeq || 1);
    const fneReference = fneEnabled
      ? formatFneReference(state.settings.fne.establishmentCode, fneSeq, nowIso)
      : undefined;
    const fneInvoiceType = fneEnabled
      ? payload.fneInvoiceType || state.settings.fne.defaultInvoiceType
      : undefined;
    const depositAmount =
      payload.depositAmount !== undefined ? Math.max(0, payload.depositAmount) : payload.amount;
    const newStay: ActiveStay = {
      id: safeId('stay'),
      receiptNumber,
      roomId: payload.room.id,
      roomNumber: payload.room.number,
      roomName: payload.room.name,
      guestName: payload.guestName,
      ...(payload.guestPhone ? { guestPhone: payload.guestPhone } : {}),
      durationMinutes: payload.durationMinutes,
      durationLabel: payload.durationLabel,
      startedAt: nowIso,
      endsAt,
      amount: payload.amount,
      depositAmount,
      paymentMethod: payload.paymentMethod || state.settings.defaultPaymentMethod || 'Espèces',
      ...(payload.paymentDetail ? { paymentDetail: payload.paymentDetail } : {}),
      ...(payload.paymentRef ? { paymentRef: payload.paymentRef } : {}),
      ...(fneReference ? { fneReference } : {}),
      ...(fneInvoiceType ? { fneInvoiceType } : {}),
      ...(payload.clientNcc ? { clientNcc: payload.clientNcc } : {}),
      ...(payload.notes ? { notes: payload.notes } : {}),
      cashierName: staffSession.name,
      alertDismissed: false,
      preAlertPlayed: false,
      extensionsCount: 0,
      guestToken: generateGuestToken(),
    };
    if (activeHotelId) {
      publishPublicStayPass(activeHotelId, newStay, state.settings, payload.room, 'en_cours');
    }
    setState((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        nextReceiptSeq: Math.max(seq + 1, (prev.settings.nextReceiptSeq || 1) + 1),
        ...(fneEnabled
          ? {
              fne: {
                ...prev.settings.fne,
                nextFneSeq: Math.max(fneSeq + 1, (prev.settings.fne.nextFneSeq || 1) + 1),
              },
            }
          : {}),
      },
      rooms: prev.rooms.map((r) =>
        r.id === payload.room.id
          ? {
              ...r,
              status: 'occupee',
              cleaningAssignedTo: undefined,
              cleaningStartedAt: undefined,
              cleaningTargetMinutes: undefined,
            }
          : r
      ),
      stays: [newStay, ...prev.stays.filter((s) => s.roomId !== payload.room.id)],
      auditLog: payload.appliedPricingNote
        ? withAudit(
            prev,
            'sejour',
            'Tarif dynamique appliqué',
            `Ch. ${payload.room.number}`,
            `${payload.appliedPricingNote} → ${formatFCFA(payload.amount)}`
          )
        : prev.auditLog,
    }));
    const stayUnitLabel =
      payload.room.unitType === 'appartement'
        ? `Appart. ${payload.room.number}`
        : `Chambre ${payload.room.number}`;
    if (payload.openReceiptAfter) {
      pushToast(
        `${stayUnitLabel} lancée (${payload.durationLabel})${
          payload.appliedPricingNote ? ` · ${payload.appliedPricingNote}` : ''
        } · fin à ${formatTimeShort(endsAt)}.`
      );
      setActiveReceipt(buildStayReceipt(newStay));
    } else {
      const receiptForToast = buildStayReceipt(newStay);
      pushToast(
        `${stayUnitLabel} lancée (${payload.durationLabel}) · fin à ${formatTimeShort(endsAt)}.`,
        'ok',
        { label: 'Reçu', onClick: () => setActiveReceipt(receiptForToast) }
      );
    }
  };

  /** Instant 1-tap start directly from a free room card (1h, 2h, 3h). */
  const handleQuickStart = (room: SimpleRoom, hours: 1 | 2 | 3) => {
    unlockAudio();
    const baseAmount = hours === 1 ? room.rate1h : hours === 2 ? room.rate2h : room.rate3h;
    const adjusted = computeAdjustedRoomPrice({
      basePrice: baseAmount,
      rules: state.settings.pricingRules,
    });
    handleCheckIn({
      room,
      guestName: 'Client de passage',
      durationMinutes: hours * 60,
      durationLabel: `${hours} h`,
      amount: adjusted.finalPrice,
      depositAmount: adjusted.finalPrice,
      paymentMethod: state.settings.defaultPaymentMethod || 'Espèces',
      ...(adjusted.appliedRules.length > 0
        ? { appliedPricingNote: adjusted.appliedRules.join(', ') }
        : {}),
      openReceiptAfter: Boolean(state.settings.autoOpenReceiptOnQuickStart),
    });
  };

  /** Instant 1-tap start directly from a free apartment card (2 h, 12 h, 1 jour). */
  const handleQuickStartApartment = (
    room: SimpleRoom,
    minutes: 120 | 720 | 1440,
    label: string,
    baseAmount: number
  ) => {
    unlockAudio();
    const adjusted = computeAdjustedRoomPrice({
      basePrice: baseAmount,
      rules: state.settings.pricingRules,
    });
    handleCheckIn({
      room,
      guestName: 'Client de passage',
      durationMinutes: minutes,
      durationLabel: label,
      amount: adjusted.finalPrice,
      depositAmount: adjusted.finalPrice,
      paymentMethod: state.settings.defaultPaymentMethod || 'Espèces',
      ...(adjusted.appliedRules.length > 0
        ? { appliedPricingNote: adjusted.appliedRules.join(', ') }
        : {}),
      openReceiptAfter: Boolean(state.settings.autoOpenReceiptOnQuickStart),
    });
  };

  const handleUpdateScanPrefs = (next: ScanPreferences) => {
    setScanPrefs(next);
    saveScanPreferences(next);
  };

  /** Handles a room/apartment QR or barcode scan from a USB scanner gun or manual test button. */
  const handleScanUnitCode = (rawCode: string) => {
    const current = stateRef.current;
    const room = findUnitByScannedCode(current.rooms, rawCode);
    if (!room) {
      pushToast(`Code QR non reconnu : « ${rawCode.trim().slice(0, 32)} ».`, 'err');
      return;
    }

    unlockAudio();
    const isApt = room.unitType === 'appartement';
    const unitLabel = `${isApt ? 'Appart.' : 'Ch.'} ${room.number}`;
    const existingStay = current.stays.find((s) => s.roomId === room.id);

    if (existingStay) {
      setTab(isApt ? 'apartments' : 'rooms');
      setActiveReceipt(buildStayReceipt(existingStay));
      pushToast(`${unitLabel} déjà occupée — reçu ouvert.`, 'warn');
      return;
    }

    if (room.status === 'a_nettoyer') {
      pushToast(`${unitLabel} est en cours de ménage. Marquez-la prête avant d’occuper.`, 'warn');
      return;
    }

    if (room.status === 'maintenance') {
      pushToast(`${unitLabel} est hors service (maintenance).`, 'err');
      return;
    }

    const prefs = scanPrefsRef.current;
    if (!prefs.autoRegister) {
      setTab(isApt ? 'apartments' : 'rooms');
      setPreselectedRoomId(room.id);
      setCheckInOpen(true);
      pushToast(`${unitLabel} sélectionnée — validez l’entrée.`);
      return;
    }

    const mins = isApt ? prefs.apartmentDurationMinutes : prefs.roomDurationMinutes;
    const durationLabel = getDurationLabelForMinutes(mins);
    const baseAmount = calculateRoomPrice(room, mins);
    const adjusted = computeAdjustedRoomPrice({
      basePrice: baseAmount,
      rules: current.settings.pricingRules,
    });

    setTab(isApt ? 'apartments' : 'rooms');
    playGentleReminder();
    handleCheckIn({
      room,
      guestName: 'Client de passage',
      durationMinutes: mins,
      durationLabel,
      amount: adjusted.finalPrice,
      depositAmount: adjusted.finalPrice,
      paymentMethod: current.settings.defaultPaymentMethod || 'Espèces',
      ...(adjusted.appliedRules.length > 0
        ? { appliedPricingNote: adjusted.appliedRules.join(', ') }
        : {}),
      openReceiptAfter: true,
    });
    pushToast(`Scan OK — ${unitLabel} occupée (${durationLabel}). Reçu prêt !`, 'ok');
  };

  // Global USB barcode/QR scanner gun listener (works even when modal is closed)
  const handleScanUnitCodeRef = useRef(handleScanUnitCode);
  handleScanUnitCodeRef.current = handleScanUnitCode;
  useEffect(() => {
    if (!unlocked || isHousekeeping) return;
    let buffer = '';
    let lastKeyAt = 0;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toUpperCase();
      const isDedicatedScanner = target?.getAttribute('data-qr-scanner') === 'true';
      if (isDedicatedScanner) return;

      const isTypingField =
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        Boolean(target?.isContentEditable);

      const now = Date.now();
      const gap = now - lastKeyAt;

      if (e.key === 'Enter' || e.key === 'Tab') {
        const hasQrPrefix = /^(ESCH|ESCP)/i.test(buffer) || /[?&]unit=/i.test(buffer);
        const looksLikeScan = buffer.length >= 2 && gap < 120;
        if (looksLikeScan && (!isTypingField || hasQrPrefix)) {
          e.preventDefault();
          const scanned = buffer;
          buffer = '';
          lastKeyAt = 0;
          handleScanUnitCodeRef.current(scanned);
          return;
        }
        buffer = '';
        lastKeyAt = 0;
        return;
      }

      if (e.key.length === 1 && !isTypingField) {
        if (gap > 85) {
          buffer = e.key;
        } else {
          buffer += e.key;
        }
        lastKeyAt = now;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [unlocked, isHousekeeping]);

  /** Saves editable Pool & Event Space tariffs (Admin only, synced to Firestore workspace). */
  const handleSavePoolSpace = (next: PoolSpaceSettings) => {
    if (!isManager) {
      pushToast('Modification des tarifs réservée à l’Admin.', 'err');
      return;
    }
    handleUpdateSettings({ poolSpace: next });
    pushToast('Tarifs Piscine & Espace enregistrés.');
  };

  /** Records a Pool / Space entry or Wedding / Birthday rental straight into shared history & Caisse. */
  const handleRecordPoolSpaceEntry = (params: {
    roomNumber: 'PISC' | 'ESP' | 'EVT';
    roomName: string;
    guestName: string;
    guestPhone?: string;
    durationLabel: string;
    amount: number;
    depositAmount: number;
    paymentMethod: PaymentMethodSimple;
    paymentDetail?: string;
    paymentRef?: string;
    notes?: string;
    openReceiptAfter: boolean;
  }) => {
    const seq = Math.max(stateRef.current.settings.nextReceiptSeq || 1, state.settings.nextReceiptSeq || 1);
    const receiptNumber = generateReceiptNumber(seq);
    const nowIso = new Date().toISOString();
    const entryId = safeId('ps');
    const newItem = {
      id: entryId,
      receiptNumber,
      roomNumber: params.roomNumber,
      roomName: params.roomName,
      guestName: params.guestName,
      ...(params.guestPhone ? { guestPhone: params.guestPhone } : {}),
      durationLabel: params.durationLabel,
      startedAt: nowIso,
      endedAt: nowIso,
      amount: params.amount,
      depositAmount: params.depositAmount,
      paymentMethod: params.paymentMethod,
      ...(params.paymentDetail ? { paymentDetail: params.paymentDetail } : {}),
      ...(params.paymentRef ? { paymentRef: params.paymentRef } : {}),
      ...(params.notes ? { notes: params.notes } : {}),
      cashierName: staffSession.name,
      extensions: 0,
    };

    setState((prev) => ({
      ...prev,
      history: [newItem, ...prev.history],
      settings: {
        ...prev.settings,
        nextReceiptSeq: Math.max(prev.settings.nextReceiptSeq || 1, seq) + 1,
      },
      auditLog: withAudit(
        prev,
        'caisse',
        params.roomNumber === 'EVT' ? 'Location espace enregistrée' : 'Entrée piscine / espace',
        `${params.roomName} · ${params.guestName}`,
        `${params.durationLabel} · ${formatFCFA(params.depositAmount)}`
      ),
    }));

    const rem = Math.max(0, params.amount - params.depositAmount);
    const poolReceipt = {
      receiptNumber,
      roomNumber: params.roomNumber,
      roomName: params.roomName,
      guestName: params.guestName,
      guestPhone: params.guestPhone,
      durationLabel: params.durationLabel,
      startedAt: nowIso,
      endedAt: nowIso,
      amount: params.amount,
      depositAmount: params.depositAmount,
      paymentMethod: params.paymentMethod,
      paymentDetail: params.paymentDetail,
      paymentRef: params.paymentRef,
      cashierName: staffSession.name,
      statusLabel: rem > 0 ? ('En cours' as const) : ('Terminé' as const),
    };
    pushToast(
      `${params.roomName} enregistré · ${formatFCFA(params.depositAmount)}.`,
      'ok',
      params.openReceiptAfter
        ? undefined
        : { label: 'Reçu', onClick: () => setActiveReceipt(poolReceipt) }
    );
    if (params.openReceiptAfter) {
      setActiveReceipt(poolReceipt);
    }
  };

  const handleExtendStayFlexible = (
    stay: ActiveStay,
    addMinutes: number,
    extraAmount: number,
    paidNow: boolean,
    labelSuffix: string
  ) => {
    const baseMs = Math.max(nowMs, new Date(stay.endsAt).getTime());
    const nextEnd = new Date(baseMs + addMinutes * 60 * 1000).toISOString();
    const safeExtra = Math.max(0, Math.round(extraAmount));
    const prevPaid = getBalanceBreakdown(stay.amount, stay.depositAmount).paid;
    const nextAmount = stay.amount + safeExtra;
    const nextDeposit = paidNow ? prevPaid + safeExtra : prevPaid;

    // Reset alarm, snooze & SMS flags so reminders trigger again at the new end time
    lastAlarmRef.current.delete(stay.id);
    preAlertedRef.current.delete(stay.id);
    smsAttemptedRef.current.delete(stay.id);

    const updatedStayPreview: ActiveStay = {
      ...stay,
      durationMinutes: stay.durationMinutes + addMinutes,
      durationLabel: `${stay.durationLabel} ${labelSuffix}`,
      endsAt: nextEnd,
      amount: nextAmount,
      depositAmount: nextDeposit,
      extensionsCount: (stay.extensionsCount || 0) + 1,
      alertDismissed: false,
      preAlertPlayed: false,
      snoozedUntil: undefined,
      smsReminderSentAt: undefined,
      smsReminderStatus: undefined,
      smsReminderError: undefined,
    };
    if (activeHotelId) {
      const targetRoom = state.rooms.find((r) => r.id === stay.roomId);
      publishPublicStayPass(activeHotelId, updatedStayPreview, state.settings, targetRoom, 'en_cours');
    }

    const targetRoomForLabel = state.rooms.find((r) => r.id === stay.roomId);
    const isAptStay = targetRoomForLabel?.unitType === 'appartement';
    const unitShort = isAptStay ? 'Appart.' : 'Ch.';
    const unitFull = isAptStay ? 'Appartement' : 'Chambre';
    setState((prev) => ({
      ...prev,
      stays: prev.stays.map((s) => (s.id === stay.id ? updatedStayPreview : s)),
      auditLog:
        !paidNow && safeExtra > 0
          ? withAudit(
              prev,
              'sejour',
              'Prolongation à payer à la sortie',
              `${unitShort} ${stay.roomNumber}`,
              `${labelSuffix} · +${formatFCFA(safeExtra)} restant dû`
            )
          : prev.auditLog,
    }));
    pushToast(
      `${unitFull} ${stay.roomNumber} prolongé${isAptStay ? '' : 'e'} jusqu’à ${formatTimeShort(nextEnd)}${
        !paidNow && safeExtra > 0 ? ` (à régler : ${formatFCFA(safeExtra)})` : ''
      }.`
    );
  };

  const handleExtendStay = (stay: ActiveStay, addMinutes: number) => {
    const room = state.rooms.find((r) => r.id === stay.roomId);
    const extraPrice = calculateRoomPrice(room, addMinutes);
    const suffix = addMinutes >= 60 ? `+${addMinutes / 60}h` : `+${addMinutes}m`;
    handleExtendStayFlexible(stay, addMinutes, extraPrice, true, suffix);
  };

  const handleUpdateStay = (
    stayId: string,
    updates: {
      roomId: string;
      guestName: string;
      guestPhone?: string;
      amount: number;
      depositAmount: number;
      paymentMethod: PaymentMethodSimple;
      paymentDetail?: string;
      paymentRef?: string;
      notes?: string;
    }
  ) => {
    const targetStay = state.stays.find((s) => s.id === stayId);
    if (!targetStay) return;
    const destRoom = state.rooms.find((r) => r.id === updates.roomId);
    if (!destRoom) return;
    const isTransfer = targetStay.roomId !== destRoom.id;
    const destShort = destRoom.unitType === 'appartement' ? 'Appart.' : 'Ch.';
    const destFull = destRoom.unitType === 'appartement' ? 'Appartement' : 'Chambre';
    const srcRoom = state.rooms.find((r) => r.id === targetStay.roomId);
    const srcShort = srcRoom?.unitType === 'appartement' ? 'Appart.' : 'Ch.';

    const updatedStay: ActiveStay = {
      ...targetStay,
      roomId: destRoom.id,
      roomNumber: destRoom.number,
      roomName: destRoom.name,
      guestName: updates.guestName,
      guestPhone: updates.guestPhone,
      amount: Math.max(0, updates.amount),
      depositAmount: Math.max(0, updates.depositAmount),
      paymentMethod: updates.paymentMethod,
      paymentDetail:
        updates.paymentMethod === 'Mobile Money'
          ? updates.paymentDetail ?? targetStay.paymentDetail
          : undefined,
      paymentRef: updates.paymentMethod === 'Mobile Money' ? updates.paymentRef : undefined,
      notes: updates.notes,
    };

    if (activeHotelId && updatedStay.guestToken) {
      publishPublicStayPass(activeHotelId, updatedStay, state.settings, destRoom, 'en_cours');
    }

    setState((prev) => ({
      ...prev,
      rooms: isTransfer
        ? prev.rooms.map((r) => {
            if (r.id === targetStay.roomId) return { ...r, status: 'libre' };
            if (r.id === destRoom.id) return { ...r, status: 'occupee' };
            return r;
          })
        : prev.rooms,
      stays: prev.stays.map((s) => (s.id === stayId ? updatedStay : s)),
      auditLog:
        isTransfer ||
        targetStay.amount !== updatedStay.amount ||
        (targetStay.depositAmount ?? targetStay.amount) !== updatedStay.depositAmount
          ? withAudit(
              prev,
              'sejour',
              isTransfer ? 'Transfert de séjour' : 'Modification montant séjour',
              `${destShort} ${destRoom.number}`,
              isTransfer
                ? `De ${srcShort} ${targetStay.roomNumber} vers ${destShort} ${destRoom.number} (${updates.guestName})`
                : `Total ${formatFCFA(targetStay.amount)} → ${formatFCFA(updatedStay.amount)} · Payé ${formatFCFA(updatedStay.depositAmount ?? 0)}`
            )
          : prev.auditLog,
    }));
    pushToast(
      isTransfer
        ? `Séjour transféré vers ${destFull} ${destRoom.number}.`
        : `Séjour ${destFull} ${destRoom.number} mis à jour.`
    );
  };

  const handleCancelStay = (stay: ActiveStay) => {
    stopContinuousAlarm();
    lastAlarmRef.current.delete(stay.id);
    preAlertedRef.current.delete(stay.id);
    smsAttemptedRef.current.delete(stay.id);
    if (activeHotelId && stay.guestToken) {
      const targetRoom = state.rooms.find((r) => r.id === stay.roomId);
      publishPublicStayPass(activeHotelId, stay, state.settings, targetRoom, 'annule');
    }
    setState((prev) => ({
      ...prev,
      rooms: prev.rooms.map((r) => (r.id === stay.roomId ? { ...r, status: 'libre' } : r)),
      stays: prev.stays.filter((s) => s.id !== stay.id),
      auditLog: withAudit(
        prev,
        'sejour',
        'Entrée annulée (sans recette)',
        `Ch. ${stay.roomNumber}`,
        `${stay.guestName} · ${stay.durationLabel} (${formatFCFA(stay.amount)})`
      ),
    }));
    pushToast(`Entrée Chambre ${stay.roomNumber} annulée (aucune recette ajoutée).`, 'warn');
  };

  const handleSnoozeStay = (stay: ActiveStay, minutes: number) => {
    stopContinuousAlarm();
    const wakeMs = Date.now() + minutes * 60 * 1000;
    lastAlarmRef.current.delete(stay.id);
    setState((prev) => ({
      ...prev,
      stays: prev.stays.map((s) =>
        s.id === stay.id
          ? { ...s, alertDismissed: false, snoozedUntil: wakeMs }
          : s
      ),
    }));
    pushToast(`Rappel programmé dans ${minutes} min pour la Chambre ${stay.roomNumber}.`, 'warn');
  };

  const handleFinishStay = (stay: ActiveStay) => {
    stopContinuousAlarm();
    lastAlarmRef.current.delete(stay.id);
    preAlertedRef.current.delete(stay.id);
    smsAttemptedRef.current.delete(stay.id);
    if (activeHotelId && stay.guestToken) {
      const targetRoom = state.rooms.find((r) => r.id === stay.roomId);
      publishPublicStayPass(activeHotelId, stay, state.settings, targetRoom, 'termine');
    }
    const endedIso = new Date().toISOString();
    setState((prev) => ({
      ...prev,
      rooms: prev.rooms.map((r) =>
        r.id === stay.roomId
          ? {
              ...r,
              status: 'a_nettoyer',
              cleaningStartedAt: endedIso,
              cleaningTargetMinutes: prev.settings.defaultCleaningMinutes || 20,
              cleaningAssignedTo: undefined,
            }
          : r
      ),
      stays: prev.stays.filter((s) => s.id !== stay.id),
      history: [
        {
          id: safeId('hist'),
          receiptNumber: stay.receiptNumber,
          roomNumber: stay.roomNumber,
          roomName: stay.roomName,
          guestName: stay.guestName,
          ...(stay.guestPhone ? { guestPhone: stay.guestPhone } : {}),
          durationLabel: stay.durationLabel,
          startedAt: stay.startedAt,
          endedAt: endedIso,
          amount: stay.amount,
          ...(stay.depositAmount !== undefined ? { depositAmount: stay.depositAmount } : {}),
          paymentMethod: stay.paymentMethod || 'Espèces',
          ...(stay.paymentDetail ? { paymentDetail: stay.paymentDetail } : {}),
          ...(stay.paymentRef ? { paymentRef: stay.paymentRef } : {}),
          ...(stay.fneReference ? { fneReference: stay.fneReference } : {}),
          ...(stay.fneInvoiceType ? { fneInvoiceType: stay.fneInvoiceType } : {}),
          ...(stay.clientNcc ? { clientNcc: stay.clientNcc } : {}),
          ...(stay.notes ? { notes: stay.notes } : {}),
          cashierName: stay.cashierName || staffSession.name,
          extensions: stay.extensionsCount ?? (stay.durationLabel.match(/\+/g) || []).length,
          ...(stay.consumptions && stay.consumptions.length > 0
            ? { consumptions: stay.consumptions }
            : {}),
        },
        ...prev.history,
      ],
    }));
    const checkedOutRoom = state.rooms.find((r) => r.id === stay.roomId);
    const checkedOutLabel =
      checkedOutRoom?.unitType === 'appartement'
        ? `Appartement ${stay.roomNumber}`
        : `Chambre ${stay.roomNumber}`;
    const checkoutReceipt: ReceiptData = {
      receiptNumber: stay.receiptNumber || `REC-${stay.id.slice(-4).toUpperCase()}`,
      roomNumber: stay.roomNumber,
      roomName: stay.roomName,
      guestName: stay.guestName,
      ...(stay.guestPhone ? { guestPhone: stay.guestPhone } : {}),
      durationLabel: stay.durationLabel,
      startedAt: stay.startedAt,
      endedAt: endedIso,
      amount: stay.amount,
      ...(stay.depositAmount !== undefined ? { depositAmount: stay.depositAmount } : {}),
      paymentMethod: stay.paymentMethod || 'Espèces',
      ...(stay.paymentDetail ? { paymentDetail: stay.paymentDetail } : {}),
      ...(stay.paymentRef ? { paymentRef: stay.paymentRef } : {}),
      ...(stay.fneReference ? { fneReference: stay.fneReference } : {}),
      ...(stay.fneInvoiceType ? { fneInvoiceType: stay.fneInvoiceType } : {}),
      ...(stay.clientNcc ? { clientNcc: stay.clientNcc } : {}),
      cashierName: stay.cashierName || staffSession.name,
      ...(stay.consumptions && stay.consumptions.length > 0
        ? { extras: stay.consumptions }
        : {}),
      statusLabel: 'Terminé',
    };
    pushToast(
      `${checkedOutLabel} libéré${checkedOutRoom?.unitType === 'appartement' ? '' : 'e'} et passé${checkedOutRoom?.unitType === 'appartement' ? '' : 'e'} en ménage.`,
      'ok',
      { label: 'Reçu', onClick: () => setActiveReceipt(checkoutReceipt) }
    );
  };

  const handleSettleHistoryItem = (id: string) => {
    const target = state.history.find((h) => h.id === id);
    if (!target) return;
    const { remaining } = getBalanceBreakdown(target.amount, target.depositAmount);
    if (remaining <= 0) return;
    const unitLabel = formatEntryUnitLabel(target.roomNumber, target.roomName);
    setState((prev) => ({
      ...prev,
      history: prev.history.map((h) =>
        h.id === id ? { ...h, depositAmount: h.amount } : h
      ),
      auditLog: withAudit(
        prev,
        'caisse',
        'Solde impayé encaissé',
        `${unitLabel} · ${target.guestName}`,
        `${formatFCFA(remaining)} réglé (${target.receiptNumber || target.id})`
      ),
    }));
    const settledReceipt = {
      receiptNumber: target.receiptNumber || `REC-${target.id.slice(-4).toUpperCase()}`,
      roomNumber: target.roomNumber,
      roomName: target.roomName,
      guestName: target.guestName,
      ...(target.guestPhone ? { guestPhone: target.guestPhone } : {}),
      durationLabel: target.durationLabel,
      startedAt: target.startedAt,
      endedAt: target.endedAt,
      amount: target.amount,
      depositAmount: target.amount,
      paymentMethod: target.paymentMethod || 'Espèces',
      ...(target.paymentDetail ? { paymentDetail: target.paymentDetail } : {}),
      ...(target.paymentRef ? { paymentRef: target.paymentRef } : {}),
      ...(target.fneReference ? { fneReference: target.fneReference } : {}),
      ...(target.fneInvoiceType ? { fneInvoiceType: target.fneInvoiceType } : {}),
      ...(target.clientNcc ? { clientNcc: target.clientNcc } : {}),
      ...(target.cashierName ? { cashierName: target.cashierName } : {}),
      ...(target.consumptions && target.consumptions.length > 0
        ? { extras: target.consumptions }
        : {}),
      statusLabel: 'Terminé' as const,
    };
    pushToast(`Solde de ${formatFCFA(remaining)} encaissé pour ${unitLabel}.`, 'ok', {
      label: 'Reçu',
      onClick: () => setActiveReceipt(settledReceipt),
    });
  };

  const handleAddAndSyncCustomImage = useCallback(
    (img: CustomGalleryImage) => {
      setCustomImages((prev) => [img, ...prev.filter((i) => i.id !== img.id)]);
      if (activeHotelId) {
        uploadedGalleryIdsRef.current.add(img.id);
        uploadHotelGalleryImage(activeHotelId, img).then((ok) => {
          if (ok) {
            pushToast('Photo compressée et synchronisée sur tous vos appareils.');
          } else if (img.dataUrl.length > 240000) {
            pushToast('Photo enregistrée localement (taille trop élevée pour le cloud).', 'warn');
          }
        });
      }
    },
    [activeHotelId, pushToast]
  );

  const handleSaveProduct = useCallback(
    (product: StockProduct) => {
      setState((prev) => {
        const exists = prev.products.some((p) => p.id === product.id);
        const products = exists
          ? prev.products.map((p) => (p.id === product.id ? product : p))
          : [product, ...prev.products];
        return {
          ...prev,
          products,
          auditLog: exists
            ? prev.auditLog
            : withAudit(prev, 'reglages', 'Article minibar ajouté', product.name, formatFCFA(product.unitPrice)),
        };
      });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [staffSession.name, staffSession.role]
  );

  const handleAdjustProductStock = useCallback((productId: string, delta: number) => {
    setState((prev) => ({
      ...prev,
      products: prev.products.map((p) =>
        p.id === productId ? { ...p, stockQty: Math.max(0, p.stockQty + delta) } : p
      ),
    }));
  }, []);

  const handleDeleteProduct = useCallback(
    (productId: string) => {
      setState((prev) => {
        const target = prev.products.find((p) => p.id === productId);
        return {
          ...prev,
          products: prev.products.filter((p) => p.id !== productId),
          auditLog: target
            ? withAudit(prev, 'reglages', 'Article minibar supprimé', target.name)
            : prev.auditLog,
        };
      });
      pushToast('Article supprimé du stock.');
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [pushToast, staffSession.name, staffSession.role]
  );

  const handleAddConsumption = useCallback(
    (stay: ActiveStay, product: StockProduct) => {
      if (product.trackStock !== false && product.stockQty <= 0) {
        pushToast(`${product.name} est en rupture de stock.`, 'warn');
        return;
      }
      const nowIso = new Date().toISOString();
      setState((prev) => {
        const liveProduct = prev.products.find((p) => p.id === product.id);
        if (!liveProduct) return prev;
        if (liveProduct.trackStock !== false && liveProduct.stockQty <= 0) return prev;
        const nextStays = prev.stays.map((s) => {
          if (s.id !== stay.id) return s;
          const current = s.consumptions ? [...s.consumptions] : [];
          const existingIdx = current.findIndex((c) => c.productId === product.id);
          if (existingIdx >= 0) {
            current[existingIdx] = {
              ...current[existingIdx],
              qty: current[existingIdx].qty + 1,
            };
          } else {
            const entry: StayConsumption = {
              id: safeId('con'),
              productId: product.id,
              name: product.name,
              unitPrice: liveProduct.unitPrice,
              qty: 1,
              addedAt: nowIso,
              addedBy: staffSession.name,
            };
            current.push(entry);
          }
          const updated: ActiveStay = {
            ...s,
            consumptions: current,
            amount: s.amount + liveProduct.unitPrice,
          };
          if (activeHotelId && updated.guestToken) {
            const targetRoom = prev.rooms.find((r) => r.id === updated.roomId);
            publishPublicStayPass(activeHotelId, updated, prev.settings, targetRoom, 'en_cours');
          }
          return updated;
        });
        const nextProducts = prev.products.map((p) =>
          p.id === product.id && p.trackStock !== false
            ? { ...p, stockQty: Math.max(0, p.stockQty - 1) }
            : p
        );
        return {
          ...prev,
          stays: nextStays,
          products: nextProducts,
          auditLog: withAudit(
            prev,
            'sejour',
            'Consommation ajoutée',
            `Ch. ${stay.roomNumber}`,
            `${liveProduct.name} (+${formatFCFA(liveProduct.unitPrice)})`
          ),
        };
      });
      pushToast(`${product.name} ajouté à la Chambre ${stay.roomNumber}.`);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [activeHotelId, pushToast, staffSession.name, staffSession.role]
  );

  const handleUpdateConsumptionQty = useCallback(
    (stay: ActiveStay, consumptionId: string, delta: number) => {
      if (delta === 0) return;
      setState((prev) => {
        const targetStay = prev.stays.find((s) => s.id === stay.id);
        const current = targetStay?.consumptions || [];
        const item = current.find((c) => c.id === consumptionId);
        if (!targetStay || !item) return prev;
        if (delta > 0) {
          const prod = prev.products.find((p) => p.id === item.productId);
          if (prod && prod.trackStock !== false && prod.stockQty <= 0) {
            return prev;
          }
        }
        const nextQty = item.qty + delta;
        const nextConsumptions =
          nextQty <= 0
            ? current.filter((c) => c.id !== consumptionId)
            : current.map((c) => (c.id === consumptionId ? { ...c, qty: nextQty } : c));
        const priceDelta = delta * item.unitPrice;
        const updatedStay: ActiveStay = {
          ...targetStay,
          consumptions: nextConsumptions,
          amount: Math.max(0, targetStay.amount + priceDelta),
        };
        if (activeHotelId && updatedStay.guestToken) {
          const targetRoom = prev.rooms.find((r) => r.id === updatedStay.roomId);
          publishPublicStayPass(activeHotelId, updatedStay, prev.settings, targetRoom, 'en_cours');
        }
        return {
          ...prev,
          stays: prev.stays.map((s) => (s.id === stay.id ? updatedStay : s)),
          products: prev.products.map((p) =>
            p.id === item.productId && p.trackStock !== false
              ? { ...p, stockQty: Math.max(0, p.stockQty - delta) }
              : p
          ),
        };
      });
    },
    [activeHotelId]
  );

  const handleRemoveConsumption = useCallback(
    (stay: ActiveStay, consumptionId: string) => {
      setState((prev) => {
        const targetStay = prev.stays.find((s) => s.id === stay.id);
        const current = targetStay?.consumptions || [];
        const item = current.find((c) => c.id === consumptionId);
        if (!targetStay || !item) return prev;
        const refund = item.unitPrice * item.qty;
        const updatedStay: ActiveStay = {
          ...targetStay,
          consumptions: current.filter((c) => c.id !== consumptionId),
          amount: Math.max(0, targetStay.amount - refund),
        };
        if (activeHotelId && updatedStay.guestToken) {
          const targetRoom = prev.rooms.find((r) => r.id === updatedStay.roomId);
          publishPublicStayPass(activeHotelId, updatedStay, prev.settings, targetRoom, 'en_cours');
        }
        return {
          ...prev,
          stays: prev.stays.map((s) => (s.id === stay.id ? updatedStay : s)),
          products: prev.products.map((p) =>
            p.id === item.productId && p.trackStock !== false
              ? { ...p, stockQty: p.stockQty + item.qty }
              : p
          ),
        };
      });
      pushToast('Consommation retirée et remise en stock.');
    },
    [activeHotelId, pushToast]
  );

  const handleDismissAlert = (stay: ActiveStay) => {
    stopContinuousAlarm();
    setState((prev) => ({
      ...prev,
      stays: prev.stays.map((s) =>
        s.id === stay.id ? { ...s, alertDismissed: true, snoozedUntil: undefined } : s
      ),
    }));
  };

  const handleStopAllAlarms = () => {
    stopContinuousAlarm();
    const overdueIds = new Set(overdueStays.map((s) => s.id));
    setState((prev) => ({
      ...prev,
      stays: prev.stays.map((s) =>
        overdueIds.has(s.id) ? { ...s, alertDismissed: true, snoozedUntil: undefined } : s
      ),
    }));
    pushToast('Alarme arrêtée.');
  };

  const handleApproveExtension = (req: GuestExtensionRequest, paidNow: boolean) => {
    const targetStay =
      state.stays.find((s) => s.id === req.stayId) ||
      state.stays.find((s) => s.guestToken && s.guestToken === req.passId);
    if (!targetStay) {
      if (activeHotelId) void deleteGuestExtensionRequest(activeHotelId, req.id);
      setPendingExtRequests((prev) => prev.filter((a) => a.id !== req.id));
      pushToast('Ce séjour est déjà terminé ou introuvable.', 'warn');
      return;
    }

    const baseMs = Math.max(Date.now(), new Date(targetStay.endsAt).getTime());
    const nextEnd = new Date(baseMs + req.addMinutes * 60 * 1000).toISOString();
    const safeExtra = Math.max(0, Math.round(req.extraAmount));
    const prevPaid = getBalanceBreakdown(targetStay.amount, targetStay.depositAmount).paid;
    const nextAmount = targetStay.amount + safeExtra;
    const nextDeposit = paidNow ? prevPaid + safeExtra : prevPaid;

    const updatedStay: ActiveStay = {
      ...targetStay,
      durationMinutes: targetStay.durationMinutes + req.addMinutes,
      durationLabel: `${targetStay.durationLabel} ${req.durationLabel}`,
      endsAt: nextEnd,
      amount: nextAmount,
      depositAmount: nextDeposit,
      extensionsCount: (targetStay.extensionsCount || 0) + 1,
      alertDismissed: false,
      preAlertPlayed: false,
      snoozedUntil: undefined,
      lastGuestExtensionAt: new Date().toISOString(),
      lastGuestExtensionLabel: req.durationLabel,
      lastGuestExtensionAmount: safeExtra,
    };

    lastAlarmRef.current.delete(targetStay.id);
    preAlertedRef.current.delete(targetStay.id);

    setState((prev) => ({
      ...prev,
      stays: prev.stays.map((s) => (s.id === targetStay.id ? updatedStay : s)),
      auditLog: withAudit(
        prev,
        'sejour',
        paidNow ? 'Prolongation QR validée et encaissée' : 'Prolongation QR validée (à régler)',
        `Ch. ${targetStay.roomNumber}`,
        `${req.durationLabel} · +${formatFCFA(safeExtra)}`
      ),
    }));

    if (activeHotelId) {
      const targetRoom = state.rooms.find((r) => r.id === targetStay.roomId);
      publishPublicStayPass(activeHotelId, updatedStay, state.settings, targetRoom, 'en_cours');
      void deleteGuestExtensionRequest(activeHotelId, req.id);
    }
    setPendingExtRequests((prev) => prev.filter((a) => a.id !== req.id));
    pushToast(
      paidNow
        ? `Ch. ${targetStay.roomNumber} prolongée (${req.durationLabel}) et encaissée (+${formatFCFA(safeExtra)}).`
        : `Ch. ${targetStay.roomNumber} prolongée (${req.durationLabel}) — ${formatFCFA(safeExtra)} ajouté à la facture.`
    );
  };

  const handleRejectExtension = (req: GuestExtensionRequest) => {
    const targetStay =
      state.stays.find((s) => s.id === req.stayId) ||
      state.stays.find((s) => s.guestToken && s.guestToken === req.passId);
    if (targetStay && activeHotelId) {
      const targetRoom = state.rooms.find((r) => r.id === targetStay.roomId);
      const rejectedSnapshot: ActiveStay = {
        ...targetStay,
        lastGuestExtensionAt: new Date().toISOString(),
        lastGuestExtensionLabel: 'Refusée',
        lastGuestExtensionAmount: 0,
      };
      publishPublicStayPass(activeHotelId, rejectedSnapshot, state.settings, targetRoom, 'en_cours');
    }
    if (activeHotelId) {
      void deleteGuestExtensionRequest(activeHotelId, req.id);
    }
    setState((prev) => ({
      ...prev,
      auditLog: withAudit(
        prev,
        'sejour',
        'Prolongation QR refusée',
        `Ch. ${req.roomNumber}`,
        `${req.durationLabel} · ${formatFCFA(req.extraAmount)}`
      ),
    }));
    setPendingExtRequests((prev) => prev.filter((a) => a.id !== req.id));
    pushToast(`Demande de prolongation Ch. ${req.roomNumber} refusée.`, 'warn');
  };

  const handleDismissPreAlert = (stayId: string) => {
    preAlertedRef.current.add(stayId);
    setState((prev) => ({
      ...prev,
      stays: prev.stays.map((s) => (s.id === stayId ? { ...s, preAlertPlayed: true } : s)),
    }));
  };

  const handleAssignCleaning = (room: SimpleRoom, staffName: string) => {
    const cleanName = staffName.trim();
    const nowIso = new Date().toISOString();
    setState((prev) => ({
      ...prev,
      rooms: prev.rooms.map((r) =>
        r.id === room.id
          ? {
              ...r,
              cleaningAssignedTo: cleanName || undefined,
              cleaningStartedAt: r.cleaningStartedAt || nowIso,
              cleaningTargetMinutes:
                r.cleaningTargetMinutes || prev.settings.defaultCleaningMinutes || 20,
            }
          : r
      ),
      auditLog: cleanName
        ? withAudit(prev, 'menage', 'Ménage assigné', `Ch. ${room.number}`, `Assignée à ${cleanName}`)
        : prev.auditLog,
    }));
    if (cleanName) {
      pushToast(`Ménage Chambre ${room.number} assigné à ${cleanName}.`);
    }
  };

  const handleMarkReady = (room: SimpleRoom) => {
    const elapsedMin = room.cleaningStartedAt
      ? Math.max(1, Math.round((Date.now() - new Date(room.cleaningStartedAt).getTime()) / 60000))
      : null;
    const detailParts = [
      room.cleaningAssignedTo ? `Par ${room.cleaningAssignedTo}` : '',
      elapsedMin ? `${elapsedMin} min` : '',
    ].filter(Boolean);
    setState((prev) => ({
      ...prev,
      rooms: prev.rooms.map((r) =>
        r.id === room.id
          ? {
              ...r,
              status: 'libre',
              cleaningAssignedTo: undefined,
              cleaningStartedAt: undefined,
              cleaningTargetMinutes: undefined,
            }
          : r
      ),
      auditLog: withAudit(
        prev,
        'menage',
        room.status === 'maintenance' ? 'Remise en service' : 'Ménage terminé',
        `Ch. ${room.number}`,
        detailParts.length > 0 ? detailParts.join(' · ') : undefined
      ),
    }));
    pushToast(`Chambre ${room.number} prête et disponible.`);
  };

  const handleUpdateSettings = (patch: Partial<SimpleSettings>) => {
    const nextSettings: SimpleSettings = { ...state.settings, ...patch };
    setState((prev) => ({
      ...prev,
      settings: { ...prev.settings, ...patch },
    }));
    if (activeHotelId && ('wifiName' in patch || 'wifiPassword' in patch)) {
      for (const stay of state.stays) {
        if (stay.guestToken) {
          const stayRoom = state.rooms.find((r) => r.id === stay.roomId);
          publishPublicStayPass(activeHotelId, stay, nextSettings, stayRoom, 'en_cours');
        }
      }
    }
  };

  const handleSaveRoom = (room: SimpleRoom) => {
    if (!isManager) {
      pushToast('Action réservée à l’Admin.', 'err');
      return;
    }
    const isApt = room.unitType === 'appartement';
    const unitShort = isApt ? 'Appart.' : 'Ch.';
    const unitFull = isApt ? 'Appartement' : 'Chambre';
    setState((prev) => {
      const exists = prev.rooms.some((r) => r.id === room.id);
      return {
        ...prev,
        rooms: exists
          ? prev.rooms.map((r) => (r.id === room.id ? { ...r, ...room } : r))
          : [...prev.rooms, room],
        stays: exists
          ? prev.stays.map((s) =>
              s.roomId === room.id
                ? { ...s, roomNumber: room.number, roomName: room.name }
                : s
            )
          : prev.stays,
        auditLog: withAudit(
          prev,
          'chambre',
          exists ? `${unitFull} modifié${isApt ? '' : 'e'}` : `${unitFull} créé${isApt ? '' : 'e'}`,
          `${unitShort} ${room.number} · ${room.name}`,
          `1 h : ${formatFCFA(room.rate1h)} · Statut : ${room.status}`
        ),
      };
    });
    pushToast(`${unitFull} ${room.number} enregistré${isApt ? '' : 'e'}.`);
  };

  const handleDeleteRoom = (roomId: string) => {
    if (!isManager) {
      pushToast('Suppression réservée à l’Admin.', 'err');
      return;
    }
    const removedStays = state.stays.filter((s) => s.roomId === roomId);
    removedStays.forEach((s) => {
      lastAlarmRef.current.delete(s.id);
      preAlertedRef.current.delete(s.id);
    });
    if (removedStays.length > 0) {
      stopContinuousAlarm();
    }
    const targetRoom = state.rooms.find((r) => r.id === roomId);
    setState((prev) => ({
      ...prev,
      rooms: prev.rooms.filter((r) => r.id !== roomId),
      stays: prev.stays.filter((s) => s.roomId !== roomId),
      reservations: prev.reservations.map((res) =>
        res.roomId === roomId
          ? { ...res, roomId: undefined, roomNumber: undefined, roomName: undefined }
          : res
      ),
      auditLog: withAudit(
        prev,
        'chambre',
        'Chambre supprimée',
        targetRoom ? `Ch. ${targetRoom.number} · ${targetRoom.name}` : undefined
      ),
    }));
    pushToast(targetRoom ? `Chambre ${targetRoom.number} supprimée.` : 'Chambre supprimée.');
  };

  const openNewRoom = (unitType: SimpleUnitType = 'chambre') => {
    setEditingRoom(null);
    setEditorDefaultUnitType(unitType);
    setFocusRoomPrice(false);
    setRoomEditorOpen(true);
  };

  const openEditRoom = (room: SimpleRoom, focusPrice = false) => {
    setEditingRoom(room);
    setEditorDefaultUnitType(room.unitType === 'appartement' ? 'appartement' : 'chambre');
    setFocusRoomPrice(focusPrice);
    setRoomEditorOpen(true);
  };

  const handleUpdateRoomPrices = (
    roomId: string,
    patch: Partial<Pick<SimpleRoom, 'rate1h' | 'rate2h' | 'rate3h' | 'rate6h' | 'rateNight'>>
  ) => {
    if (!isManager) {
      pushToast('Modification des tarifs réservée à l’Admin.', 'err');
      return;
    }
    setState((prev) => ({
      ...prev,
      rooms: prev.rooms.map((r) => (r.id === roomId ? { ...r, ...patch } : r)),
    }));
  };

  const computeDerivedRates = (rate1h: number) => {
    const base = Math.max(0, rate1h);
    return {
      rate1h: base,
      rate2h: Math.round((base * 1.8) / 100) * 100,
      rate3h: Math.round((base * 2.5) / 100) * 100,
      rate6h: Math.round((base * 4.2) / 100) * 100,
      rateNight: Math.round((base * 7) / 100) * 100,
    };
  };

  const startInlinePriceEdit = (room: SimpleRoom) => {
    setInlinePriceRoomId(room.id);
    setInlinePriceDraft(String(room.rate1h));
    setTimeout(() => {
      inlinePriceInputRef.current?.focus();
      inlinePriceInputRef.current?.select();
    }, 20);
  };

  const cancelInlinePriceEdit = () => {
    setInlinePriceRoomId(null);
    setInlinePriceDraft('');
  };

  const commitInlinePriceEdit = (room: SimpleRoom) => {
    const parsed = Math.max(0, Math.round(Number(inlinePriceDraft) || 0));
    if (inlineAutoRecalc) {
      handleUpdateRoomPrices(room.id, computeDerivedRates(parsed));
    } else {
      handleUpdateRoomPrices(room.id, { rate1h: parsed });
    }
    setState((prev) => ({
      ...prev,
      auditLog: withAudit(
        prev,
        'chambre',
        'Tarif horaire modifié',
        `Ch. ${room.number}`,
        `${formatFCFA(room.rate1h)} → ${formatFCFA(parsed)} / h`
      ),
    }));
    setInlinePriceRoomId(null);
    setInlinePriceDraft('');
    pushToast(
      `Chambre ${room.number} : ${formatFCFA(parsed)} / h${inlineAutoRecalc ? ' (forfaits ajustés)' : ''}.`
    );
  };

  const handleAddReservation = (res: SimpleReservation) => {
    setState((prev) => ({
      ...prev,
      reservations: [res, ...prev.reservations],
    }));
  };

  const handleUpdateReservation = (updated: SimpleReservation) => {
    setState((prev) => ({
      ...prev,
      reservations: prev.reservations.map((r) => (r.id === updated.id ? updated : r)),
    }));
  };

  const handleUpdateReservationStatus = (id: string, status: SimpleReservation['status']) => {
    setState((prev) => ({
      ...prev,
      reservations: prev.reservations.map((r) => (r.id === id ? { ...r, status } : r)),
    }));
  };

  const handleDeleteReservation = (id: string) => {
    if (!isManager) {
      pushToast('Suppression réservée à l’Admin.', 'err');
      return;
    }
    setState((prev) => ({
      ...prev,
      reservations: prev.reservations.filter((r) => r.id !== id),
    }));
  };

  const handleStartStayFromReservation = (res: SimpleReservation) => {
    const requestedRoom = res.roomId
      ? state.rooms.find((r) => r.id === res.roomId)
      : undefined;
    const requestedType = requestedRoom?.unitType;
    const targetRoom =
      state.rooms.find((r) => r.id === res.roomId && r.status === 'libre') ||
      (requestedType
        ? state.rooms.find((r) => r.unitType === requestedType && r.status === 'libre')
        : undefined) ||
      state.rooms.find((r) => r.status === 'libre');
    if (!targetRoom) {
      pushToast('Aucune chambre ou appartement libre pour démarrer cette réservation.', 'err');
      return;
    }
    unlockAudio();
    handleCheckIn({
      room: targetRoom,
      guestName: res.guestName,
      ...(res.guestPhone ? { guestPhone: res.guestPhone } : {}),
      durationMinutes: res.durationMinutes,
      durationLabel: res.durationLabel,
      amount: res.amount,
      depositAmount: res.depositAmount !== undefined ? res.depositAmount : res.amount,
      paymentMethod: state.settings.defaultPaymentMethod || 'Espèces',
      ...(res.notes ? { notes: res.notes } : {}),
      openReceiptAfter: true,
    });
    handleUpdateReservationStatus(res.id, 'arrivee');
    setTab(targetRoom.unitType === 'appartement' ? 'apartments' : 'rooms');
  };

  const handleSaveClientProfile = (profile: ClientProfile) => {
    setState((prev) => {
      const exists = prev.clients.some((c) => c.id === profile.id);
      return {
        ...prev,
        clients: exists
          ? prev.clients.map((c) => (c.id === profile.id ? profile : c))
          : [profile, ...prev.clients],
      };
    });
  };

  const handleDeleteHistoryItem = (id: string) => {
    if (!isManager) {
      pushToast('Action réservée à l’Admin.', 'err');
      return;
    }
    const target = state.history.find((h) => h.id === id);
    const targetLabel = target
      ? formatEntryUnitLabel(target.roomNumber, target.roomName)
      : undefined;
    setState((prev) => ({
      ...prev,
      history: prev.history.filter((h) => h.id !== id),
      auditLog: withAudit(
        prev,
        'historique',
        'Enregistrement supprimé',
        target ? `${targetLabel} (${target.receiptNumber || ''})` : undefined,
        target ? `${target.guestName} · ${formatFCFA(target.amount)}` : undefined
      ),
    }));
    pushToast('Enregistrement supprimé de l’historique.');
  };

  const handleAddExpense = (item: ExpenseItem) => {
    setState((prev) => ({
      ...prev,
      expenses: [{ ...item, cashierName: item.cashierName || staffSession.name }, ...prev.expenses],
    }));
  };

  const handleDeleteExpense = (id: string) => {
    if (!isManager) {
      pushToast('Suppression réservée à l’Admin.', 'err');
      return;
    }
    const target = state.expenses.find((e) => e.id === id);
    setState((prev) => ({
      ...prev,
      expenses: prev.expenses.filter((e) => e.id !== id),
      auditLog: withAudit(
        prev,
        'depense',
        'Dépense supprimée',
        target?.label,
        target ? `${target.category} · ${formatFCFA(target.amount)}` : undefined
      ),
    }));
    pushToast('Dépense supprimée.');
  };

  const handleSaveCashShift = (shift: CashShift) => {
    setState((prev) => ({
      ...prev,
      cashShifts: [shift, ...prev.cashShifts.filter((s) => s.id !== shift.id)],
      auditLog: withAudit(
        prev,
        'caisse',
        'Clôture de caisse validée',
        shift.openedBy,
        `Attendu ${formatFCFA(shift.expectedCash)} · Compté ${formatFCFA(shift.countedCash ?? shift.expectedCash)} · Écart ${formatFCFA(shift.difference ?? 0)}`
      ),
    }));
  };

  const handleDeleteCashShift = (id: string) => {
    if (!isManager) {
      pushToast('Suppression réservée à l’Admin.', 'err');
      return;
    }
    const target = state.cashShifts.find((s) => s.id === id);
    setState((prev) => ({
      ...prev,
      cashShifts: prev.cashShifts.filter((s) => s.id !== id),
      auditLog: withAudit(
        prev,
        'caisse',
        'Clôture supprimée',
        target?.openedBy,
        target ? `Écart ${formatFCFA(target.difference ?? 0)}` : undefined
      ),
    }));
    pushToast('Clôture supprimée.');
  };

  // Automatically clear offline warning and retry sync when network returns
  useEffect(() => {
    const onOnline = () => {
      cloudSyncErrorShownRef.current = false;
      setCloudOffline(false);
    };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, []);

  const handleAddStaff = (member: StaffMember) => {
    if (!isManager) {
      pushToast('Action réservée à l’Admin.', 'err');
      return;
    }
    setState((prev) => ({
      ...prev,
      staff: [...prev.staff, member],
    }));
  };

  const handleDeleteStaff = (id: string) => {
    if (!isManager) {
      pushToast('Action réservée à l’Admin.', 'err');
      return;
    }
    setState((prev) => ({
      ...prev,
      staff: prev.staff.filter((m) => m.id !== id),
    }));
  };

  const handleCloudSignIn = async () => {
    setCloudSyncing(true);
    try {
      const user = await signInHotelCloud();
      setCloudUserUid(user.uid);
      setCloudUserEmail(user.email || user.displayName || 'Compte connecté');
      setCloudUserVerified(Boolean(user.emailVerified));
      pushToast(`Connecté : ${user.email || 'Compte Google'}. Synchro temps réel active.`);
    } catch (err) {
      const code = (err as { code?: string } | null)?.code || '';
      if (code === 'auth/unauthorized-domain') {
        const host = typeof window !== 'undefined' ? window.location.hostname : '';
        pushToast(
          `Domaine non autorisé (${host}). Ajoutez-le dans Firebase Console → Authentication → Domaines autorisés.`,
          'err'
        );
      } else if (code === 'auth/popup-blocked') {
        pushToast('Fenêtre de connexion bloquée. Autorisez les pop-ups puis réessayez.', 'warn');
      } else {
        pushToast('Connexion Google annulée ou indisponible.', 'warn');
      }
    } finally {
      setCloudSyncing(false);
    }
  };

  const handleCloudSignOut = async () => {
    setCloudSyncing(true);
    try {
      await signOutHotelCloud();
      setCloudUserUid(null);
      setCloudUserEmail(null);
      setCloudUserVerified(false);
      setCloudLiveActive(false);
      setCloudMembers([]);
      syncCacheRef.current = null;
      liveReadyRef.current = false;
      pushToast('Déconnecté de la synchronisation en ligne.');
    } catch {
      pushToast('Impossible de se déconnecter.', 'err');
    } finally {
      setCloudSyncing(false);
    }
  };

  const handleBindCurrentDomain = async () => {
    if (!activeHotelId) {
      pushToast('Connectez-vous d’abord avec Google.', 'warn');
      return;
    }
    setCloudSyncing(true);
    try {
      await bindDomainToHotel({
        domainKey,
        hostname: domainHostname || 'hotelsk-topaz.vercel.app',
        hotelId: activeHotelId,
        hotelName: state.settings.hotelName,
      });
      pushToast(
        'Espace global activé : téléphone, ordinateur et AI Studio voient désormais les mêmes données.'
      );
    } catch {
      pushToast(
        'Liaison de l’espace global réservée au compte administrateur.',
        'err'
      );
    } finally {
      setCloudSyncing(false);
    }
  };

  const handleRequestSharedAccess = async () => {
    const currentUser = auth.currentUser;
    if (!currentUser || !targetSharedHotelId) return;
    setCloudSyncing(true);
    try {
      await requestHotelAccess(targetSharedHotelId, currentUser);
      pushToast('Demande envoyée au gérant. En attente d’autorisation.');
    } catch {
      pushToast(
        'Demande impossible. Connectez-vous avec le compte Google principal ou déployez firestore.rules.',
        'err'
      );
    } finally {
      setCloudSyncing(false);
    }
  };

  const handleApproveMember = async (member: HotelMember, role: 'reception' | 'gerant') => {
    if (!activeHotelId) return;
    try {
      await updateHotelMemberRole(activeHotelId, member, role);
      pushToast(`${member.displayName} autorisé (${role === 'gerant' ? 'Gérant' : 'Réception'}).`);
    } catch {
      pushToast('Impossible de mettre à jour ce membre.', 'err');
    }
  };

  const handleRemoveMember = async (memberUid: string) => {
    if (!activeHotelId) return;
    try {
      await removeHotelMember(activeHotelId, memberUid);
      pushToast('Accès retiré.');
    } catch {
      pushToast('Impossible de retirer cet accès.', 'err');
    }
  };

  const handleCloudPush = async () => {
    if (!activeHotelId) {
      pushToast('Connectez-vous d’abord avec Google.', 'warn');
      return;
    }
    setCloudSyncing(true);
    try {
      await pushHotelWorkspace(activeHotelId, state);
      if (
        isCloudBootstrapAdmin &&
        (!domainBinding || domainBinding.domainKey !== GLOBAL_WORKSPACE_KEY)
      ) {
        await bindDomainToHotel({
          domainKey: GLOBAL_WORKSPACE_KEY,
          hostname: domainHostname || 'hotelsk-topaz.vercel.app',
          hotelId: activeHotelId,
          hotelName: state.settings.hotelName,
        }).catch(() => {});
      }
      setState((prev) => ({
        ...prev,
        settings: {
          ...prev.settings,
          cloudHotelId: activeHotelId,
          cloudLastSyncAt: new Date().toISOString(),
        },
      }));
      pushToast('Données publiées en ligne pour tous vos appareils.');
    } catch {
      pushToast(
        'Envoi refusé. Vérifiez que les règles Firebase (firestore.rules) sont bien déployées.',
        'err'
      );
    } finally {
      setCloudSyncing(false);
    }
  };

  const handleCloudPull = async () => {
    if (!activeHotelId) {
      pushToast('Connectez-vous d’abord avec Google.', 'warn');
      return;
    }
    setCloudSyncing(true);
    try {
      const pulled = await pullHotelWorkspace(activeHotelId);
      if (!pulled) {
        pushToast('Aucune sauvegarde en ligne trouvée pour cet hôtel.', 'warn');
        return;
      }
      setState((prev) => ({
        ...prev,
        ...(pulled.rooms && pulled.rooms.length > 0 ? { rooms: pulled.rooms } : {}),
        ...(pulled.stays ? { stays: pulled.stays } : {}),
        ...(pulled.reservations ? { reservations: pulled.reservations } : {}),
        ...(pulled.history ? { history: pulled.history } : {}),
        ...(pulled.expenses ? { expenses: pulled.expenses } : {}),
        ...(pulled.cashShifts ? { cashShifts: pulled.cashShifts } : {}),
        ...(pulled.clients ? { clients: pulled.clients } : {}),
        ...(pulled.staff ? { staff: pulled.staff } : {}),
        ...(pulled.products ? { products: pulled.products } : {}),
        settings: {
          ...prev.settings,
          ...(pulled.settings || {}),
          cloudHotelId: activeHotelId,
          cloudLastSyncAt: new Date().toISOString(),
        },
      }));
      pushToast('Données récupérées depuis le cloud.');
    } catch {
      pushToast(
        'Récupération refusée. Vérifiez que les règles Firebase (firestore.rules) sont bien déployées.',
        'err'
      );
    } finally {
      setCloudSyncing(false);
    }
  };

  const handleExportBackup = () => {
    if (!isManager) {
      pushToast('Action réservée à l’Admin.', 'err');
      return;
    }
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sauvegarde-chambres-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    pushToast('Sauvegarde exportée.');
  };

  const handleImportBackup = (rawJson: string): boolean => {
    if (!isManager) {
      pushToast('Action réservée à l’Admin.', 'err');
      return false;
    }
    const parsed = parseBackupJson(rawJson);
    if (!parsed) return false;
    stopContinuousAlarm();
    lastAlarmRef.current.clear();
    preAlertedRef.current.clear();
    setState({
      ...parsed,
      auditLog: withAudit(parsed, 'reglages', 'Sauvegarde importée'),
    });
    return true;
  };

  const handleResetDemo = () => {
    if (!isManager) {
      pushToast('Action réservée à l’Admin.', 'err');
      return;
    }
    stopContinuousAlarm();
    lastAlarmRef.current.clear();
    preAlertedRef.current.clear();
    setState((prev) => ({
      ...prev,
      rooms: prev.rooms.map((r) => ({
        ...r,
        status: 'libre',
        cleaningAssignedTo: undefined,
        cleaningStartedAt: undefined,
        cleaningTargetMinutes: undefined,
      })),
      stays: [],
      reservations: [],
      history: [],
      expenses: [],
      cashShifts: [],
      auditLog: withAudit(prev, 'reglages', 'Données de démo effacées'),
    }));
    pushToast('Données de démo effacées. Toutes les chambres sont libres.');
  };

  // Public guest receipt QR tracking page (live countdown + self-service time extension, no PIN)
  if (isGuestTrackingView) {
    return <GuestStayPage />;
  }

  // Public client booking catalog (no PIN required)
  if (publicView) {
    return (
      <PublicBookingPage
        rooms={state.rooms}
        settings={state.settings}
        cloudHotelIdParam={
          explicitUrlHotelId ||
          domainBinding?.hotelId ||
          activeHotelId ||
          state.settings.cloudHotelId ||
          savedTargetHotelId
        }
        resolveUrl={resolveUrl}
        onSaveLocalReservation={(res) => {
          handleAddReservation(res);
        }}
        onExitToManager={() => {
          setPublicView(false);
          if (typeof window !== 'undefined' && window.location.search.includes('reserver=1')) {
            window.history.replaceState({}, '', window.location.pathname);
          }
        }}
      />
    );
  }

  if (state.settings.pinEnabled && !unlocked) {
    return (
      <SimplePinGate
        hotelName={state.settings.hotelName}
        staff={state.staff}
        onUnlock={(session) => {
          setStaffSession(session);
          saveStaffSession(session);
          setSessionPinUnlocked(true);
          setUnlocked(true);
          const allowed = (session.allowedServices || []).filter(
            (s): s is 'rooms' | 'apartments' | 'pool' =>
              s === 'rooms' || s === 'apartments' || s === 'pool'
          );
          if (session.role === 'menage') {
            setTab('rooms');
            setFilter('a_nettoyer');
          } else if (session.role !== 'gerant' && allowed.length === 1) {
            setFilter('all');
            setRoomSearch('');
            setTab(allowed[0]);
          } else {
            setFilter('all');
            setTab('home');
          }
        }}
      />
    );
  }

  const liveClock = new Date(nowMs).toLocaleTimeString('fr-FR', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });

  return (
    <div className="h-[100dvh] w-full bg-[#F6F7F9] text-[#111827] flex flex-col overflow-hidden print:h-auto print:overflow-visible">
      {/* Strict 3-zone Top Bar Contract — permanently pinned above scroll viewport */}
      <header className="shrink-0 z-30 pt-safe px-safe bg-white/95 backdrop-blur-md border-b border-[#E5E7EB] no-print">
        <div className="max-w-[1440px] h-12 sm:h-14 mx-auto px-2.5 sm:px-4 flex items-center justify-between gap-2 sm:gap-6">
          {/* Zone 1: Brand icon + wordmark */}
          <button
            type="button"
            onClick={() =>
              setTab(
                isHousekeeping
                  ? 'rooms'
                  : isSingleServiceStaff && restrictedServices
                  ? restrictedServices[0]
                  : 'home'
              )
            }
            className="inline-flex items-center gap-2 font-display text-base sm:text-xl font-bold tracking-tight text-[#111827] whitespace-nowrap truncate min-w-0 text-left"
          >
            <img
              src="/pwa-192x192.png"
              alt={state.settings.hotelName}
              className="w-7 h-7 sm:w-8 sm:h-8 rounded-full object-cover shrink-0 shadow-xs"
            />
            <span className="truncate">{state.settings.hotelName}</span>
          </button>

          {/* Zone 2: clearly separated Services | Gestion nav links (hidden for housekeeping role) */}
          {!isHousekeeping ? (
            <nav
              className="hidden md:flex items-center gap-2.5 lg:gap-3.5 text-[13px] font-medium shrink-0"
              aria-label="Navigation principale"
            >
              {!isSingleServiceStaff && (
                <button
                  type="button"
                  onClick={() => setTab('home')}
                  className={`relative py-1 transition-colors whitespace-nowrap shrink-0 ${
                    tab === 'home' ? 'text-[#111827] font-semibold' : 'text-[#6B7280] hover:text-[#111827]'
                  }`}
                >
                  Accueil
                  {tab === 'home' && (
                    <span className="absolute left-0 right-0 -bottom-[17px] h-0.5 bg-[#111827] rounded-full" />
                  )}
                </button>
              )}
              {([
                { id: 'rooms' as const, label: 'Chambres', activeText: 'text-[#1D4ED8]', bar: 'bg-[#2563EB]' },
                { id: 'apartments' as const, label: 'Appart.', activeText: 'text-[#15803D]', bar: 'bg-[#16A34A]' },
                { id: 'pool' as const, label: 'Piscine', activeText: 'text-[#0E7490]', bar: 'bg-[#0891B2]' },
              ] as const)
                .filter((item) => canAccessService(item.id))
                .map((item) => {
                  const active = tab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        if (item.id === 'rooms' || item.id === 'apartments') {
                          setFilter('all');
                          setRoomSearch('');
                        }
                        setTab(item.id);
                      }}
                      className={`relative py-1 transition-colors whitespace-nowrap shrink-0 ${
                        active ? `${item.activeText} font-semibold` : 'text-[#6B7280] hover:text-[#111827]'
                      }`}
                    >
                      {item.label}
                      {active && (
                        <span className={`absolute left-0 right-0 -bottom-[17px] h-0.5 ${item.bar} rounded-full`} />
                      )}
                    </button>
                  );
                })}
              {!restrictedServices && (
                <>
                  <span className="h-4 w-px bg-[#E5E7EB] mx-0.5 shrink-0" aria-hidden="true" />
                  {([
                    { id: 'cash' as const, label: 'Caisse' },
                    { id: 'history' as const, label: 'Historique' },
                    ...(isManager ? [{ id: 'settings' as const, label: 'Réglages' }] : []),
                  ]).map((item) => {
                    const active = tab === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setTab(item.id)}
                        className={`relative py-1 transition-colors whitespace-nowrap shrink-0 ${
                          active ? 'text-[#111827] font-semibold' : 'text-[#6B7280] hover:text-[#111827]'
                        }`}
                      >
                        {item.label}
                        {active && (
                          <span className="absolute left-0 right-0 -bottom-[17px] h-0.5 bg-[#111827] rounded-full" />
                        )}
                      </button>
                    );
                  })}
                </>
              )}
            </nav>
          ) : (
            <span className="text-xs font-semibold text-[#6B7280] whitespace-nowrap">
              Mode Ménage
            </span>
          )}

          {/* Zone 3: single role-aware Lock / user switch + context CTA (no duplicate lock buttons inside tabs) */}
          <div className="flex items-center gap-1.5 shrink-0">
            {!isHousekeeping && (tab === 'rooms' || tab === 'apartments') && (
              <button
                type="button"
                onClick={() => {
                  unlockAudio();
                  setPreselectedRoomId(null);
                  setCheckInOpen(true);
                }}
                className={`h-9 px-2.5 sm:px-3.5 rounded-xl text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 ${
                  tab === 'apartments'
                    ? 'bg-[#15803D] hover:bg-[#166534]'
                    : 'bg-[#1D4ED8] hover:bg-[#1E40AF]'
                }`}
              >
                <Plus className="w-4 h-4 shrink-0" />
                <span className="sm:hidden">Entrée</span>
                <span className="hidden sm:inline">
                  {tab === 'apartments' ? 'Entrée appart.' : 'Entrée chambre'}
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setSessionPinUnlocked(false);
                setUnlocked(false);
              }}
              title="Verrouiller / changer d’utilisateur (Admin ou Caissier)"
              className={`h-9 px-2 sm:px-3 rounded-xl border text-[11px] sm:text-xs font-semibold inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 ${
                staffSession.role === 'gerant'
                  ? 'bg-[#EEF2FF] border-[#C7D2FE] text-[#3730A3] hover:bg-[#E0E7FF]'
                  : 'bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46] hover:bg-[#D1FAE5]'
              }`}
            >
              <Lock className="w-3.5 h-3.5 shrink-0" />
              <span className="max-w-[68px] sm:max-w-[96px] truncate">
                {getStaffRoleLabel(staffSession.role)}
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Independently Scrollable App Viewport */}
      <main className="flex-1 min-h-0 overflow-y-auto app-scroll px-safe w-full print:overflow-visible print:h-auto">
        <div className="max-w-[1440px] w-full mx-auto px-3 sm:px-4 py-2.5 sm:py-3.5 pb-5 sm:pb-6">
          <OfflineBadge
            cloudOffline={cloudOffline}
            cloudSyncing={cloudSyncing}
            lastSyncedAt={lastSyncedAt}
          />
          <InstallAppMobileBar />

        {/* Global pending guest QR extension approval banner (visible on all tabs) */}
        {!isHousekeeping && pendingExtRequests.length > 0 && (
          <div className="mb-2 space-y-1.5 no-print">
            {pendingExtRequests.map((req) => (
              <div
                key={req.id}
                className="bg-[#FFFBEB] border border-[#F59E0B] rounded-lg px-3 py-2 flex flex-col lg:flex-row lg:items-center justify-between gap-2"
              >
                <div className="flex items-center gap-2 text-[#92400E] min-w-0">
                  <Clock className="w-3.5 h-3.5 shrink-0 text-[#D97706]" />
                  <p className="text-xs font-semibold truncate">
                    QR{' '}
                    {state.rooms.find((r) => r.number === req.roomNumber)
                      ?.unitType === 'appartement'
                      ? 'Appart.'
                      : 'Ch.'}{' '}
                    {req.roomNumber} · <span className="font-mono">{req.durationLabel}</span> (+
                    {formatFCFA(req.extraAmount)})
                    {req.paymentPreference ? ` · ${req.paymentPreference}` : ''}
                  </p>
                </div>
                <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-1.5 shrink-0 w-full lg:w-auto">
                  <button
                    type="button"
                    onClick={() => handleApproveExtension(req, true)}
                    className="h-9 sm:h-8 px-2.5 sm:px-3 rounded-lg bg-[#059669] text-white text-[11px] font-semibold hover:bg-[#047857] whitespace-nowrap text-center"
                  >
                    Valider &amp; Encaisser
                  </button>
                  <button
                    type="button"
                    onClick={() => handleApproveExtension(req, false)}
                    className="h-9 sm:h-8 px-2.5 sm:px-3 rounded-lg bg-[#111827] text-white text-[11px] font-semibold hover:bg-[#1F2937] whitespace-nowrap text-center"
                  >
                    À régler
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRejectExtension(req)}
                    className="h-9 sm:h-8 px-2.5 sm:px-3 rounded-lg border border-[#FCA5A5] bg-white text-[11px] font-semibold text-[#DC2626] hover:bg-[#FEF2F2] whitespace-nowrap text-center"
                  >
                    Refuser
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const target = state.stays.find((s) => s.id === req.stayId);
                      if (target) setStayToEdit(target);
                      setTab('rooms');
                    }}
                    className="h-9 sm:h-8 px-2.5 rounded-lg border border-[#F59E0B] bg-white text-[11px] font-semibold text-[#92400E] hover:bg-[#FEF3C7] whitespace-nowrap text-center"
                  >
                    Voir
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Global pre-expiry client reminder banner with 1-tap pre-filled WhatsApp message */}
        {!isHousekeeping && preAlertStays.length > 0 && (
          <div className="mb-2 space-y-1.5 no-print">
            {preAlertStays.map((stay) => {
              const room = state.rooms.find((r) => r.id === stay.roomId);
              const minsLeft = Math.max(
                1,
                Math.ceil((new Date(stay.endsAt).getTime() - nowMs) / 60000)
              );
              const hasPhone = Boolean(
                stay.guestPhone && stay.guestPhone.replace(/\D/g, '').length >= 6
              );
              const guestPassUrl = stay.guestToken
                ? buildGuestStayUrl({
                    hotelId: activeHotelId || '',
                    stay,
                    room,
                    hotelName: state.settings.hotelName,
                    hotelPhone: state.settings.hotelPhone,
                  })
                : undefined;
              const reminderMsg = buildReminderWhatsAppMessage({
                hotelName: state.settings.hotelName,
                stay,
                minutesLeft: minsLeft,
                endTimeLabel: formatTimeShort(stay.endsAt),
                guestPassUrl,
              });
              return (
                <div
                  key={`pre-${stay.id}`}
                  className="bg-[#FFF7ED] border border-[#FDBA74] rounded-xl px-3 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div className="flex items-center justify-between gap-2 min-w-0">
                    <div className="flex items-center gap-2 text-[#9A3412] min-w-0">
                      <BellRing className="w-3.5 h-3.5 shrink-0 text-[#EA580C]" />
                      <p className="text-xs font-semibold truncate">
                        {room?.unitType === 'appartement' ? 'Appart.' : 'Ch.'} {stay.roomNumber} ·{' '}
                        <span className="font-mono">{minsLeft} min</span> ({formatTimeShort(stay.endsAt)})
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDismissPreAlert(stay.id)}
                      aria-label="Masquer"
                      className="sm:hidden w-8 h-8 rounded-lg flex items-center justify-center text-[#9A3412] hover:bg-[#FFEDD5] shrink-0"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0 w-full sm:w-auto">
                    {hasPhone && stay.guestPhone && (
                      <>
                        <a
                          href={buildWhatsAppHref(stay.guestPhone, reminderMsg)}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() => handleDismissPreAlert(stay.id)}
                          className="flex-1 sm:flex-none h-9 sm:h-8 px-2.5 sm:px-3 rounded-lg bg-[#16A34A] text-white text-xs sm:text-[11px] font-semibold hover:bg-[#15803D] inline-flex items-center justify-center gap-1 whitespace-nowrap"
                        >
                          <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                          <span>WhatsApp</span>
                        </a>
                        <a
                          href={buildSmsHref(
                            stay.guestPhone,
                            buildSmsReminderMessage({
                              template: state.settings.smsReminder?.template,
                              hotelName: state.settings.hotelName,
                              stay,
                              minutesLeft: minsLeft,
                              endTimeLabel: formatTimeShort(stay.endsAt),
                              guestPassUrl,
                            })
                          )}
                          onClick={() => handleDismissPreAlert(stay.id)}
                          className="flex-1 sm:flex-none h-9 sm:h-8 px-2.5 rounded-lg bg-[#2563EB] text-white text-xs sm:text-[11px] font-semibold hover:bg-[#1D4ED8] inline-flex items-center justify-center gap-1 whitespace-nowrap"
                        >
                          <MessageSquare className="w-3.5 h-3.5 shrink-0" />
                          <span>SMS</span>
                        </a>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => handleExtendStay(stay, 60)}
                      className="flex-1 sm:flex-none h-9 sm:h-8 px-2.5 rounded-lg border border-[#FDBA74] bg-white text-xs sm:text-[11px] font-semibold text-[#9A3412] hover:bg-[#FFEDD5] whitespace-nowrap"
                    >
                      +1 h
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDismissPreAlert(stay.id)}
                      aria-label="Masquer"
                      className="hidden sm:flex w-8 h-8 rounded-lg items-center justify-center text-[#9A3412] hover:bg-[#FFEDD5]"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Single global overdue alert bar (replaces duplicate Chambres banner) */}
        {!isHousekeeping && overdueStays.length > 0 && (
          <div className="mb-2.5 bg-[#DC2626] text-white rounded-xl px-3.5 py-2 flex items-center justify-between gap-2 shadow-xs no-print">
            <div className="flex items-center gap-2 min-w-0">
              <BellRing className="w-4 h-4 shrink-0" />
              <p className="text-xs sm:text-sm font-semibold truncate">
                Temps écoulé :{' '}
                {overdueStays
                  .map((s) => {
                    const r = state.rooms.find((rm) => rm.id === s.roomId || rm.number === s.roomNumber);
                    return `${r?.unitType === 'appartement' ? 'Appart.' : 'Ch.'} ${s.roomNumber}`;
                  })
                  .join(', ')}
              </p>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  const hasOverdueRoom = overdueStays.some((o) => {
                    const r = state.rooms.find((rm) => rm.id === o.roomId);
                    return r?.unitType !== 'appartement';
                  });
                  setTab(hasOverdueRoom ? 'rooms' : 'apartments');
                  setFilter('overdue');
                  setState((prev) => ({
                    ...prev,
                    stays: prev.stays.map((s) =>
                      overdueStays.some((o) => o.id === s.id)
                        ? { ...s, alertDismissed: false, snoozedUntil: undefined }
                        : s
                    ),
                  }));
                }}
                className="h-8 px-2.5 rounded-lg bg-white/15 hover:bg-white/25 text-white text-xs font-semibold whitespace-nowrap"
              >
                Voir
              </button>
              {unacknowledgedOverdue.length > 0 && (
                <button
                  type="button"
                  onClick={handleStopAllAlarms}
                  className="h-8 px-2.5 rounded-lg bg-white text-[#DC2626] text-xs font-bold hover:bg-[#FEF2F2] inline-flex items-center gap-1 whitespace-nowrap"
                >
                  <BellOff className="w-3.5 h-3.5" />
                  <span>Stop</span>
                </button>
              )}
            </div>
          </div>
        )}

        {/* Cloud sync bar — shown only to Admin on Accueil & Réglages to keep daily screens clean */}
        {!publicView &&
          !cloudLiveActive &&
          !isHousekeeping &&
          isManager &&
          (tab === 'home' || tab === 'settings') && (
          <div className="mb-2.5 bg-[#EFF6FF] border border-[#BFDBFE] rounded-xl px-3 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 no-print">
            <div className="flex items-start sm:items-center gap-2 text-[#1E40AF] min-w-0">
              <Cloud className="w-4 h-4 shrink-0 text-[#2563EB] mt-0.5 sm:mt-0" />
              <p className="text-xs font-medium leading-snug sm:truncate">
                {!cloudUserUid
                  ? publicLiveRoomsActive
                    ? 'Chambres en direct — connectez Google une fois pour synchroniser aussi séjours, paiements et modifications.'
                    : targetSharedHotelId
                    ? 'Espace partagé détecté — connectez Google une fois pour la synchro automatique complète.'
                    : 'Mode local — connectez Google une fois pour synchroniser téléphone, ordinateur et AI Studio automatiquement.'
                  : waitingForDomainCheck
                  ? 'Connexion automatique à l’espace partagé…'
                  : myMembership === 'loading'
                  ? 'Vérification de l’accès à l’espace partagé…'
                  : myMembership === 'unavailable'
                  ? 'Utilisez le compte Google principal ou vérifiez les règles Firestore.'
                  : myMembership && myMembership.role === 'pending'
                  ? 'En attente d’autorisation du gérant (Réglages).'
                  : targetSharedHotelId && isJoiningSharedHotel && myMembership === null
                  ? 'Demandez l’accès pour activer la synchro automatique complète sur cet appareil.'
                  : 'Synchronisation temps réel en cours…'}
              </p>
            </div>
            {!cloudUserUid ? (
              <button
                type="button"
                disabled={cloudSyncing}
                onClick={handleCloudSignIn}
                className="h-9 sm:h-7 px-3.5 rounded-lg bg-[#2563EB] text-white text-xs sm:text-[11px] font-semibold hover:bg-[#1D4ED8] whitespace-nowrap shrink-0 disabled:opacity-50 self-stretch sm:self-auto"
              >
                Connecter
              </button>
            ) : isJoiningSharedHotel && myMembership === null ? (
              <button
                type="button"
                disabled={cloudSyncing}
                onClick={handleRequestSharedAccess}
                className="h-9 sm:h-7 px-3.5 rounded-lg bg-[#2563EB] text-white text-xs sm:text-[11px] font-semibold hover:bg-[#1D4ED8] whitespace-nowrap shrink-0 disabled:opacity-50 self-stretch sm:self-auto"
              >
                Demander
              </button>
            ) : null}
          </div>
        )}

        <div key={tab} className="view-enter">
        {tab === 'home' && !isHousekeeping && (
          <div className="space-y-4 sm:space-y-6">
            <div className="flex items-end justify-between gap-2.5">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold text-[#6B7280] uppercase tracking-wider truncate">
                  {staffSession.name} · {getStaffRoleLabel(staffSession.role)}
                </p>
                <h1 className="font-display text-xl sm:text-3xl font-bold text-[#111827] tracking-tight mt-0.5 leading-tight">
                  Choisissez un service
                </h1>
              </div>
            </div>

            {/* Section 1: Distinct operational services (uniform horizontal rows on phones, 3-col cards on desktop) */}
            <section className="space-y-2">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#4B5563]">
                Mes services (espaces séparés)
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 sm:gap-3">
                {([
                  {
                    id: 'rooms' as const,
                    title: 'Chambres',
                    desc: 'Location à l’heure & nuitée',
                    subtitle: `${hubStats.roomsFree} libre${hubStats.roomsFree > 1 ? 's' : ''} · ${hubStats.roomsOccupied} occupée${hubStats.roomsOccupied > 1 ? 's' : ''}`,
                    meta: `${hubStats.roomsTotal} ch.`,
                    icon: BedDouble,
                    accent: 'bg-[#EFF6FF] text-[#1D4ED8] border-[#BFDBFE]',
                    topBar: 'bg-[#2563EB]',
                    borderHover: 'hover:border-[#93C5FD]',
                  },
                  {
                    id: 'apartments' as const,
                    title: 'Appartements',
                    desc: 'Location 2 h · 12 h · 1 jour',
                    subtitle: `${hubStats.aptsFree} libre${hubStats.aptsFree > 1 ? 's' : ''} · ${hubStats.aptsOccupied} occupé${hubStats.aptsOccupied > 1 ? 's' : ''}`,
                    meta: `${hubStats.aptsTotal} appart.`,
                    icon: Building2,
                    accent: 'bg-[#F0FDF4] text-[#15803D] border-[#BBF7D0]',
                    topBar: 'bg-[#16A34A]',
                    borderHover: 'hover:border-[#86EFAC]',
                  },
                  {
                    id: 'pool' as const,
                    title: 'Piscine & Espace',
                    desc: 'Entrées / pers., mariage & anniv.',
                    subtitle: `${hubStats.poolTodayCount} ticket${hubStats.poolTodayCount > 1 ? 's' : ''} aujourd’hui`,
                    meta: formatFCFA(hubStats.poolTodayTotal),
                    icon: Waves,
                    accent: 'bg-[#ECFEFF] text-[#0E7490] border-[#A5F3FC]',
                    topBar: 'bg-[#0891B2]',
                    borderHover: 'hover:border-[#67E8F9]',
                  },
                ] as const)
                  .filter((card) => canAccessService(card.id))
                  .map((card) => {
                  const Icon = card.icon;
                  return (
                    <button
                      key={card.id}
                      type="button"
                      onClick={() => {
                        if (card.id === 'rooms' || card.id === 'apartments') {
                          setFilter('all');
                          setRoomSearch('');
                        }
                        setTab(card.id);
                      }}
                      className={`group relative overflow-hidden bg-white border border-[#E5E7EB] ${card.borderHover} rounded-2xl p-3.5 sm:p-5 text-left tap-press hover:shadow-sm flex flex-row sm:flex-col items-center sm:items-stretch gap-3 sm:gap-3 min-h-[76px] sm:min-h-[172px]`}
                    >
                      <span className={`absolute top-0 left-0 bottom-0 w-1 sm:w-auto sm:bottom-auto sm:right-0 sm:h-1 ${card.topBar}`} />
                      <div className="flex items-center sm:items-start justify-between gap-1.5 pl-1 sm:pl-0 shrink-0 sm:pt-0.5">
                        <div
                          className={`w-11 h-11 sm:w-12 sm:h-12 rounded-xl border inline-flex items-center justify-center shrink-0 ${card.accent}`}
                        >
                          <Icon className="w-5 h-5 sm:w-6 sm:h-6" />
                        </div>
                        <ChevronRight className="hidden sm:block w-4 h-4 text-[#9CA3AF] group-hover:text-[#111827] group-hover:translate-x-0.5 transition-transform mt-1 shrink-0" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <h2 className="font-display text-[15px] sm:text-lg font-bold text-[#111827] leading-tight truncate">
                          {card.title}
                        </h2>
                        <p className="text-[11px] font-medium text-[#4B5563] mt-0.5 truncate sm:whitespace-normal sm:line-clamp-2 leading-snug">
                          {card.desc}
                        </p>
                        <p className="text-[11px] sm:text-xs text-[#6B7280] mt-0.5 sm:mt-1 truncate">
                          {card.subtitle}
                        </p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0 sm:mt-auto">
                        <p className="font-mono text-xs sm:text-sm font-bold text-[#111827] tabular-nums whitespace-nowrap">
                          {card.meta}
                        </p>
                        <ChevronRight className="sm:hidden w-4 h-4 text-[#9CA3AF] shrink-0" />
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Section 2: Unified management & reports (hidden for service-restricted staff) */}
            {!restrictedServices && (
            <section className="space-y-2">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#6B7280]">
                Gestion &amp; suivi (tout regroupé)
              </p>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
                {([
                  {
                    id: 'reservations' as const,
                    title: 'Réservations',
                    subtitle: `${upcomingReservations.length} arrivée${upcomingReservations.length > 1 ? 's' : ''} prévue${upcomingReservations.length > 1 ? 's' : ''}`,
                    meta: 'Planification & acomptes',
                    icon: CalendarClock,
                    accent: 'bg-[#EEF2FF] text-[#4338CA] border-[#C7D2FE]',
                  },
                  {
                    id: 'cash' as const,
                    title: 'Caisse',
                    subtitle: 'Recettes filtrables par service',
                    meta: formatFCFA(hubStats.cashTodayTotal),
                    icon: Wallet,
                    accent: 'bg-[#ECFDF5] text-[#047857] border-[#A7F3D0]',
                  },
                  {
                    id: 'history' as const,
                    title: 'Historique',
                    subtitle: `${hubStats.historyCount} enregistrement${hubStats.historyCount > 1 ? 's' : ''}`,
                    meta: isManager ? 'Reçus, CSV, stats & journal' : 'Reçus & export CSV',
                    icon: History,
                    accent: 'bg-[#F8FAFC] text-[#334155] border-[#CBD5E1]',
                  },
                  ...(isManager
                    ? [
                        {
                          id: 'settings' as const,
                          title: 'Réglages',
                          subtitle: 'Tarifs, imprimante, SMS, utilisateurs',
                          meta: 'Accès Admin',
                          icon: Settings,
                          accent: 'bg-[#EEF2FF] text-[#3730A3] border-[#C7D2FE]',
                        },
                      ]
                    : []),
                ]).map((card, _idx, arr) => {
                  const Icon = card.icon;
                  const oddLastSpan = arr.length % 2 === 1 && _idx === arr.length - 1 ? 'col-span-2 lg:col-span-1' : '';
                  return (
                    <button
                      key={card.id}
                      type="button"
                      onClick={() => setTab(card.id)}
                      className={`group bg-white border border-[#E5E7EB] hover:border-[#9CA3AF] rounded-2xl p-3 sm:p-4 text-left tap-press hover:shadow-xs flex flex-col justify-between sm:flex-row sm:items-center gap-2 sm:gap-3.5 min-h-[112px] sm:min-h-0 ${oddLastSpan}`}
                    >
                      <div className="flex items-center justify-between gap-2 w-full sm:w-auto">
                        <div
                          className={`w-9 h-9 sm:w-10 sm:h-10 rounded-xl border inline-flex items-center justify-center shrink-0 ${card.accent}`}
                        >
                          <Icon className="w-4 h-4 sm:w-5 sm:h-5" />
                        </div>
                        <ChevronRight className="sm:hidden w-4 h-4 text-[#9CA3AF] shrink-0" />
                      </div>
                      <div className="min-w-0 flex-1 w-full">
                        <h2 className="text-[13px] sm:text-sm font-bold text-[#111827] leading-tight truncate">
                          {card.title}
                        </h2>
                        <p className="text-[11px] text-[#6B7280] mt-0.5 truncate">{card.subtitle}</p>
                        <p className="font-mono text-[11px] sm:text-xs font-bold text-[#111827] tabular-nums mt-1 truncate">
                          {card.meta}
                        </p>
                      </div>
                      <ChevronRight className="hidden sm:block w-4 h-4 text-[#9CA3AF] group-hover:text-[#111827] shrink-0" />
                    </button>
                  );
                })}
              </div>
            </section>
            )}
          </div>
        )}

        {(tab === 'rooms' || tab === 'apartments') && (
          <div className="space-y-3">
            {/* Quiet 30-min reservation preparation banner */}
            {soonToPrepareReservations.length > 0 && (
              <div className="bg-[#EFF6FF] border border-[#BFDBFE] rounded-xl px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 text-[#1E40AF] min-w-0">
                  <CalendarClock className="w-4 h-4 shrink-0 text-[#2563EB]" />
                  <p className="text-xs sm:text-sm font-medium truncate">
                    {(() => {
                      const next = soonToPrepareReservations[0];
                      const minsLeft = Math.round(
                        (new Date(next.arrivalAt).getTime() - nowMs) / 60000
                      );
                      const timing =
                        minsLeft > 0 ? `dans ${minsLeft} min` : 'arrivée imminente';
                      return `À préparer : ${next.roomNumber ? `Ch. ${next.roomNumber}` : 'Chambre'} pour ${next.guestName} (${timing}).`;
                    })()}
                  </p>
                </div>
                <div className="flex items-center gap-3 shrink-0 self-start sm:self-auto">
                  <button
                    type="button"
                    onClick={() => {
                      const next = soonToPrepareReservations[0];
                      handleUpdateReservationStatus(next.id, 'prete');
                      pushToast(`Chambre prête pour ${next.guestName}.`);
                    }}
                    className="text-xs font-semibold text-[#1D4ED8] hover:underline whitespace-nowrap"
                  >
                    Marquer prête
                  </button>
                  {!isHousekeeping && (
                    <button
                      type="button"
                      onClick={() => setTab('reservations')}
                      className="text-xs font-medium text-[#4B5563] hover:text-[#111827] whitespace-nowrap"
                    >
                      Voir
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Clean responsive header row (never squeezes title on 360px phones) */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center justify-between gap-2 min-w-0">
                <div className="flex items-center gap-2 min-w-0">
                  {!isHousekeeping && !isSingleServiceStaff && (
                    <button
                      type="button"
                      onClick={() => setTab('home')}
                      aria-label="Retour à l'accueil"
                      className="w-9 h-9 rounded-xl bg-white border border-[#E5E7EB] text-[#374151] hover:bg-[#F3F4F6] inline-flex items-center justify-center shrink-0"
                    >
                      <ArrowLeft className="w-4 h-4" />
                    </button>
                  )}
                  <div
                    className={`w-9 h-9 sm:w-10 sm:h-10 rounded-xl border inline-flex items-center justify-center shrink-0 ${
                      tab === 'apartments'
                        ? 'bg-[#F0FDF4] border-[#BBF7D0] text-[#15803D]'
                        : 'bg-[#EFF6FF] border-[#BFDBFE] text-[#1D4ED8]'
                    }`}
                  >
                    {tab === 'apartments' ? (
                      <Building2 className="w-5 h-5" />
                    ) : (
                      <BedDouble className="w-5 h-5" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <h1 className="font-display text-lg sm:text-2xl font-semibold text-[#111827] tracking-tight leading-none truncate">
                      {tab === 'apartments' ? 'Appartements' : 'Chambres'}
                    </h1>
                    {isHousekeeping ? (
                      <p className="mt-1 text-xs text-[#6B7280] truncate">
                        Suivi nettoyage et disponibilité
                      </p>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setTab('cash')}
                        className="mt-1 text-xs text-[#6B7280] hover:text-[#111827] tabular-nums inline-flex items-center gap-1 whitespace-nowrap"
                      >
                        <span>{stats.todayCount} pass.</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-semibold text-[#111827]">{formatFCFA(stats.todayRevenue)}</span>
                      </button>
                    )}
                  </div>
                </div>
                {!isHousekeeping && (
                  <button
                    type="button"
                    onClick={() => {
                      unlockAudio();
                      const next = !state.settings.soundEnabled;
                      if (!next) stopContinuousAlarm();
                      handleUpdateSettings({ soundEnabled: next });
                      pushToast(next ? 'Alarme sonore activée.' : 'Alarme sonore coupée.');
                    }}
                    aria-label={state.settings.soundEnabled ? 'Couper le son' : 'Activer le son'}
                    title={state.settings.soundEnabled ? `Son ${state.settings.alarmVolume}%` : 'Muet'}
                    className={`sm:hidden h-9 w-9 rounded-xl border inline-flex items-center justify-center shrink-0 transition-colors ${
                      state.settings.soundEnabled
                        ? 'bg-white border-[#E5E7EB] text-[#111827]'
                        : 'bg-[#FEF2F2] border-[#FECACA] text-[#DC2626]'
                    }`}
                  >
                    {state.settings.soundEnabled ? (
                      <Volume2 className="w-4 h-4 text-[#059669]" />
                    ) : (
                      <VolumeX className="w-4 h-4" />
                    )}
                  </button>
                )}
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {!isHousekeeping && (
                  <button
                    type="button"
                    onClick={() => setQrModalOpen(true)}
                    title="Afficher / imprimer les QR codes et scanner avec la douchette"
                    aria-label="QR Codes des chambres et appartements"
                    className="flex-1 sm:flex-none h-9 sm:h-10 px-3 rounded-xl bg-[#EFF6FF] border border-[#BFDBFE] text-[#1D4ED8] text-xs font-semibold hover:bg-[#DBEAFE] inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                  >
                    <QrCode className="w-4 h-4 shrink-0" />
                    <span>QR Codes</span>
                  </button>
                )}
                {tab === 'apartments' && isManager && (
                  <button
                    type="button"
                    onClick={() => openNewRoom('appartement')}
                    className="flex-1 sm:flex-none h-9 sm:h-10 px-3 rounded-xl bg-[#111827] text-white text-xs font-semibold hover:bg-[#1F2937] inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                  >
                    <Plus className="w-4 h-4 shrink-0" />
                    <span className="hidden sm:inline">Nouvel appartement</span>
                    <span className="sm:hidden">Ajouter appart.</span>
                  </button>
                )}
                {!isHousekeeping && (
                  <button
                    type="button"
                    onClick={() => {
                      unlockAudio();
                      const next = !state.settings.soundEnabled;
                      if (!next) stopContinuousAlarm();
                      handleUpdateSettings({ soundEnabled: next });
                      pushToast(next ? 'Alarme sonore activée.' : 'Alarme sonore coupée.');
                    }}
                    aria-label={state.settings.soundEnabled ? 'Couper le son' : 'Activer le son'}
                    title={state.settings.soundEnabled ? `Son ${state.settings.alarmVolume}%` : 'Muet'}
                    className={`hidden sm:inline-flex h-10 min-w-[40px] px-2.5 rounded-xl border text-xs font-medium items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                      state.settings.soundEnabled
                        ? 'bg-white border-[#E5E7EB] text-[#111827] hover:bg-[#F9FAFB]'
                        : 'bg-[#FEF2F2] border-[#FECACA] text-[#DC2626]'
                    }`}
                  >
                    {state.settings.soundEnabled ? (
                      <>
                        <Volume2 className="w-4 h-4 text-[#059669]" />
                        <span>{state.settings.alarmVolume}%</span>
                      </>
                    ) : (
                      <>
                        <VolumeX className="w-4 h-4" />
                        <span>Muet</span>
                      </>
                    )}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    const next = !state.settings.wakeLockEnabled;
                    handleUpdateSettings({ wakeLockEnabled: next });
                    pushToast(
                      next ? 'Écran maintenu allumé.' : 'Mise en veille normale autorisée.'
                    );
                  }}
                  title={
                    state.settings.wakeLockEnabled
                      ? 'Écran maintenu allumé'
                      : 'Maintenir l’écran allumé'
                  }
                  aria-label="Basculer écran allumé"
                  className={`hidden sm:inline-flex h-10 w-10 rounded-xl border items-center justify-center transition-colors ${
                    state.settings.wakeLockEnabled
                      ? 'bg-[#FFFBEB] border-[#FDE68A] text-[#B45309]'
                      : 'bg-white border-[#E5E7EB] text-[#6B7280] hover:text-[#111827]'
                  }`}
                >
                  <Sun className="w-4 h-4" />
                </button>
                <div className="hidden md:flex h-10 px-3 rounded-xl bg-white border border-[#E5E7EB] items-center gap-1.5 font-mono text-sm font-semibold text-[#111827] tabular-nums">
                  <Clock className="w-3.5 h-3.5 text-[#2563EB]" />
                  <span>{liveClock}</span>
                </div>
              </div>
            </div>

            {/* Dedicated per-service Admin dashboard */}
            {isManager && (
              <AdminDashboardOverview
                serviceFilter={tab === 'apartments' ? 'apartments' : 'rooms'}
                history={state.history}
                rooms={state.rooms}
                nowMs={nowMs}
                onOpenCash={() => setTab('cash')}
              />
            )}

            {/* Unified single-row filter strip with live counts */}
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 -mx-3 px-3 sm:mx-0 sm:px-0">
              {([
                { id: 'all', label: tab === 'apartments' ? 'Tous' : 'Toutes', count: sectionUnits.length, activeCls: 'bg-[#111827] border-[#111827] text-white' },
                { id: 'libre', label: 'Libres', count: stats.free, activeCls: 'bg-[#059669] border-[#059669] text-white' },
                { id: 'occupee', label: 'Occupées', count: stats.occupied, activeCls: 'bg-[#2563EB] border-[#2563EB] text-white' },
                { id: 'overdue', label: 'Écoulé', count: stats.overdue, activeCls: 'bg-[#DC2626] border-[#DC2626] text-white' },
                { id: 'a_nettoyer', label: 'Ménage', count: stats.cleaning, activeCls: 'bg-[#D97706] border-[#D97706] text-white' },
                { id: 'maintenance', label: 'HS', count: stats.maintenance, activeCls: 'bg-[#475569] border-[#475569] text-white' },
              ] as const).map((f) => {
                const active = filter === f.id;
                const hideZero = (f.id === 'overdue' || f.id === 'maintenance') && f.count === 0 && !active;
                if (hideZero) return null;
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setFilter(f.id)}
                    className={`h-10 px-3.5 rounded-xl border text-xs font-semibold whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 transition-colors tabular-nums ${
                      active
                        ? f.activeCls
                        : 'bg-white border-[#E5E7EB] text-[#374151] hover:bg-[#F9FAFB]'
                    }`}
                  >
                    <span>{f.label}</span>
                    <span className={active ? 'opacity-90' : 'text-[#6B7280]'}>{f.count}</span>
                  </button>
                );
              })}
            </div>

            {sectionUnits.length > 6 && (
              <div className="relative">
                <Search className="w-4 h-4 text-[#9CA3AF] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={roomSearch}
                  onChange={(e) => setRoomSearch(e.target.value)}
                  placeholder={
                    tab === 'apartments'
                      ? 'Trouver un appartement ou un client…'
                      : 'Trouver une chambre ou un client…'
                  }
                  className="w-full h-10 pl-9 pr-9 rounded-xl bg-white border border-[#E5E7EB] text-xs sm:text-sm text-[#111827] focus:border-[#2563EB]"
                />
                {roomSearch && (
                  <button
                    type="button"
                    onClick={() => setRoomSearch('')}
                    aria-label="Effacer la recherche"
                    className="w-8 h-8 rounded-lg flex items-center justify-center text-[#6B7280] hover:text-[#111827] absolute right-1 top-1/2 -translate-y-1/2"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
            )}

            {/* Compact, Readable Room / Apartment Cards Grid */}
            {filteredRooms.length === 0 ? (
              <div className="bg-white border border-[#E5E7EB] rounded-2xl p-10 text-center space-y-3">
                <p className="font-display text-lg font-semibold text-[#111827]">
                  {sectionUnits.length === 0
                    ? tab === 'apartments'
                      ? 'Aucun appartement enregistré'
                      : 'Aucune chambre enregistrée'
                    : roomSearch
                    ? `Aucun résultat pour « ${roomSearch} »`
                    : tab === 'apartments'
                    ? 'Aucun appartement dans ce filtre'
                    : 'Aucune chambre dans ce filtre'}
                </p>
                {sectionUnits.length === 0 ? (
                  !isHousekeeping && isManager ? (
                    <button
                      type="button"
                      onClick={() =>
                        openNewRoom(tab === 'apartments' ? 'appartement' : 'chambre')
                      }
                      className="px-4 h-10 rounded-xl bg-[#111827] text-white text-xs font-semibold hover:bg-[#1F2937] inline-flex items-center gap-1.5"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>
                        {tab === 'apartments'
                          ? 'Ajouter mon premier appartement'
                          : 'Ajouter ma première chambre'}
                      </span>
                    </button>
                  ) : null
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setFilter('all');
                      setRoomSearch('');
                    }}
                    className="px-4 h-10 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-xs font-semibold text-[#111827] hover:bg-[#EFF1F5]"
                  >
                    {tab === 'apartments'
                      ? 'Afficher tous les appartements'
                      : 'Afficher toutes les chambres'}
                  </button>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2.5">
                {filteredRooms.map((room) => {
                  const stay = stayByRoomId.get(room.id);
                  const nextRes = nextReservationByRoomId.get(room.id);
                  const endMs = stay ? new Date(stay.endsAt).getTime() : 0;
                  const startMs = stay ? new Date(stay.startedAt).getTime() : 0;
                  const remainingMs = stay ? endMs - nowMs : 0;
                  const isOverdue = Boolean(stay && remainingMs <= 0);
                  const isSnoozed = Boolean(
                    stay && isOverdue && stay.snoozedUntil && stay.snoozedUntil > nowMs
                  );
                  const isSoon = Boolean(
                    stay && !isOverdue && remainingMs <= preAlertLeadMinutes * 60 * 1000
                  );
                  const minutesLeft = stay ? Math.ceil(remainingMs / 60000) : 0;
                  const totalDurationMs = stay ? Math.max(1000, endMs - startMs) : 1;
                  const progressPct = stay
                    ? Math.min(100, Math.max(0, ((nowMs - startMs) / totalDurationMs) * 100))
                    : 0;
                  const hasPhone = Boolean(
                    stay?.guestPhone && stay.guestPhone.replace(/\D/g, '').length >= 6
                  );
                  const stayGuestUrl =
                    stay && stay.guestToken
                      ? buildGuestStayUrl({
                          hotelId: activeHotelId || '',
                          stay,
                          room,
                          hotelName: state.settings.hotelName,
                          hotelPhone: state.settings.hotelPhone,
                        })
                      : undefined;
                  const waMsg = stay
                    ? buildReminderWhatsAppMessage({
                        hotelName: state.settings.hotelName,
                        stay,
                        minutesLeft,
                        endTimeLabel: formatTimeShort(stay.endsAt),
                        guestPassUrl: stayGuestUrl,
                      })
                    : '';

                  const cardBorder = isOverdue
                    ? 'border-[#DC2626] ring-2 ring-[#DC2626]/20'
                    : isSoon
                    ? 'border-[#D97706]'
                    : 'border-[#E5E7EB] hover:border-[#CBD5E1]';

                  return (
                    <article
                      key={room.id}
                      className={`bg-white border rounded-2xl overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.03)] transition-all flex flex-col ${cardBorder}`}
                    >
                      {/* Compact photo frame */}
                      <div className="relative h-20 sm:h-24 bg-[#EFF1F5] overflow-hidden">
                        <img
                          src={resolveUrl(room.imageUrl) || BRAND_IMAGES.chambreAmbre}
                          alt={room.name}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                        {isOverdue && (
                          <div className="absolute inset-x-0 top-0 bg-[#DC2626] text-white px-2 py-0.5 text-[10px] font-semibold flex items-center justify-center gap-1">
                            <BellRing className="w-3 h-3" />
                            <span>{isSnoozed ? 'En pause' : 'Temps écoulé'}</span>
                          </div>
                        )}
                        {isManager && (
                          <button
                            type="button"
                            onClick={() => openEditRoom(room)}
                            title={`Modifier ${room.unitType === 'appartement' ? 'Appartement' : 'Chambre'} ${room.number}`}
                            aria-label={`Modifier ${room.unitType === 'appartement' ? 'Appartement' : 'Chambre'} ${room.number}`}
                            className={`absolute right-1.5 ${isOverdue ? 'top-6' : 'top-1.5'} w-8 h-8 rounded-lg bg-white/95 hover:bg-white border border-[#E5E7EB]/80 text-[#111827] shadow-xs flex items-center justify-center transition-colors`}
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>

                      <div className="p-2.5 flex-1 flex flex-col justify-between gap-2">
                        {/* Title + quiet status */}
                        <div className="flex items-start justify-between gap-1.5">
                          <div className="min-w-0 flex-1">
                            <h2 className="font-display text-base font-bold text-[#111827] leading-tight truncate">
                              {room.number} · {room.name}
                            </h2>
                            {stay ? (
                              <div className="flex items-center gap-2 mt-0.5 min-w-0">
                                <p className="text-[11px] text-[#6B7280] truncate tabular-nums">
                                  {stay.guestName} · {stay.durationLabel}
                                </p>
                              </div>
                            ) : inlinePriceRoomId === room.id ? (
                              <div className="mt-1.5 space-y-1.5">
                                <form
                                  onSubmit={(e) => {
                                    e.preventDefault();
                                    commitInlinePriceEdit(room);
                                  }}
                                  className="flex items-center gap-1"
                                >
                                  <MoneyInput
                                    ref={inlinePriceInputRef}
                                    value={inlinePriceDraft}
                                    onValueChange={setInlinePriceDraft}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Escape') {
                                        e.preventDefault();
                                        cancelInlinePriceEdit();
                                      }
                                    }}
                                    aria-label={`Prix par heure Chambre ${room.number}`}
                                    placeholder="FCFA / h"
                                    className="w-full min-w-0 h-8 px-2 rounded-lg bg-[#EFF6FF] border border-[#2563EB] text-xs font-mono font-semibold text-[#111827] focus:outline-none focus:bg-white tabular-nums"
                                  />
                                  <button
                                    type="submit"
                                    title="Enregistrer le prix"
                                    aria-label="Enregistrer le prix"
                                    className="w-8 h-8 rounded-lg bg-[#2563EB] text-white hover:bg-[#1D4ED8] flex items-center justify-center shrink-0"
                                  >
                                    <Check className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={cancelInlinePriceEdit}
                                    title="Annuler"
                                    aria-label="Annuler"
                                    className="w-8 h-8 rounded-lg border border-[#E5E7EB] bg-white text-[#6B7280] hover:text-[#111827] flex items-center justify-center shrink-0"
                                  >
                                    <X className="w-3.5 h-3.5" />
                                  </button>
                                </form>
                                <label className="flex items-center gap-1.5 text-[10px] text-[#4B5563] cursor-pointer select-none">
                                  <input
                                    type="checkbox"
                                    checked={inlineAutoRecalc}
                                    onChange={(e) => setInlineAutoRecalc(e.target.checked)}
                                    className="rounded border-[#CBD5E1] text-[#2563EB]"
                                  />
                                  <span>Ajuster 2 h, 3 h, 6 h et Nuitée auto</span>
                                </label>
                              </div>
                            ) : room.unitType === 'appartement' ? (
                              isManager ? (
                                <button
                                  type="button"
                                  onClick={() => openEditRoom(room, true)}
                                  title="Modifier les tarifs de l’appartement"
                                  className="group inline-flex items-center gap-1 text-[11px] text-[#2563EB] hover:text-[#1D4ED8] font-medium mt-0.5 max-w-full tabular-nums text-left"
                                >
                                  <span className="truncate">
                                    2h : {formatFCFA(room.rate2h)} · 12h : {formatFCFA(room.rate12h ?? room.rateNight)} · 1j : {formatFCFA(room.rate1d ?? 0)}
                                  </span>
                                  <Pencil className="w-2.5 h-2.5 shrink-0 opacity-60 group-hover:opacity-100" />
                                </button>
                              ) : (
                                <p className="text-[11px] text-[#6B7280] font-medium mt-0.5 truncate tabular-nums">
                                  2h : {formatFCFA(room.rate2h)} · 12h : {formatFCFA(room.rate12h ?? room.rateNight)} · 1j : {formatFCFA(room.rate1d ?? 0)}
                                </p>
                              )
                            ) : isManager ? (
                              <button
                                type="button"
                                onClick={() => startInlinePriceEdit(room)}
                                title="Modifier rapidement le prix par heure"
                                className="group inline-flex items-center gap-1 text-[11px] text-[#2563EB] hover:text-[#1D4ED8] font-medium mt-0.5 max-w-full tabular-nums text-left"
                              >
                                <span className="truncate">
                                  {formatFCFA(room.rate1h)} / h · 2 h : {formatFCFA(room.rate2h)}
                                </span>
                                <Pencil className="w-2.5 h-2.5 shrink-0 opacity-60 group-hover:opacity-100" />
                              </button>
                            ) : (
                              <p className="text-[11px] text-[#6B7280] font-medium mt-0.5 truncate tabular-nums">
                                {formatFCFA(room.rate1h)} / h · 2 h : {formatFCFA(room.rate2h)}
                              </p>
                            )}
                            {!isHousekeeping && stay && (stay.consumptions?.length || 0) > 0 && (
                              <p className="text-[11px] font-semibold text-[#2563EB] mt-0.5 truncate tabular-nums inline-flex items-center gap-1">
                                <Coffee className="w-3 h-3 shrink-0" />
                                <span>
                                  Minibar · {formatFCFA(sumConsumptions(stay.consumptions))}
                                </span>
                              </p>
                            )}
                            {!isHousekeeping && stay && getBalanceBreakdown(stay.amount, stay.depositAmount).remaining > 0 && (
                              <button
                                type="button"
                                onClick={() => setStayToEdit(stay)}
                                className="block text-[11px] font-semibold text-[#B45309] hover:text-[#92400E] hover:underline mt-0.5 truncate tabular-nums text-left"
                              >
                                Reste :{' '}
                                {formatFCFA(
                                  getBalanceBreakdown(stay.amount, stay.depositAmount).remaining
                                )}
                              </button>
                            )}
                            {!stay && room.notes && inlinePriceRoomId !== room.id && (
                              <p className="text-[11px] text-[#64748B] mt-0.5 truncate">
                                {room.notes}
                              </p>
                            )}
                            {!stay && nextRes && inlinePriceRoomId !== room.id && (
                              <p className="text-[11px] font-medium text-[#2563EB] mt-0.5 truncate tabular-nums">
                                Réservée {formatTimeShort(nextRes.arrivalAt)} · {nextRes.guestName}
                              </p>
                            )}
                          </div>
                          {!stay && inlinePriceRoomId !== room.id && (
                            <span
                              className={`text-[11px] font-semibold shrink-0 whitespace-nowrap ${
                                room.status === 'libre'
                                  ? 'text-[#059669]'
                                  : room.status === 'maintenance'
                                  ? 'text-[#64748B]'
                                  : 'text-[#D97706]'
                              }`}
                            >
                              {room.status === 'libre'
                                ? 'Libre'
                                : room.status === 'maintenance'
                                ? 'Hors service'
                                : 'Ménage'}
                            </span>
                          )}
                        </div>

                        {/* Active stay timer block */}
                        {stay ? (
                          <div className="space-y-2.5">
                            <div className="space-y-1">
                              <div className="flex items-baseline justify-between gap-2">
                                <span
                                  className={`font-mono text-2xl font-bold tracking-tight tabular-nums leading-none ${
                                    isOverdue
                                      ? 'text-[#DC2626]'
                                      : isSoon
                                      ? 'text-[#D97706]'
                                      : 'text-[#111827]'
                                  }`}
                                >
                                  {isOverdue
                                    ? `+${formatTimerHMS(remainingMs)}`
                                    : formatTimerHMS(remainingMs)}
                                </span>
                                <span className="text-[11px] text-[#6B7280] tabular-nums">
                                  Fin {formatTimeShort(stay.endsAt)}
                                </span>
                              </div>
                              <div className="h-1.5 w-full bg-[#F1F5F9] rounded-full overflow-hidden">
                                <div
                                  className={`h-full rounded-full transition-all duration-500 ${
                                    isOverdue
                                      ? 'bg-[#DC2626]'
                                      : isSoon
                                      ? 'bg-[#D97706]'
                                      : 'bg-[#2563EB]'
                                  }`}
                                  style={{ width: `${progressPct}%` }}
                                />
                              </div>
                            </div>

                            {isHousekeeping ? (
                              <div className="h-10 rounded-xl bg-[#F3F4F6] border border-[#E5E7EB] text-xs font-medium text-[#4B5563] flex items-center justify-center">
                                Chambre occupée
                              </div>
                            ) : (
                              <>
                                {/* Single WhatsApp alert CTA when overdue (soon reminders appear once in top banner) */}
                                {isOverdue && hasPhone && stay.guestPhone && (
                                  <a
                                    href={buildWhatsAppHref(stay.guestPhone, waMsg)}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="w-full h-10 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors bg-[#FEF2F2] border border-[#FECACA] text-[#DC2626] hover:bg-[#FEE2E2]"
                                  >
                                    <MessageCircle className="w-4 h-4" />
                                    <span>Prévenir sur WhatsApp (échu)</span>
                                  </a>
                                )}

                                {/* Thumb-friendly 2-row controls (40-44px targets, zero duplicate WhatsApp) */}
                                <div className="space-y-1.5">
                                  <div className="grid grid-cols-2 gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => handleExtendStay(stay, 60)}
                                      className="h-10 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] text-xs font-semibold text-[#111827] hover:bg-[#EFF1F5] inline-flex items-center justify-center gap-1 whitespace-nowrap"
                                    >
                                      <Plus className="w-3.5 h-3.5 text-[#2563EB]" />
                                      <span>+1 h</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleFinishStay(stay)}
                                      className={`h-10 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors ${
                                        isOverdue
                                          ? 'bg-[#DC2626] text-white hover:bg-[#B91C1C]'
                                          : 'bg-[#111827] text-white hover:bg-[#1F2937]'
                                      }`}
                                    >
                                      <LogOut className="w-3.5 h-3.5" />
                                      <span>Libérer</span>
                                    </button>
                                  </div>
                                  <div className="flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => setStayToEdit(stay)}
                                      className="flex-1 h-10 sm:h-9 rounded-xl border border-[#E5E7EB] bg-white hover:bg-[#F6F7F9] text-xs font-medium text-[#111827] inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                                    >
                                      <SlidersHorizontal className="w-3.5 h-3.5 text-[#2563EB]" />
                                      <span>Gérer / Extras</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setActiveReceipt(buildStayReceipt(stay))}
                                      title="Imprimer le reçu client"
                                      aria-label="Imprimer le reçu client"
                                      className="w-10 h-10 sm:w-9 sm:h-9 rounded-xl border border-[#E5E7EB] bg-white hover:bg-[#F6F7F9] flex items-center justify-center text-[#111827] shrink-0"
                                    >
                                      <Printer className="w-4 h-4" />
                                    </button>
                                    {hasPhone && stay.guestPhone && (
                                      <>
                                        <a
                                          href={buildTelHref(stay.guestPhone)}
                                          title={`Appeler ${stay.guestPhone}`}
                                          aria-label="Appeler le client"
                                          className="w-10 h-10 sm:w-9 sm:h-9 rounded-xl border border-[#E5E7EB] bg-white hover:bg-[#F6F7F9] flex items-center justify-center text-[#2563EB] shrink-0"
                                        >
                                          <Phone className="w-4 h-4" />
                                        </a>
                                        {!(isSoon || isOverdue) && (
                                          <a
                                            href={buildWhatsAppHref(stay.guestPhone, waMsg)}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            title={`WhatsApp ${stay.guestPhone}`}
                                            aria-label="Contacter sur WhatsApp"
                                            className="w-10 h-10 sm:w-9 sm:h-9 rounded-xl border border-[#BBF7D0] bg-[#F0FDF4] hover:bg-[#DCFCE7] flex items-center justify-center text-[#15803D] shrink-0"
                                          >
                                            <MessageCircle className="w-4 h-4" />
                                          </a>
                                        )}
                                      </>
                                    )}
                                  </div>
                                </div>
                              </>
                            )}
                          </div>
                        ) : room.status === 'libre' ? (
                          isHousekeeping ? (
                            <div className="h-11 rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] text-xs font-semibold text-[#047857] flex items-center justify-center">
                              Prête à louer
                            </div>
                          ) : (
                            /* Thumb-friendly 1-tap start buttons (44px) directly on free room/apartment card */
                            room.unitType === 'appartement' ? (
                              <div className="flex items-center gap-1.5">
                                {([
                                  { mins: 120 as const, label: '2 h', amount: room.rate2h, featured: false },
                                  { mins: 720 as const, label: '12 h', amount: room.rate12h ?? room.rateNight, featured: true },
                                  { mins: 1440 as const, label: '1 j', amount: room.rate1d ?? 0, featured: false },
                                ]).map((opt) => (
                                  <button
                                    key={opt.label}
                                    type="button"
                                    onClick={() =>
                                      handleQuickStartApartment(room, opt.mins, opt.label === '1 j' ? '1 jour' : opt.label, opt.amount)
                                    }
                                    className={`flex-1 h-11 rounded-xl border text-xs font-semibold transition-colors whitespace-nowrap active:scale-[0.97] ${
                                      opt.featured
                                        ? 'bg-[#EFF6FF] border-[#BFDBFE] text-[#1D4ED8] hover:bg-[#2563EB] hover:text-white hover:border-[#2563EB]'
                                        : 'bg-[#F9FAFB] border-[#E5E7EB] text-[#111827] hover:bg-[#111827] hover:text-white hover:border-[#111827]'
                                    }`}
                                  >
                                    {opt.label}
                                  </button>
                                ))}
                                <button
                                  type="button"
                                  onClick={() => {
                                    unlockAudio();
                                    setPreselectedRoomId(room.id);
                                    setCheckInOpen(true);
                                  }}
                                  title="Plus d'options (nom, téléphone, acompte, durée perso)"
                                  aria-label="Plus d'options d'entrée"
                                  className="w-11 h-11 rounded-xl border border-[#E5E7EB] bg-white text-[#6B7280] hover:text-[#111827] hover:bg-[#F9FAFB] flex items-center justify-center shrink-0"
                                >
                                  <MoreHorizontal className="w-4 h-4" />
                                </button>
                              </div>
                            ) : (
                              <div className="flex items-center gap-1.5">
                                {([1, 2, 3] as const).map((h) => (
                                  <button
                                    key={h}
                                    type="button"
                                    onClick={() => handleQuickStart(room, h)}
                                    className={`flex-1 h-11 rounded-xl border text-xs font-semibold transition-colors whitespace-nowrap active:scale-[0.97] ${
                                      h === 2
                                        ? 'bg-[#EFF6FF] border-[#BFDBFE] text-[#1D4ED8] hover:bg-[#2563EB] hover:text-white hover:border-[#2563EB]'
                                        : 'bg-[#F9FAFB] border-[#E5E7EB] text-[#111827] hover:bg-[#111827] hover:text-white hover:border-[#111827]'
                                    }`}
                                  >
                                    {h} h
                                  </button>
                                ))}
                                <button
                                  type="button"
                                  onClick={() => {
                                    unlockAudio();
                                    setPreselectedRoomId(room.id);
                                    setCheckInOpen(true);
                                  }}
                                  title="Plus d'options (nom, téléphone, acompte, nuitée, durée perso)"
                                  aria-label="Plus d'options d'entrée"
                                  className="w-11 h-11 rounded-xl border border-[#E5E7EB] bg-white text-[#6B7280] hover:text-[#111827] hover:bg-[#F9FAFB] flex items-center justify-center shrink-0"
                                >
                                  <MoreHorizontal className="w-4 h-4" />
                                </button>
                              </div>
                            )
                          )
                        ) : room.status === 'maintenance' ? (
                          <button
                            type="button"
                            onClick={() => handleMarkReady(room)}
                            className="w-full h-11 rounded-xl bg-[#F1F5F9] border border-[#CBD5E1] text-xs font-semibold text-[#334155] hover:bg-[#E2E8F0] transition-colors inline-flex items-center justify-center gap-1.5"
                          >
                            <Wrench className="w-4 h-4" />
                            <span>Remettre en service</span>
                          </button>
                        ) : (
                          (() => {
                            const startMsClean = room.cleaningStartedAt
                              ? new Date(room.cleaningStartedAt).getTime()
                              : 0;
                            const targetMs =
                              (room.cleaningTargetMinutes || state.settings.defaultCleaningMinutes || 20) *
                              60 *
                              1000;
                            const elapsedMs = startMsClean > 0 ? Math.max(0, nowMs - startMsClean) : 0;
                            const isLate = startMsClean > 0 && elapsedMs > targetMs;
                            const cleanStaff = state.settings.cleaningStaffNames || [];
                            return (
                              <div className="space-y-2">
                                <div className="flex items-center justify-between gap-2 text-[11px]">
                                  <select
                                    value={room.cleaningAssignedTo || ''}
                                    onChange={(e) => handleAssignCleaning(room, e.target.value)}
                                    aria-label={`Assigner le ménage Chambre ${room.number}`}
                                    className="flex-1 min-w-0 h-9 px-2.5 rounded-xl bg-[#FFFBEB] border border-[#FDE68A] text-xs font-medium text-[#92400E]"
                                  >
                                    <option value="">Assigner ménage…</option>
                                    {cleanStaff.map((name) => (
                                      <option key={name} value={name}>
                                        {name}
                                      </option>
                                    ))}
                                  </select>
                                  {startMsClean > 0 && (
                                    <span
                                      className={`font-mono font-bold tabular-nums px-2 py-1.5 rounded-xl border whitespace-nowrap ${
                                        isLate
                                          ? 'bg-[#FEF2F2] border-[#FECACA] text-[#DC2626]'
                                          : 'bg-[#FFFBEB] border-[#FDE68A] text-[#B45309]'
                                      }`}
                                    >
                                      {formatTimerHMS(elapsedMs)}
                                    </span>
                                  )}
                                </div>
                                <button
                                  type="button"
                                  onClick={() => handleMarkReady(room)}
                                  className="w-full h-11 rounded-xl bg-[#FFFBEB] border border-[#FDE68A] text-xs font-semibold text-[#B45309] hover:bg-[#FEF3C7] transition-colors inline-flex items-center justify-center gap-1.5"
                                >
                                  <Sparkles className="w-4 h-4" />
                                  <span>Marquer prête</span>
                                </button>
                              </div>
                            );
                          })()
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {tab === 'pool' && !isHousekeeping && (
          <PoolSpaceView
            history={state.history}
            poolSpace={state.settings.poolSpace}
            defaultPaymentMethod={state.settings.defaultPaymentMethod || 'Espèces'}
            nowMs={nowMs}
            isManager={isManager}
            onSavePoolSpace={handleSavePoolSpace}
            onRecordEntry={handleRecordPoolSpaceEntry}
            onSettleHistoryItem={handleSettleHistoryItem}
            onDeleteHistoryItem={handleDeleteHistoryItem}
            onOpenReceipt={(r) => setActiveReceipt(r)}
            onOpenCash={() => setTab('cash')}
          />
        )}

        {tab === 'reservations' && (
          <SimpleReservationsView
            reservations={state.reservations}
            rooms={state.rooms}
            stays={state.stays}
            clients={clients}
            settings={state.settings}
            isManager={isManager}
            resolveUrl={resolveUrl}
            onAddReservation={handleAddReservation}
            onUpdateReservation={handleUpdateReservation}
            onUpdateStatus={handleUpdateReservationStatus}
            onDeleteReservation={handleDeleteReservation}
            onStartStayFromReservation={handleStartStayFromReservation}
            onSaveClientProfile={handleSaveClientProfile}
            onOpenPublicPage={() => setPublicView(true)}
            onNotify={pushToast}
          />
        )}

        {tab === 'cash' && !isHousekeeping && (
          <CashRegisterView
            history={state.history}
            activeStays={state.stays}
            expenses={state.expenses}
            cashShifts={state.cashShifts}
            rooms={state.rooms}
            settings={state.settings}
            nowMs={nowMs}
            isManager={isManager}
            activeCashierName={staffSession.name}
            onAddExpense={handleAddExpense}
            onDeleteExpense={handleDeleteExpense}
            onSaveCashShift={handleSaveCashShift}
            onDeleteCashShift={handleDeleteCashShift}
            onSettleHistoryItem={handleSettleHistoryItem}
            onOpenReceipt={setActiveReceipt}
            onNotify={pushToast}
          />
        )}

        {tab === 'history' && (
          <SimpleHistoryView
            history={state.history}
            expenses={state.expenses}
            rooms={state.rooms}
            auditLog={state.auditLog}
            settings={state.settings}
            nowMs={nowMs}
            isManager={isManager}
            onOpenReceipt={setActiveReceipt}
            onDeleteHistoryItem={handleDeleteHistoryItem}
            onSettleHistoryItem={handleSettleHistoryItem}
            onClear={() => {
              if (!isManager) {
                pushToast('Action réservée à l’Admin.', 'err');
                return;
              }
              setState((prev) => ({
                ...prev,
                history: [],
                auditLog: withAudit(prev, 'historique', 'Historique vidé'),
              }));
              pushToast('Historique vidé.');
            }}
            onClearAuditLog={() => {
              if (!isManager) {
                pushToast('Action réservée à l’Admin.', 'err');
                return;
              }
              setState((prev) => ({ ...prev, auditLog: [] }));
              pushToast('Journal d’activité vidé.');
            }}
          />
        )}

        {tab === 'settings' && (
          <SimpleSettingsView
            settings={state.settings}
            rooms={state.rooms}
            staff={state.staff}
            products={state.products}
            isManager={isManager}
            cloudUserEmail={cloudUserEmail}
            cloudSyncing={cloudSyncing}
            cloudLiveActive={cloudLiveActive}
            cloudHotelId={activeHotelId}
            cloudIsOwner={cloudIsOwner}
            cloudIsBootstrapAdmin={isCloudBootstrapAdmin}
            domainHostname={domainHostname}
            domainBoundHotelId={domainBinding?.hotelId || null}
            cloudMembers={cloudMembers}
            resolveUrl={resolveUrl}
            onUpdateSettings={handleUpdateSettings}
            onOpenNewRoom={openNewRoom}
            onOpenEditRoom={(r) => openEditRoom(r, false)}
            onUpdateRoomPrices={handleUpdateRoomPrices}
            onDeleteRoom={handleDeleteRoom}
            onAddStaff={handleAddStaff}
            onDeleteStaff={handleDeleteStaff}
            onSaveProduct={handleSaveProduct}
            onAdjustProductStock={handleAdjustProductStock}
            onDeleteProduct={handleDeleteProduct}
            onAddCustomImage={handleAddAndSyncCustomImage}
            onLockNow={() => {
              setSessionPinUnlocked(false);
              setUnlocked(false);
            }}
            onCloudSignIn={handleCloudSignIn}
            onCloudSignOut={handleCloudSignOut}
            onCloudPush={handleCloudPush}
            onCloudPull={handleCloudPull}
            onBindCurrentDomain={handleBindCurrentDomain}
            onApproveMember={handleApproveMember}
            onRemoveMember={handleRemoveMember}
            onExportBackup={handleExportBackup}
            onImportBackup={handleImportBackup}
            onResetDemo={handleResetDemo}
            onNotify={pushToast}
          />
        )}
        </div>
        </div>
      </main>

      {/* Mobile bottom tab bar — frosted iOS style with service-matched active color */}
      {!isHousekeeping && !isSingleServiceStaff && (
      <nav
        className="shrink-0 z-30 md:hidden bg-white/90 backdrop-blur-lg border-t border-[#E5E7EB]/80 pb-safe px-safe no-print"
        aria-label="Navigation mobile"
      >
        <div
          className="grid h-[56px]"
          style={{
            gridTemplateColumns: `repeat(${
              restrictedServices ? restrictedServices.length + 1 : 5
            }, minmax(0, 1fr))`,
          }}
        >
          {([
            { id: 'home', label: 'Accueil', icon: Home, activeText: 'text-[#111827]', bar: 'bg-[#111827]' },
            { id: 'rooms', label: 'Chambres', icon: BedDouble, activeText: 'text-[#1D4ED8]', bar: 'bg-[#2563EB]' },
            { id: 'apartments', label: 'Appart.', icon: Building2, activeText: 'text-[#15803D]', bar: 'bg-[#16A34A]' },
            { id: 'pool', label: 'Piscine', icon: Waves, activeText: 'text-[#0E7490]', bar: 'bg-[#0891B2]' },
            { id: 'cash', label: 'Caisse', icon: Wallet, activeText: 'text-[#047857]', bar: 'bg-[#059669]' },
          ] as const)
            .filter((item) => {
              if (item.id === 'home') return true;
              if (item.id === 'cash') return !restrictedServices;
              return !restrictedServices || canAccessService(item.id);
            })
            .map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  if (item.id === 'rooms' || item.id === 'apartments') {
                    setFilter('all');
                    setRoomSearch('');
                  }
                  setTab(item.id);
                }}
                className={`relative flex flex-col items-center justify-center gap-0.5 text-[10px] tracking-tight min-h-[48px] tap-press ${
                  active ? `${item.activeText} font-bold` : 'text-[#6B7280] font-medium'
                }`}
              >
                {active && (
                  <span className={`absolute top-0 left-1/2 -translate-x-1/2 w-8 h-0.5 rounded-full ${item.bar}`} />
                )}
                <Icon className="w-5 h-5" />
                <span className="whitespace-nowrap">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
      )}

      {/* Check-in modal */}
      <CheckInDialog
        open={checkInOpen}
        rooms={state.rooms}
        clients={clients}
        defaultPaymentMethod={state.settings.defaultPaymentMethod}
        pricingRules={state.settings.pricingRules}
        fneSettings={state.settings.fne}
        preselectedRoomId={preselectedRoomId}
        unitTypeFilter={
          tab === 'apartments' ? 'appartement' : tab === 'rooms' ? 'chambre' : undefined
        }
        onClose={() => setCheckInOpen(false)}
        onConfirm={handleCheckIn}
      />

      {/* Stay edit / transfer / flexible extend / extras / cancel modal */}
      <StayEditModal
        stay={stayToEdit ? state.stays.find((s) => s.id === stayToEdit.id) || stayToEdit : null}
        rooms={state.rooms}
        products={state.products}
        onClose={() => setStayToEdit(null)}
        onSave={handleUpdateStay}
        onExtend={handleExtendStayFlexible}
        onCancelStay={handleCancelStay}
        onOpenReceipt={(s) => setActiveReceipt(buildStayReceipt(s))}
        onAddConsumption={handleAddConsumption}
        onUpdateConsumptionQty={handleUpdateConsumptionQty}
        onRemoveConsumption={handleRemoveConsumption}
      />

      {/* Printable client receipt modal */}
      <SimpleReceiptModal
        receipt={activeReceipt}
        settings={state.settings}
        rooms={state.rooms}
        resolveUrl={resolveUrl}
        onClose={() => setActiveReceipt(null)}
      />

      {/* Shared add / edit / delete room modal */}
      <RoomEditorModal
        open={roomEditorOpen}
        room={editingRoom}
        existingRooms={state.rooms}
        defaultUnitType={editorDefaultUnitType}
        focusPrice={focusRoomPrice}
        customImages={customImages}
        resolveUrl={resolveUrl}
        onClose={() => setRoomEditorOpen(false)}
        onSave={handleSaveRoom}
        onDelete={handleDeleteRoom}
        onAddCustomImage={handleAddAndSyncCustomImage}
      />

      {/* Printable QR Codes Sheet & USB Barcode Scanner modal */}
      <UnitQrCodesModal
        open={qrModalOpen}
        rooms={state.rooms}
        hotelName={state.settings.hotelName}
        scanPrefs={scanPrefs}
        onUpdateScanPrefs={handleUpdateScanPrefs}
        onScanCode={handleScanUnitCode}
        onClose={() => setQrModalOpen(false)}
      />

      {/* Full-attention continuous alarm overlay */}
      <TimeUpAlertOverlay
        overdueStays={unacknowledgedOverdue}
        rooms={state.rooms}
        hotelName={state.settings.hotelName}
        nowMs={nowMs}
        onExtend={handleExtendStay}
        onSnooze={handleSnoozeStay}
        onFinish={handleFinishStay}
        onDismiss={handleDismissAlert}
        onReplaySound={() => {
          unlockAudio();
          playTimeUpAlarm(state.settings.alarmSound, state.settings.alarmVolume);
        }}
      />

      {/* Crisp light-mode toast notifications */}
      {toasts.length > 0 && (
        <div className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] sm:bottom-6 right-4 z-50 flex flex-col gap-2 max-w-sm w-[calc(100%-2rem)] pointer-events-none no-print">
          {toasts.map((t) => {
            const cls =
              t.tone === 'err'
                ? 'bg-[#DC2626] text-white border-[#B91C1C]'
                : t.tone === 'warn'
                ? 'bg-[#FFFBEB] text-[#92400E] border-[#FCD34D]'
                : 'bg-[#111827] text-white border-[#111827]';
            return (
              <div
                key={t.id}
                className={`pointer-events-auto border rounded-xl px-3.5 py-2.5 shadow-lg flex items-center justify-between gap-2.5 text-xs font-medium ${cls}`}
              >
                <span className="min-w-0 leading-snug">{t.text}</span>
                <div className="flex items-center gap-1.5 shrink-0">
                  {t.action && (
                    <button
                      type="button"
                      onClick={() => {
                        t.action?.onClick();
                        setToasts((prev) => prev.filter((x) => x.id !== t.id));
                      }}
                      className="h-8 px-2.5 rounded-lg bg-[#E3C58E] text-[#0B0D11] text-[11px] font-bold hover:bg-[#ECD3A3] whitespace-nowrap tap-press"
                    >
                      {t.action.label}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setToasts((prev) => prev.filter((x) => x.id !== t.id))}
                    className="opacity-70 hover:opacity-100 shrink-0 w-7 h-7 inline-flex items-center justify-center"
                    aria-label="Fermer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
