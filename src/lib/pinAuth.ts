const PIN_HASH_KEY = 'lecrin_pin_hash_v1';
const PIN_LOCK_ENABLED_KEY = 'lecrin_pin_lock_enabled_v1';
const PIN_UNLOCKED_SESSION_KEY = 'lecrin_pin_unlocked_session_v1';
const PIN_SALT = 'lecrin-abidjan-pin-salt-v1:';
const DEFAULT_PIN = '00223';

/**
 * Fallback deterministic non-crypto hash strictly for environments
 * without window.crypto.subtle (e.g. non-HTTPS localhost).
 */
function fallbackHash(input: string): string {
  let h1 = 0xdeadbeef ^ input.length;
  let h2 = 0x41c6ce57 ^ input.length;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `fb-${(h2 >>> 0).toString(16).padStart(8, '0')}${(h1 >>> 0).toString(16).padStart(8, '0')}`;
}

export async function hashPin(pin: string): Promise<string> {
  const payload = `${PIN_SALT}${pin.trim()}`;
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const bytes = new TextEncoder().encode(payload);
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  return fallbackHash(payload);
}

export function isValidPinFormat(pin: string): boolean {
  return /^[0-9]{4,8}$/.test(pin.trim());
}

export async function getStoredPinHash(): Promise<string> {
  try {
    const existing = localStorage.getItem(PIN_HASH_KEY);
    if (existing) return existing;
    const defaultHash = await hashPin(DEFAULT_PIN);
    localStorage.setItem(PIN_HASH_KEY, defaultHash);
    return defaultHash;
  } catch {
    return hashPin(DEFAULT_PIN);
  }
}

export async function verifyPin(pin: string): Promise<boolean> {
  const trimmed = pin.trim();
  if (!trimmed) return false;
  const [candidate, stored] = await Promise.all([hashPin(trimmed), getStoredPinHash()]);
  return candidate === stored;
}

export async function changePin(
  currentPin: string,
  newPin: string
): Promise<{ ok: boolean; error?: string }> {
  const validCurrent = await verifyPin(currentPin);
  if (!validCurrent) {
    return { ok: false, error: 'Le code PIN actuel est incorrect.' };
  }
  const cleanNext = newPin.trim();
  if (!isValidPinFormat(cleanNext)) {
    return { ok: false, error: 'Le nouveau code PIN doit contenir entre 4 et 8 chiffres.' };
  }
  const nextHash = await hashPin(cleanNext);
  try {
    localStorage.setItem(PIN_HASH_KEY, nextHash);
  } catch {
    return { ok: false, error: 'Impossible d’enregistrer le code PIN sur cet appareil.' };
  }
  return { ok: true };
}

export function isPinLockEnabled(): boolean {
  try {
    const raw = localStorage.getItem(PIN_LOCK_ENABLED_KEY);
    return raw === null ? true : raw === 'true';
  } catch {
    return true;
  }
}

export function setPinLockEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(PIN_LOCK_ENABLED_KEY, enabled ? 'true' : 'false');
  } catch {
    // Ignore storage quota restrictions
  }
}

export function getSessionPinUnlocked(): boolean {
  try {
    return sessionStorage.getItem(PIN_UNLOCKED_SESSION_KEY) === 'true';
  } catch {
    return false;
  }
}

export function setSessionPinUnlocked(unlocked: boolean): void {
  try {
    if (unlocked) {
      sessionStorage.setItem(PIN_UNLOCKED_SESSION_KEY, 'true');
    } else {
      sessionStorage.removeItem(PIN_UNLOCKED_SESSION_KEY);
    }
  } catch {
    // Ignore storage restrictions
  }
}
