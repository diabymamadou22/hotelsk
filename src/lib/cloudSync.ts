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
import { OperationType, auth, db, googleProvider, handleFirestoreError } from './firebase';
import { BRAND_IMAGES } from './seedData';
import {
  ActiveStay,
  CashShift,
  ClientProfile,
  ExpenseItem,
  SimpleReservation,
  SimpleRoom,
  SimpleSettings,
  SimpleState,
  StayHistoryItem,
} from './simpleStore';

const MAX_SYNC_ITEMS = 250;

function sanitizePublicImageUrl(url?: string): string {
  if (!url || typeof url !== 'string') return BRAND_IMAGES.chambreAmbre;
  if (url.startsWith('http://') || url.startsWith('https://')) {
    return url.slice(0, 400);
  }
  return BRAND_IMAGES.chambreAmbre;
}

function cleanMap<T extends Record<string, unknown>>(obj: T): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) out[k] = v;
  }
  return out;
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
  rooms: SimpleRoom[]
): Promise<void> {
  const publicHotelPath = `publicHotels/${ownerUid}`;
  try {
    await setDoc(doc(db, 'publicHotels', ownerUid), {
      hotelId: ownerUid,
      hotelName: (settings.hotelName || "L'Écrin").slice(0, 80),
      hotelPhone: (settings.hotelPhone || '').slice(0, 32),
      hotelAddress: (settings.hotelAddress || '').slice(0, 140),
      updatedAt: serverTimestamp(),
    });

    const existingRoomsSnap = await getDocs(
      query(collection(db, 'publicHotels', ownerUid, 'rooms'), where('hotelId', '==', ownerUid), limit(100))
    );
    const keepIds = new Set(rooms.map((r) => r.id));
    const batch = writeBatch(db);

    for (const r of rooms) {
      batch.set(doc(db, 'publicHotels', ownerUid, 'rooms', r.id), {
        id: r.id,
        hotelId: ownerUid,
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
        updatedAt: serverTimestamp(),
      });
    }

    for (const d of existingRoomsSnap.docs) {
      if (!keepIds.has(d.id)) {
        batch.delete(d.ref);
      }
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, publicHotelPath);
  }
}

async function syncSubcollection<T extends { id: string }>(
  ownerUid: string,
  subName: string,
  items: T[]
): Promise<void> {
  const path = `hotels/${ownerUid}/${subName}`;
  try {
    const trimmed = items.slice(0, MAX_SYNC_ITEMS);
    const colRef = collection(db, 'hotels', ownerUid, subName);
    const existingSnap = await getDocs(
      query(colRef, where('ownerUid', '==', ownerUid), limit(MAX_SYNC_ITEMS + 50))
    );
    const keepIds = new Set(trimmed.map((item) => item.id));

    // Firestore batches allow up to 500 ops; chunk cleanly at 400
    const ops: Array<{ type: 'set' | 'delete'; id: string; payload?: Record<string, unknown> }> = [];
    for (const item of trimmed) {
      const safePayload = cleanMap(item as unknown as Record<string, unknown>);
      ops.push({ type: 'set', id: item.id, payload: safePayload });
    }
    for (const existingDoc of existingSnap.docs) {
      if (!keepIds.has(existingDoc.id)) {
        ops.push({ type: 'delete', id: existingDoc.id });
      }
    }

    for (let i = 0; i < ops.length; i += 400) {
      const chunk = ops.slice(i, i + 400);
      const batch = writeBatch(db);
      for (const op of chunk) {
        const ref = doc(db, 'hotels', ownerUid, subName, op.id);
        if (op.type === 'set' && op.payload) {
          batch.set(ref, {
            id: op.id,
            ownerUid,
            payload: op.payload,
            updatedAt: serverTimestamp(),
          });
        } else {
          batch.delete(ref);
        }
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

/** Pushes local workspace state + public booking catalog to Firestore. */
export async function pushHotelWorkspace(ownerUid: string, state: SimpleState): Promise<void> {
  const workspacePath = `hotels/${ownerUid}`;
  try {
    await setDoc(doc(db, 'hotels', ownerUid), {
      ownerUid,
      hotelName: (state.settings.hotelName || "L'Écrin").slice(0, 80),
      hotelPhone: (state.settings.hotelPhone || '').slice(0, 32),
      hotelAddress: (state.settings.hotelAddress || '').slice(0, 140),
      wifiName: (state.settings.wifiName || '').slice(0, 60),
      wifiPassword: (state.settings.wifiPassword || '').slice(0, 60),
      receiptFooterNote: (state.settings.receiptFooterNote || '').slice(0, 300),
      nextReceiptSeq: Math.max(1, Math.floor(state.settings.nextReceiptSeq || 1)),
      defaultPaymentMethod: state.settings.defaultPaymentMethod || 'Espèces',
      autoOpenReceiptOnQuickStart: Boolean(state.settings.autoOpenReceiptOnQuickStart),
      wakeLockEnabled: Boolean(state.settings.wakeLockEnabled),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, workspacePath);
  }

  await Promise.all([
    syncSubcollection(ownerUid, 'rooms', state.rooms),
    syncSubcollection(ownerUid, 'stays', state.stays),
    syncSubcollection(ownerUid, 'reservations', state.reservations),
    syncSubcollection(ownerUid, 'history', state.history),
    syncSubcollection(ownerUid, 'expenses', state.expenses),
    syncSubcollection(ownerUid, 'shifts', state.cashShifts),
    syncSubcollection(ownerUid, 'clients', state.clients),
    publishPublicCatalog(ownerUid, state.settings, state.rooms),
  ]);
}

async function readSubcollection<T>(ownerUid: string, subName: string): Promise<T[]> {
  const path = `hotels/${ownerUid}/${subName}`;
  try {
    const snap = await getDocs(
      query(collection(db, 'hotels', ownerUid, subName), where('ownerUid', '==', ownerUid), limit(MAX_SYNC_ITEMS))
    );
    return snap.docs
      .map((d) => (d.data()?.payload as T | undefined))
      .filter((v): v is T => Boolean(v));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

/** Pulls full private hotel state from Firestore (for restoring or syncing a second device). */
export async function pullHotelWorkspace(ownerUid: string): Promise<Partial<SimpleState> | null> {
  const path = `hotels/${ownerUid}`;
  try {
    const wsSnap = await getDoc(doc(db, 'hotels', ownerUid));
    if (!wsSnap.exists()) return null;
    const ws = wsSnap.data();

    const [rooms, stays, reservations, history, expenses, cashShifts, clients] = await Promise.all([
      readSubcollection<SimpleRoom>(ownerUid, 'rooms'),
      readSubcollection<ActiveStay>(ownerUid, 'stays'),
      readSubcollection<SimpleReservation>(ownerUid, 'reservations'),
      readSubcollection<StayHistoryItem>(ownerUid, 'history'),
      readSubcollection<ExpenseItem>(ownerUid, 'expenses'),
      readSubcollection<CashShift>(ownerUid, 'shifts'),
      readSubcollection<ClientProfile>(ownerUid, 'clients'),
    ]);

    return {
      rooms,
      stays,
      reservations,
      history: history.sort((a, b) => new Date(b.endedAt).getTime() - new Date(a.endedAt).getTime()),
      expenses: expenses.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
      cashShifts: cashShifts.sort((a, b) => new Date(b.openedAt).getTime() - new Date(a.openedAt).getTime()),
      clients,
      settings: {
        hotelName: String(ws.hotelName || "L'Écrin"),
        hotelPhone: String(ws.hotelPhone || ''),
        hotelAddress: String(ws.hotelAddress || ''),
        wifiName: String(ws.wifiName || ''),
        wifiPassword: String(ws.wifiPassword || ''),
        receiptFooterNote: String(ws.receiptFooterNote || ''),
        nextReceiptSeq: Math.max(1, Number(ws.nextReceiptSeq) || 1),
        defaultPaymentMethod: ws.defaultPaymentMethod || 'Espèces',
        autoOpenReceiptOnQuickStart: Boolean(ws.autoOpenReceiptOnQuickStart),
        wakeLockEnabled: typeof ws.wakeLockEnabled === 'boolean' ? ws.wakeLockEnabled : true,
        cloudHotelId: ownerUid,
        cloudLastSyncAt: new Date().toISOString(),
      } as SimpleSettings,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export interface PublicHotelData {
  hotelId: string;
  hotelName: string;
  hotelPhone: string;
  hotelAddress: string;
  rooms: SimpleRoom[];
}

/** Reads the public non-PII hotel catalog for any client phone (no sign-in required). */
export async function fetchPublicHotelCatalog(hotelId: string): Promise<PublicHotelData | null> {
  const safeId = hotelId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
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
      hotelName: String(h.hotelName || "L'Écrin"),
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
  const safeHotelId = hotelId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  const safeReqId = res.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  const path = `publicHotels/${safeHotelId}/requests/${safeReqId}`;
  try {
    await setDoc(doc(db, 'publicHotels', safeHotelId, 'requests', safeReqId), {
      id: safeReqId,
      hotelId: safeHotelId,
      roomId: (res.roomId || 'rm').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128),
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
  const path = `publicHotels/${ownerUid}/requests`;
  const q = query(
    collection(db, 'publicHotels', ownerUid, 'requests'),
    where('hotelId', '==', ownerUid),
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
