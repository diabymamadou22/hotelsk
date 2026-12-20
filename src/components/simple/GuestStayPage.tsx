import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Phone,
  Plus,
  RefreshCw,
  Wifi,
} from 'lucide-react';
import {
  ExtensionPaymentPreference,
  PublicStayPass,
  submitGuestExtensionRequest,
  subscribePublicStayPass,
} from '../../lib/cloudSync';
import { formatFCFA, formatTimeShort, safeId } from '../../lib/format';
import { buildTelHref, formatTimerHMS, getBalanceBreakdown } from '../../lib/simpleStore';

const PAYMENT_OPTIONS: ExtensionPaymentPreference[] = [
  'Espèces',
  'Wave',
  'Orange Money',
  'MTN MoMo',
  'Carte',
];

const PRESET_EXTENSIONS = [
  { minutes: 30, label: '+30 min' },
  { minutes: 60, label: '+1 h' },
  { minutes: 120, label: '+2 h' },
  { minutes: 180, label: '+3 h' },
];

function formatDurationLabel(minutes: number): string {
  if (minutes < 60) return `+${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `+${h} h` : `+${h} h ${m} min`;
}

function computeExtensionPrice(pass: PublicStayPass, minutes: number): number {
  if (minutes === 60 && pass.rate1h > 0) return Math.round(pass.rate1h);
  if (minutes === 120 && pass.rate2h > 0) return Math.round(pass.rate2h);
  if (minutes === 180 && pass.rate3h > 0) return Math.round(pass.rate3h);
  const hourly = pass.rate1h > 0 ? pass.rate1h : pass.rate2h > 0 ? pass.rate2h / 2 : 0;
  return Math.round(((hourly / 60) * minutes) / 100) * 100;
}

function readFallbackPassFromUrl(): PublicStayPass | null {
  if (typeof window === 'undefined') return null;
  const p = new URLSearchParams(window.location.search);
  const roomNumber = p.get('r');
  const endsAt = p.get('en');
  if (!roomNumber || !endsAt) return null;
  const hotelId = p.get('h') || '';
  const passId = p.get('p') || '';
  const rate1h = Math.max(0, Number(p.get('r1')) || 0);
  const rate2h = Math.max(0, Number(p.get('r2')) || Math.round(rate1h * 1.8));
  const rate3h = Math.max(0, Number(p.get('r3')) || Math.round(rate1h * 2.5));
  const amount = Math.max(0, Number(p.get('a')) || 0);
  const depositAmount = p.has('dep') ? Math.max(0, Number(p.get('dep')) || 0) : amount;
  return {
    passId,
    hotelId,
    hotelName: p.get('hn') || 'HOTEL ESCAL',
    ...(p.get('hp') ? { hotelPhone: p.get('hp') || undefined } : {}),
    stayId: '',
    roomNumber,
    roomName: p.get('n') || `Chambre ${roomNumber}`,
    durationLabel: p.get('d') || 'Séjour',
    startedAt: p.get('st') || new Date().toISOString(),
    endsAt,
    rate1h,
    rate2h,
    rate3h,
    amount,
    depositAmount,
    status: 'en_cours',
  };
}

export function GuestStayPage() {
  const params = useMemo(() => {
    if (typeof window === 'undefined') return { hotelId: '', passId: '' };
    const sp = new URLSearchParams(window.location.search);
    return {
      hotelId: sp.get('h') || '',
      passId: sp.get('p') || '',
    };
  }, []);

  const fallbackPass = useMemo(() => readFallbackPassFromUrl(), []);
  const [pass, setPass] = useState<PublicStayPass | null>(fallbackPass);
  const [liveConnected, setLiveConnected] = useState(false);
  const [loading, setLoading] = useState(Boolean(params.hotelId && params.passId));
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [selectedMinutes, setSelectedMinutes] = useState(60);
  const [paymentPref, setPaymentPref] = useState<ExtensionPaymentPreference>('Espèces');
  const [copiedWifi, setCopiedWifi] = useState(false);
  const [sending, setSending] = useState(false);
  const [pendingRequest, setPendingRequest] = useState<{
    label: string;
    extraPrice: number;
    baselineEndsAt: string;
    sentAtMs: number;
  } | null>(null);
  const [feedback, setFeedback] = useState<{
    type: 'ok' | 'pending' | 'err';
    text: string;
  } | null>(null);

  // Live 1-second timer tick
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  // Real-time Firestore listener on this exact receipt QR pass
  useEffect(() => {
    if (!params.hotelId || !params.passId) {
      setLoading(false);
      return;
    }
    const unsub = subscribePublicStayPass(
      params.hotelId,
      params.passId,
      (remote) => {
        setLoading(false);
        if (remote) {
          setPass(remote);
          setLiveConnected(true);
          setPendingRequest((prev) => {
            if (!prev) return null;
            const prevEnd = new Date(prev.baselineEndsAt).getTime();
            const nextEnd = new Date(remote.endsAt).getTime();
            if (nextEnd > prevEnd + 1000) {
              setFeedback({
                type: 'ok',
                text: `Prolongation ${prev.label} acceptée. Votre chronomètre est mis à jour.`,
              });
              return null;
            }
            if (remote.lastExtensionLabel === 'Refusée') {
              setFeedback({
                type: 'err',
                text: 'Votre demande de prolongation a été refusée. Contactez la réception si besoin.',
              });
              return null;
            }
            return prev;
          });
        }
      },
      () => {
        setLoading(false);
        setLiveConnected(false);
      }
    );
    return () => unsub();
  }, [params.hotelId, params.passId]);

  if (loading && !pass) {
    return (
      <div className="min-h-[100dvh] bg-[#0B0D11] text-[#F8F6F1] flex items-center justify-center p-6 pt-safe pb-safe">
        <div className="text-center space-y-3 text-[#B8AEA0]">
          <RefreshCw className="w-6 h-6 animate-spin mx-auto text-[#D6B478]" />
          <p className="text-sm font-medium">Ouverture de votre pass séjour…</p>
        </div>
      </div>
    );
  }

  if (!pass) {
    return (
      <div className="min-h-[100dvh] bg-[#0B0D11] text-[#F8F6F1] flex items-center justify-center p-6 pt-safe pb-safe">
        <div className="max-w-sm w-full bg-[#14171E] border border-white/10 rounded-3xl p-7 text-center space-y-3">
          <AlertTriangle className="w-8 h-8 text-[#D6B478] mx-auto" />
          <h1 className="font-display text-xl font-semibold text-[#F8F6F1]">
            Séjour introuvable
          </h1>
          <p className="text-xs text-[#B8AEA0] leading-relaxed">
            Ce QR code n’est plus actif ou votre séjour est déjà clôturé. Rapprochez-vous de la réception.
          </p>
        </div>
      </div>
    );
  }

  const startMs = new Date(pass.startedAt).getTime();
  const endMs = new Date(pass.endsAt).getTime();
  const totalMs = Math.max(1, endMs - startMs);
  const remainingMs = endMs - nowMs;
  const isFinished = pass.status === 'termine' || pass.status === 'annule';
  const isOverdue = !isFinished && remainingMs <= 0;
  const isEndingSoon = !isFinished && remainingMs > 0 && remainingMs <= 5 * 60 * 1000;
  const progressPct = isFinished
    ? 100
    : isOverdue
    ? 100
    : Math.max(0, Math.min(100, ((nowMs - startMs) / totalMs) * 100));

  const ringRadius = 92;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference * (1 - progressPct / 100);
  const ringStroke = isOverdue
    ? '#EF4444'
    : isEndingSoon
    ? '#F59E0B'
    : isFinished
    ? '#6B7280'
    : '#D6B478';

  const { paid, remaining: balanceDue } = getBalanceBreakdown(pass.amount, pass.depositAmount);
  const canRequestExtension = liveConnected && !isFinished && Boolean(pass.stayId && pass.passId);
  const extraPrice = computeExtensionPrice(pass, selectedMinutes);
  const selectedLabel = formatDurationLabel(selectedMinutes);

  const handleRequestExtension = async () => {
    if (!canRequestExtension || sending) return;
    setSending(true);
    setFeedback(null);
    try {
      await submitGuestExtensionRequest({
        id: safeId('ext'),
        hotelId: pass.hotelId,
        passId: pass.passId,
        stayId: pass.stayId,
        roomNumber: pass.roomNumber,
        roomName: pass.roomName,
        addMinutes: selectedMinutes,
        durationLabel: selectedLabel,
        extraAmount: extraPrice,
        paymentPreference: paymentPref,
      });
      setPendingRequest({
        label: selectedLabel,
        extraPrice,
        baselineEndsAt: pass.endsAt,
        sentAtMs: Date.now(),
      });
      setFeedback({
        type: 'pending',
        text: `Demande ${selectedLabel} (${formatFCFA(extraPrice)}) envoyée à la réception. Cette page se met à jour automatiquement.`,
      });
    } catch {
      setFeedback({
        type: 'err',
        text: 'Impossible d’envoyer la demande pour le moment. Veuillez appeler la réception.',
      });
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="min-h-[100dvh] bg-[#0B0D11] text-[#F8F6F1] py-6 px-4 pt-safe pb-safe px-safe flex flex-col items-center relative overflow-x-hidden">
      {/* Quiet champagne ambient top wash */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 h-72 bg-[radial-gradient(ellipse_at_top,rgba(214,180,120,0.16),transparent_70%)]"
      />

      <div className="relative w-full max-w-md space-y-4">
        {/* Refined boutique header */}
        <header className="flex flex-col items-center text-center gap-1.5 pt-1">
          <div className="w-12 h-12 rounded-full p-0.5 border border-[#D6B478]/40 bg-[#14171E]">
            <img
              src="/pwa-192x192.png"
              alt={pass.hotelName}
              className="w-full h-full rounded-full object-cover"
            />
          </div>
          <p className="font-display text-2xl font-bold tracking-tight text-[#F8F6F1] leading-none pt-0.5">
            {pass.hotelName}
          </p>
          <p className="text-xs text-[#C7B89C] tracking-wide">
            Chambre {pass.roomNumber} · {pass.roomName}
          </p>
        </header>

        {/* Dominant focal anchor: live countdown ring */}
        <section className="rounded-3xl bg-[#14171E] border border-white/10 p-6 text-center space-y-4 shadow-[0_24px_60px_rgba(0,0,0,0.45)]">
          <div className="relative w-52 h-52 mx-auto flex items-center justify-center">
            <svg
              viewBox="0 0 212 212"
              className="absolute inset-0 w-full h-full -rotate-90"
              aria-hidden="true"
            >
              <circle
                cx="106"
                cy="106"
                r={ringRadius}
                fill="none"
                stroke="rgba(255,255,255,0.08)"
                strokeWidth="7"
              />
              <circle
                cx="106"
                cy="106"
                r={ringRadius}
                fill="none"
                stroke={ringStroke}
                strokeWidth="7"
                strokeLinecap="round"
                strokeDasharray={ringCircumference}
                strokeDashoffset={ringOffset}
                className="transition-[stroke-dashoffset,stroke] duration-700"
              />
            </svg>

            <div className="space-y-1">
              <p
                className={`text-xs font-medium tracking-wide ${
                  isOverdue
                    ? 'text-[#FCA5A5]'
                    : isEndingSoon
                    ? 'text-[#FCD34D]'
                    : isFinished
                    ? 'text-[#9CA3AF]'
                    : 'text-[#D6B478]'
                }`}
              >
                {pass.status === 'termine'
                  ? 'Séjour terminé'
                  : pass.status === 'annule'
                  ? 'Séjour annulé'
                  : isOverdue
                  ? 'Temps écoulé'
                  : isEndingSoon
                  ? 'Bientôt la fin'
                  : 'Temps restant'}
              </p>
              <p
                className={`font-mono text-4xl font-bold tracking-tight tabular-nums leading-none ${
                  isOverdue
                    ? 'text-[#FCA5A5]'
                    : isEndingSoon
                    ? 'text-[#FDE68A]'
                    : isFinished
                    ? 'text-[#9CA3AF]'
                    : 'text-[#F8F6F1]'
                }`}
              >
                {isFinished
                  ? '00:00:00'
                  : isOverdue
                  ? `+${formatTimerHMS(Math.abs(remainingMs))}`
                  : formatTimerHMS(remainingMs)}
              </p>
              {!isFinished && (
                <p className="text-[11px] text-[#B8AEA0] tabular-nums pt-0.5">
                  Fin à <strong className="text-[#F8F6F1]">{formatTimeShort(pass.endsAt)}</strong>
                </p>
              )}
            </div>
          </div>

          {!isFinished && (
            <div className="grid grid-cols-2 gap-3 pt-3 border-t border-white/10 text-xs tabular-nums">
              <div className="text-left">
                <p className="text-[11px] text-[#9B9488]">Arrivée</p>
                <p className="font-mono font-semibold text-[#F8F6F1] mt-0.5">
                  {formatTimeShort(pass.startedAt)}
                </p>
              </div>
              <div className="text-right">
                <p className="text-[11px] text-[#9B9488]">Sortie prévue</p>
                <p className="font-mono font-semibold text-[#D6B478] mt-0.5">
                  {formatTimeShort(pass.endsAt)}
                </p>
              </div>
            </div>
          )}

          {pass.lastExtensionLabel && pass.lastExtensionLabel !== 'Refusée' && (
            <div className="rounded-xl border border-[#22C55E]/30 bg-[#16A34A]/15 px-3.5 py-2 text-xs font-medium text-[#BBF7D0]">
              Dernier ajout validé : {pass.lastExtensionLabel}
              {typeof pass.lastExtensionAmount === 'number' && pass.lastExtensionAmount > 0
                ? ` (+${formatFCFA(pass.lastExtensionAmount)})`
                : ''}
            </div>
          )}
        </section>

        {/* Self-service time extension */}
        {!isFinished && (
          <section className="rounded-3xl bg-[#14171E] border border-white/10 p-5 space-y-4">
            <div>
              <h2 className="font-display text-lg font-semibold text-[#F8F6F1]">
                Prolonger votre séjour
              </h2>
              <p className="text-xs text-[#9B9488] mt-0.5">
                Choisissez une durée en un geste. La réception valide aussitôt.
              </p>
            </div>

            {canRequestExtension ? (
              <>
                <div className="grid grid-cols-2 gap-2.5">
                  {PRESET_EXTENSIONS.map((opt) => {
                    const price = computeExtensionPrice(pass, opt.minutes);
                    const active = selectedMinutes === opt.minutes;
                    return (
                      <button
                        key={opt.minutes}
                        type="button"
                        onClick={() => setSelectedMinutes(opt.minutes)}
                        className={`min-h-[60px] px-4 py-3 rounded-2xl border text-left transition-all active:scale-[0.98] ${
                          active
                            ? 'bg-[#D6B478]/15 border-[#D6B478] text-[#F8F6F1]'
                            : 'bg-white/[0.03] border-white/10 text-[#E5E0D8] hover:border-white/25'
                        }`}
                      >
                        <p className="text-sm font-bold leading-tight">{opt.label}</p>
                        <p
                          className={`text-xs font-mono tabular-nums mt-0.5 ${
                            active ? 'text-[#E3C58E]' : 'text-[#9B9488]'
                          }`}
                        >
                          +{formatFCFA(price)}
                        </p>
                      </button>
                    );
                  })}
                </div>

                <label className="block space-y-2 pt-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[#9B9488]">Durée sur mesure</span>
                    <span className="font-mono font-semibold text-[#E3C58E] tabular-nums">
                      {selectedLabel} · +{formatFCFA(extraPrice)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={15}
                    max={360}
                    step={15}
                    value={selectedMinutes}
                    onChange={(e) => setSelectedMinutes(Number(e.target.value))}
                    className="w-full accent-[#D6B478]"
                  />
                </label>

                <div className="space-y-1.5">
                  <p className="text-[11px] font-medium text-[#9B9488]">
                    Comment souhaitez-vous régler ?
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {PAYMENT_OPTIONS.map((opt) => (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => setPaymentPref(opt)}
                        className={`min-h-[36px] px-3 rounded-xl border text-xs font-semibold transition-all ${
                          paymentPref === opt
                            ? 'bg-[#D6B478]/20 border-[#D6B478] text-[#F8F6F1]'
                            : 'bg-white/[0.03] border-white/10 text-[#B8AEA0] hover:border-white/25'
                        }`}
                      >
                        {opt}
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  disabled={sending || Boolean(pendingRequest)}
                  onClick={handleRequestExtension}
                  className="w-full h-13 rounded-2xl bg-[#E3C58E] text-[#0B0D11] text-sm font-bold hover:bg-[#ECD3A3] active:scale-[0.99] inline-flex items-center justify-center gap-2 transition-all disabled:opacity-55"
                >
                  <Plus className="w-4 h-4" />
                  <span>
                    {sending
                      ? 'Envoi en cours…'
                      : pendingRequest
                      ? `Demande ${pendingRequest.label} en attente`
                      : `Demander ${selectedLabel} (+${formatFCFA(extraPrice)})`}
                  </span>
                </button>

                {feedback && (
                  <div
                    className={`rounded-2xl border px-3.5 py-3 text-xs font-medium flex items-start gap-2.5 leading-relaxed ${
                      feedback.type === 'ok'
                        ? 'bg-[#16A34A]/15 border-[#22C55E]/30 text-[#BBF7D0]'
                        : feedback.type === 'pending'
                        ? 'bg-[#D6B478]/12 border-[#D6B478]/35 text-[#F3DFB8]'
                        : 'bg-[#DC2626]/15 border-[#EF4444]/35 text-[#FECACA]'
                    }`}
                  >
                    {feedback.type === 'ok' ? (
                      <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-[#4ADE80]" />
                    ) : feedback.type === 'pending' ? (
                      <Clock className="w-4 h-4 shrink-0 mt-0.5 text-[#D6B478]" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#F87171]" />
                    )}
                    <span>{feedback.text}</span>
                  </div>
                )}
              </>
            ) : (
              <p className="text-xs text-[#F3DFB8] bg-[#D6B478]/10 border border-[#D6B478]/25 rounded-2xl px-4 py-3 leading-relaxed">
                Pour prolonger votre séjour immédiatement, contactez la réception avec le bouton ci-dessous.
              </p>
            )}
          </section>
        )}

        {/* Quiet Wi-Fi card with 1-tap copy */}
        {(pass.wifiName || pass.wifiPassword) && (
          <section className="rounded-3xl bg-[#14171E] border border-[#D6B478]/25 p-5 flex items-center justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-[#D6B478]/12 border border-[#D6B478]/30 flex items-center justify-center shrink-0">
                <Wifi className="w-5 h-5 text-[#D6B478]" />
              </div>
              <div className="min-w-0 text-xs space-y-0.5">
                <p className="text-[11px] font-medium text-[#9B9488]">Wi-Fi de votre séjour</p>
                {pass.wifiName && (
                  <p className="font-semibold text-[#F8F6F1] truncate">{pass.wifiName}</p>
                )}
                {pass.wifiPassword && (
                  <p className="font-mono text-[#E3C58E] truncate">
                    Code : <strong className="font-bold">{pass.wifiPassword}</strong>
                  </p>
                )}
              </div>
            </div>
            {pass.wifiPassword && (
              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(pass.wifiPassword || '');
                    setCopiedWifi(true);
                    setTimeout(() => setCopiedWifi(false), 2000);
                  } catch {
                    // ignore clipboard restriction
                  }
                }}
                className="h-10 px-3.5 rounded-xl bg-[#E3C58E]/15 border border-[#D6B478]/40 text-xs font-semibold text-[#E3C58E] hover:bg-[#E3C58E]/25 inline-flex items-center gap-1.5 shrink-0"
              >
                {copiedWifi ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedWifi ? 'Copié' : 'Copier'}</span>
              </button>
            )}
          </section>
        )}

        {/* Quiet billing summary */}
        <section className="rounded-3xl bg-[#14171E] border border-white/10 p-5 space-y-2.5 text-sm tabular-nums">
          <div className="flex justify-between gap-2">
            <span className="text-[#9B9488]">Durée totale</span>
            <span className="font-semibold text-[#F8F6F1]">{pass.durationLabel}</span>
          </div>
          {pass.extrasSummary && (
            <div className="pt-1 pb-1.5 border-b border-white/10 text-xs space-y-1">
              <p className="text-[#9B9488]">Boissons & extras inclus</p>
              <p className="text-[#E5E0D8] leading-relaxed">{pass.extrasSummary}</p>
            </div>
          )}
          <div className="flex justify-between gap-2">
            <span className="text-[#9B9488]">Montant du séjour</span>
            <span className="font-mono font-bold text-[#F8F6F1]">{formatFCFA(pass.amount)}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-[#9B9488]">Déjà réglé</span>
            <span className="font-mono font-semibold text-[#86EFAC]">{formatFCFA(paid)}</span>
          </div>
          {balanceDue > 0 && (
            <div className="flex justify-between gap-2 pt-2.5 border-t border-white/10">
              <span className="font-semibold text-[#FCA5A5]">Reste à régler</span>
              <span className="font-mono font-bold text-[#FCA5A5]">{formatFCFA(balanceDue)}</span>
            </div>
          )}
        </section>

        {/* Quick call reception */}
        {pass.hotelPhone && (
          <a
            href={buildTelHref(pass.hotelPhone)}
            className="w-full h-12 rounded-2xl bg-white/[0.06] border border-white/15 text-sm font-semibold text-[#F8F6F1] hover:bg-white/10 active:scale-[0.99] inline-flex items-center justify-center gap-2 transition-all"
          >
            <Phone className="w-4 h-4 text-[#D6B478]" />
            <span>Appeler la réception ({pass.hotelPhone})</span>
          </a>
        )}
      </div>
    </div>
  );
}
