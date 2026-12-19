import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
  deleteDoc,
} from 'firebase/firestore';
import {
  auth,
  BOOTSTRAP_ADMIN_EMAIL,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
  testConnection,
} from '../lib/firebase';
import {
  computeCustomerTier,
  computeTaxBreakdown,
  formatFNENumber,
  safeId,
  sanitizeStr,
} from '../lib/format';
import { DEFAULT_SETTINGS, buildStarterLocalData, seedStarterEstablishment } from '../lib/seedData';
import {
  CustomGalleryImage,
  RoomGalleriesMap,
  createCustomImageEntry,
  extractCustomImageId,
  isCustomImageRef,
  loadCustomGalleryImages,
  loadRoomGalleries,
  mergeRoomGallery,
  removeCustomGalleryImage,
  saveRoomGalleries,
} from '../lib/customGallery';
import {
  PIN_ROLE_META,
  PinRole,
  changePin,
  changeRolePin,
  getSessionPinRole,
  isPinLockEnabled,
  setPinLockEnabled as persistPinLockEnabled,
  setSessionPinRole,
  verifyPinWithRole,
} from '../lib/pinAuth';
import { useOnlineStatus } from '../hooks/usePWAInstall';
import {
  AppNotification,
  AppRoute,
  AuditLog,
  CashSession,
  Customer,
  EstablishmentSettings,
  Invoice,
  InvoiceLine,
  NotificationChannel,
  NotificationTrigger,
  PackageType,
  Payment,
  PaymentMethod,
  Reservation,
  Room,
  RoomStatus,
  StaffTask,
  StaffTaskType,
  StockItem,
  StockMovement,
  TaskPriority,
  TaskStatus,
  ToastMessage,
  UserProfile,
  UserRole,
  Warehouse,
} from '../types';

interface CheckInInput {
  room: Room;
  customerId?: string;
  customerName: string;
  customerPhone?: string;
  packageType: PackageType;
  roomAmount: number;
  startTimeIso: string;
  expectedEndIso: string;
  isFutureReservation?: boolean;
  notes?: string;
}

interface CheckoutPaymentInput {
  reservation: Reservation;
  method: PaymentMethod;
  amount: number;
  cashReceived?: number;
  operatorReference?: string;
  pointsToRedeem?: number;
  customerType: 'B2C' | 'B2B';
  customerNcc?: string;
  customerPhone?: string;
  customerName?: string;
  closeStay?: boolean;
  extraLines?: { description: string; quantity: number; unitPriceTTC: number }[];
}

interface AppContextValue {
  // Auth & readiness
  authReady: boolean;
  user: User | null;
  profile: UserProfile | null;
  isAdmin: boolean;
  isManager: boolean;
  isAuthenticated: boolean;
  isPinSession: boolean;
  pinRole: PinRole | null;
  isLocked: boolean;
  pinLockEnabled: boolean;
  unlockWithPin: (pin: string) => Promise<boolean>;
  lockApp: () => void;
  updatePinCode: (currentPin: string, newPin: string) => Promise<{ ok: boolean; error?: string }>;
  updateRolePin: (
    role: PinRole,
    authorizingPin: string,
    newPin: string
  ) => Promise<{ ok: boolean; error?: string }>;
  togglePinLockEnabled: (enabled: boolean) => void;
  signIn: () => Promise<void>;
  logout: () => Promise<void>;
  authError: string | null;

  // Custom Suite Gallery (IndexedDB + Firestore-safe short refs) & Multi-photo room carousels
  customImages: CustomGalleryImage[];
  roomGalleries: RoomGalleriesMap;
  uploadCustomImages: (files: FileList | File[], category?: string) => Promise<CustomGalleryImage[]>;
  deleteCustomImage: (img: CustomGalleryImage) => Promise<void>;
  resolveImageUrl: (url?: string) => string | undefined;
  assignRoomImage: (room: Room, imageUrl: string) => Promise<void>;
  getRoomGallery: (room: Room) => string[];
  addImageToRoomGallery: (room: Room, imageUrl: string) => Promise<void>;
  removeImageFromRoomGallery: (room: Room, imageUrl: string) => Promise<void>;
  setPrimaryRoomImage: (room: Room, imageUrl: string) => Promise<void>;

  // Connectivity & offline sync
  isOnline: boolean;
  hasPendingWrites: boolean;
  dataFromCache: boolean;
  lastSyncedAt: string | null;

  // Navigation
  route: AppRoute;
  setRoute: (route: AppRoute) => void;
  quickReserveOpen: boolean;
  setQuickReserveOpen: (open: boolean) => void;
  preselectedRoomId: string | null;
  setPreselectedRoomId: (id: string | null) => void;

  // Live collections
  loadingData: boolean;
  rooms: Room[];
  reservations: Reservation[];
  payments: Payment[];
  cashSessions: CashSession[];
  activeCashSession: CashSession | null;
  invoices: Invoice[];
  invoiceLinesById: Record<string, InvoiceLine[]>;
  customers: Customer[];
  warehouses: Warehouse[];
  stockItems: StockItem[];
  stockMovements: StockMovement[];
  staffTasks: StaffTask[];
  notifications: AppNotification[];
  usersList: UserProfile[];
  auditLogs: AuditLog[];
  settings: EstablishmentSettings;

  // Clock
  nowMs: number;

  // Toasts
  toasts: ToastMessage[];
  pushToast: (title: string, description?: string, tone?: ToastMessage['tone']) => void;
  dismissToast: (id: string) => void;

  // Push permissions
  pushPermission: NotificationPermission | 'unsupported';
  requestPushPermission: () => Promise<void>;

  // Actions
  initializeDemoData: () => Promise<void>;
  createReservationOrCheckIn: (input: CheckInInput) => Promise<void>;
  extendReservation: (res: Reservation, addHours: number, extraFee: number) => Promise<void>;
  addMinibarToReservation: (res: Reservation, item: StockItem, quantity: number) => Promise<void>;
  activateReservedStay: (res: Reservation) => Promise<void>;
  cancelReservation: (res: Reservation) => Promise<void>;
  recordPaymentAndInvoice: (input: CheckoutPaymentInput) => Promise<Invoice | null>;
  issueCreditNote: (original: Invoice, reason: string) => Promise<void>;
  markInvoiceCertified: (invoice: Invoice) => Promise<void>;
  updateRoomStatus: (room: Room, status: RoomStatus, notes?: string) => Promise<void>;
  saveRoom: (roomData: Omit<Room, 'updatedAt'>) => Promise<void>;
  deleteRoom: (roomId: string) => Promise<void>;
  openCashSession: (openingFloat: number, notes?: string) => Promise<void>;
  closeCashSession: (session: CashSession, countedCash: number, notes?: string) => Promise<void>;
  saveCustomer: (customer: Omit<Customer, 'updatedAt'>) => Promise<void>;
  transferOrMoveStock: (params: {
    item: StockItem;
    type: StockMovement['type'];
    quantity: number;
    toWarehouseId?: string;
    reason?: string;
  }) => Promise<void>;
  saveStockItem: (item: Omit<StockItem, 'updatedAt'>) => Promise<void>;
  saveWarehouse: (wh: Omit<Warehouse, 'updatedAt'>) => Promise<void>;
  createStaffTask: (params: {
    roomId: string;
    roomNumber: string;
    taskType: StaffTaskType;
    priority: TaskPriority;
    assignedToName?: string;
    notes?: string;
  }) => Promise<void>;
  updateStaffTaskStatus: (task: StaffTask, status: TaskStatus) => Promise<void>;
  sendAppNotification: (params: {
    channel: NotificationChannel;
    trigger: NotificationTrigger;
    recipientName?: string;
    recipientPhone?: string;
    title: string;
    body: string;
  }) => Promise<void>;
  markNotificationRead: (notif: AppNotification) => Promise<void>;
  updateSettings: (next: Partial<EstablishmentSettings>) => Promise<void>;
  updateUserRole: (target: UserProfile, role: UserRole, active: boolean) => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const isOnline = useOnlineStatus();
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [pinLockEnabled, setPinLockEnabledState] = useState<boolean>(() => isPinLockEnabled());
  const [pinRole, setPinRole] = useState<PinRole | null>(() => getSessionPinRole());
  const [pinUnlocked, setPinUnlocked] = useState<boolean>(() => getSessionPinRole() !== null);
  const [isPinSession, setIsPinSession] = useState<boolean>(() => getSessionPinRole() !== null);
  const [customImages, setCustomImages] = useState<CustomGalleryImage[]>([]);
  const [roomGalleries, setRoomGalleries] = useState<RoomGalleriesMap>(() => loadRoomGalleries());

  const [route, setRoute] = useState<AppRoute>('dashboard');
  const [quickReserveOpen, setQuickReserveOpen] = useState(false);
  const [preselectedRoomId, setPreselectedRoomId] = useState<string | null>(null);

  const [loadingData, setLoadingData] = useState(false);
  const [hasPendingWrites, setHasPendingWrites] = useState(false);
  const [dataFromCache, setDataFromCache] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);

  const [rooms, setRooms] = useState<Room[]>([]);
  const [reservations, setReservations] = useState<Reservation[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [cashSessions, setCashSessions] = useState<CashSession[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [invoiceLinesById, setInvoiceLinesById] = useState<Record<string, InvoiceLine[]>>({});
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [stockItems, setStockItems] = useState<StockItem[]>([]);
  const [stockMovements, setStockMovements] = useState<StockMovement[]>([]);
  const [staffTasks, setStaffTasks] = useState<StaffTask[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [usersList, setUsersList] = useState<UserProfile[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [settings, setSettings] = useState<EstablishmentSettings>({ ...DEFAULT_SETTINGS });

  const [nowMs, setNowMs] = useState(() => Date.now());
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [pushPermission, setPushPermission] = useState<NotificationPermission | 'unsupported'>(() =>
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'unsupported'
  );
  const remindedReservationIds = useRef<Set<string>>(new Set());

  const pushToast = useCallback(
    (title: string, description?: string, tone: ToastMessage['tone'] = 'gold') => {
      const id = safeId('toast');
      setToasts((prev) => [...prev.slice(-3), { id, title, description, tone }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4500);
    },
    []
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const triggerBrowserPush = useCallback((title: string, body: string) => {
    if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
      try {
        new Notification(title, { body, icon: '/pwa-192x192.png' });
      } catch {
        // Silent fallback on restricted iframe contexts
      }
    }
  }, []);

  const requestPushPermission = useCallback(async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setPushPermission('unsupported');
      pushToast('Notifications non prises en charge', 'Votre navigateur ne supporte pas les notifications push natives.', 'warning');
      return;
    }
    try {
      const perm = await Notification.requestPermission();
      setPushPermission(perm);
      if (perm === 'granted') {
        pushToast('Notifications push activées', 'Les rappels de fin de séjour et alertes stock seront notifiés en direct.', 'success');
        triggerBrowserPush("L'Écrin", 'Les notifications push sont activées sur cet appareil.');
      } else {
        pushToast('Autorisation refusée', 'Les notifications restent consultables dans le centre interne.', 'warning');
      }
    } catch {
      pushToast('Impossible d’activer les notifications', undefined, 'error');
    }
  }, [pushToast, triggerBrowserPush]);

  // 1-second timer tick for live room countdowns (local state only, zero DB writes)
  useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  // Load user-uploaded gallery images from IndexedDB
  useEffect(() => {
    let active = true;
    loadCustomGalleryImages().then((imgs) => {
      if (active) setCustomImages(imgs);
    });
    return () => {
      active = false;
    };
  }, []);

  // Hydrate local PIN-mode state when operating via PIN without Google sign-in
  const loadLocalPinState = useCallback(() => {
    const defaultLocalUsers: UserProfile[] = [
      { uid: PIN_ROLE_META.super_admin.uid, displayName: PIN_ROLE_META.super_admin.displayName, role: 'super_admin', active: true },
      { uid: PIN_ROLE_META.reception.uid, displayName: PIN_ROLE_META.reception.displayName, role: 'reception', active: true },
      { uid: PIN_ROLE_META.menage.uid, displayName: PIN_ROLE_META.menage.displayName, role: 'menage', active: true },
    ];
    try {
      const raw = localStorage.getItem('lecrin_local_state_v1');
      if (raw) {
        const parsed = JSON.parse(raw);
        const starterLines = buildStarterLocalData('pin-admin', 'Direction (PIN)').invoiceLines;
        setRooms(parsed.rooms || []);
        setReservations(parsed.reservations || []);
        setPayments(parsed.payments || []);
        setCashSessions(parsed.cashSessions || []);
        setInvoices(parsed.invoices || []);
        setInvoiceLinesById({ ...starterLines, ...(parsed.invoiceLinesById || {}) });
        setCustomers(parsed.customers || []);
        setWarehouses(parsed.warehouses || []);
        setStockItems(parsed.stockItems || []);
        setStockMovements(parsed.stockMovements || []);
        setStaffTasks(parsed.staffTasks || []);
        setNotifications(parsed.notifications || []);
        setAuditLogs(parsed.auditLogs || []);
        setSettings({ ...DEFAULT_SETTINGS, ...(parsed.settings || {}) });
        setUsersList(
          Array.isArray(parsed.usersList) && parsed.usersList.length >= 1
            ? parsed.usersList
            : defaultLocalUsers
        );
        return;
      }
    } catch {
      // Fallback to fresh starter data below
    }
    const starter = buildStarterLocalData('pin-admin', 'Direction (PIN)');
    setRooms(starter.rooms);
    setReservations(starter.reservations);
    setPayments(starter.payments);
    setCashSessions(starter.cashSessions);
    setInvoices(starter.invoices);
    setInvoiceLinesById(starter.invoiceLines);
    setCustomers(starter.customers);
    setWarehouses(starter.warehouses);
    setStockItems(starter.stockItems);
    setStockMovements([]);
    setStaffTasks(starter.staffTasks);
    setNotifications(starter.notifications);
    setAuditLogs(starter.auditLogs);
    setSettings(starter.settings);
    setUsersList(defaultLocalUsers);
  }, []);

  const persistLocalSnapshot = useCallback(
    (overrides: Record<string, unknown> = {}) => {
      if (user) return;
      try {
        const snapshot = {
          rooms,
          reservations,
          payments,
          cashSessions,
          invoices,
          invoiceLinesById,
          customers,
          warehouses,
          stockItems,
          stockMovements,
          staffTasks,
          notifications,
          auditLogs,
          settings,
          usersList,
          ...overrides,
        };
        localStorage.setItem('lecrin_local_state_v1', JSON.stringify(snapshot));
      } catch {
        // Ignore quota limits
      }
    },
    [
      user,
      rooms,
      reservations,
      payments,
      cashSessions,
      invoices,
      invoiceLinesById,
      customers,
      warehouses,
      stockItems,
      stockMovements,
      staffTasks,
      notifications,
      auditLogs,
      settings,
      usersList,
    ]
  );

  // Auth readiness & bootstrap user profile
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      setUser(fbUser);
      setAuthError(null);
      if (fbUser) {
        try {
          await testConnection();
          const userRef = doc(db, 'users', fbUser.uid);
          const snap = await getDoc(userRef);
          const isBootstrap =
            fbUser.emailVerified && fbUser.email?.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL.toLowerCase();

          if (!snap.exists()) {
            const newProfile: UserProfile = {
              uid: fbUser.uid,
              displayName: sanitizeStr(fbUser.displayName || fbUser.email?.split('@')[0] || 'Utilisateur', 120),
              role: isBootstrap ? 'super_admin' : 'reception',
              active: true,
            };
            await setDoc(userRef, {
              ...newProfile,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
            await setDoc(doc(db, 'users', fbUser.uid, 'private', 'info'), {
              uid: fbUser.uid,
              email: sanitizeStr(fbUser.email || '', 180),
              updatedAt: serverTimestamp(),
            });
            setProfile(newProfile);
          } else {
            const existing = snap.data() as UserProfile;
            setProfile(
              isBootstrap && existing.role !== 'super_admin'
                ? { ...existing, role: 'super_admin' }
                : existing
            );
          }
        } catch (err) {
          console.error('Auth profile bootstrap error', err);
          const isBootstrap =
            fbUser.emailVerified && fbUser.email?.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL.toLowerCase();
          setProfile({
            uid: fbUser.uid,
            displayName: sanitizeStr(fbUser.displayName || fbUser.email?.split('@')[0] || 'Utilisateur', 120),
            role: isBootstrap ? 'super_admin' : 'reception',
            active: true,
          });
        }
      } else {
        const restoredRole = getSessionPinRole();
        if (restoredRole) {
          const meta = PIN_ROLE_META[restoredRole];
          setPinRole(restoredRole);
          setIsPinSession(true);
          setPinUnlocked(true);
          setProfile({
            uid: meta.uid,
            displayName: meta.displayName,
            role: restoredRole,
            active: true,
          });
          if (restoredRole === 'menage') {
            setRoute('staff_mobile');
          }
          loadLocalPinState();
        } else {
          setPinRole(null);
          setIsPinSession(false);
          setProfile(null);
          setRooms([]);
          setReservations([]);
          setPayments([]);
          setCashSessions([]);
          setInvoices([]);
          setInvoiceLinesById({});
          setCustomers([]);
          setWarehouses([]);
          setStockItems([]);
          setStockMovements([]);
          setStaffTasks([]);
          setNotifications([]);
          setUsersList([]);
          setAuditLogs([]);
        }
      }
      setAuthReady(true);
    });
    return unsub;
  }, [loadLocalPinState]);

  const isAdmin = useMemo(() => {
    if (isPinSession && !user) return profile?.role === 'super_admin';
    if (!user) return false;
    if (user.emailVerified && user.email?.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL.toLowerCase()) {
      return true;
    }
    return profile?.role === 'super_admin';
  }, [user, profile, isPinSession]);

  const isManager = useMemo(() => {
    return isAdmin || profile?.role === 'gerant';
  }, [isAdmin, profile]);

  const isReceptionOrHigher = useMemo(() => {
    return isManager || profile?.role === 'reception';
  }, [isManager, profile]);

  const isAuthenticated = Boolean(user || isPinSession);
  const isLocked = useMemo(() => {
    if (user) {
      return pinLockEnabled && !pinUnlocked;
    }
    return !isPinSession || !pinUnlocked;
  }, [user, pinLockEnabled, pinUnlocked, isPinSession]);

  // Live Firestore subscriptions with bounded limits and offline metadata tracking
  const uid = user?.uid;
  const role = profile?.role;
  useEffect(() => {
    if (!authReady || !uid || !role) return;
    setLoadingData(true);

    const pendingMap = new Map<string, boolean>();
    const cacheMap = new Map<string, boolean>();
    const trackMeta = (key: string, fromCache: boolean, pending: boolean) => {
      pendingMap.set(key, pending);
      cacheMap.set(key, fromCache);
      setHasPendingWrites(Array.from(pendingMap.values()).some(Boolean));
      setDataFromCache(Array.from(cacheMap.values()).some(Boolean));
      if (!fromCache && !pending) {
        setLastSyncedAt(new Date().toISOString());
      }
    };

    const unsubs: (() => void)[] = [];

    const subscribe = <T,>(
      key: string,
      path: string,
      qRef: ReturnType<typeof query>,
      setter: (items: T[]) => void,
      isLast = false
    ) => {
      const u = onSnapshot(
        qRef,
        { includeMetadataChanges: true },
        (snap) => {
          trackMeta(key, snap.metadata.fromCache, snap.metadata.hasPendingWrites);
          setter(snap.docs.map((d) => ({ ...(d.data() as T), id: d.id })));
          if (isLast) setLoadingData(false);
        },
        (err) => {
          if (isLast) setLoadingData(false);
          handleFirestoreError(err, OperationType.LIST, path);
        }
      );
      unsubs.push(u);
    };

    // Core staff collections
    subscribe<Room>('rooms', 'rooms', query(collection(db, 'rooms'), orderBy('number'), limit(80)), setRooms, true);
    subscribe<Reservation>(
      'reservations',
      'reservations',
      query(collection(db, 'reservations'), orderBy('createdAt', 'desc'), limit(100)),
      setReservations
    );
    subscribe<Warehouse>('warehouses', 'warehouses', query(collection(db, 'warehouses'), limit(20)), setWarehouses);
    subscribe<StockItem>('stockItems', 'stockItems', query(collection(db, 'stockItems'), limit(150)), setStockItems);
    subscribe<StockMovement>(
      'stockMovements',
      'stockMovements',
      query(collection(db, 'stockMovements'), orderBy('createdAt', 'desc'), limit(100)),
      setStockMovements
    );
    subscribe<StaffTask>(
      'staffTasks',
      'staffTasks',
      query(collection(db, 'staffTasks'), orderBy('createdAt', 'desc'), limit(100)),
      setStaffTasks
    );
    subscribe<AppNotification>(
      'notifications',
      'notifications',
      query(collection(db, 'notifications'), orderBy('createdAt', 'desc'), limit(80)),
      setNotifications
    );
    subscribe<UserProfile>('users', 'users', query(collection(db, 'users'), limit(50)), setUsersList);

    // Settings doc
    unsubs.push(
      onSnapshot(
        doc(db, 'settings', 'main'),
        { includeMetadataChanges: true },
        (snap) => {
          trackMeta('settings', snap.metadata.fromCache, snap.metadata.hasPendingWrites);
          if (snap.exists()) {
            setSettings({ ...DEFAULT_SETTINGS, ...(snap.data() as EstablishmentSettings) });
          }
        },
        (err) => handleFirestoreError(err, OperationType.GET, 'settings/main')
      )
    );

    // Reception / Manager / Admin financial & CRM collections
    if (isReceptionOrHigher) {
      subscribe<Payment>(
        'payments',
        'payments',
        query(collection(db, 'payments'), orderBy('createdAt', 'desc'), limit(120)),
        setPayments
      );
      subscribe<CashSession>(
        'cashSessions',
        'cashSessions',
        query(collection(db, 'cashSessions'), orderBy('openedAt', 'desc'), limit(30)),
        setCashSessions
      );
      subscribe<Invoice>(
        'invoices',
        'invoices',
        query(collection(db, 'invoices'), orderBy('createdAt', 'desc'), limit(120)),
        setInvoices
      );
      subscribe<Customer>(
        'customers',
        'customers',
        query(collection(db, 'customers'), orderBy('totalSpentFCFA', 'desc'), limit(120)),
        setCustomers
      );
    }

    if (isManager) {
      subscribe<AuditLog>(
        'auditLogs',
        'auditLogs',
        query(collection(db, 'auditLogs'), orderBy('createdAt', 'desc'), limit(80)),
        setAuditLogs
      );
    }

    return () => {
      unsubs.forEach((fn) => fn());
    };
  }, [authReady, uid, role, isReceptionOrHigher, isManager]);

  // Automated 15-minute client reminder toast + browser push (local check, zero DB loops)
  useEffect(() => {
    if (!settings.autoPushReminder) return;
    for (const r of reservations) {
      if (r.status !== 'en_cours') continue;
      if (remindedReservationIds.current.has(r.id)) continue;
      const minsLeft = (new Date(r.expectedCheckOutTime).getTime() - nowMs) / 60000;
      if (minsLeft > 0 && minsLeft <= 15) {
        remindedReservationIds.current.add(r.id);
        const title = `Fin de passage proche — Ch. ${r.roomNumber}`;
        const body = `${r.customerName} arrive à échéance dans ${Math.ceil(minsLeft)} min.`;
        pushToast(title, body, 'warning');
        triggerBrowserPush(title, body);
      }
    }
  }, [nowMs, reservations, settings.autoPushReminder, pushToast, triggerBrowserPush]);

  const activeCashSession = useMemo(
    () => cashSessions.find((s) => s.status === 'ouverte') || null,
    [cashSessions]
  );

  const signIn = useCallback(async () => {
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
      setIsPinSession(false);
      setPinRole('super_admin');
      setPinUnlocked(true);
      setSessionPinRole('super_admin');
      pushToast('Connexion réussie', "Bienvenue dans l'espace L'Écrin.", 'success');
    } catch (err) {
      console.error('Sign in failed:', err);
      setAuthError("La connexion Google a été interrompue. Veuillez réessayer.");
    }
  }, [pushToast]);

  const unlockWithPin = useCallback(
    async (pin: string) => {
      const matchedRole = await verifyPinWithRole(pin);
      if (!matchedRole) return false;
      const meta = PIN_ROLE_META[matchedRole];
      setSessionPinRole(matchedRole);
      setPinRole(matchedRole);
      setPinUnlocked(true);
      if (!user) {
        setIsPinSession(true);
        setProfile({
          uid: meta.uid,
          displayName: meta.displayName,
          role: matchedRole,
          active: true,
        });
        loadLocalPinState();
        if (matchedRole === 'menage') {
          setRoute('staff_mobile');
        } else if (route === 'admin' && matchedRole !== 'super_admin') {
          setRoute('dashboard');
        }
      }
      pushToast(
        'Accès déverrouillé',
        user ? 'Session synchronisée prête.' : `Session ${meta.label} active (mode local).`,
        'success'
      );
      return true;
    },
    [user, route, loadLocalPinState, pushToast]
  );

  const lockApp = useCallback(() => {
    setSessionPinRole(null);
    setPinRole(null);
    setPinUnlocked(false);
    pushToast('Application verrouillée', 'Saisissez votre code PIN pour reprendre.', 'gold');
  }, [pushToast]);

  const updatePinCode = useCallback(
    async (currentPin: string, newPin: string) => {
      const res = await changePin(currentPin, newPin);
      if (res.ok) {
        pushToast('Code PIN modifié', 'Votre nouveau code PIN Direction est actif immédiatement.', 'success');
      }
      return res;
    },
    [pushToast]
  );

  const updateRolePin = useCallback(
    async (targetRole: PinRole, authorizingPin: string, newPin: string) => {
      const res = await changeRolePin(targetRole, authorizingPin, newPin);
      if (res.ok) {
        pushToast(
          `Code PIN ${PIN_ROLE_META[targetRole].label} modifié`,
          'Le nouveau code est actif immédiatement sur cet appareil.',
          'success'
        );
      }
      return res;
    },
    [pushToast]
  );

  const togglePinLockEnabled = useCallback(
    (enabled: boolean) => {
      persistPinLockEnabled(enabled);
      setPinLockEnabledState(enabled);
      pushToast(
        enabled ? 'Verrouillage PIN activé' : 'Verrouillage PIN désactivé',
        enabled
          ? 'Le code PIN sera demandé à l’ouverture.'
          : 'La connexion Google ouvrira directement l’espace.',
        'gold'
      );
    },
    [pushToast]
  );

  const logout = useCallback(async () => {
    setSessionPinRole(null);
    setPinRole(null);
    setPinUnlocked(false);
    setIsPinSession(false);
    if (user) {
      await signOut(auth);
    } else {
      setProfile(null);
    }
    pushToast('Déconnexion effectuée', undefined, 'gold');
  }, [user, pushToast]);

  const customImageMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const img of customImages) {
      map.set(img.id, img.dataUrl);
    }
    return map;
  }, [customImages]);

  const resolveImageUrl = useCallback(
    (url?: string): string | undefined => {
      if (!url) return undefined;
      if (isCustomImageRef(url)) {
        return customImageMap.get(extractCustomImageId(url));
      }
      return url;
    },
    [customImageMap]
  );

  const uploadCustomImages = useCallback(
    async (files: FileList | File[], category = 'Mes images') => {
      const list = Array.from(files).filter((f) => f.type.startsWith('image/'));
      if (list.length === 0) {
        pushToast('Aucun fichier image valide', 'Sélectionnez des fichiers JPG, PNG ou WebP.', 'warning');
        return [];
      }
      const created: CustomGalleryImage[] = [];
      for (const file of list) {
        try {
          const entry = await createCustomImageEntry(file, undefined, category);
          created.push(entry);
        } catch {
          pushToast('Erreur d’import', `Impossible de charger ${file.name}.`, 'error');
        }
      }
      if (created.length > 0) {
        setCustomImages((prev) => [...created, ...prev]);
        pushToast(
          created.length === 1 ? 'Image ajoutée à la galerie' : `${created.length} images ajoutées`,
          'Vous pouvez maintenant les assigner à vos chambres.',
          'success'
        );
      }
      return created;
    },
    [pushToast]
  );

  const deleteCustomImage = useCallback(
    async (img: CustomGalleryImage) => {
      await removeCustomGalleryImage(img.id);
      setCustomImages((prev) => prev.filter((item) => item.id !== img.id));
      setRoomGalleries((prev) => {
        const next: RoomGalleriesMap = {};
        let changed = false;
        for (const [roomId, urls] of Object.entries(prev)) {
          const filtered = urls.filter((u) => u !== img.ref);
          if (filtered.length !== urls.length) changed = true;
          if (filtered.length > 0) next[roomId] = filtered;
        }
        if (changed) saveRoomGalleries(next);
        return changed ? next : prev;
      });
      pushToast('Image supprimée', img.label, 'warning');
    },
    [pushToast]
  );

  const getRoomGallery = useCallback(
    (room: Room): string[] => mergeRoomGallery(room.imageUrl, roomGalleries[room.id]),
    [roomGalleries]
  );

  const writeAudit = useCallback(
    async (action: string, target: string, details?: string) => {
      const id = safeId('log');
      if (!user) {
        const nextLog: AuditLog = {
          id,
          action: sanitizeStr(action, 100),
          target: sanitizeStr(target, 160),
          ...(details ? { details: sanitizeStr(details, 400) } : {}),
          actorUid: profile?.uid || 'pin-admin',
          actorName: sanitizeStr(profile?.displayName || 'Direction (PIN)', 120),
        };
        setAuditLogs((prev) => {
          const next = [nextLog, ...prev].slice(0, 100);
          persistLocalSnapshot({ auditLogs: next });
          return next;
        });
        return;
      }
      try {
        await setDoc(doc(db, 'auditLogs', id), {
          id,
          action: sanitizeStr(action, 100),
          target: sanitizeStr(target, 160),
          ...(details ? { details: sanitizeStr(details, 400) } : {}),
          actorUid: user.uid,
          actorName: sanitizeStr(profile?.displayName || user.email || 'Utilisateur', 120),
          createdAt: serverTimestamp(),
        });
      } catch {
        // Do not block main workflow on audit log failure
      }
    },
    [user, profile, persistLocalSnapshot]
  );

  const sendAppNotification = useCallback(
    async (params: {
      channel: NotificationChannel;
      trigger: NotificationTrigger;
      recipientName?: string;
      recipientPhone?: string;
      title: string;
      body: string;
    }) => {
      const id = safeId('notif');
      if (!user) {
        const nextNotif: AppNotification = {
          id,
          channel: params.channel,
          trigger: params.trigger,
          ...(params.recipientName ? { recipientName: sanitizeStr(params.recipientName, 140) } : {}),
          ...(params.recipientPhone ? { recipientPhone: sanitizeStr(params.recipientPhone, 32) } : {}),
          title: sanitizeStr(params.title, 160),
          body: sanitizeStr(params.body, 600),
          status: 'envoyee',
        };
        const next = [nextNotif, ...notifications];
        setNotifications(next);
        persistLocalSnapshot({ notifications: next });
        if (params.channel === 'push_client' || params.channel === 'alerte_interne') {
          triggerBrowserPush(params.title, params.body);
        }
        return;
      }
      try {
        await setDoc(doc(db, 'notifications', id), {
          id,
          channel: params.channel,
          trigger: params.trigger,
          ...(params.recipientName ? { recipientName: sanitizeStr(params.recipientName, 140) } : {}),
          ...(params.recipientPhone ? { recipientPhone: sanitizeStr(params.recipientPhone, 32) } : {}),
          title: sanitizeStr(params.title, 160),
          body: sanitizeStr(params.body, 600),
          status: 'envoyee',
          createdAt: serverTimestamp(),
        });
        if (params.channel === 'push_client' || params.channel === 'alerte_interne') {
          triggerBrowserPush(params.title, params.body);
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `notifications/${id}`);
      }
    },
    [user, notifications, persistLocalSnapshot, triggerBrowserPush]
  );

  const initializeDemoData = useCallback(async () => {
    if (!user) {
      const starter = buildStarterLocalData(profile?.uid || 'pin-admin', profile?.displayName || 'Direction (PIN)');
      const defaultLocalUsers: UserProfile[] = [
        { uid: PIN_ROLE_META.super_admin.uid, displayName: PIN_ROLE_META.super_admin.displayName, role: 'super_admin', active: true },
        { uid: PIN_ROLE_META.reception.uid, displayName: PIN_ROLE_META.reception.displayName, role: 'reception', active: true },
        { uid: PIN_ROLE_META.menage.uid, displayName: PIN_ROLE_META.menage.displayName, role: 'menage', active: true },
      ];
      setRooms(starter.rooms);
      setReservations(starter.reservations);
      setPayments(starter.payments);
      setCashSessions(starter.cashSessions);
      setInvoices(starter.invoices);
      setInvoiceLinesById(starter.invoiceLines);
      setCustomers(starter.customers);
      setWarehouses(starter.warehouses);
      setStockItems(starter.stockItems);
      setStockMovements([]);
      setStaffTasks(starter.staffTasks);
      setNotifications(starter.notifications);
      setAuditLogs(starter.auditLogs);
      setSettings(starter.settings);
      setUsersList(defaultLocalUsers);
      persistLocalSnapshot({
        rooms: starter.rooms,
        reservations: starter.reservations,
        payments: starter.payments,
        cashSessions: starter.cashSessions,
        invoices: starter.invoices,
        invoiceLinesById: starter.invoiceLines,
        customers: starter.customers,
        warehouses: starter.warehouses,
        stockItems: starter.stockItems,
        stockMovements: [],
        staffTasks: starter.staffTasks,
        notifications: starter.notifications,
        auditLogs: starter.auditLogs,
        settings: starter.settings,
        usersList: defaultLocalUsers,
      });
      pushToast(
        'Données locales initialisées',
        '8 chambres, 3 entrepôts, stocks, clients fidélité et factures FNE ont été chargés.',
        'success'
      );
      return;
    }
    await seedStarterEstablishment(user.uid, profile?.displayName || user.email || 'Administrateur');
    pushToast(
      'Établissement initialisé',
      '8 chambres, 3 entrepôts, stocks, clients fidélité et factures FNE ont été créés.',
      'success'
    );
  }, [user, profile, persistLocalSnapshot, pushToast]);

  const createReservationOrCheckIn = useCallback(
    async (input: CheckInInput) => {
      // Conflict check against active reservations on same room
      const newStart = new Date(input.startTimeIso).getTime();
      const newEnd = new Date(input.expectedEndIso).getTime();
      const conflict = reservations.find((r) => {
        if (r.roomId !== input.room.id) return false;
        if (r.status === 'terminee' || r.status === 'annulee') return false;
        const s = new Date(r.checkInTime).getTime();
        const e = new Date(r.expectedCheckOutTime).getTime();
        return newStart < e && newEnd > s;
      });
      if (conflict) {
        pushToast(
          'Créneau en conflit',
          `La chambre ${input.room.number} est déjà occupée ou réservée sur cette plage horaire.`,
          'error'
        );
        return;
      }

      const id = safeId('res');
      const status = input.isFutureReservation ? 'reservee' : 'en_cours';
      if (!user) {
        const nextRes: Reservation = {
          id,
          roomId: input.room.id,
          roomNumber: input.room.number,
          ...(input.customerId ? { customerId: input.customerId } : {}),
          customerName: sanitizeStr(input.customerName || 'Client de passage', 140),
          ...(input.customerPhone ? { customerPhone: sanitizeStr(input.customerPhone, 32) } : {}),
          packageType: input.packageType,
          checkInTime: input.startTimeIso,
          expectedCheckOutTime: input.expectedEndIso,
          status,
          roomAmount: Math.max(0, Math.round(input.roomAmount)),
          minibarTotal: 0,
          discountAmount: 0,
          totalAmount: Math.max(0, Math.round(input.roomAmount)),
          paymentStatus: 'en_attente',
          ...(input.notes ? { notes: sanitizeStr(input.notes, 500) } : {}),
          createdBy: profile?.uid || 'pin-admin',
        };
        const nextReservations = [nextRes, ...reservations];
        const nextRooms = rooms.map((r) =>
          r.id === input.room.id
            ? {
                ...r,
                status: (input.isFutureReservation ? 'reservee' : 'occupee') as RoomStatus,
                currentReservationId: id,
              }
            : r
        );
        const nextNotifications = settings.autoPushCheckIn
          ? [
              {
                id: safeId('notif'),
                channel: 'push_client' as NotificationChannel,
                trigger: 'check_in' as NotificationTrigger,
                recipientName: input.customerName,
                ...(input.customerPhone ? { recipientPhone: input.customerPhone } : {}),
                title: input.isFutureReservation
                  ? `Réservation confirmée — Chambre ${input.room.number}`
                  : `Bienvenue en Chambre ${input.room.number}`,
                body: `Votre séjour (${input.packageType}) à ${settings.businessName} est enregistré. Nous vous souhaitons un moment agréable.`,
                status: 'envoyee' as const,
              },
              ...notifications,
            ]
          : notifications;
        setReservations(nextReservations);
        setRooms(nextRooms);
        if (settings.autoPushCheckIn) {
          setNotifications(nextNotifications);
          triggerBrowserPush(nextNotifications[0].title, nextNotifications[0].body);
        }
        persistLocalSnapshot({
          reservations: nextReservations,
          rooms: nextRooms,
          notifications: nextNotifications,
        });
        await writeAudit(
          input.isFutureReservation ? 'nouvelle_reservation' : 'check_in_express',
          `Chambre ${input.room.number}`,
          `${input.customerName} — ${input.packageType}`
        );
        pushToast(
          input.isFutureReservation ? 'Réservation confirmée' : 'Arrivée enregistrée',
          `Chambre ${input.room.number} assignée à ${input.customerName}.`,
          'success'
        );
        return;
      }
      const batch = writeBatch(db);
      batch.set(doc(db, 'reservations', id), {
        id,
        roomId: input.room.id,
        roomNumber: input.room.number,
        ...(input.customerId ? { customerId: input.customerId } : {}),
        customerName: sanitizeStr(input.customerName || 'Client de passage', 140),
        ...(input.customerPhone ? { customerPhone: sanitizeStr(input.customerPhone, 32) } : {}),
        packageType: input.packageType,
        checkInTime: input.startTimeIso,
        expectedCheckOutTime: input.expectedEndIso,
        status,
        roomAmount: Math.max(0, Math.round(input.roomAmount)),
        minibarTotal: 0,
        discountAmount: 0,
        totalAmount: Math.max(0, Math.round(input.roomAmount)),
        paymentStatus: 'en_attente',
        ...(input.notes ? { notes: sanitizeStr(input.notes, 500) } : {}),
        createdBy: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      batch.update(doc(db, 'rooms', input.room.id), {
        status: input.isFutureReservation ? 'reservee' : 'occupee',
        currentReservationId: id,
        updatedAt: serverTimestamp(),
      });

      try {
        await batch.commit();
        await writeAudit(
          input.isFutureReservation ? 'nouvelle_reservation' : 'check_in_express',
          `Chambre ${input.room.number}`,
          `${input.customerName} — ${input.packageType}`
        );
        if (settings.autoPushCheckIn) {
          await sendAppNotification({
            channel: 'push_client',
            trigger: 'check_in',
            recipientName: input.customerName,
            recipientPhone: input.customerPhone,
            title: input.isFutureReservation
              ? `Réservation confirmée — Chambre ${input.room.number}`
              : `Bienvenue en Chambre ${input.room.number}`,
            body: `Votre séjour (${input.packageType}) à ${settings.businessName} est enregistré. Nous vous souhaitons un moment agréable.`,
          });
        }
        pushToast(
          input.isFutureReservation ? 'Réservation confirmée' : 'Arrivée enregistrée',
          `Chambre ${input.room.number} assignée à ${input.customerName}.`,
          'success'
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `reservations/${id}`);
      }
    },
    [user, profile, rooms, reservations, notifications, settings, persistLocalSnapshot, pushToast, sendAppNotification, triggerBrowserPush, writeAudit]
  );

  const extendReservation = useCallback(
    async (res: Reservation, addHours: number, extraFee: number) => {
      const nextEnd = new Date(new Date(res.expectedCheckOutTime).getTime() + addHours * 3600 * 1000).toISOString();
      const nextRoomAmount = res.roomAmount + Math.round(extraFee);
      const nextTotal = Math.max(0, nextRoomAmount + res.minibarTotal - res.discountAmount);
      if (!user) {
        const next = reservations.map((r) =>
          r.id === res.id
            ? { ...r, expectedCheckOutTime: nextEnd, roomAmount: nextRoomAmount, totalAmount: nextTotal }
            : r
        );
        setReservations(next);
        persistLocalSnapshot({ reservations: next });
        pushToast('Séjour prolongé', `Chambre ${res.roomNumber} prolongée de ${addHours} heure(s).`, 'success');
        return;
      }
      try {
        await updateDoc(doc(db, 'reservations', res.id), {
          expectedCheckOutTime: nextEnd,
          roomAmount: nextRoomAmount,
          totalAmount: nextTotal,
          updatedAt: serverTimestamp(),
        });
        await writeAudit('prolongation_sejour', `Chambre ${res.roomNumber}`, `+${addHours}h (+${extraFee} FCFA)`);
        pushToast('Séjour prolongé', `Chambre ${res.roomNumber} prolongée de ${addHours} heure(s).`, 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `reservations/${res.id}`);
      }
    },
    [user, reservations, persistLocalSnapshot, pushToast, writeAudit]
  );

  const addMinibarToReservation = useCallback(
    async (res: Reservation, item: StockItem, quantity: number) => {
      if (quantity <= 0 || item.quantity < quantity) {
        pushToast('Stock insuffisant', `Quantité disponible : ${item.quantity} ${item.unit}.`, 'warning');
        return;
      }
      const lineTotal = Math.round(item.salePrice * quantity);
      const nextMinibar = res.minibarTotal + lineTotal;
      const newQty = item.quantity - quantity;
      const movId = safeId('mov');

      if (!user) {
        const nextReservations = reservations.map((r) =>
          r.id === res.id
            ? {
                ...r,
                minibarTotal: nextMinibar,
                totalAmount: Math.max(0, res.roomAmount + nextMinibar - res.discountAmount),
              }
            : r
        );
        const nextStockItems = stockItems.map((s) => (s.id === item.id ? { ...s, quantity: newQty } : s));
        const nextMov: StockMovement = {
          id: movId,
          itemId: item.id,
          itemName: item.name,
          type: 'vente_minibar',
          fromWarehouseId: item.warehouseId,
          quantity,
          reason: `Consommation chambre ${res.roomNumber}`,
          createdBy: profile?.uid || 'pin-admin',
        };
        const nextMovements = [nextMov, ...stockMovements];
        const nextNotifs =
          newQty <= item.minThreshold
            ? [
                {
                  id: safeId('notif'),
                  channel: 'alerte_interne' as NotificationChannel,
                  trigger: 'alerte_stock' as NotificationTrigger,
                  recipientName: 'Gestion Stocks',
                  title: `Seuil critique — ${item.name}`,
                  body: `Stock restant : ${newQty} ${item.unit} (seuil : ${item.minThreshold}). Réapprovisionnement recommandé.`,
                  status: 'envoyee' as const,
                },
                ...notifications,
              ]
            : notifications;
        setReservations(nextReservations);
        setStockItems(nextStockItems);
        setStockMovements(nextMovements);
        if (newQty <= item.minThreshold) setNotifications(nextNotifs);
        persistLocalSnapshot({
          reservations: nextReservations,
          stockItems: nextStockItems,
          stockMovements: nextMovements,
          notifications: nextNotifs,
        });
        pushToast('Consommation ajoutée', `${quantity}× ${item.name} facturé en chambre ${res.roomNumber}.`, 'success');
        return;
      }

      const batch = writeBatch(db);
      batch.update(doc(db, 'reservations', res.id), {
        minibarTotal: nextMinibar,
        totalAmount: Math.max(0, res.roomAmount + nextMinibar - res.discountAmount),
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'stockItems', item.id), {
        quantity: newQty,
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'stockMovements', movId), {
        id: movId,
        itemId: item.id,
        itemName: item.name,
        type: 'vente_minibar',
        fromWarehouseId: item.warehouseId,
        quantity,
        reason: `Consommation chambre ${res.roomNumber}`,
        createdBy: user.uid,
        createdAt: serverTimestamp(),
      });
      try {
        await batch.commit();
        if (newQty <= item.minThreshold) {
          await sendAppNotification({
            channel: 'alerte_interne',
            trigger: 'alerte_stock',
            recipientName: 'Gestion Stocks',
            title: `Seuil critique — ${item.name}`,
            body: `Stock restant : ${newQty} ${item.unit} (seuil : ${item.minThreshold}). Réapprovisionnement recommandé.`,
          });
        }
        pushToast('Consommation ajoutée', `${quantity}× ${item.name} facturé en chambre ${res.roomNumber}.`, 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `stockMovements/${movId}`);
      }
    },
    [user, profile, reservations, stockItems, stockMovements, notifications, persistLocalSnapshot, pushToast, sendAppNotification]
  );

  const activateReservedStay = useCallback(
    async (res: Reservation) => {
      if (!user) {
        const nextReservations = reservations.map((r) =>
          r.id === res.id ? { ...r, status: 'en_cours' as const } : r
        );
        const nextRooms = rooms.map((r) =>
          r.id === res.roomId ? { ...r, status: 'occupee' as RoomStatus } : r
        );
        setReservations(nextReservations);
        setRooms(nextRooms);
        persistLocalSnapshot({ reservations: nextReservations, rooms: nextRooms });
        pushToast('Arrivée confirmée', `La chambre ${res.roomNumber} est désormais occupée.`, 'success');
        return;
      }
      const batch = writeBatch(db);
      batch.update(doc(db, 'reservations', res.id), {
        status: 'en_cours',
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'rooms', res.roomId), {
        status: 'occupee',
        updatedAt: serverTimestamp(),
      });
      try {
        await batch.commit();
        pushToast('Arrivée confirmée', `La chambre ${res.roomNumber} est désormais occupée.`, 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `reservations/${res.id}`);
      }
    },
    [user, reservations, rooms, persistLocalSnapshot, pushToast]
  );

  const cancelReservation = useCallback(
    async (res: Reservation) => {
      if (!user) {
        const nextReservations = reservations.map((r) =>
          r.id === res.id ? { ...r, status: 'annulee' as const } : r
        );
        const nextRooms = rooms.map((r) =>
          r.id === res.roomId ? { ...r, status: 'libre' as RoomStatus, currentReservationId: '' } : r
        );
        setReservations(nextReservations);
        setRooms(nextRooms);
        persistLocalSnapshot({ reservations: nextReservations, rooms: nextRooms });
        await writeAudit('annulation_reservation', `Chambre ${res.roomNumber}`, res.customerName);
        pushToast('Réservation annulée', `La chambre ${res.roomNumber} est de nouveau libre.`, 'warning');
        return;
      }
      const batch = writeBatch(db);
      batch.update(doc(db, 'reservations', res.id), {
        status: 'annulee',
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'rooms', res.roomId), {
        status: 'libre',
        currentReservationId: '',
        updatedAt: serverTimestamp(),
      });
      try {
        await batch.commit();
        await writeAudit('annulation_reservation', `Chambre ${res.roomNumber}`, res.customerName);
        pushToast('Réservation annulée', `La chambre ${res.roomNumber} est de nouveau libre.`, 'warning');
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `reservations/${res.id}`);
      }
    },
    [user, reservations, rooms, persistLocalSnapshot, pushToast, writeAudit]
  );

  const recordPaymentAndInvoice = useCallback(
    async (input: CheckoutPaymentInput): Promise<Invoice | null> => {
      const res = input.reservation;
      const redeemPts = Math.max(0, Math.round(input.pointsToRedeem || 0));
      const discount = Math.round(redeemPts * settings.fcfaPerPoint);
      const netTTC = Math.max(0, Math.round(input.amount));
      const year = settings.fneSequenceYear || new Date().getFullYear();
      const nextSeq = settings.fneNextSequence || invoices.length + 1;
      const fneNumber = formatFNENumber(year, nextSeq, false);
      const tax = computeTaxBreakdown(netTTC, settings.tvaRate, settings.taxRegime);
      const issuedAt = new Date().toISOString();
      const invoiceId = safeId('inv');
      const paymentId = safeId('pay');
      const actorUid = user?.uid || profile?.uid || 'pin-admin';
      const actorName = sanitizeStr(profile?.displayName || user?.email || 'Réception', 120);

      const qrPayload = `FNE|${fneNumber}|NCC:${settings.ncc}|REG:${settings.taxRegime}|TTC:${tax.amountTTC}|TVA:${tax.amountTVA}|${issuedAt}`;
      const invoiceObj: Invoice = {
        id: invoiceId,
        fneNumber,
        invoiceType: 'vente',
        reservationId: res.id,
        customerName: sanitizeStr(input.customerName || res.customerName, 140),
        ...(input.customerPhone || res.customerPhone
          ? { customerPhone: sanitizeStr(input.customerPhone || res.customerPhone || '', 32) }
          : {}),
        ...(input.customerType === 'B2B' && input.customerNcc
          ? { customerNcc: sanitizeStr(input.customerNcc.toUpperCase(), 16) }
          : {}),
        customerType: input.customerType,
        taxRate: tax.appliedRate,
        amountHT: tax.amountHT,
        amountTVA: tax.amountTVA,
        discountAmount: discount,
        amountTTC: tax.amountTTC,
        paymentMethod: input.method,
        certificationStatus: 'preparee_localement',
        qrPayload,
        issuedAt,
        createdBy: actorUid,
      };

      const changeGiven =
        input.method === 'especes' && input.cashReceived && input.cashReceived > netTTC
          ? Math.round(input.cashReceived - netTTC)
          : 0;

      const lines: InvoiceLine[] = [];
      const roomLineTax = computeTaxBreakdown(res.roomAmount, settings.tvaRate, settings.taxRegime);
      lines.push({
        id: 'line-1',
        description: `Séjour (${res.packageType}) — Chambre ${res.roomNumber}`,
        quantity: 1,
        unitPriceHT: roomLineTax.amountHT,
        taxRate: tax.appliedRate,
        totalHT: roomLineTax.amountHT,
        totalTTC: roomLineTax.amountTTC,
      });
      if (res.minibarTotal > 0) {
        const mbTax = computeTaxBreakdown(res.minibarTotal, settings.tvaRate, settings.taxRegime);
        lines.push({
          id: 'line-2',
          description: 'Consommations minibar & service',
          quantity: 1,
          unitPriceHT: mbTax.amountHT,
          taxRate: tax.appliedRate,
          totalHT: mbTax.amountHT,
          totalTTC: mbTax.amountTTC,
        });
      }
      if (input.extraLines) {
        input.extraLines.forEach((el, idx) => {
          const lt = computeTaxBreakdown(el.unitPriceTTC * el.quantity, settings.tvaRate, settings.taxRegime);
          lines.push({
            id: `line-x-${idx + 1}`,
            description: sanitizeStr(el.description, 200),
            quantity: el.quantity,
            unitPriceHT: Math.round(lt.amountHT / el.quantity),
            taxRate: tax.appliedRate,
            totalHT: lt.amountHT,
            totalTTC: lt.amountTTC,
          });
        });
      }

      const shouldClose = input.closeStay !== false;
      const earnedPoints = Math.floor((netTTC / 1000) * settings.pointsPer1000FCFA);

      if (!user) {
        const paymentObj: Payment = {
          id: paymentId,
          reservationId: res.id,
          invoiceId,
          ...(activeCashSession ? { sessionId: activeCashSession.id } : {}),
          method: input.method,
          amount: netTTC,
          ...(input.method === 'especes' && input.cashReceived
            ? { cashReceived: Math.round(input.cashReceived), changeGiven }
            : {}),
          ...(input.operatorReference ? { operatorReference: sanitizeStr(input.operatorReference, 100) } : {}),
          cashierName: actorName,
          paidAt: issuedAt,
          createdBy: actorUid,
        };
        const nextPayments = [paymentObj, ...payments];
        const nextInvoices = [invoiceObj, ...invoices];
        const nextLinesMap = { ...invoiceLinesById, [invoiceId]: lines };
        const nextSettings = { ...settings, fneNextSequence: nextSeq + 1 };
        const nextReservations = reservations.map((r) =>
          r.id === res.id
            ? {
                ...r,
                status: shouldClose ? ('terminee' as const) : r.status,
                ...(shouldClose ? { actualCheckOutTime: issuedAt } : {}),
                discountAmount: r.discountAmount + discount,
                pointsRedeemed: (r.pointsRedeemed || 0) + redeemPts,
                totalAmount: Math.max(0, r.roomAmount + r.minibarTotal - (r.discountAmount + discount)),
                paymentStatus: 'paye' as const,
                invoiceId,
              }
            : r
        );
        const nextRooms = shouldClose
          ? rooms.map((r) =>
              r.id === res.roomId
                ? { ...r, status: 'a_nettoyer' as RoomStatus, currentReservationId: '' }
                : r
            )
          : rooms;
        const nextTasks = shouldClose
          ? [
              {
                id: safeId('task'),
                roomId: res.roomId,
                roomNumber: res.roomNumber,
                taskType: 'menage_express' as StaffTaskType,
                priority: 'haute' as TaskPriority,
                status: 'a_faire' as TaskStatus,
                notes: `Départ client effectué à ${new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`,
              },
              ...staffTasks,
            ]
          : staffTasks;
        const nextCustomers = res.customerId
          ? customers.map((c) => {
              if (c.id !== res.customerId) return c;
              const nextSpent = c.totalSpentFCFA + netTTC;
              return {
                ...c,
                pointsBalance: Math.max(0, c.pointsBalance - redeemPts + earnedPoints),
                totalSpentFCFA: nextSpent,
                visitsCount: c.visitsCount + (shouldClose ? 1 : 0),
                tier: computeCustomerTier(nextSpent),
                lastVisitAt: issuedAt,
              };
            })
          : customers;
        const nextNotifs =
          settings.autoPushCheckOut && shouldClose
            ? [
                {
                  id: safeId('notif'),
                  channel: 'push_client' as NotificationChannel,
                  trigger: 'check_out' as NotificationTrigger,
                  recipientName: input.customerName || res.customerName,
                  ...(input.customerPhone || res.customerPhone
                    ? { recipientPhone: input.customerPhone || res.customerPhone }
                    : {}),
                  title: `Merci pour votre visite — ${fneNumber}`,
                  body: `Paiement de ${netTTC.toLocaleString('fr-FR')} FCFA confirmé. ${
                    earnedPoints > 0 ? `+${earnedPoints} points fidélité crédités.` : 'Au plaisir de vous revoir.'
                  }`,
                  status: 'envoyee' as const,
                },
                ...notifications,
              ]
            : notifications;

        setPayments(nextPayments);
        setInvoices(nextInvoices);
        setInvoiceLinesById(nextLinesMap);
        setSettings(nextSettings);
        setReservations(nextReservations);
        setRooms(nextRooms);
        setStaffTasks(nextTasks);
        setCustomers(nextCustomers);
        setNotifications(nextNotifs);
        persistLocalSnapshot({
          payments: nextPayments,
          invoices: nextInvoices,
          invoiceLinesById: nextLinesMap,
          settings: nextSettings,
          reservations: nextReservations,
          rooms: nextRooms,
          staffTasks: nextTasks,
          customers: nextCustomers,
          notifications: nextNotifs,
        });
        await writeAudit(
          'encaissement_fne',
          fneNumber,
          `Ch. ${res.roomNumber} · ${netTTC.toLocaleString('fr-FR')} FCFA (${input.method})`
        );
        pushToast('Encaissement & Facture FNE émis', `Numéro ${fneNumber} enregistré localement.`, 'success');
        return invoiceObj;
      }

      const batch = writeBatch(db);

      // Payment
      batch.set(doc(db, 'payments', paymentId), {
        id: paymentId,
        reservationId: res.id,
        invoiceId,
        ...(activeCashSession ? { sessionId: activeCashSession.id } : {}),
        method: input.method,
        amount: netTTC,
        ...(input.method === 'especes' && input.cashReceived
          ? { cashReceived: Math.round(input.cashReceived), changeGiven }
          : {}),
        ...(input.operatorReference ? { operatorReference: sanitizeStr(input.operatorReference, 100) } : {}),
        cashierName: sanitizeStr(profile?.displayName || user.email || 'Réception', 120),
        paidAt: issuedAt,
        createdBy: user.uid,
        createdAt: serverTimestamp(),
      });

      // Invoice
      batch.set(doc(db, 'invoices', invoiceId), {
        ...invoiceObj,
        createdAt: serverTimestamp(),
      });

      // Invoice lines
      for (const l of lines) {
        batch.set(doc(db, 'invoices', invoiceId, 'lines', l.id), l);
      }

      // Increment FNE sequence counter
      batch.update(doc(db, 'settings', 'main'), {
        fneNextSequence: nextSeq + 1,
        updatedAt: serverTimestamp(),
      });

      // Reservation update & room release if closing stay
      batch.update(doc(db, 'reservations', res.id), {
        status: shouldClose ? 'terminee' : res.status,
        ...(shouldClose ? { actualCheckOutTime: issuedAt } : {}),
        discountAmount: res.discountAmount + discount,
        pointsRedeemed: (res.pointsRedeemed || 0) + redeemPts,
        totalAmount: Math.max(0, res.roomAmount + res.minibarTotal - (res.discountAmount + discount)),
        paymentStatus: 'paye',
        invoiceId,
        updatedAt: serverTimestamp(),
      });

      if (shouldClose) {
        batch.update(doc(db, 'rooms', res.roomId), {
          status: 'a_nettoyer',
          currentReservationId: '',
          updatedAt: serverTimestamp(),
        });
        const taskId = safeId('task');
        batch.set(doc(db, 'staffTasks', taskId), {
          id: taskId,
          roomId: res.roomId,
          roomNumber: res.roomNumber,
          taskType: 'menage_express',
          priority: 'haute',
          status: 'a_faire',
          notes: `Départ client effectué à ${new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      // Customer loyalty update
      if (res.customerId) {
        const cust = customers.find((c) => c.id === res.customerId);
        if (cust) {
          const nextSpent = cust.totalSpentFCFA + netTTC;
          const nextPoints = Math.max(0, cust.pointsBalance - redeemPts + earnedPoints);
          batch.update(doc(db, 'customers', cust.id), {
            pointsBalance: nextPoints,
            totalSpentFCFA: nextSpent,
            visitsCount: cust.visitsCount + (shouldClose ? 1 : 0),
            tier: computeCustomerTier(nextSpent),
            lastVisitAt: issuedAt,
            updatedAt: serverTimestamp(),
          });
        }
      }

      try {
        await batch.commit();
        await writeAudit(
          'encaissement_fne',
          fneNumber,
          `Ch. ${res.roomNumber} · ${netTTC.toLocaleString('fr-FR')} FCFA (${input.method})`
        );
        if (settings.autoPushCheckOut && shouldClose) {
          await sendAppNotification({
            channel: 'push_client',
            trigger: 'check_out',
            recipientName: input.customerName || res.customerName,
            recipientPhone: input.customerPhone || res.customerPhone,
            title: `Merci pour votre visite — ${fneNumber}`,
            body: `Paiement de ${netTTC.toLocaleString('fr-FR')} FCFA confirmé. ${
              earnedPoints > 0 ? `+${earnedPoints} points fidélité crédités.` : 'Au plaisir de vous revoir.'
            }`,
          });
        }
        pushToast('Encaissement & Facture FNE émis', `Numéro ${fneNumber} enregistré avec succès.`, 'success');
        return invoiceObj;
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `invoices/${invoiceId}`);
        return null;
      }
    },
    [
      user,
      profile,
      settings,
      invoices,
      invoiceLinesById,
      payments,
      reservations,
      rooms,
      staffTasks,
      notifications,
      activeCashSession,
      customers,
      persistLocalSnapshot,
      pushToast,
      sendAppNotification,
      writeAudit,
    ]
  );

  const issueCreditNote = useCallback(
    async (original: Invoice, reason: string) => {
      const year = settings.fneSequenceYear || new Date().getFullYear();
      const nextSeq = settings.fneNextSequence || invoices.length + 1;
      const fneNumber = formatFNENumber(year, nextSeq, true);
      const id = safeId('av');
      const issuedAt = new Date().toISOString();
      const qrPayload = `FNE-AVOIR|${fneNumber}|ORIG:${original.fneNumber}|NCC:${settings.ncc}|TTC:${original.amountTTC}`;
      const creditLine: InvoiceLine = {
        id: 'line-1',
        description: sanitizeStr(`Avoir sur ${original.fneNumber} — ${reason}`, 200),
        quantity: 1,
        unitPriceHT: original.amountHT,
        taxRate: original.taxRate,
        totalHT: original.amountHT,
        totalTTC: original.amountTTC,
      };

      if (!user) {
        const creditInvoice: Invoice = {
          id,
          fneNumber,
          invoiceType: 'avoir',
          originalInvoiceId: original.id,
          customerName: original.customerName,
          ...(original.customerPhone ? { customerPhone: original.customerPhone } : {}),
          ...(original.customerNcc ? { customerNcc: original.customerNcc } : {}),
          customerType: original.customerType,
          taxRate: original.taxRate,
          amountHT: original.amountHT,
          amountTVA: original.amountTVA,
          discountAmount: 0,
          amountTTC: original.amountTTC,
          paymentMethod: original.paymentMethod || 'especes',
          certificationStatus: 'preparee_localement',
          qrPayload,
          issuedAt,
          createdBy: profile?.uid || 'pin-admin',
        };
        const nextInvoices = [creditInvoice, ...invoices];
        const nextLinesMap = { ...invoiceLinesById, [id]: [creditLine] };
        const nextSettings = { ...settings, fneNextSequence: nextSeq + 1 };
        setInvoices(nextInvoices);
        setInvoiceLinesById(nextLinesMap);
        setSettings(nextSettings);
        persistLocalSnapshot({
          invoices: nextInvoices,
          invoiceLinesById: nextLinesMap,
          settings: nextSettings,
        });
        await writeAudit('avoir_fne', fneNumber, `Sur facture ${original.fneNumber} — ${reason}`);
        pushToast('Facture d’avoir créée', `Avoir ${fneNumber} rattaché à ${original.fneNumber}.`, 'success');
        return;
      }

      const batch = writeBatch(db);
      batch.set(doc(db, 'invoices', id), {
        id,
        fneNumber,
        invoiceType: 'avoir',
        originalInvoiceId: original.id,
        customerName: original.customerName,
        ...(original.customerPhone ? { customerPhone: original.customerPhone } : {}),
        ...(original.customerNcc ? { customerNcc: original.customerNcc } : {}),
        customerType: original.customerType,
        taxRate: original.taxRate,
        amountHT: original.amountHT,
        amountTVA: original.amountTVA,
        discountAmount: 0,
        amountTTC: original.amountTTC,
        paymentMethod: original.paymentMethod || 'especes',
        certificationStatus: 'preparee_localement',
        qrPayload,
        issuedAt,
        createdBy: user.uid,
        createdAt: serverTimestamp(),
      });
      batch.set(doc(db, 'invoices', id, 'lines', 'line-1'), creditLine);
      batch.update(doc(db, 'settings', 'main'), {
        fneNextSequence: nextSeq + 1,
        updatedAt: serverTimestamp(),
      });
      try {
        await batch.commit();
        await writeAudit('avoir_fne', fneNumber, `Sur facture ${original.fneNumber} — ${reason}`);
        pushToast('Facture d’avoir créée', `Avoir ${fneNumber} rattaché à ${original.fneNumber}.`, 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `invoices/${id}`);
      }
    },
    [user, profile, settings, invoices, invoiceLinesById, persistLocalSnapshot, pushToast, writeAudit]
  );

  const markInvoiceCertified = useCallback(
    async (invoice: Invoice) => {
      if (!isAdmin) return;
      if (!user) {
        const nextInvoices = invoices.map((i) =>
          i.id === invoice.id
            ? {
                ...i,
                certificationStatus: 'certifiee_dgi' as const,
                qrPayload: `${invoice.qrPayload}|DGI_OK`,
              }
            : i
        );
        setInvoices(nextInvoices);
        persistLocalSnapshot({ invoices: nextInvoices });
        await writeAudit('validation_fne', invoice.fneNumber, 'Marquée certifiée DGI (local)');
        pushToast('Statut FNE mis à jour', `${invoice.fneNumber} marquée comme certifiée.`, 'success');
        return;
      }
      try {
        await updateDoc(doc(db, 'invoices', invoice.id), {
          certificationStatus: 'certifiee_dgi',
          qrPayload: `${invoice.qrPayload}|DGI_OK`,
        });
        await writeAudit('validation_fne', invoice.fneNumber, 'Marquée certifiée DGI');
        pushToast('Statut FNE mis à jour', `${invoice.fneNumber} marquée comme certifiée.`, 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `invoices/${invoice.id}`);
      }
    },
    [user, isAdmin, invoices, persistLocalSnapshot, pushToast, writeAudit]
  );

  const updateRoomStatus = useCallback(
    async (room: Room, status: RoomStatus, notes?: string) => {
      if (!user) {
        const next = rooms.map((r) =>
          r.id === room.id
            ? {
                ...r,
                status,
                ...(status === 'libre' ? { lastCleanedAt: new Date().toISOString() } : {}),
                ...(notes !== undefined ? { notes: sanitizeStr(notes, 500) } : {}),
              }
            : r
        );
        setRooms(next);
        persistLocalSnapshot({ rooms: next });
        pushToast(`Chambre ${room.number}`, 'Statut mis à jour.', 'gold');
        return;
      }
      try {
        await updateDoc(doc(db, 'rooms', room.id), {
          status,
          ...(status === 'libre' ? { lastCleanedAt: new Date().toISOString() } : {}),
          ...(notes !== undefined ? { notes: sanitizeStr(notes, 500) } : {}),
          updatedAt: serverTimestamp(),
        });
        pushToast(`Chambre ${room.number}`, `Statut mis à jour.`, 'gold');
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `rooms/${room.id}`);
      }
    },
    [user, rooms, persistLocalSnapshot, pushToast]
  );

  const assignRoomImage = useCallback(
    async (room: Room, imageUrl: string) => {
      setRoomGalleries((prev) => {
        const merged = mergeRoomGallery(imageUrl, prev[room.id]);
        const next = { ...prev, [room.id]: merged };
        saveRoomGalleries(next);
        return next;
      });
      if (!user) {
        const next = rooms.map((r) => (r.id === room.id ? { ...r, imageUrl } : r));
        setRooms(next);
        persistLocalSnapshot({ rooms: next });
        pushToast(`Photo principale mise à jour`, `Chambre ${room.number} illustrée.`, 'success');
        return;
      }
      try {
        await updateDoc(doc(db, 'rooms', room.id), {
          imageUrl,
          updatedAt: serverTimestamp(),
        });
        await writeAudit('photo_chambre', `Chambre ${room.number}`, 'Image principale de la suite mise à jour');
        pushToast(`Photo principale mise à jour`, `Chambre ${room.number} illustrée.`, 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `rooms/${room.id}`);
      }
    },
    [user, rooms, persistLocalSnapshot, writeAudit, pushToast]
  );

  const addImageToRoomGallery = useCallback(
    async (room: Room, imageUrl: string) => {
      let added = false;
      setRoomGalleries((prev) => {
        const current = mergeRoomGallery(room.imageUrl, prev[room.id]);
        if (current.includes(imageUrl)) return prev;
        added = true;
        const next = { ...prev, [room.id]: [...current, imageUrl] };
        saveRoomGalleries(next);
        return next;
      });
      if (!room.imageUrl) {
        await assignRoomImage(room, imageUrl);
        return;
      }
      pushToast(
        added ? 'Ajoutée au carrousel' : 'Déjà dans le carrousel',
        `Chambre ${room.number}`,
        added ? 'success' : 'gold'
      );
    },
    [assignRoomImage, pushToast]
  );

  const removeImageFromRoomGallery = useCallback(
    async (room: Room, imageUrl: string) => {
      const current = mergeRoomGallery(room.imageUrl, roomGalleries[room.id]);
      const remaining = current.filter((u) => u !== imageUrl);
      setRoomGalleries((prev) => {
        const next = { ...prev, [room.id]: remaining };
        saveRoomGalleries(next);
        return next;
      });
      if (room.imageUrl === imageUrl) {
        const fallback = remaining[0] || '';
        if (!user) {
          const nextRooms = rooms.map((r) => (r.id === room.id ? { ...r, imageUrl: fallback } : r));
          setRooms(nextRooms);
          persistLocalSnapshot({ rooms: nextRooms });
        } else {
          try {
            await updateDoc(doc(db, 'rooms', room.id), {
              imageUrl: fallback,
              updatedAt: serverTimestamp(),
            });
          } catch (err) {
            handleFirestoreError(err, OperationType.UPDATE, `rooms/${room.id}`);
          }
        }
      }
      pushToast('Photo retirée du carrousel', `Chambre ${room.number}`, 'warning');
    },
    [user, rooms, roomGalleries, persistLocalSnapshot, pushToast]
  );

  const setPrimaryRoomImage = useCallback(
    async (room: Room, imageUrl: string) => {
      await assignRoomImage(room, imageUrl);
    },
    [assignRoomImage]
  );

  const saveRoom = useCallback(
    async (roomData: Omit<Room, 'updatedAt'>) => {
      if (!user) {
        const exists = rooms.some((r) => r.id === roomData.id);
        const next = exists
          ? rooms.map((r) => (r.id === roomData.id ? { ...r, ...roomData } : r))
          : [...rooms, { ...roomData }];
        setRooms(next);
        persistLocalSnapshot({ rooms: next });
        pushToast('Chambre enregistrée', `La chambre ${roomData.number} est sauvegardée.`, 'success');
        return;
      }
      try {
        await setDoc(doc(db, 'rooms', roomData.id), {
          ...roomData,
          updatedAt: serverTimestamp(),
        });
        await writeAudit('enregistrement_chambre', `Chambre ${roomData.number}`, roomData.category);
        pushToast('Chambre enregistrée', `La chambre ${roomData.number} est sauvegardée.`, 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `rooms/${roomData.id}`);
      }
    },
    [user, rooms, persistLocalSnapshot, pushToast, writeAudit]
  );

  const deleteRoom = useCallback(
    async (roomId: string) => {
      setRoomGalleries((prev) => {
        if (!prev[roomId]) return prev;
        const next = { ...prev };
        delete next[roomId];
        saveRoomGalleries(next);
        return next;
      });
      if (!user) {
        const next = rooms.filter((r) => r.id !== roomId);
        setRooms(next);
        persistLocalSnapshot({ rooms: next });
        pushToast('Chambre supprimée', undefined, 'warning');
        return;
      }
      try {
        await deleteDoc(doc(db, 'rooms', roomId));
        pushToast('Chambre supprimée', undefined, 'warning');
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `rooms/${roomId}`);
      }
    },
    [user, rooms, persistLocalSnapshot, pushToast]
  );

  const openCashSession = useCallback(
    async (openingFloat: number, notes?: string) => {
      const id = safeId('cs');
      const openedAt = new Date().toISOString();
      const actorUid = user?.uid || profile?.uid || 'pin-admin';
      const actorName = sanitizeStr(profile?.displayName || user?.email || 'Caissier', 120);
      if (!user) {
        const nextSession: CashSession = {
          id,
          openedBy: actorUid,
          openedByName: actorName,
          openedAt,
          openingFloat: Math.max(0, Math.round(openingFloat)),
          status: 'ouverte',
          ...(notes ? { notes: sanitizeStr(notes, 400) } : {}),
        };
        const next = [nextSession, ...cashSessions];
        setCashSessions(next);
        persistLocalSnapshot({ cashSessions: next });
        pushToast('Session de caisse ouverte', `Fond de caisse : ${openingFloat.toLocaleString('fr-FR')} FCFA.`, 'success');
        return;
      }
      try {
        await setDoc(doc(db, 'cashSessions', id), {
          id,
          openedBy: actorUid,
          openedByName: actorName,
          openedAt,
          openingFloat: Math.max(0, Math.round(openingFloat)),
          status: 'ouverte',
          ...(notes ? { notes: sanitizeStr(notes, 400) } : {}),
          updatedAt: serverTimestamp(),
        });
        pushToast('Session de caisse ouverte', `Fond de caisse : ${openingFloat.toLocaleString('fr-FR')} FCFA.`, 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `cashSessions/${id}`);
      }
    },
    [user, profile, cashSessions, persistLocalSnapshot, pushToast]
  );

  const closeCashSession = useCallback(
    async (session: CashSession, countedCash: number, notes?: string) => {
      const sessionPayments = payments.filter((p) => p.sessionId === session.id);
      const cashTotal = sessionPayments
        .filter((p) => p.method === 'especes')
        .reduce((acc, p) => acc + p.amount, 0);
      const mobileTotal = sessionPayments
        .filter((p) => p.method !== 'especes')
        .reduce((acc, p) => acc + p.amount, 0);
      const closedAt = new Date().toISOString();
      if (!user) {
        const next = cashSessions.map((s) =>
          s.id === session.id
            ? {
                ...s,
                closedAt,
                expectedCash: session.openingFloat + cashTotal,
                countedCash: Math.max(0, Math.round(countedCash)),
                mobileMoneyTotal: mobileTotal,
                status: 'cloturee' as const,
                ...(notes ? { notes: sanitizeStr(notes, 400) } : {}),
              }
            : s
        );
        setCashSessions(next);
        persistLocalSnapshot({ cashSessions: next });
        await writeAudit('cloture_caisse', session.id, `Compté : ${countedCash} FCFA`);
        pushToast('Caisse clôturée', 'Le récapitulatif de fin de service est enregistré localement.', 'success');
        return;
      }
      try {
        await updateDoc(doc(db, 'cashSessions', session.id), {
          closedAt,
          expectedCash: session.openingFloat + cashTotal,
          countedCash: Math.max(0, Math.round(countedCash)),
          mobileMoneyTotal: mobileTotal,
          status: 'cloturee',
          ...(notes ? { notes: sanitizeStr(notes, 400) } : {}),
          updatedAt: serverTimestamp(),
        });
        await writeAudit('cloture_caisse', session.id, `Compté : ${countedCash} FCFA`);
        pushToast('Caisse clôturée', 'Le récapitulatif de fin de service est enregistré.', 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `cashSessions/${session.id}`);
      }
    },
    [user, cashSessions, payments, persistLocalSnapshot, pushToast, writeAudit]
  );

  const saveCustomer = useCallback(
    async (customer: Omit<Customer, 'updatedAt'>) => {
      const normalized: Customer = {
        ...customer,
        tier: computeCustomerTier(customer.totalSpentFCFA),
      };
      if (!user) {
        const exists = customers.some((c) => c.id === customer.id);
        const next = exists
          ? customers.map((c) => (c.id === customer.id ? normalized : c))
          : [normalized, ...customers];
        setCustomers(next);
        persistLocalSnapshot({ customers: next });
        pushToast('Client enregistré', customer.fullName, 'success');
        return;
      }
      try {
        await setDoc(doc(db, 'customers', customer.id), {
          ...normalized,
          updatedAt: serverTimestamp(),
        });
        pushToast('Client enregistré', customer.fullName, 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `customers/${customer.id}`);
      }
    },
    [user, customers, persistLocalSnapshot, pushToast]
  );

  const transferOrMoveStock = useCallback(
    async (params: {
      item: StockItem;
      type: StockMovement['type'];
      quantity: number;
      toWarehouseId?: string;
      reason?: string;
    }) => {
      if (params.quantity <= 0) return;
      const qty = Math.round(params.quantity);
      const movId = safeId('mov');
      let nextQty = params.item.quantity;

      if (!user) {
        let nextStockItems = [...stockItems];
        if (params.type === 'entree') {
          nextQty = params.item.quantity + qty;
          nextStockItems = nextStockItems.map((s) => (s.id === params.item.id ? { ...s, quantity: nextQty } : s));
        } else if (params.type === 'sortie' || params.type === 'vente_minibar') {
          if (params.item.quantity < qty) {
            pushToast('Stock insuffisant', `Disponible : ${params.item.quantity} ${params.item.unit}.`, 'error');
            return;
          }
          nextQty = params.item.quantity - qty;
          nextStockItems = nextStockItems.map((s) => (s.id === params.item.id ? { ...s, quantity: nextQty } : s));
        } else if (params.type === 'transfert' && params.toWarehouseId) {
          if (params.item.quantity < qty) {
            pushToast('Stock insuffisant pour transfert', `Disponible : ${params.item.quantity}.`, 'error');
            return;
          }
          nextQty = params.item.quantity - qty;
          nextStockItems = nextStockItems.map((s) => (s.id === params.item.id ? { ...s, quantity: nextQty } : s));
          const existingTarget = stockItems.find(
            (i) => i.sku === params.item.sku && i.warehouseId === params.toWarehouseId
          );
          if (existingTarget) {
            nextStockItems = nextStockItems.map((s) =>
              s.id === existingTarget.id ? { ...s, quantity: s.quantity + qty } : s
            );
          } else {
            nextStockItems.push({
              ...params.item,
              id: safeId('stk'),
              warehouseId: params.toWarehouseId,
              quantity: qty,
            });
          }
        }
        const movObj: StockMovement = {
          id: movId,
          itemId: params.item.id,
          itemName: params.item.name,
          type: params.type,
          fromWarehouseId: params.item.warehouseId,
          ...(params.toWarehouseId ? { toWarehouseId: params.toWarehouseId } : {}),
          quantity: qty,
          ...(params.reason ? { reason: sanitizeStr(params.reason, 240) } : {}),
          createdBy: profile?.uid || 'pin-admin',
        };
        const nextMovements = [movObj, ...stockMovements];
        setStockItems(nextStockItems);
        setStockMovements(nextMovements);
        persistLocalSnapshot({ stockItems: nextStockItems, stockMovements: nextMovements });
        pushToast('Mouvement de stock enregistré', `${qty} ${params.item.unit} — ${params.item.name}.`, 'success');
        return;
      }

      const batch = writeBatch(db);
      if (params.type === 'entree') {
        nextQty = params.item.quantity + qty;
        batch.update(doc(db, 'stockItems', params.item.id), {
          quantity: nextQty,
          updatedAt: serverTimestamp(),
        });
      } else if (params.type === 'sortie' || params.type === 'vente_minibar') {
        if (params.item.quantity < qty) {
          pushToast('Stock insuffisant', `Disponible : ${params.item.quantity} ${params.item.unit}.`, 'error');
          return;
        }
        nextQty = params.item.quantity - qty;
        batch.update(doc(db, 'stockItems', params.item.id), {
          quantity: nextQty,
          updatedAt: serverTimestamp(),
        });
      } else if (params.type === 'transfert' && params.toWarehouseId) {
        if (params.item.quantity < qty) {
          pushToast('Stock insuffisant pour transfert', `Disponible : ${params.item.quantity}.`, 'error');
          return;
        }
        nextQty = params.item.quantity - qty;
        batch.update(doc(db, 'stockItems', params.item.id), {
          quantity: nextQty,
          updatedAt: serverTimestamp(),
        });
        const existingTarget = stockItems.find(
          (i) => i.sku === params.item.sku && i.warehouseId === params.toWarehouseId
        );
        if (existingTarget) {
          batch.update(doc(db, 'stockItems', existingTarget.id), {
            quantity: existingTarget.quantity + qty,
            updatedAt: serverTimestamp(),
          });
        } else {
          const targetId = safeId('stk');
          batch.set(doc(db, 'stockItems', targetId), {
            ...params.item,
            id: targetId,
            warehouseId: params.toWarehouseId,
            quantity: qty,
            updatedAt: serverTimestamp(),
          });
        }
      }

      batch.set(doc(db, 'stockMovements', movId), {
        id: movId,
        itemId: params.item.id,
        itemName: params.item.name,
        type: params.type,
        fromWarehouseId: params.item.warehouseId,
        ...(params.toWarehouseId ? { toWarehouseId: params.toWarehouseId } : {}),
        quantity: qty,
        ...(params.reason ? { reason: sanitizeStr(params.reason, 240) } : {}),
        createdBy: user.uid,
        createdAt: serverTimestamp(),
      });

      try {
        await batch.commit();
        pushToast('Mouvement de stock enregistré', `${qty} ${params.item.unit} — ${params.item.name}.`, 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `stockMovements/${movId}`);
      }
    },
    [user, profile, stockItems, stockMovements, persistLocalSnapshot, pushToast]
  );

  const saveStockItem = useCallback(
    async (item: Omit<StockItem, 'updatedAt'>) => {
      if (!user) {
        const exists = stockItems.some((s) => s.id === item.id);
        const next = exists
          ? stockItems.map((s) => (s.id === item.id ? { ...item } : s))
          : [...stockItems, { ...item }];
        setStockItems(next);
        persistLocalSnapshot({ stockItems: next });
        pushToast('Article enregistré', item.name, 'success');
        return;
      }
      try {
        await setDoc(doc(db, 'stockItems', item.id), {
          ...item,
          updatedAt: serverTimestamp(),
        });
        pushToast('Article enregistré', item.name, 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `stockItems/${item.id}`);
      }
    },
    [user, stockItems, persistLocalSnapshot, pushToast]
  );

  const saveWarehouse = useCallback(
    async (wh: Omit<Warehouse, 'updatedAt'>) => {
      if (!user) {
        const exists = warehouses.some((w) => w.id === wh.id);
        const next = exists
          ? warehouses.map((w) => (w.id === wh.id ? { ...wh } : w))
          : [...warehouses, { ...wh }];
        setWarehouses(next);
        persistLocalSnapshot({ warehouses: next });
        pushToast('Entrepôt enregistré', wh.name, 'success');
        return;
      }
      try {
        await setDoc(doc(db, 'warehouses', wh.id), {
          ...wh,
          updatedAt: serverTimestamp(),
        });
        pushToast('Entrepôt enregistré', wh.name, 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `warehouses/${wh.id}`);
      }
    },
    [user, warehouses, persistLocalSnapshot, pushToast]
  );

  const createStaffTask = useCallback(
    async (params: {
      roomId: string;
      roomNumber: string;
      taskType: StaffTaskType;
      priority: TaskPriority;
      assignedToName?: string;
      notes?: string;
    }) => {
      const id = safeId('task');
      if (!user) {
        const nextTask: StaffTask = {
          id,
          roomId: params.roomId,
          roomNumber: params.roomNumber,
          taskType: params.taskType,
          priority: params.priority,
          status: 'a_faire',
          ...(params.assignedToName ? { assignedToName: sanitizeStr(params.assignedToName, 120) } : {}),
          ...(params.notes ? { notes: sanitizeStr(params.notes, 400) } : {}),
        };
        const next = [nextTask, ...staffTasks];
        setStaffTasks(next);
        persistLocalSnapshot({ staffTasks: next });
        pushToast('Tâche créée', `Chambre ${params.roomNumber}`, 'success');
        return;
      }
      try {
        await setDoc(doc(db, 'staffTasks', id), {
          id,
          roomId: params.roomId,
          roomNumber: params.roomNumber,
          taskType: params.taskType,
          priority: params.priority,
          status: 'a_faire',
          ...(params.assignedToName ? { assignedToName: sanitizeStr(params.assignedToName, 120) } : {}),
          ...(params.notes ? { notes: sanitizeStr(params.notes, 400) } : {}),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        pushToast('Tâche créée', `Chambre ${params.roomNumber}`, 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `staffTasks/${id}`);
      }
    },
    [user, staffTasks, persistLocalSnapshot, pushToast]
  );

  const updateStaffTaskStatus = useCallback(
    async (task: StaffTask, status: TaskStatus) => {
      if (!user) {
        const nextTasks = staffTasks.map((t) => (t.id === task.id ? { ...t, status } : t));
        let nextRooms = rooms;
        if (status === 'en_cours' && (task.taskType === 'menage_express' || task.taskType === 'remise_etat')) {
          nextRooms = rooms.map((r) => (r.id === task.roomId ? { ...r, status: 'en_nettoyage' as RoomStatus } : r));
        } else if (status === 'terminee' && (task.taskType === 'menage_express' || task.taskType === 'remise_etat')) {
          nextRooms = rooms.map((r) =>
            r.id === task.roomId
              ? { ...r, status: 'libre' as RoomStatus, lastCleanedAt: new Date().toISOString() }
              : r
          );
        }
        setStaffTasks(nextTasks);
        setRooms(nextRooms);
        persistLocalSnapshot({ staffTasks: nextTasks, rooms: nextRooms });
        pushToast(
          status === 'terminee' ? 'Tâche terminée' : 'Tâche en cours',
          `Chambre ${task.roomNumber}${status === 'terminee' ? ' remise disponible' : ''}.`,
          'success'
        );
        return;
      }
      const batch = writeBatch(db);
      batch.update(doc(db, 'staffTasks', task.id), {
        status,
        updatedAt: serverTimestamp(),
      });
      if (status === 'en_cours' && (task.taskType === 'menage_express' || task.taskType === 'remise_etat')) {
        batch.update(doc(db, 'rooms', task.roomId), {
          status: 'en_nettoyage',
          updatedAt: serverTimestamp(),
        });
      } else if (status === 'terminee' && (task.taskType === 'menage_express' || task.taskType === 'remise_etat')) {
        batch.update(doc(db, 'rooms', task.roomId), {
          status: 'libre',
          lastCleanedAt: new Date().toISOString(),
          updatedAt: serverTimestamp(),
        });
      }
      try {
        await batch.commit();
        pushToast(
          status === 'terminee' ? 'Tâche terminée' : 'Tâche en cours',
          `Chambre ${task.roomNumber}${status === 'terminee' ? ' remise disponible' : ''}.`,
          'success'
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `staffTasks/${task.id}`);
      }
    },
    [user, staffTasks, rooms, persistLocalSnapshot, pushToast]
  );

  const markNotificationRead = useCallback(async (notif: AppNotification) => {
    if (!user) {
      const next = notifications.map((n) => (n.id === notif.id ? { ...n, status: 'lue' as const } : n));
      setNotifications(next);
      persistLocalSnapshot({ notifications: next });
      return;
    }
    try {
      await updateDoc(doc(db, 'notifications', notif.id), { status: 'lue' });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `notifications/${notif.id}`);
    }
  }, [user, notifications, persistLocalSnapshot]);

  const updateSettings = useCallback(
    async (next: Partial<EstablishmentSettings>) => {
      const merged: EstablishmentSettings = {
        ...settings,
        ...next,
      };
      if (!user) {
        setSettings(merged);
        persistLocalSnapshot({ settings: merged });
        pushToast('Paramètres enregistrés', 'Configuration locale mise à jour.', 'success');
        return;
      }
      try {
        await setDoc(doc(db, 'settings', 'main'), {
          ...merged,
          updatedAt: serverTimestamp(),
        });
        await writeAudit('mise_a_jour_parametres', 'Paramètres fiscaux & établissement');
        pushToast('Paramètres enregistrés', 'Configuration fiscale et métier mise à jour.', 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, 'settings/main');
      }
    },
    [user, settings, persistLocalSnapshot, pushToast, writeAudit]
  );

  const updateUserRole = useCallback(
    async (target: UserProfile, role: UserRole, active: boolean) => {
      if (!user) {
        const next = usersList.map((u) => (u.uid === target.uid ? { ...u, role, active } : u));
        setUsersList(next);
        persistLocalSnapshot({ usersList: next });
        await writeAudit('modification_role', target.displayName, `${role} (${active ? 'actif' : 'suspendu'})`);
        pushToast('Profil mis à jour', `${target.displayName} — ${role}.`, 'success');
        return;
      }
      try {
        await updateDoc(doc(db, 'users', target.uid), {
          role,
          active,
          updatedAt: serverTimestamp(),
        });
        await writeAudit('modification_role', target.displayName, `${role} (${active ? 'actif' : 'suspendu'})`);
        pushToast('Profil mis à jour', `${target.displayName} — ${role}.`, 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${target.uid}`);
      }
    },
    [user, usersList, persistLocalSnapshot, pushToast, writeAudit]
  );

  const value: AppContextValue = {
    authReady,
    user,
    profile,
    isAdmin,
    isManager,
    isAuthenticated,
    isPinSession,
    pinRole,
    isLocked,
    pinLockEnabled,
    unlockWithPin,
    lockApp,
    updatePinCode,
    updateRolePin,
    togglePinLockEnabled,
    signIn,
    logout,
    authError,
    customImages,
    roomGalleries,
    uploadCustomImages,
    deleteCustomImage,
    resolveImageUrl,
    assignRoomImage,
    getRoomGallery,
    addImageToRoomGallery,
    removeImageFromRoomGallery,
    setPrimaryRoomImage,
    isOnline,
    hasPendingWrites,
    dataFromCache,
    lastSyncedAt,
    route,
    setRoute,
    quickReserveOpen,
    setQuickReserveOpen,
    preselectedRoomId,
    setPreselectedRoomId,
    loadingData,
    rooms,
    reservations,
    payments,
    cashSessions,
    activeCashSession,
    invoices,
    invoiceLinesById,
    customers,
    warehouses,
    stockItems,
    stockMovements,
    staffTasks,
    notifications,
    usersList,
    auditLogs,
    settings,
    nowMs,
    toasts,
    pushToast,
    dismissToast,
    pushPermission,
    requestPushPermission,
    initializeDemoData,
    createReservationOrCheckIn,
    extendReservation,
    addMinibarToReservation,
    activateReservedStay,
    cancelReservation,
    recordPaymentAndInvoice,
    issueCreditNote,
    markInvoiceCertified,
    updateRoomStatus,
    saveRoom,
    deleteRoom,
    openCashSession,
    closeCashSession,
    saveCustomer,
    transferOrMoveStock,
    saveStockItem,
    saveWarehouse,
    createStaffTask,
    updateStaffTaskStatus,
    sendAppNotification,
    markNotificationRead,
    updateSettings,
    updateUserRole,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
