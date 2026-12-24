import type { PaymentMethodSimple } from './simpleStore';

export type PrefServiceKey = 'chambre' | 'appartement' | 'pool_person' | 'pool_event';

export interface ServiceQuickPref {
  presetId?: string;
  paymentMethod?: PaymentMethodSimple;
  paymentDetail?: string;
  personKind?: 'piscine' | 'espace';
}

const STORAGE_KEY = 'hotel_escal_service_prefs_v1';

type AllPrefs = Partial<Record<PrefServiceKey, ServiceQuickPref>>;

function readAll(): AllPrefs {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as AllPrefs) : {};
  } catch {
    return {};
  }
}

export function loadServicePref(key: PrefServiceKey): ServiceQuickPref {
  return readAll()[key] || {};
}

export function saveServicePref(key: PrefServiceKey, patch: ServiceQuickPref): void {
  if (typeof window === 'undefined') return;
  try {
    const all = readAll();
    all[key] = { ...(all[key] || {}), ...patch };
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(all));
  } catch {
    // ignore storage quota or privacy restrictions
  }
}
