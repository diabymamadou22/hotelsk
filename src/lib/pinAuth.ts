export type PinRole = 'super_admin' | 'reception' | 'menage';

export const PIN_ROLE_ORDER: PinRole[] = ['super_admin', 'reception', 'menage'];

export const PIN_ROLE_META: Record<
  PinRole,
  { label: string; displayName: string; uid: string; description: string }
> = {
  super_admin: {
    label: 'Admin',
    displayName: 'Admin',
    uid: 'pin-admin',
    description: 'Accès complet : services, tarifs, caisse, suppressions, statistiques, journal, équipe, codes PIN et sauvegardes.',
  },
  reception: {
    label: 'Caissier',
    displayName: 'Caissier',
    uid: 'pin-reception',
    description: 'Opérations & encaissement : entrées, sorties, prolongations, reçus, caisse du jour et ajout de dépenses. Sans accès aux tarifs ni aux réglages.',
  },
  menage: {
    label: 'Ménage',
    displayName: 'Ménage',
    uid: 'pin-menage',
    description: 'Statuts de nettoyage des chambres uniquement.',
  },
};

const LEGACY_PIN_HASH_KEY = 'lecrin_pin_hash_v1';
const ROLE_PINS_KEY = 'lecrin_role_pins_v1';
const PIN_LOCK_ENABLED_KEY = 'lecrin_pin_lock_enabled_v1';
const PIN_UNLOCKED_SESSION_KEY = 'lecrin_pin_unlocked_session_v1';
const PIN_UNLOCKED_ROLE_KEY = 'lecrin_pin_unlocked_role_v1';
const PIN_SALT = 'lecrin-abidjan-pin-salt-v1:';

const DEFAULT_ROLE_PINS: Record<PinRole, string> = {
  super_admin: '00223',
  reception: '11223',
  menage: '22334',
};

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

async function getStoredRolePinHashes(): Promise<Record<PinRole, string>> {
  let parsed: Partial<Record<PinRole, string>> = {};
  try {
    const raw = localStorage.getItem(ROLE_PINS_KEY);
    if (raw) parsed = JSON.parse(raw) as Partial<Record<PinRole, string>>;
  } catch {
    parsed = {};
  }

  let dirty = false;
  // Seamless migration from single-PIN v1 into Direction (super_admin)
  if (!parsed.super_admin) {
    try {
      const legacy = localStorage.getItem(LEGACY_PIN_HASH_KEY);
      if (legacy) {
        parsed.super_admin = legacy;
        dirty = true;
      }
    } catch {
      // Ignore
    }
  }

  const resolved = {} as Record<PinRole, string>;
  for (const role of PIN_ROLE_ORDER) {
    if (parsed[role]) {
      resolved[role] = parsed[role] as string;
    } else {
      resolved[role] = await hashPin(DEFAULT_ROLE_PINS[role]);
      dirty = true;
    }
  }

  if (dirty) {
    try {
      localStorage.setItem(ROLE_PINS_KEY, JSON.stringify(resolved));
    } catch {
      // Ignore quota restrictions
    }
  }

  return resolved;
}

export async function getStoredPinHash(): Promise<string> {
  const hashes = await getStoredRolePinHashes();
  return hashes.super_admin;
}

export async function verifyPinWithRole(pin: string): Promise<PinRole | null> {
  const trimmed = pin.trim();
  if (!trimmed) return null;
  const [candidate, stored] = await Promise.all([hashPin(trimmed), getStoredRolePinHashes()]);
  for (const role of PIN_ROLE_ORDER) {
    if (candidate === stored[role]) return role;
  }
  return null;
}

export async function verifyPin(pin: string): Promise<boolean> {
  return (await verifyPinWithRole(pin)) !== null;
}

/**
 * Allows changing a role's PIN using either the Direction (super_admin) PIN
 * or the target role's own current PIN. Prevents duplicate PINs across roles.
 */
export async function changeRolePin(
  role: PinRole,
  authorizingPin: string,
  newPin: string
): Promise<{ ok: boolean; error?: string }> {
  const cleanAuth = authorizingPin.trim();
  const cleanNext = newPin.trim();
  if (!cleanAuth) {
    return { ok: false, error: 'Saisissez le code PIN actuel ou celui de l’Admin.' };
  }
  if (!isValidPinFormat(cleanNext)) {
    return { ok: false, error: 'Le nouveau code PIN doit contenir entre 4 et 8 chiffres.' };
  }

  const [authHash, nextHash, stored] = await Promise.all([
    hashPin(cleanAuth),
    hashPin(cleanNext),
    getStoredRolePinHashes(),
  ]);

  const authorized = authHash === stored.super_admin || authHash === stored[role];
  if (!authorized) {
    return {
      ok: false,
      error: `Code d’autorisation incorrect (saisissez le PIN ${PIN_ROLE_META[role].label} actuel ou le PIN Admin).`,
    };
  }

  for (const otherRole of PIN_ROLE_ORDER) {
    if (otherRole !== role && stored[otherRole] === nextHash) {
      return {
        ok: false,
        error: `Ce code est déjà attribué au rôle ${PIN_ROLE_META[otherRole].label}. Choisissez un code distinct.`,
      };
    }
  }

  const updated: Record<PinRole, string> = {
    ...stored,
    [role]: nextHash,
  };
  try {
    localStorage.setItem(ROLE_PINS_KEY, JSON.stringify(updated));
    if (role === 'super_admin') {
      localStorage.setItem(LEGACY_PIN_HASH_KEY, nextHash);
    }
  } catch {
    return { ok: false, error: 'Impossible d’enregistrer ce code PIN sur cet appareil.' };
  }
  return { ok: true };
}

export async function changePin(
  currentPin: string,
  newPin: string
): Promise<{ ok: boolean; error?: string }> {
  return changeRolePin('super_admin', currentPin, newPin);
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

export function getSessionPinRole(): PinRole | null {
  try {
    const raw = sessionStorage.getItem(PIN_UNLOCKED_ROLE_KEY);
    if (raw === 'super_admin' || raw === 'reception' || raw === 'menage') return raw;
    if (sessionStorage.getItem(PIN_UNLOCKED_SESSION_KEY) === 'true') return 'super_admin';
    return null;
  } catch {
    return null;
  }
}

export function setSessionPinRole(role: PinRole | null): void {
  try {
    if (role) {
      sessionStorage.setItem(PIN_UNLOCKED_ROLE_KEY, role);
      sessionStorage.setItem(PIN_UNLOCKED_SESSION_KEY, 'true');
    } else {
      sessionStorage.removeItem(PIN_UNLOCKED_ROLE_KEY);
      sessionStorage.removeItem(PIN_UNLOCKED_SESSION_KEY);
    }
  } catch {
    // Ignore storage restrictions
  }
}

export function getSessionPinUnlocked(): boolean {
  return getSessionPinRole() !== null;
}

export function setSessionPinUnlocked(unlocked: boolean): void {
  setSessionPinRole(unlocked ? getSessionPinRole() || 'super_admin' : null);
}
