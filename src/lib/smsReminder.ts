import { auth } from './firebase';
import { ActiveStay, SimpleSettings } from './simpleStore';

export interface SmsGatewayStatus {
  configured: boolean;
  provider: 'twilio' | 'webhook' | 'none';
}

export const DEFAULT_SMS_TEMPLATE =
  '{hotel} : Bonjour {client}, il reste {minutes} min pour la Ch. {chambre} (fin à {heure_fin}). Merci de prévenir la réception pour prolonger.';

export function buildSmsReminderMessage(params: {
  template?: string;
  hotelName: string;
  stay: Pick<ActiveStay, 'roomNumber' | 'guestName'>;
  minutesLeft: number;
  endTimeLabel: string;
  guestPassUrl?: string;
}): string {
  const tpl = (params.template || '').trim() || DEFAULT_SMS_TEMPLATE;
  const guest =
    params.stay.guestName && params.stay.guestName !== 'Client de passage'
      ? params.stay.guestName
      : 'client';
  let msg = tpl
    .replaceAll('{hotel}', params.hotelName || 'Notre hôtel')
    .replaceAll('{chambre}', params.stay.roomNumber)
    .replaceAll('{client}', guest)
    .replaceAll('{minutes}', String(Math.max(1, params.minutesLeft)))
    .replaceAll('{heure_fin}', params.endTimeLabel);

  if (tpl.includes('{lien}')) {
    msg = msg.replaceAll('{lien}', params.guestPassUrl || '');
  } else if (params.guestPassUrl) {
    msg = `${msg} ${params.guestPassUrl}`;
  }
  return msg.replace(/\s+/g, ' ').trim().slice(0, 480);
}

/** Native mobile fallback link (`sms:+225...`) that opens the phone's SMS app pre-filled. */
export function buildSmsHref(phone: string, message: string): string {
  const digits = (phone || '').replace(/[^\d+]/g, '');
  const encoded = encodeURIComponent(message || '');
  if (!digits) return `sms:?body=${encoded}`;
  return `sms:${digits}?body=${encoded}`;
}

export async function fetchSmsGatewayStatus(): Promise<SmsGatewayStatus> {
  try {
    const res = await fetch('/api/sms/status', {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) {
      return { configured: false, provider: 'none' };
    }
    const ct = res.headers.get('content-type') || '';
    if (!ct.includes('application/json')) {
      return { configured: false, provider: 'none' };
    }
    const data = (await res.json()) as Partial<SmsGatewayStatus>;
    return {
      configured: Boolean(data.configured),
      provider:
        data.provider === 'twilio' || data.provider === 'webhook' ? data.provider : 'none',
    };
  } catch {
    return { configured: false, provider: 'none' };
  }
}

export async function sendSmsViaGateway(payload: {
  to: string;
  message: string;
  stayId?: string;
  roomNumber?: string;
  isTest?: boolean;
}): Promise<{ ok: true; provider: string } | { ok: false; code: string; message: string }> {
  const cleanTo = (payload.to || '').replace(/[^\d+]/g, '').trim();
  if (cleanTo.replace(/\D/g, '').length < 7) {
    return {
      ok: false,
      code: 'INVALID_PHONE',
      message: 'Numéro de téléphone invalide (minimum 7 chiffres).',
    };
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };
  try {
    const idToken = await auth.currentUser?.getIdToken();
    if (idToken) {
      headers.Authorization = `Bearer ${idToken}`;
    }
  } catch {
    // Server handles optional auth cleanly when unconfigured or offline
  }

  try {
    const res = await fetch('/api/sms/send', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        to: cleanTo,
        message: (payload.message || '').slice(0, 480),
        stayId: payload.stayId,
        roomNumber: payload.roomNumber,
        isTest: Boolean(payload.isTest),
      }),
    });

    const ct = res.headers.get('content-type') || '';
    if (!ct.includes('application/json')) {
      return {
        ok: false,
        code: 'NO_BACKEND',
        message:
          'Serveur SMS indisponible sur cet hébergement. Utilisez le bouton SMS manuel ou configurez la passerelle serveur.',
      };
    }

    const body = (await res.json()) as {
      ok?: boolean;
      provider?: string;
      error?: string;
      message?: string;
    };

    if (!res.ok) {
      return {
        ok: false,
        code: body.error || `HTTP_${res.status}`,
        message:
          body.message ||
          'Passerelle SMS non configurée ou refusée par le fournisseur.',
      };
    }
    return { ok: true, provider: body.provider || 'sms' };
  } catch {
    return {
      ok: false,
      code: 'NETWORK_ERROR',
      message: 'Impossible de joindre le serveur SMS. Vérifiez la connexion internet.',
    };
  }
}

export function getSmsLeadMinutes(settings: SimpleSettings): number {
  const n = Number(settings.smsReminder?.leadMinutes ?? settings.preAlertMinutes ?? 10);
  if (!Number.isFinite(n)) return 10;
  return Math.max(1, Math.min(120, Math.round(n)));
}
