import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

// Simple in-memory rate limiting per IP & recipient to prevent SMS abuse
const ipWindowMap = new Map<string, { count: number; resetAt: number }>();
const recipientCooldownMap = new Map<string, number>();

function isRateLimited(ip: string, toDigits: string, isTest: boolean): string | null {
  const now = Date.now();
  const entry = ipWindowMap.get(ip);
  if (!entry || now > entry.resetAt) {
    ipWindowMap.set(ip, { count: 1, resetAt: now + 60_000 });
  } else {
    if (entry.count >= 20) {
      return 'Trop de SMS envoyés en moins d’une minute. Patientez quelques instants.';
    }
    entry.count += 1;
  }

  const minCooldown = isTest ? 15_000 : 120_000;
  const lastTo = recipientCooldownMap.get(toDigits) || 0;
  if (now - lastTo < minCooldown) {
    return 'Un SMS a déjà été envoyé récemment à ce numéro.';
  }
  recipientCooldownMap.set(toDigits, now);
  return null;
}

function isSafeExternalUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return false;
    const host = u.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function getSmsConfig(): {
  provider: 'twilio' | 'webhook' | 'none';
  twilioSid: string;
  twilioToken: string;
  twilioFrom: string;
  webhookUrl: string;
  webhookToken: string;
} {
  const twilioSid = (process.env.TWILIO_ACCOUNT_SID || '').trim();
  const twilioToken = (process.env.TWILIO_AUTH_TOKEN || '').trim();
  const twilioFrom = (process.env.TWILIO_FROM_NUMBER || '').trim();
  const webhookUrl = (process.env.SMS_WEBHOOK_URL || '').trim();
  const webhookToken = (process.env.SMS_WEBHOOK_TOKEN || '').trim();

  if (twilioSid && twilioToken && twilioFrom) {
    return {
      provider: 'twilio',
      twilioSid,
      twilioToken,
      twilioFrom,
      webhookUrl,
      webhookToken,
    };
  }
  if (webhookUrl && isSafeExternalUrl(webhookUrl)) {
    return {
      provider: 'webhook',
      twilioSid,
      twilioToken,
      twilioFrom,
      webhookUrl,
      webhookToken,
    };
  }
  return {
    provider: 'none',
    twilioSid,
    twilioToken,
    twilioFrom,
    webhookUrl,
    webhookToken,
  };
}

function normalizePhone(raw: string): string {
  const cleaned = String(raw || '').replace(/[^\d+]/g, '').trim();
  if (!cleaned) return '';
  return cleaned.startsWith('+') ? cleaned : `+${cleaned}`;
}

function getFirebaseWebApiKey(): string {
  const fromEnv = (process.env.FIREBASE_API_KEY || '').trim();
  if (fromEnv) return fromEnv;
  try {
    const cfgPath = path.resolve(__dirname, 'firebase-applet-config.json');
    if (fs.existsSync(cfgPath)) {
      const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as { apiKey?: string };
      return String(parsed.apiKey || '').trim();
    }
  } catch {
    // ignore missing config
  }
  return '';
}

async function verifyFirebaseBearerToken(authHeader?: string): Promise<string | null> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const idToken = authHeader.slice(7).trim();
  if (!idToken || idToken.length < 20 || idToken.length > 4096) return null;
  const apiKey = getFirebaseWebApiKey();
  if (!apiKey) return null;
  try {
    const r = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
        signal: AbortSignal.timeout(8_000),
      }
    );
    if (!r.ok) return null;
    const data = (await r.json()) as { users?: { localId?: string }[] };
    const uid = data.users?.[0]?.localId;
    return typeof uid === 'string' && uid.length > 0 ? uid : null;
  } catch {
    return null;
  }
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/sms/status', (_req, res) => {
    const cfg = getSmsConfig();
    res.json({
      configured: cfg.provider !== 'none',
      provider: cfg.provider,
    });
  });

  app.post('/api/sms/send', async (req, res) => {
    const cfg = getSmsConfig();
    if (cfg.provider === 'none') {
      res.status(503).json({
        ok: false,
        error: 'SMS_NOT_CONFIGURED',
        message:
          'Aucune passerelle SMS configurée côté serveur. Ajoutez TWILIO_ACCOUNT_SID / TWILIO_AUTH_TOKEN / TWILIO_FROM_NUMBER ou SMS_WEBHOOK_URL dans les variables d’environnement.',
      });
      return;
    }

    const uid = await verifyFirebaseBearerToken(req.headers.authorization);
    if (!uid) {
      res.status(401).json({
        ok: false,
        error: 'AUTH_REQUIRED',
        message: 'Connectez votre compte Google dans l’application pour envoyer des SMS automatiques.',
      });
      return;
    }

    const body = (req.body || {}) as {
      to?: unknown;
      message?: unknown;
      stayId?: unknown;
      roomNumber?: unknown;
      isTest?: unknown;
    };

    const to = typeof body.to === 'string' ? normalizePhone(body.to) : '';
    const toDigits = to.replace(/\D/g, '');
    const message = typeof body.message === 'string' ? body.message.trim().slice(0, 480) : '';
    const isTest = Boolean(body.isTest);

    if (toDigits.length < 7 || toDigits.length > 16) {
      res.status(400).json({
        ok: false,
        error: 'INVALID_PHONE',
        message: 'Numéro de téléphone invalide (7 à 16 chiffres requis, avec indicatif pays).',
      });
      return;
    }

    if (!message) {
      res.status(400).json({
        ok: false,
        error: 'EMPTY_MESSAGE',
        message: 'Le contenu du SMS est vide.',
      });
      return;
    }

    const clientIp = req.ip || 'unknown';
    const limitErr = isRateLimited(clientIp, toDigits, isTest);
    if (limitErr) {
      res.status(429).json({
        ok: false,
        error: 'RATE_LIMITED',
        message: limitErr,
      });
      return;
    }

    try {
      if (cfg.provider === 'twilio') {
        const endpoint = `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(
          cfg.twilioSid
        )}/Messages.json`;
        const authHeader = Buffer.from(`${cfg.twilioSid}:${cfg.twilioToken}`).toString('base64');
        const form = new URLSearchParams({
          To: to,
          From: cfg.twilioFrom,
          Body: message,
        });

        const upstream = await fetch(endpoint, {
          method: 'POST',
          headers: {
            Authorization: `Basic ${authHeader}`,
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: form.toString(),
          signal: AbortSignal.timeout(12_000),
        });

        if (!upstream.ok) {
          res.status(502).json({
            ok: false,
            error: 'TWILIO_ERROR',
            message: `Refus du fournisseur SMS (HTTP ${upstream.status}). Vérifiez le numéro et vos identifiants Twilio.`,
          });
          return;
        }

        res.json({ ok: true, provider: 'twilio' });
        return;
      }

      // Generic webhook provider (Orange SMS proxy, Termii, Infobip, Make/Zapier, etc.)
      const webhookHeaders: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (cfg.webhookToken) {
        webhookHeaders.Authorization = `Bearer ${cfg.webhookToken}`;
      }
      const upstream = await fetch(cfg.webhookUrl, {
        method: 'POST',
        headers: webhookHeaders,
        body: JSON.stringify({
          to,
          message,
          stayId: typeof body.stayId === 'string' ? body.stayId.slice(0, 64) : undefined,
          roomNumber:
            typeof body.roomNumber === 'string' ? body.roomNumber.slice(0, 16) : undefined,
          isTest,
        }),
        signal: AbortSignal.timeout(12_000),
      });

      if (!upstream.ok) {
        res.status(502).json({
          ok: false,
          error: 'WEBHOOK_ERROR',
          message: `La passerelle SMS a répondu avec une erreur (HTTP ${upstream.status}).`,
        });
        return;
      }

      res.json({ ok: true, provider: 'webhook' });
    } catch {
      res.status(504).json({
        ok: false,
        error: 'GATEWAY_TIMEOUT',
        message: 'Délai dépassé lors de la communication avec le fournisseur SMS.',
      });
    }
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        host: '0.0.0.0',
        port: PORT,
        allowedHosts: true,
        hmr: false,
        ws: false,
        watch: null,
      },
      appType: 'spa',
    });
    // Vite 8 still injects /@vite/client and attempts a WebSocket connection on port 24678
    // even when hmr: false & ws: false. Serve the transformed client with a no-op connect
    // so CSS (updateStyle/removeStyle) and modules work with zero WebSocket errors.
    app.get('/@vite/client', async (_req, res, next) => {
      try {
        const result = await vite.transformRequest('/@vite/client');
        if (!result?.code) {
          next();
          return;
        }
        const patched = result.code
          .replace('async connect(handlers) {', 'async connect() { return;')
          .replace('wsTransport.send(data);', 'return;')
          .replace('ws.send(JSON.stringify(data));', 'ws?.send(JSON.stringify(data));');
        res.type('application/javascript').send(patched);
      } catch {
        next();
      }
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`HOTEL ESCAL server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Server startup failed:', err);
  process.exit(1);
});
