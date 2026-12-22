import { signInWithPopup, signOut, User } from 'firebase/auth';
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
  where,
  writeBatch,
} from 'firebase/firestore';
import { CustomGalleryImage } from './customGallery';
import { OperationType, auth, db, googleProvider, handleFirestoreError } from './firebase';
import { BRAND_IMAGES } from './seedData';
import {
  ActiveStay,
  CashShift,
  ClientProfile,
  DEFAULT_POOL_SPACE_SETTINGS,
  ExpenseItem,
  PoolSpaceSettings,
  SimpleReservation,
  SimpleRoom,
  SimpleSettings,
  SimpleState,
  StaffMember,
  StayHistoryItem,
  StockProduct,
  formatConsumptionsSummary,
} from './simpleStore';

const MAX_SYNC_ITEMS = 250;
const MAX_GALLERY_DATA_URL_LEN = 240000;

export type SyncCollectionName =
  | 'rooms'
  | 'stays'
  | 'reservations'
  | 'history'
  | 'expenses'
  | 'shifts'
  | 'clients'
  | 'staff'
  | 'products'
  | 'auditLog';

const CORE_SUBCOLLECTIONS: SyncCollectionName[] = [
  'rooms',
  'stays',
  'reservations',
  'history',
  'expenses',
  'shifts',
  'clients',
];

export type HotelMemberRole = 'pending' | 'reception' | 'gerant';

export interface HotelMember {
  uid: string;
  hotelId: string;
  email: string;
  displayName: string;
  role: HotelMemberRole;
  requestedAt?: string;
  updatedAt?: string;
}

export interface SyncDiffCache {
  hotelId: string;
  workspaceJson: string | null;
  publicHotelJson: string | null;
  publicRooms: Map<string, string>;
  collections: Record<SyncCollectionName, Map<string, string>>;
}

export function createSyncDiffCache(hotelId: string): SyncDiffCache {
  return {
    hotelId,
    workspaceJson: null,
    publicHotelJson: null,
    publicRooms: new Map(),
    collections: {
      rooms: new Map(),
      stays: new Map(),
      reservations: new Map(),
      history: new Map(),
      expenses: new Map(),
      shifts: new Map(),
      clients: new Map(),
      staff: new Map(),
      products: new Map(),
      auditLog: new Map(),
    },
  };
}

function sanitizeId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
}

function sanitizePublicImageUrl(url?: string): string {
  if (!url || typeof url !== 'string') return BRAND_IMAGES.chambreAmbre;
  if (
    url.startsWith('http://') ||
    url.startsWith('https://') ||
    url.startsWith('custom-img:')
  ) {
    return url.slice(0, 400);
  }
  return BRAND_IMAGES.chambreAmbre;
}

function cleanDeep<T>(value: T): T {
  if (value === null || typeof value !== 'object') {
    return value;
  }
  if (Array.isArray(value)) {
    return value
      .filter((v) => v !== undefined)
      .map((v) => cleanDeep(v)) as unknown as T;
  }
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (v !== undefined) {
      out[k] = cleanDeep(v);
    }
  }
  return out as T;
}

function cleanMap<T extends Record<string, unknown>>(obj: T): Record<string, unknown> {
  return cleanDeep(obj) as Record<string, unknown>;
}

function stableJson(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((v) => stableJson(v)).join(',')}]`;
  }
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => a.localeCompare(b));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableJson(v)}`).join(',')}}`;
}

function normalizePoolSpace(raw: unknown): PoolSpaceSettings {
  const src = (raw && typeof raw === 'object' ? raw : {}) as Partial<PoolSpaceSettings>;
  const clamp = (v: unknown, fallback: number) => {
    const n = Number(v);
    if (!Number.isFinite(n) || n < 0) return fallback;
    return Math.min(100_000_000, Math.round(n));
  };
  return {
    poolPerPerson: clamp(src.poolPerPerson, DEFAULT_POOL_SPACE_SETTINGS.poolPerPerson),
    spaceEntryPerPerson: clamp(
      src.spaceEntryPerPerson,
      DEFAULT_POOL_SPACE_SETTINGS.spaceEntryPerPerson
    ),
    weddingPrice: clamp(src.weddingPrice, DEFAULT_POOL_SPACE_SETTINGS.weddingPrice),
    birthdayPrice: clamp(src.birthdayPrice, DEFAULT_POOL_SPACE_SETTINGS.birthdayPrice),
    otherEventPrice: clamp(src.otherEventPrice, DEFAULT_POOL_SPACE_SETTINGS.otherEventPrice),
  };
}

function extractWorkspaceFields(settings: SimpleSettings) {
  return {
    hotelName: (settings.hotelName || 'HOTEL ESCAL').slice(0, 80),
    hotelPhone: (settings.hotelPhone || '').slice(0, 32),
    hotelAddress: (settings.hotelAddress || '').slice(0, 140),
    wifiName: (settings.wifiName || '').slice(0, 60),
    wifiPassword: (settings.wifiPassword || '').slice(0, 60),
    receiptFooterNote: (settings.receiptFooterNote || '').slice(0, 300),
    nextReceiptSeq: Math.max(1, Math.floor(settings.nextReceiptSeq || 1)),
    defaultPaymentMethod: settings.defaultPaymentMethod || 'Espèces',
    autoOpenReceiptOnQuickStart: Boolean(settings.autoOpenReceiptOnQuickStart),
    wakeLockEnabled: Boolean(settings.wakeLockEnabled),
    poolSpace: normalizePoolSpace(settings.poolSpace),
  };
}

function extractPublicHotelFields(hotelId: string, settings: SimpleSettings) {
  return {
    hotelId,
    hotelName: (settings.hotelName || 'HOTEL ESCAL').slice(0, 80),
    hotelPhone: (settings.hotelPhone || '').slice(0, 32),
    hotelAddress: (settings.hotelAddress || '').slice(0, 140),
  };
}

function extractPublicRoomFields(hotelId: string, r: SimpleRoom) {
  return {
    id: sanitizeId(r.id),
    hotelId,
    number: (r.number || '1').slice(0, 16),
    name: (r.name || 'Chambre').slice(0, 120),
    category: ['Standard', 'Supérieure', 'Exécutive', 'Suite'].includes(r.category)
      ? r.category
      : 'Standard',
    imageUrl: sanitizePublicImageUrl(r.imageUrl),
    rate1h: Math.max(0, Number(r.rate1h) || 0),
    rate2h: Math.max(0, Number(r.rate2h) || 0),
    rate3h: Math.max(0, Number(r.rate3h) || 0),
    rate6h: Math.max(0, Number(r.rate6h) || 0),
    rateNight: Math.max(0, Number(r.rateNight) || 0),
    status: ['libre', 'occupee', 'a_nettoyer', 'maintenance'].includes(r.status)
      ? r.status
      : 'libre',
  };
}

export interface DomainBinding {
  domainKey: string;
  hostname: string;
  hotelId: string;
  hotelName?: string;
}

/**
 * Single global Firestore binding key shared across EVERY environment
 * (phone, computer, Vercel `hotelsk-topaz.vercel.app`, AI Studio dev & shared).
 * This guarantees all devices open the exact same live workspace.
 */
export const GLOBAL_WORKSPACE_KEY = 'primary';

export function getCurrentDomainHostname(): string {
  if (typeof window === 'undefined') return '';
  return (window.location.hostname || '').trim().toLowerCase().replace(/^www\./, '');
}

export function getLegacyDomainKey(): string {
  if (typeof window === 'undefined') return 'domain-default';
  const raw = (getCurrentDomainHostname() || 'localhost').replace(/^www\./, '');
  const normalized = raw
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 100);
  return `domain-${normalized || 'default'}`;
}

export function getCurrentDomainKey(): string {
  if (typeof window === 'undefined') return GLOBAL_WORKSPACE_KEY;
  const envOverride = (import.meta as { env?: Record<string, string | undefined> }).env
    ?.VITE_HOTEL_DOMAIN_KEY;
  if (envOverride && envOverride.trim()) {
    return sanitizeId(envOverride.trim()) || GLOBAL_WORKSPACE_KEY;
  }
  return GLOBAL_WORKSPACE_KEY;
}

export function buildDomainUrl(): string {
  if (typeof window === 'undefined') return '';
  return `${window.location.origin}/`;
}

export function buildHotelShareUrl(hotelId: string): string {
  if (typeof window === 'undefined') return '';
  return `${window.location.origin}/?h=${encodeURIComponent(hotelId)}`;
}

/**
 * Real-time subscription to the single global workspace binding (`domains/primary`).
 * If `domains/primary` does not yet exist on the server, performs a one-time check
 * for a legacy per-domain doc (`domain-<hostname>`) so prior bindings carry over.
 */
export function subscribeDomainBinding(
  domainKey: string,
  onUpdate: (binding: DomainBinding | null, meta: SnapshotMeta) => void,
  onError?: (error: unknown) => void
): () => void {
  const safeKey = sanitizeId(domainKey);
  if (!safeKey) {
    onUpdate(null, { fromCache: false, hasPendingWrites: false });
    return () => {};
  }
  let cancelled = false;
  let legacyChecked = false;
  return onSnapshot(
    doc(db, 'domains', safeKey),
    { includeMetadataChanges: true },
    (snap) => {
      if (cancelled) return;
      const meta: SnapshotMeta = {
        fromCache: snap.metadata.fromCache,
        hasPendingWrites: snap.metadata.hasPendingWrites,
      };
      if (snap.exists()) {
        const d = snap.data();
        const hotelId = sanitizeId(String(d.hotelId || ''));
        if (hotelId) {
          onUpdate(
            {
              domainKey: String(d.domainKey || safeKey),
              hostname: String(d.hostname || getCurrentDomainHostname() || safeKey),
              hotelId,
              ...(d.hotelName ? { hotelName: String(d.hotelName) } : {}),
            },
            meta
          );
          return;
        }
      }
      if (!meta.fromCache && safeKey === GLOBAL_WORKSPACE_KEY && !legacyChecked) {
        legacyChecked = true;
        const legacyKey = sanitizeId(getLegacyDomainKey());
        if (legacyKey && legacyKey !== safeKey) {
          getDoc(doc(db, 'domains', legacyKey))
            .then((legacySnap) => {
              if (cancelled) return;
              if (legacySnap.exists()) {
                const d = legacySnap.data();
                const hotelId = sanitizeId(String(d.hotelId || ''));
                if (hotelId) {
                  onUpdate(
                    {
                      domainKey: String(d.domainKey || legacyKey),
                      hostname: String(d.hostname || getCurrentDomainHostname() || legacyKey),
                      hotelId,
                      ...(d.hotelName ? { hotelName: String(d.hotelName) } : {}),
                    },
                    { fromCache: false, hasPendingWrites: false }
                  );
                  return;
                }
              }
              onUpdate(null, meta);
            })
            .catch(() => {
              if (!cancelled) onUpdate(null, meta);
            });
          return;
        }
      }
      onUpdate(null, meta);
    },
    (error) => {
      if (!cancelled) onError?.(error);
    }
  );
}

/** Binds the current domain to the given hotel workspace (admin only per firestore.rules). */
export async function bindDomainToHotel(params: {
  domainKey: string;
  hostname: string;
  hotelId: string;
  hotelName?: string;
}): Promise<void> {
  const safeKey = sanitizeId(params.domainKey);
  const safeHotelId = sanitizeId(params.hotelId);
  const safeHost = (params.hostname || 'localhost').trim().toLowerCase().slice(0, 180);
  if (!safeKey || !safeHotelId || !safeHost) return;
  const path = `domains/${safeKey}`;
  try {
    await setDoc(doc(db, 'domains', safeKey), {
      domainKey: safeKey,
      hostname: safeHost,
      hotelId: safeHotelId,
      ...(params.hotelName ? { hotelName: params.hotelName.slice(0, 80) } : {}),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function signInHotelCloud(): Promise<User> {
  const cred = await signInWithPopup(auth, googleProvider);
  return cred.user;
}

export async function signOutHotelCloud(): Promise<void> {
  await signOut(auth);
}

/** Publishes non-PII hotel info & rooms catalog so any client phone can browse live rates. */
export async function publishPublicCatalog(
  ownerUid: string,
  settings: SimpleSettings,
  rooms: SimpleRoom[],
  cache?: SyncDiffCache
): Promise<void> {
  const safeOwnerUid = sanitizeId(ownerUid);
  const publicHotelPath = `publicHotels/${safeOwnerUid}`;
  try {
    const hotelData = extractPublicHotelFields(safeOwnerUid, settings);
    const hotelJson = stableJson(hotelData);
    if (!cache || cache.publicHotelJson !== hotelJson) {
      await setDoc(doc(db, 'publicHotels', safeOwnerUid), {
        ...hotelData,
        updatedAt: serverTimestamp(),
      });
      if (cache) cache.publicHotelJson = hotelJson;
    }

    const keepIds = new Set<string>();
    const ops: Array<
      | { type: 'set'; id: string; json: string; data: ReturnType<typeof extractPublicRoomFields> }
      | { type: 'delete'; id: string }
    > = [];

    for (const r of rooms) {
      const safeRoomId = sanitizeId(r.id);
      if (!safeRoomId) continue;
      keepIds.add(safeRoomId);
      const data = extractPublicRoomFields(safeOwnerUid, r);
      const json = stableJson(data);
      if (!cache || cache.publicRooms.get(safeRoomId) !== json) {
        ops.push({ type: 'set', id: safeRoomId, json, data });
      }
    }

    if (cache) {
      for (const existingId of cache.publicRooms.keys()) {
        if (!keepIds.has(existingId)) {
          ops.push({ type: 'delete', id: existingId });
        }
      }
    } else {
      const existingRoomsSnap = await getDocs(
        query(
          collection(db, 'publicHotels', safeOwnerUid, 'rooms'),
          where('hotelId', '==', safeOwnerUid),
          limit(100)
        )
      );
      for (const d of existingRoomsSnap.docs) {
        if (!keepIds.has(d.id)) {
          ops.push({ type: 'delete', id: d.id });
        }
      }
    }

    if (ops.length === 0) return;

    for (let i = 0; i < ops.length; i += 400) {
      const chunk = ops.slice(i, i + 400);
      const batch = writeBatch(db);
      for (const op of chunk) {
        const ref = doc(db, 'publicHotels', safeOwnerUid, 'rooms', op.id);
        if (op.type === 'set') {
          batch.set(ref, { ...op.data, updatedAt: serverTimestamp() });
        } else {
          batch.delete(ref);
        }
      }
      await batch.commit();
    }

    if (cache) {
      for (const op of ops) {
        if (op.type === 'set') cache.publicRooms.set(op.id, op.json);
        else cache.publicRooms.delete(op.id);
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, publicHotelPath);
  }
}

async function syncSubcollectionDiff<T extends { id: string }>(
  ownerUid: string,
  subName: SyncCollectionName,
  items: T[],
  cache?: SyncDiffCache,
  allowDeletes = true
): Promise<number> {
  const safeOwnerUid = sanitizeId(ownerUid);
  const path = `hotels/${safeOwnerUid}/${subName}`;
  const trimmed = items.slice(0, MAX_SYNC_ITEMS);
  const knownMap = cache?.collections[subName];

  const ops: Array<
    | { type: 'set'; id: string; json: string; payload: Record<string, unknown> }
    | { type: 'delete'; id: string }
  > = [];
  const keepIds = new Set<string>();

  for (const item of trimmed) {
    const safeItemId = sanitizeId(item.id);
    if (!safeItemId) continue;
    keepIds.add(safeItemId);
    const safePayload = cleanMap(item as unknown as Record<string, unknown>);
    const json = stableJson(safePayload);
    if (!knownMap || knownMap.get(safeItemId) !== json) {
      ops.push({ type: 'set', id: safeItemId, json, payload: safePayload });
    }
  }

  if (allowDeletes) {
    if (knownMap) {
      for (const existingId of knownMap.keys()) {
        if (!keepIds.has(existingId)) {
          ops.push({ type: 'delete', id: existingId });
        }
      }
    } else {
      const colRef = collection(db, 'hotels', safeOwnerUid, subName);
      const existingSnap = await getDocs(
        query(colRef, where('ownerUid', '==', safeOwnerUid), limit(MAX_SYNC_ITEMS + 50))
      );
      for (const existingDoc of existingSnap.docs) {
        if (!keepIds.has(existingDoc.id)) {
          ops.push({ type: 'delete', id: existingDoc.id });
        }
      }
    }
  }

  if (ops.length === 0) return 0;

  try {
    for (let i = 0; i < ops.length; i += 400) {
      const chunk = ops.slice(i, i + 400);
      const batch = writeBatch(db);
      for (const op of chunk) {
        const ref = doc(db, 'hotels', safeOwnerUid, subName, op.id);
        if (op.type === 'set') {
          batch.set(ref, {
            id: op.id,
            ownerUid: safeOwnerUid,
            payload: op.payload,
            updatedAt: serverTimestamp(),
          });
        } else {
          batch.delete(ref);
        }
      }
      await batch.commit();
    }

    if (knownMap) {
      for (const op of ops) {
        if (op.type === 'set') knownMap.set(op.id, op.json);
        else knownMap.delete(op.id);
      }
    }
    return ops.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

/**
 * Diff-based workspace push: only writes documents that actually changed since
 * the last snapshot/push. Safe to call on a debounced auto-sync timer.
 */
export async function pushHotelWorkspaceDiff(
  ownerUid: string,
  state: SimpleState,
  cache: SyncDiffCache,
  options?: { isManager?: boolean }
): Promise<number> {
  const safeOwnerUid = sanitizeId(ownerUid);
  const isManager = options?.isManager !== false;
  let written = 0;

  const workspacePath = `hotels/${safeOwnerUid}`;
  const wsFields = extractWorkspaceFields(state.settings);
  const wsJson = stableJson(wsFields);
  if (cache.workspaceJson !== wsJson) {
    try {
      await setDoc(doc(db, 'hotels', safeOwnerUid), {
        ownerUid: safeOwnerUid,
        ...wsFields,
        updatedAt: serverTimestamp(),
      });
      cache.workspaceJson = wsJson;
      written += 1;
    } catch (error) {
      // Non-manager team members may only update nextReceiptSeq — retry safely if needed
      if (!isManager) {
        try {
          await setDoc(
            doc(db, 'hotels', safeOwnerUid),
            {
              nextReceiptSeq: wsFields.nextReceiptSeq,
              updatedAt: serverTimestamp(),
            },
            { merge: true }
          );
          cache.workspaceJson = wsJson;
          written += 1;
        } catch {
          // Leave cache un-updated so manager device will persist settings
        }
      } else {
        handleFirestoreError(error, OperationType.WRITE, workspacePath);
      }
    }
  }

  const results = await Promise.all([
    syncSubcollectionDiff(safeOwnerUid, 'rooms', state.rooms, cache, isManager),
    syncSubcollectionDiff(safeOwnerUid, 'stays', state.stays, cache, true),
    syncSubcollectionDiff(safeOwnerUid, 'reservations', state.reservations, cache, true),
    syncSubcollectionDiff(safeOwnerUid, 'history', state.history, cache, isManager),
    syncSubcollectionDiff(safeOwnerUid, 'expenses', state.expenses, cache, isManager),
    syncSubcollectionDiff(safeOwnerUid, 'shifts', state.cashShifts, cache, isManager),
    syncSubcollectionDiff(safeOwnerUid, 'clients', state.clients, cache, isManager),
    isManager
      ? syncSubcollectionDiff(safeOwnerUid, 'staff', state.staff, cache, true).catch(() => 0)
      : Promise.resolve(0),
    syncSubcollectionDiff(safeOwnerUid, 'products', state.products, cache, isManager).catch(() => 0),
    publishPublicCatalog(safeOwnerUid, state.settings, state.rooms, cache)
      .then(() => 0)
      .catch(() => 0),
  ]);

  for (const c of results) written += c;
  return written;
}

/** Pushes full local workspace state + public booking catalog to Firestore (manual force push). */
export async function pushHotelWorkspace(ownerUid: string, state: SimpleState): Promise<void> {
  const safeOwnerUid = sanitizeId(ownerUid);
  const workspacePath = `hotels/${safeOwnerUid}`;
  const wsFields = extractWorkspaceFields(state.settings);
  try {
    await setDoc(doc(db, 'hotels', safeOwnerUid), {
      ownerUid: safeOwnerUid,
      ...wsFields,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, workspacePath);
  }

  await Promise.all([
    syncSubcollectionDiff(safeOwnerUid, 'rooms', state.rooms),
    syncSubcollectionDiff(safeOwnerUid, 'stays', state.stays),
    syncSubcollectionDiff(safeOwnerUid, 'reservations', state.reservations),
    syncSubcollectionDiff(safeOwnerUid, 'history', state.history),
    syncSubcollectionDiff(safeOwnerUid, 'expenses', state.expenses),
    syncSubcollectionDiff(safeOwnerUid, 'shifts', state.cashShifts),
    syncSubcollectionDiff(safeOwnerUid, 'clients', state.clients),
    syncSubcollectionDiff(safeOwnerUid, 'staff', state.staff).catch(() => 0),
    syncSubcollectionDiff(safeOwnerUid, 'products', state.products).catch(() => 0),
    publishPublicCatalog(safeOwnerUid, state.settings, state.rooms).catch(() => {}),
  ]);
}

async function readSubcollection<T>(ownerUid: string, subName: SyncCollectionName): Promise<T[]> {
  const path = `hotels/${ownerUid}/${subName}`;
  try {
    const snap = await getDocs(
      query(
        collection(db, 'hotels', ownerUid, subName),
        where('ownerUid', '==', ownerUid),
        limit(MAX_SYNC_ITEMS)
      )
    );
    return snap.docs
      .map((d) => d.data()?.payload as T | undefined)
      .filter((v): v is T => Boolean(v));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

/** Pulls full private hotel state from Firestore (for restoring or syncing a second device). */
export async function pullHotelWorkspace(ownerUid: string): Promise<Partial<SimpleState> | null> {
  const safeOwnerUid = sanitizeId(ownerUid);
  const path = `hotels/${safeOwnerUid}`;
  try {
    const wsSnap = await getDoc(doc(db, 'hotels', safeOwnerUid));
    if (!wsSnap.exists()) return null;
    const ws = wsSnap.data();

    const [rooms, stays, reservations, history, expenses, cashShifts, clients, staff, products] =
      await Promise.all([
        readSubcollection<SimpleRoom>(safeOwnerUid, 'rooms'),
        readSubcollection<ActiveStay>(safeOwnerUid, 'stays'),
        readSubcollection<SimpleReservation>(safeOwnerUid, 'reservations'),
        readSubcollection<StayHistoryItem>(safeOwnerUid, 'history'),
        readSubcollection<ExpenseItem>(safeOwnerUid, 'expenses'),
        readSubcollection<CashShift>(safeOwnerUid, 'shifts'),
        readSubcollection<ClientProfile>(safeOwnerUid, 'clients'),
        readSubcollection<StaffMember>(safeOwnerUid, 'staff').catch(() => [] as StaffMember[]),
        readSubcollection<StockProduct>(safeOwnerUid, 'products').catch(() => [] as StockProduct[]),
      ]);

    return {
      rooms,
      stays,
      reservations,
      history: history.sort((a, b) => new Date(b.endedAt).getTime() - new Date(a.endedAt).getTime()),
      expenses: expenses.sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      ),
      cashShifts: cashShifts.sort(
        (a, b) => new Date(b.openedAt).getTime() - new Date(a.openedAt).getTime()
      ),
      clients,
      ...(staff.length > 0 ? { staff } : {}),
      ...(products.length > 0 ? { products } : {}),
      settings: {
        hotelName: String(ws.hotelName || 'HOTEL ESCAL'),
        hotelPhone: String(ws.hotelPhone || ''),
        hotelAddress: String(ws.hotelAddress || ''),
        wifiName: String(ws.wifiName || ''),
        wifiPassword: String(ws.wifiPassword || ''),
        receiptFooterNote: String(ws.receiptFooterNote || ''),
        nextReceiptSeq: Math.max(1, Number(ws.nextReceiptSeq) || 1),
        defaultPaymentMethod: ws.defaultPaymentMethod || 'Espèces',
        autoOpenReceiptOnQuickStart: Boolean(ws.autoOpenReceiptOnQuickStart),
        wakeLockEnabled: typeof ws.wakeLockEnabled === 'boolean' ? ws.wakeLockEnabled : true,
        poolSpace: normalizePoolSpace(ws.poolSpace),
        cloudHotelId: safeOwnerUid,
        cloudLastSyncAt: new Date().toISOString(),
      } as SimpleSettings,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export interface SnapshotMeta {
  fromCache: boolean;
  hasPendingWrites: boolean;
}

export interface LiveWorkspaceCallbacks {
  onWorkspaceSettings: (patch: Partial<SimpleSettings>, exists: boolean, meta: SnapshotMeta) => void;
  onCollectionUpdate: (name: SyncCollectionName, items: unknown[], meta: SnapshotMeta) => void;
  onError?: (error: unknown, path: string) => void;
}

/**
 * Subscribes in real time (onSnapshot) to every workspace collection so all
 * connected devices see identical live room states, timers, stays, reservations,
 * history, expenses, shifts, and clients within milliseconds.
 *
 * Updates `cache` BEFORE notifying React state so remote snapshots are never
 * echoed back to Firestore. Uses `includeMetadataChanges: true` so the caller
 * always receives the server-confirmed snapshot when `fromCache` turns false.
 */
export function subscribeHotelWorkspace(
  ownerUid: string,
  cache: SyncDiffCache,
  callbacks: LiveWorkspaceCallbacks
): () => void {
  const safeOwnerUid = sanitizeId(ownerUid);
  const unsubs: Array<() => void> = [];
  const lastDataJson = new Map<string, string>();

  // 1. Workspace settings document
  const wsPath = `hotels/${safeOwnerUid}`;
  unsubs.push(
    onSnapshot(
      doc(db, 'hotels', safeOwnerUid),
      { includeMetadataChanges: true },
      (snap) => {
        const meta: SnapshotMeta = {
          fromCache: snap.metadata.fromCache,
          hasPendingWrites: snap.metadata.hasPendingWrites,
        };
        if (!snap.exists()) {
          callbacks.onWorkspaceSettings({}, false, meta);
          return;
        }
        const ws = snap.data();
        const normalized = extractWorkspaceFields({
          hotelName: String(ws.hotelName || 'HOTEL ESCAL'),
          hotelPhone: String(ws.hotelPhone || ''),
          hotelAddress: String(ws.hotelAddress || ''),
          wifiName: String(ws.wifiName || ''),
          wifiPassword: String(ws.wifiPassword || ''),
          receiptFooterNote: String(ws.receiptFooterNote || ''),
          nextReceiptSeq: Math.max(1, Number(ws.nextReceiptSeq) || 1),
          defaultPaymentMethod: ws.defaultPaymentMethod || 'Espèces',
          autoOpenReceiptOnQuickStart: Boolean(ws.autoOpenReceiptOnQuickStart),
          wakeLockEnabled: typeof ws.wakeLockEnabled === 'boolean' ? ws.wakeLockEnabled : true,
          poolSpace: normalizePoolSpace(ws.poolSpace),
        } as SimpleSettings);

        const wsJson = stableJson(normalized);
        if (!meta.hasPendingWrites && !meta.fromCache) {
          cache.workspaceJson = wsJson;
        }
        callbacks.onWorkspaceSettings(
          {
            ...normalized,
            cloudHotelId: safeOwnerUid,
            cloudLastSyncAt: new Date().toISOString(),
          },
          true,
          meta
        );
      },
      (error) => {
        callbacks.onError?.(error, wsPath);
      }
    )
  );

  // 2. Real-time core subcollections
  for (const subName of CORE_SUBCOLLECTIONS) {
    const subPath = `hotels/${safeOwnerUid}/${subName}`;
    const q = query(
      collection(db, 'hotels', safeOwnerUid, subName),
      where('ownerUid', '==', safeOwnerUid),
      limit(MAX_SYNC_ITEMS)
    );
    unsubs.push(
      onSnapshot(
        q,
        { includeMetadataChanges: true },
        (snap) => {
          const meta: SnapshotMeta = {
            fromCache: snap.metadata.fromCache,
            hasPendingWrites: snap.metadata.hasPendingWrites,
          };
          const items: unknown[] = [];
          const nextMap = new Map<string, string>();
          for (const d of snap.docs) {
            const payload = d.data()?.payload as Record<string, unknown> | undefined;
            if (!payload) continue;
            items.push(payload);
            nextMap.set(sanitizeId(String(payload.id || d.id)), stableJson(cleanMap(payload)));
          }
          if (!meta.hasPendingWrites && !meta.fromCache) {
            cache.collections[subName] = nextMap;
          }
          const combinedJson = stableJson(items);
          const prevJson = lastDataJson.get(subName);
          if (meta.fromCache && prevJson === combinedJson) {
            return;
          }
          lastDataJson.set(subName, combinedJson);
          callbacks.onCollectionUpdate(subName, items, meta);
        },
        (error) => {
          callbacks.onError?.(error, subPath);
        }
      )
    );
  }

  // 3. Optional staff subcollection (silently skipped if updated rules are not deployed yet)
  const staffPath = `hotels/${safeOwnerUid}/staff`;
  unsubs.push(
    onSnapshot(
      query(
        collection(db, 'hotels', safeOwnerUid, 'staff'),
        where('ownerUid', '==', safeOwnerUid),
        limit(100)
      ),
      { includeMetadataChanges: true },
      (snap) => {
        const meta: SnapshotMeta = {
          fromCache: snap.metadata.fromCache,
          hasPendingWrites: snap.metadata.hasPendingWrites,
        };
        const items: unknown[] = [];
        const nextMap = new Map<string, string>();
        for (const d of snap.docs) {
          const payload = d.data()?.payload as Record<string, unknown> | undefined;
          if (!payload) continue;
          items.push(payload);
          nextMap.set(sanitizeId(String(payload.id || d.id)), stableJson(cleanMap(payload)));
        }
        if (!meta.hasPendingWrites && !meta.fromCache) {
          cache.collections.staff = nextMap;
        }
        callbacks.onCollectionUpdate('staff', items, meta);
      },
      () => {
        // Gracefully ignore when old firestore.rules do not yet include /staff
        void staffPath;
      }
    )
  );

  // 4. Optional minibar / stock products subcollection (silently skipped if rules are outdated)
  const productsPath = `hotels/${safeOwnerUid}/products`;
  unsubs.push(
    onSnapshot(
      query(
        collection(db, 'hotels', safeOwnerUid, 'products'),
        where('ownerUid', '==', safeOwnerUid),
        limit(MAX_SYNC_ITEMS)
      ),
      { includeMetadataChanges: true },
      (snap) => {
        const meta: SnapshotMeta = {
          fromCache: snap.metadata.fromCache,
          hasPendingWrites: snap.metadata.hasPendingWrites,
        };
        const items: unknown[] = [];
        const nextMap = new Map<string, string>();
        for (const d of snap.docs) {
          const payload = d.data()?.payload as Record<string, unknown> | undefined;
          if (!payload) continue;
          items.push(payload);
          nextMap.set(sanitizeId(String(payload.id || d.id)), stableJson(cleanMap(payload)));
        }
        if (!meta.hasPendingWrites && !meta.fromCache) {
          cache.collections.products = nextMap;
        }
        const combinedJson = stableJson(items);
        const prevJson = lastDataJson.get('products');
        if (meta.fromCache && prevJson === combinedJson) {
          return;
        }
        lastDataJson.set('products', combinedJson);
        callbacks.onCollectionUpdate('products', items, meta);
      },
      () => {
        // Gracefully ignore when old firestore.rules do not yet include /products
        void productsPath;
      }
    )
  );

  return () => {
    for (const u of unsubs) u();
  };
}

/** Sends a team access request (role: 'pending') to join another owner's shared hotel workspace. */
export async function requestHotelAccess(ownerUid: string, user: User): Promise<void> {
  const safeOwnerUid = sanitizeId(ownerUid);
  const safeMemberUid = sanitizeId(user.uid);
  const path = `hotels/${safeOwnerUid}/members/${safeMemberUid}`;
  try {
    await setDoc(doc(db, 'hotels', safeOwnerUid, 'members', safeMemberUid), {
      uid: safeMemberUid,
      hotelId: safeOwnerUid,
      email: (user.email || `${safeMemberUid}@local`).slice(0, 180),
      displayName: (user.displayName || user.email || 'Équipe').slice(0, 120),
      role: 'pending',
      requestedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

/** Subscribes to the signed-in user's membership status in a shared hotel workspace. */
export function subscribeMyMembership(
  ownerUid: string,
  memberUid: string,
  onChange: (member: HotelMember | null) => void,
  onUnavailable?: () => void
): () => void {
  const safeOwnerUid = sanitizeId(ownerUid);
  const safeMemberUid = sanitizeId(memberUid);
  return onSnapshot(
    doc(db, 'hotels', safeOwnerUid, 'members', safeMemberUid),
    (snap) => {
      if (!snap.exists()) {
        onChange(null);
        return;
      }
      const d = snap.data();
      onChange({
        uid: String(d.uid || safeMemberUid),
        hotelId: String(d.hotelId || safeOwnerUid),
        email: String(d.email || ''),
        displayName: String(d.displayName || 'Équipe'),
        role: (['pending', 'reception', 'gerant'].includes(d.role)
          ? d.role
          : 'pending') as HotelMemberRole,
      });
    },
    () => {
      onUnavailable?.();
    }
  );
}

/** Owner listener for team members / pending access requests. */
export function subscribeHotelMembers(
  ownerUid: string,
  onChange: (members: HotelMember[]) => void
): () => void {
  const safeOwnerUid = sanitizeId(ownerUid);
  return onSnapshot(
    query(
      collection(db, 'hotels', safeOwnerUid, 'members'),
      where('hotelId', '==', safeOwnerUid),
      limit(50)
    ),
    (snap) => {
      const list: HotelMember[] = snap.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          uid: String(d.uid || docSnap.id),
          hotelId: String(d.hotelId || safeOwnerUid),
          email: String(d.email || ''),
          displayName: String(d.displayName || 'Équipe'),
          role: (['pending', 'reception', 'gerant'].includes(d.role)
            ? d.role
            : 'pending') as HotelMemberRole,
        };
      });
      onChange(list);
    },
    () => {
      // Gracefully ignore when old firestore.rules do not yet include /members
    }
  );
}

/** Owner action to approve or change a team member's role. */
export async function updateHotelMemberRole(
  ownerUid: string,
  member: HotelMember,
  role: 'reception' | 'gerant'
): Promise<void> {
  const safeOwnerUid = sanitizeId(ownerUid);
  const safeMemberUid = sanitizeId(member.uid);
  const path = `hotels/${safeOwnerUid}/members/${safeMemberUid}`;
  try {
    await setDoc(
      doc(db, 'hotels', safeOwnerUid, 'members', safeMemberUid),
      {
        role,
        displayName: member.displayName.slice(0, 120),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/** Owner or self action to remove/revoke a team member. */
export async function removeHotelMember(ownerUid: string, memberUid: string): Promise<void> {
  const safeOwnerUid = sanitizeId(ownerUid);
  const safeMemberUid = sanitizeId(memberUid);
  const path = `hotels/${safeOwnerUid}/members/${safeMemberUid}`;
  try {
    await deleteDoc(doc(db, 'hotels', safeOwnerUid, 'members', safeMemberUid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export interface PublicHotelData {
  hotelId: string;
  hotelName: string;
  hotelPhone: string;
  hotelAddress: string;
  rooms: SimpleRoom[];
}

/**
 * Real-time read-only subscription to the non-PII public hotel catalog
 * (`publicHotels/{hotelId}` and `publicHotels/{hotelId}/rooms`).
 * Allows phone, computer, and AI Studio to immediately display identical live
 * room statuses and rates automatically on open — even before Google sign-in.
 */
export function subscribePublicHotelCatalog(
  hotelId: string,
  callbacks: {
    onHotelMeta?: (meta: {
      hotelId: string;
      hotelName: string;
      hotelPhone: string;
      hotelAddress: string;
    }) => void;
    onRooms?: (rooms: SimpleRoom[]) => void;
  }
): () => void {
  const safeId = sanitizeId(hotelId);
  if (!safeId) return () => {};
  const unsubs: Array<() => void> = [];

  if (callbacks.onHotelMeta) {
    unsubs.push(
      onSnapshot(
        doc(db, 'publicHotels', safeId),
        (snap) => {
          if (!snap.exists()) return;
          const h = snap.data();
          callbacks.onHotelMeta?.({
            hotelId: safeId,
            hotelName: String(h.hotelName || 'HOTEL ESCAL'),
            hotelPhone: String(h.hotelPhone || ''),
            hotelAddress: String(h.hotelAddress || ''),
          });
        },
        () => {
          // Ignore gracefully if not yet published
        }
      )
    );
  }

  if (callbacks.onRooms) {
    unsubs.push(
      onSnapshot(
        query(
          collection(db, 'publicHotels', safeId, 'rooms'),
          where('hotelId', '==', safeId),
          limit(100)
        ),
        (snap) => {
          const rooms: SimpleRoom[] = snap.docs
            .map((d) => {
              const data = d.data();
              return {
                id: String(data.id || d.id),
                number: String(data.number || ''),
                name: String(data.name || ''),
                category: (['Standard', 'Supérieure', 'Exécutive', 'Suite'].includes(data.category)
                  ? data.category
                  : 'Standard') as SimpleRoom['category'],
                imageUrl: String(data.imageUrl || BRAND_IMAGES.chambreAmbre),
                rate1h: Number(data.rate1h) || 0,
                rate2h: Number(data.rate2h) || 0,
                rate3h: Number(data.rate3h) || 0,
                rate6h: Number(data.rate6h) || 0,
                rateNight: Number(data.rateNight) || 0,
                status: (['libre', 'occupee', 'a_nettoyer', 'maintenance'].includes(data.status)
                  ? data.status
                  : 'libre') as SimpleRoom['status'],
              };
            })
            .sort((a, b) => a.number.localeCompare(b.number, 'fr', { numeric: true }));
          if (rooms.length > 0) {
            callbacks.onRooms?.(rooms);
          }
        },
        () => {
          // Ignore gracefully if not yet published
        }
      )
    );
  }

  return () => {
    for (const u of unsubs) u();
  };
}

/** Reads the public non-PII hotel catalog for any client phone (no sign-in required). */
export async function fetchPublicHotelCatalog(hotelId: string): Promise<PublicHotelData | null> {
  const safeId = sanitizeId(hotelId);
  if (!safeId) return null;
  const path = `publicHotels/${safeId}`;
  try {
    const hotelSnap = await getDoc(doc(db, 'publicHotels', safeId));
    if (!hotelSnap.exists()) return null;
    const h = hotelSnap.data();
    const roomsSnap = await getDocs(
      query(collection(db, 'publicHotels', safeId, 'rooms'), where('hotelId', '==', safeId), limit(100))
    );
    const rooms: SimpleRoom[] = roomsSnap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: String(data.id || d.id),
          number: String(data.number || ''),
          name: String(data.name || ''),
          category: (['Standard', 'Supérieure', 'Exécutive', 'Suite'].includes(data.category)
            ? data.category
            : 'Standard') as SimpleRoom['category'],
          imageUrl: String(data.imageUrl || BRAND_IMAGES.chambreAmbre),
          rate1h: Number(data.rate1h) || 0,
          rate2h: Number(data.rate2h) || 0,
          rate3h: Number(data.rate3h) || 0,
          rate6h: Number(data.rate6h) || 0,
          rateNight: Number(data.rateNight) || 0,
          status: (['libre', 'occupee', 'a_nettoyer', 'maintenance'].includes(data.status)
            ? data.status
            : 'libre') as SimpleRoom['status'],
        };
      })
      .sort((a, b) => a.number.localeCompare(b.number, 'fr', { numeric: true }));

    return {
      hotelId: safeId,
      hotelName: String(h.hotelName || 'HOTEL ESCAL'),
      hotelPhone: String(h.hotelPhone || ''),
      hotelAddress: String(h.hotelAddress || ''),
      rooms,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

/** Submits a client booking request from the public page into the owner's private inbox. */
export async function submitPublicBookingRequest(
  hotelId: string,
  res: SimpleReservation
): Promise<void> {
  const safeHotelId = sanitizeId(hotelId);
  const safeReqId = sanitizeId(res.id);
  const path = `publicHotels/${safeHotelId}/requests/${safeReqId}`;
  try {
    await setDoc(doc(db, 'publicHotels', safeHotelId, 'requests', safeReqId), {
      id: safeReqId,
      hotelId: safeHotelId,
      roomId: sanitizeId(res.roomId || 'rm'),
      roomNumber: (res.roomNumber || '1').slice(0, 16),
      roomName: (res.roomName || 'Chambre').slice(0, 120),
      guestName: (res.guestName || 'Client').slice(0, 120),
      guestPhone: (res.guestPhone || '0000').slice(0, 32),
      arrivalAt: res.arrivalAt.slice(0, 64),
      durationMinutes: Math.max(15, Math.min(4320, Math.round(res.durationMinutes || 60))),
      durationLabel: (res.durationLabel || '1 h').slice(0, 40),
      amount: Math.max(0, Math.min(100000000, Math.round(res.amount || 0))),
      ...(res.notes ? { notes: res.notes.slice(0, 300) } : {}),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

/** Listens for incoming public client booking requests and deletes them after import. */
export function subscribeIncomingPublicRequests(
  ownerUid: string,
  onIncoming: (requests: SimpleReservation[]) => void
): () => void {
  const safeOwnerUid = sanitizeId(ownerUid);
  const path = `publicHotels/${safeOwnerUid}/requests`;
  const q = query(
    collection(db, 'publicHotels', safeOwnerUid, 'requests'),
    where('hotelId', '==', safeOwnerUid),
    limit(30)
  );
  return onSnapshot(
    q,
    (snap) => {
      if (snap.empty) return;
      const incoming: SimpleReservation[] = [];
      for (const docSnap of snap.docs) {
        const d = docSnap.data();
        incoming.push({
          id: String(d.id || docSnap.id),
          roomId: String(d.roomId || ''),
          roomNumber: String(d.roomNumber || ''),
          roomName: String(d.roomName || ''),
          guestName: String(d.guestName || 'Client'),
          guestPhone: String(d.guestPhone || ''),
          arrivalAt: String(d.arrivalAt || new Date().toISOString()),
          durationMinutes: Number(d.durationMinutes) || 120,
          durationLabel: String(d.durationLabel || '2 h'),
          amount: Number(d.amount) || 0,
          ...(d.notes ? { notes: String(d.notes) } : {}),
          status: 'en_attente',
          source: 'public',
          createdAt: new Date().toISOString(),
        });
        // Clear processed request from inbox
        deleteDoc(docSnap.ref).catch(() => {});
      }
      if (incoming.length > 0) onIncoming(incoming);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export type PublicStayPassStatus = 'en_cours' | 'termine' | 'annule';

export type ExtensionPaymentPreference =
  | 'Espèces'
  | 'Wave'
  | 'Orange Money'
  | 'MTN MoMo'
  | 'Carte';

export interface PublicStayPass {
  passId: string;
  hotelId: string;
  hotelName: string;
  hotelPhone?: string;
  stayId: string;
  roomNumber: string;
  roomName: string;
  durationLabel: string;
  startedAt: string;
  endsAt: string;
  rate1h: number;
  rate2h: number;
  rate3h: number;
  amount: number;
  depositAmount: number;
  status: PublicStayPassStatus;
  lastExtensionLabel?: string;
  lastExtensionAmount?: number;
  wifiName?: string;
  wifiPassword?: string;
  extrasSummary?: string;
}

export interface GuestExtensionRequest {
  id: string;
  hotelId: string;
  passId: string;
  stayId: string;
  roomNumber: string;
  roomName: string;
  addMinutes: number;
  durationLabel: string;
  extraAmount: number;
  paymentPreference?: ExtensionPaymentPreference;
  createdAt: string;
}

/** Builds the scannable QR tracking URL printed on the client receipt. */
export function buildGuestStayUrl(params: {
  hotelId?: string;
  hotelName: string;
  hotelPhone?: string;
  stay: ActiveStay;
  room?: SimpleRoom;
}): string {
  if (typeof window === 'undefined') return '';
  const url = new URL(window.location.origin);
  url.searchParams.set('suivi', '1');
  if (params.hotelId && params.stay.guestToken) {
    url.searchParams.set('h', sanitizeId(params.hotelId));
    url.searchParams.set('p', sanitizeId(params.stay.guestToken));
  }
  // Compact non-PII fallback query params so countdown works even before cloud sync finishes
  url.searchParams.set('r', params.stay.roomNumber);
  url.searchParams.set('n', params.stay.roomName);
  url.searchParams.set('hn', params.hotelName);
  if (params.hotelPhone) url.searchParams.set('hp', params.hotelPhone);
  url.searchParams.set('st', params.stay.startedAt);
  url.searchParams.set('en', params.stay.endsAt);
  url.searchParams.set('d', params.stay.durationLabel);
  url.searchParams.set('a', String(Math.max(0, Math.round(params.stay.amount))));
  url.searchParams.set(
    'dep',
    String(
      Math.max(
        0,
        Math.round(
          params.stay.depositAmount !== undefined ? params.stay.depositAmount : params.stay.amount
        )
      )
    )
  );
  if (params.room) {
    url.searchParams.set('r1', String(Math.max(0, Math.round(params.room.rate1h))));
    url.searchParams.set('r2', String(Math.max(0, Math.round(params.room.rate2h))));
    url.searchParams.set('r3', String(Math.max(0, Math.round(params.room.rate3h))));
  }
  return url.toString();
}

/** Publishes/updates the non-PII public stay pass linked to the receipt QR code. */
export async function publishPublicStayPass(
  ownerUid: string,
  stay: ActiveStay,
  settings: SimpleSettings,
  room: SimpleRoom | undefined,
  status: PublicStayPassStatus = 'en_cours'
): Promise<void> {
  if (!stay.guestToken) return;
  const safeHotelId = sanitizeId(ownerUid);
  const safePassId = sanitizeId(stay.guestToken);
  const safeStayId = sanitizeId(stay.id);
  if (!safeHotelId || !safePassId || !safeStayId) return;
  const path = `publicHotels/${safeHotelId}/stayPasses/${safePassId}`;
  try {
    const rate1h = Math.max(0, Math.round(room?.rate1h || 0));
    const rate2h = Math.max(0, Math.round(room?.rate2h || rate1h * 1.8));
    const rate3h = Math.max(0, Math.round(room?.rate3h || rate1h * 2.5));
    const payload: Record<string, unknown> = {
      passId: safePassId,
      hotelId: safeHotelId,
      hotelName: (settings.hotelName || 'HOTEL ESCAL').slice(0, 80),
      stayId: safeStayId,
      roomNumber: (stay.roomNumber || '1').slice(0, 16),
      roomName: (stay.roomName || 'Chambre').slice(0, 120),
      durationLabel: (stay.durationLabel || '1 h').slice(0, 120),
      startedAt: stay.startedAt.slice(0, 64),
      endsAt: stay.endsAt.slice(0, 64),
      rate1h,
      rate2h,
      rate3h,
      amount: Math.max(0, Math.min(100000000, Math.round(stay.amount || 0))),
      depositAmount: Math.max(
        0,
        Math.min(
          100000000,
          Math.round(stay.depositAmount !== undefined ? stay.depositAmount : stay.amount || 0)
        )
      ),
      status,
      updatedAt: serverTimestamp(),
    };
    if (settings.hotelPhone) payload.hotelPhone = settings.hotelPhone.slice(0, 32);
    if (stay.lastGuestExtensionLabel) {
      payload.lastExtensionLabel = stay.lastGuestExtensionLabel.slice(0, 40);
    }
    if (typeof stay.lastGuestExtensionAmount === 'number') {
      payload.lastExtensionAmount = Math.max(
        0,
        Math.min(100000000, Math.round(stay.lastGuestExtensionAmount))
      );
    }
    if (settings.wifiName && settings.wifiName.trim()) {
      payload.wifiName = settings.wifiName.trim().slice(0, 60);
    }
    if (settings.wifiPassword && settings.wifiPassword.trim()) {
      payload.wifiPassword = settings.wifiPassword.trim().slice(0, 60);
    }
    const extrasSummary = formatConsumptionsSummary(stay.consumptions);
    if (extrasSummary) {
      payload.extrasSummary = extrasSummary;
    }
    await setDoc(doc(db, 'publicHotels', safeHotelId, 'stayPasses', safePassId), payload);
  } catch {
    // Gracefully skip if updated firestore.rules are not yet deployed
    void path;
  }
}

/** Real-time guest subscription to their own receipt QR stay pass (no sign-in required). */
export function subscribePublicStayPass(
  hotelId: string,
  passId: string,
  onUpdate: (pass: PublicStayPass | null) => void,
  onError?: () => void
): () => void {
  const safeHotelId = sanitizeId(hotelId);
  const safePassId = sanitizeId(passId);
  if (!safeHotelId || !safePassId) {
    onUpdate(null);
    return () => {};
  }
  return onSnapshot(
    doc(db, 'publicHotels', safeHotelId, 'stayPasses', safePassId),
    (snap) => {
      if (!snap.exists()) {
        onUpdate(null);
        return;
      }
      const d = snap.data();
      onUpdate({
        passId: String(d.passId || safePassId),
        hotelId: String(d.hotelId || safeHotelId),
        hotelName: String(d.hotelName || 'HOTEL ESCAL'),
        ...(d.hotelPhone ? { hotelPhone: String(d.hotelPhone) } : {}),
        stayId: String(d.stayId || ''),
        roomNumber: String(d.roomNumber || ''),
        roomName: String(d.roomName || ''),
        durationLabel: String(d.durationLabel || '1 h'),
        startedAt: String(d.startedAt || new Date().toISOString()),
        endsAt: String(d.endsAt || new Date().toISOString()),
        rate1h: Number(d.rate1h) || 0,
        rate2h: Number(d.rate2h) || 0,
        rate3h: Number(d.rate3h) || 0,
        amount: Number(d.amount) || 0,
        depositAmount: Number(d.depositAmount) || 0,
        status: (['en_cours', 'termine', 'annule'].includes(d.status)
          ? d.status
          : 'en_cours') as PublicStayPassStatus,
        ...(d.lastExtensionLabel ? { lastExtensionLabel: String(d.lastExtensionLabel) } : {}),
        ...(typeof d.lastExtensionAmount === 'number'
          ? { lastExtensionAmount: Number(d.lastExtensionAmount) }
          : {}),
        ...(d.wifiName ? { wifiName: String(d.wifiName) } : {}),
        ...(d.wifiPassword ? { wifiPassword: String(d.wifiPassword) } : {}),
        ...(d.extrasSummary ? { extrasSummary: String(d.extrasSummary) } : {}),
      });
    },
    () => {
      onError?.();
    }
  );
}

/** Submits a self-service time extension request from the guest's receipt QR page. */
export async function submitGuestExtensionRequest(
  req: Omit<GuestExtensionRequest, 'createdAt'>
): Promise<void> {
  const safeHotelId = sanitizeId(req.hotelId);
  const safeReqId = sanitizeId(req.id);
  const safePassId = sanitizeId(req.passId);
  const safeStayId = sanitizeId(req.stayId);
  const path = `publicHotels/${safeHotelId}/extensionRequests/${safeReqId}`;
  try {
    const payload: Record<string, unknown> = {
      id: safeReqId,
      hotelId: safeHotelId,
      passId: safePassId,
      stayId: safeStayId,
      roomNumber: (req.roomNumber || '1').slice(0, 16),
      roomName: (req.roomName || 'Chambre').slice(0, 120),
      addMinutes: Math.max(15, Math.min(720, Math.round(req.addMinutes))),
      durationLabel: (req.durationLabel || '+1 h').slice(0, 40),
      extraAmount: Math.max(0, Math.min(50000000, Math.round(req.extraAmount))),
      createdAt: serverTimestamp(),
    };
    if (req.paymentPreference) {
      payload.paymentPreference = req.paymentPreference;
    }
    await setDoc(doc(db, 'publicHotels', safeHotelId, 'extensionRequests', safeReqId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

/** Removes a processed (approved or rejected) guest extension request. */
export async function deleteGuestExtensionRequest(
  ownerUid: string,
  requestId: string
): Promise<void> {
  const safeOwnerUid = sanitizeId(ownerUid);
  const safeReqId = sanitizeId(requestId);
  if (!safeOwnerUid || !safeReqId) return;
  try {
    await deleteDoc(doc(db, 'publicHotels', safeOwnerUid, 'extensionRequests', safeReqId));
  } catch {
    // Ignore gracefully if already removed or rules differ
  }
}

/** Admin live listener for pending guest extension requests awaiting validation. */
export function subscribeIncomingExtensionRequests(
  ownerUid: string,
  onChange: (requests: GuestExtensionRequest[]) => void
): () => void {
  const safeOwnerUid = sanitizeId(ownerUid);
  const q = query(
    collection(db, 'publicHotels', safeOwnerUid, 'extensionRequests'),
    where('hotelId', '==', safeOwnerUid),
    limit(30)
  );
  return onSnapshot(
    q,
    (snap) => {
      const pending: GuestExtensionRequest[] = snap.docs.map((docSnap) => {
        const d = docSnap.data();
        const ts = d.createdAt as { toDate?: () => Date } | undefined;
        const createdIso =
          ts && typeof ts.toDate === 'function'
            ? ts.toDate().toISOString()
            : typeof d.createdAt === 'string'
            ? d.createdAt
            : new Date().toISOString();
        return {
          id: String(d.id || docSnap.id),
          hotelId: String(d.hotelId || safeOwnerUid),
          passId: String(d.passId || ''),
          stayId: String(d.stayId || ''),
          roomNumber: String(d.roomNumber || ''),
          roomName: String(d.roomName || ''),
          addMinutes: Math.max(15, Math.min(720, Number(d.addMinutes) || 60)),
          durationLabel: String(d.durationLabel || '+1 h'),
          extraAmount: Math.max(0, Number(d.extraAmount) || 0),
          ...(typeof d.paymentPreference === 'string' &&
          ['Espèces', 'Wave', 'Orange Money', 'MTN MoMo', 'Carte'].includes(d.paymentPreference)
            ? { paymentPreference: d.paymentPreference as ExtensionPaymentPreference }
            : {}),
          createdAt: createdIso,
        };
      });
      pending.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      onChange(pending);
    },
    () => {
      // Gracefully ignore when updated firestore.rules are not yet deployed
    }
  );
}

/** Uploads a compressed custom room gallery image (<= 240 KB data URL) to Firestore. */
export async function uploadHotelGalleryImage(
  ownerUid: string,
  img: CustomGalleryImage
): Promise<boolean> {
  const safeOwnerUid = sanitizeId(ownerUid);
  const safeImageId = sanitizeId(img.id);
  if (!safeOwnerUid || !safeImageId) return false;
  if (
    !img.dataUrl ||
    img.dataUrl.length > MAX_GALLERY_DATA_URL_LEN ||
    !/^data:image\/(jpeg|png|webp);base64,/.test(img.dataUrl)
  ) {
    return false;
  }
  const path = `hotels/${safeOwnerUid}/gallery/${safeImageId}`;
  const refKey = (img.ref || `custom-img:${safeImageId}`).slice(0, 160);
  try {
    await setDoc(doc(db, 'hotels', safeOwnerUid, 'gallery', safeImageId), {
      id: safeImageId,
      ownerUid: safeOwnerUid,
      ref: refKey,
      label: (img.label || 'Photo').slice(0, 80),
      category: (img.category || 'Mes images').slice(0, 60),
      dataUrl: img.dataUrl,
      createdAt: (img.createdAt || new Date().toISOString()).slice(0, 64),
      updatedAt: serverTimestamp(),
    });
    // Mirror non-PII image so public booking page (?reserver=1) displays real hotel photos
    await setDoc(doc(db, 'publicHotels', safeOwnerUid, 'gallery', safeImageId), {
      id: safeImageId,
      hotelId: safeOwnerUid,
      ref: refKey,
      dataUrl: img.dataUrl,
      updatedAt: serverTimestamp(),
    }).catch(() => {});
    return true;
  } catch {
    void path;
    return false;
  }
}

/** Ensures an existing gallery photo is mirrored once to the public booking gallery. */
export async function mirrorPublicGalleryImage(
  ownerUid: string,
  img: CustomGalleryImage
): Promise<void> {
  const safeOwnerUid = sanitizeId(ownerUid);
  const safeImageId = sanitizeId(img.id);
  if (!safeOwnerUid || !safeImageId) return;
  if (
    !img.dataUrl ||
    img.dataUrl.length > MAX_GALLERY_DATA_URL_LEN ||
    !/^data:image\/(jpeg|png|webp);base64,/.test(img.dataUrl)
  ) {
    return;
  }
  const refKey = (img.ref || `custom-img:${safeImageId}`).slice(0, 160);
  await setDoc(doc(db, 'publicHotels', safeOwnerUid, 'gallery', safeImageId), {
    id: safeImageId,
    hotelId: safeOwnerUid,
    ref: refKey,
    dataUrl: img.dataUrl,
    updatedAt: serverTimestamp(),
  }).catch(() => {});
}

/** Fetches public compressed room gallery images (ref -> dataUrl) once for the booking page. */
export async function fetchPublicHotelGallery(
  hotelId: string
): Promise<Record<string, string>> {
  const safeHotelId = sanitizeId(hotelId);
  if (!safeHotelId) return {};
  try {
    const snap = await getDocs(
      query(
        collection(db, 'publicHotels', safeHotelId, 'gallery'),
        where('hotelId', '==', safeHotelId),
        limit(40)
      )
    );
    const map: Record<string, string> = {};
    for (const d of snap.docs) {
      const data = d.data();
      if (typeof data.ref === 'string' && typeof data.dataUrl === 'string' && data.dataUrl) {
        map[data.ref] = data.dataUrl;
      }
    }
    return map;
  } catch {
    return {};
  }
}

/** Deletes a synced custom gallery image from Firestore (private & public mirrors). */
export async function deleteHotelGalleryImage(
  ownerUid: string,
  imageId: string
): Promise<void> {
  const safeOwnerUid = sanitizeId(ownerUid);
  const safeImageId = sanitizeId(imageId);
  if (!safeOwnerUid || !safeImageId) return;
  try {
    await deleteDoc(doc(db, 'hotels', safeOwnerUid, 'gallery', safeImageId));
    await deleteDoc(doc(db, 'publicHotels', safeOwnerUid, 'gallery', safeImageId)).catch(() => {});
  } catch {
    // Gracefully ignore if missing or unauthorized
  }
}

/** Subscribes in real time to custom room gallery images stored in Firestore. */
export function subscribeHotelGallery(
  ownerUid: string,
  onImages: (images: CustomGalleryImage[], meta: SnapshotMeta) => void
): () => void {
  const safeOwnerUid = sanitizeId(ownerUid);
  if (!safeOwnerUid) return () => {};
  return onSnapshot(
    query(
      collection(db, 'hotels', safeOwnerUid, 'gallery'),
      where('ownerUid', '==', safeOwnerUid),
      limit(60)
    ),
    { includeMetadataChanges: true },
    (snap) => {
      const meta: SnapshotMeta = {
        fromCache: snap.metadata.fromCache,
        hasPendingWrites: snap.metadata.hasPendingWrites,
      };
      const images: CustomGalleryImage[] = [];
      for (const d of snap.docs) {
        const data = d.data();
        const dataUrl = typeof data.dataUrl === 'string' ? data.dataUrl : '';
        if (!dataUrl) continue;
        const id = String(data.id || d.id);
        images.push({
          id,
          ref: String(data.ref || `custom-img:${id}`),
          label: String(data.label || 'Photo'),
          category: String(data.category || 'Mes images'),
          dataUrl,
          createdAt: String(data.createdAt || new Date().toISOString()),
        });
      }
      images.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      onImages(images, meta);
    },
    () => {
      // Gracefully ignore when old firestore.rules do not yet include /gallery
    }
  );
}

