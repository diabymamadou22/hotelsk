import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Phone,
  Plus,
  RefreshCw,
} from 'lucide-react';
import {
  PublicStayPass,
  submitGuestExtensionRequest,
  subscribePublicStayPass,
} from '../../lib/cloudSync';
import { formatFCFA, formatTimeShort, safeId } from '../../lib/format';
import { buildTelHref, formatTimerHMS, getBalanceBreakdown } from '../../lib/simpleStore';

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
                text: `Prolongation ${prev.label} acceptée ! Votre chronomètre vient d’être mis à jour.`,
              });
              return null;
            }
            if (remote.lastExtensionLabel === 'Refusée') {
              setFeedback({
                type: 'err',
                text: 'Votre demande de prolongation a été refusée par la réception. Veuillez nous appeler si besoin.',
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
      <div className="min-h-[100dvh] bg-[#F6F7F9] flex items-center justify-center p-6 pt-safe pb-safe">
        <div className="text-center space-y-2 text-[#6B7280]">
          <RefreshCw className="w-6 h-6 animate-spin mx-auto text-[#2563EB]" />
          <p className="text-sm font-medium">Chargement de votre séjour…</p>
        </div>
      </div>
    );
  }

  if (!pass) {
    return (
      <div className="min-h-[100dvh] bg-[#F6F7F9] flex items-center justify-center p-6 pt-safe pb-safe">
        <div className="max-w-sm w-full bg-white border border-[#E5E7EB] rounded-2xl p-6 text-center space-y-3">
          <AlertTriangle className="w-8 h-8 text-[#D97706] mx-auto" />
          <h1 className="font-display text-xl font-semibold text-[#111827]">
            Séjour introuvable
          </h1>
          <p className="text-xs text-[#6B7280]">
            Ce QR code n’est plus valide ou le séjour est déjà clôturé. Veuillez contacter la réception.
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
  const progressPct = isOverdue
    ? 100
    : Math.max(0, Math.min(100, ((nowMs - startMs) / totalMs) * 100));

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
      });
      setPendingRequest({
        label: selectedLabel,
        extraPrice,
        baselineEndsAt: pass.endsAt,
        sentAtMs: Date.now(),
      });
      setFeedback({
        type: 'pending',
        text: `Demande de ${selectedLabel} (${formatFCFA(extraPrice)}) envoyée — en attente de validation par la réception. Cette page se mettra à jour automatiquement.`,
      });
    } catch {
      setFeedback({
        type: 'err',
        text: 'Impossible d’envoyer la demande pour l’instant. Veuillez appeler la réception.',
      });
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="min-h-[100dvh] bg-[#F6F7F9] text-[#111827] py-3 px-2.5 pt-safe pb-safe px-safe flex flex-col items-center">
      <div className="w-full max-w-md space-y-2.5">
        {/* Header */}
        <div className="flex flex-col items-center gap-1 text-center">
          <img
            src="/pwa-192x192.png"
            alt={pass.hotelName}
            className="w-10 h-10 rounded-full object-cover shadow-xs"
          />
          <p className="font-display text-xl font-bold tracking-tight text-[#111827]">
            {pass.hotelName}
          </p>
          <p className="text-xs text-[#6B7280]">
            Ch. {pass.roomNumber} · {pass.roomName}
          </p>
        </div>

        {/* Live countdown card */}
        <section
          className={`bg-white rounded-2xl border-2 p-4 text-center space-y-2.5 shadow-xs ${
            isOverdue
              ? 'border-[#DC2626]'
              : isEndingSoon
              ? 'border-[#F59E0B]'
              : isFinished
              ? 'border-[#E5E7EB]'
              : 'border-[#2563EB]/30'
          }`}
        >
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1 rounded-full bg-[#F3F4F6] text-[#374151]">
            <Clock
              className={`w-3.5 h-3.5 ${
                isOverdue
                  ? 'text-[#DC2626]'
                  : isEndingSoon
                  ? 'text-[#D97706]'
                  : 'text-[#2563EB]'
              }`}
            />
            <span>
              {pass.status === 'termine'
                ? 'Séjour terminé'
                : pass.status === 'annule'
                ? 'Séjour annulé'
                : isOverdue
                ? 'Temps écoulé'
                : isEndingSoon
                ? 'Bientôt la fin'
                : 'Temps restant'}
            </span>
          </div>

          <p
            className={`font-mono text-5xl font-bold tracking-tight tabular-nums ${
              isOverdue
                ? 'text-[#DC2626]'
                : isEndingSoon
                ? 'text-[#D97706]'
                : isFinished
                ? 'text-[#6B7280]'
                : 'text-[#111827]'
            }`}
          >
            {isFinished
              ? '00:00:00'
              : isOverdue
              ? `+${formatTimerHMS(Math.abs(remainingMs))}`
              : formatTimerHMS(remainingMs)}
          </p>

          {!isFinished && (
            <div className="space-y-1.5">
              <div className="h-2 w-full rounded-full bg-[#EFF1F5] overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-700 ${
                    isOverdue ? 'bg-[#DC2626]' : isEndingSoon ? 'bg-[#F59E0B]' : 'bg-[#2563EB]'
                  }`}
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-[11px] text-[#6B7280] tabular-nums">
                <span>Entrée : {formatTimeShort(pass.startedAt)}</span>
                <span className="font-semibold text-[#111827]">
                  Sortie : {formatTimeShort(pass.endsAt)}
                </span>
              </div>
            </div>
          )}

          {pass.lastExtensionLabel && (
            <div className="text-[11px] text-[#059669] bg-[#ECFDF5] border border-[#A7F3D0] rounded-xl px-3 py-1.5 font-medium">
              Dernier ajout pris en compte : {pass.lastExtensionLabel}
              {typeof pass.lastExtensionAmount === 'number' && pass.lastExtensionAmount > 0
                ? ` (+${formatFCFA(pass.lastExtensionAmount)})`
                : ''}
            </div>
          )}
        </section>

        {/* Billing summary */}
        <section className="bg-white border border-[#E5E7EB] rounded-2xl p-4 space-y-2 text-sm tabular-nums">
          <div className="flex justify-between">
            <span className="text-[#6B7280]">Durée totale</span>
            <span className="font-semibold text-[#111827]">{pass.durationLabel}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#6B7280]">Montant total</span>
            <span className="font-bold text-[#111827]">{formatFCFA(pass.amount)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#6B7280]">Déjà payé</span>
            <span className="font-semibold text-[#059669]">{formatFCFA(paid)}</span>
          </div>
          {balanceDue > 0 && (
            <div className="flex justify-between pt-2 border-t border-[#F1F5F9]">
              <span className="font-semibold text-[#DC2626]">Reste à régler à la sortie</span>
              <span className="font-bold text-[#DC2626]">{formatFCFA(balanceDue)}</span>
            </div>
          )}
        </section>

        {/* Self-service time extension */}
        {!isFinished && (
          <section className="bg-white border border-[#E5E7EB] rounded-2xl p-5 space-y-4">
            <div>
              <h2 className="font-display text-lg font-semibold text-[#111827]">
                Ajouter du temps
              </h2>
              <p className="text-xs text-[#6B7280] mt-0.5">
                Prolongez votre séjour en 1 clic. Le supplément sera notifié à la réception et ajouté à votre facture.
              </p>
            </div>

            {canRequestExtension ? (
              <>
                <div className="grid grid-cols-2 gap-2">
                  {PRESET_EXTENSIONS.map((opt) => {
                    const price = computeExtensionPrice(pass, opt.minutes);
                    const active = selectedMinutes === opt.minutes;
                    return (
                      <button
                        key={opt.minutes}
                        type="button"
                        onClick={() => setSelectedMinutes(opt.minutes)}
                        className={`p-3 rounded-xl border text-left transition-colors ${
                          active
                            ? 'bg-[#EFF6FF] border-[#2563EB] text-[#1D4ED8]'
                            : 'bg-[#F9FAFB] border-[#E5E7EB] text-[#111827] hover:bg-[#F3F4F6]'
                        }`}
                      >
                        <p className="text-sm font-bold">{opt.label}</p>
                        <p className="text-xs font-mono tabular-nums opacity-80">
                          +{formatFCFA(price)}
                        </p>
                      </button>
                    );
                  })}
                </div>

                <label className="block space-y-1.5">
                  <div className="flex justify-between text-xs text-[#374151]">
                    <span>Durée personnalisée</span>
                    <span className="font-mono font-semibold tabular-nums">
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
                    className="w-full accent-[#2563EB]"
                  />
                </label>

                <button
                  type="button"
                  disabled={sending || Boolean(pendingRequest)}
                  onClick={handleRequestExtension}
                  className="w-full h-12 rounded-xl bg-[#111827] text-white text-sm font-semibold hover:bg-[#1F2937] inline-flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  <Plus className="w-4 h-4" />
                  <span>
                    {sending
                      ? 'Envoi en cours…'
                      : pendingRequest
                      ? `En attente de validation (${pendingRequest.label})`
                      : `Demander ${selectedLabel} (+${formatFCFA(extraPrice)})`}
                  </span>
                </button>

                {feedback && (
                  <div
                    className={`rounded-xl border px-3.5 py-2.5 text-xs font-medium flex items-start gap-2 ${
                      feedback.type === 'ok'
                        ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]'
                        : feedback.type === 'pending'
                        ? 'bg-[#FFFBEB] border-[#FDE68A] text-[#92400E]'
                        : 'bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]'
                    }`}
                  >
                    {feedback.type === 'ok' ? (
                      <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-[#059669]" />
                    ) : feedback.type === 'pending' ? (
                      <Clock className="w-4 h-4 shrink-0 mt-0.5 text-[#D97706]" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#DC2626]" />
                    )}
                    <span>{feedback.text}</span>
                  </div>
                )}
              </>
            ) : (
              <p className="text-xs text-[#92400E] bg-[#FFFBEB] border border-[#FDE68A] rounded-xl px-3.5 py-2.5">
                L’ajout de temps en ligne nécessite la synchronisation cloud active à la réception. Pour prolonger dès maintenant, appelez la réception ci-dessous.
              </p>
            )}
          </section>
        )}

        {/* Quick call reception */}
        {pass.hotelPhone && (
          <a
            href={buildTelHref(pass.hotelPhone)}
            className="w-full h-11 rounded-xl bg-white border border-[#E5E7EB] text-sm font-semibold text-[#111827] hover:bg-[#F9FAFB] inline-flex items-center justify-center gap-2"
          >
            <Phone className="w-4 h-4 text-[#2563EB]" />
            <span>Appeler la réception ({pass.hotelPhone})</span>
          </a>
        )}
      </div>
    </div>
  );
}
