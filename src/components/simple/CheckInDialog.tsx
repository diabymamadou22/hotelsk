import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Clock, Printer, Star, X } from 'lucide-react';
import { unlockAudio } from '../../lib/alarmSound';
import { formatFCFA, formatTimeShort } from '../../lib/format';
import {
  AggregatedClient,
  DURATION_PRESETS,
  FneInvoiceType,
  FneSettings,
  MOBILE_MONEY_OPERATORS,
  PaymentMethodSimple,
  PricingRules,
  SimpleRoom,
  calculateRoomPrice,
  computeAdjustedRoomPrice,
  computeFneTaxBreakdown,
  formatDurationFrench,
  normalizePhoneKey,
} from '../../lib/simpleStore';

export function CheckInDialog({
  open,
  rooms,
  clients = [],
  defaultPaymentMethod = 'Espèces',
  pricingRules,
  fneSettings,
  preselectedRoomId,
  onClose,
  onConfirm,
}: {
  open: boolean;
  rooms: SimpleRoom[];
  clients?: AggregatedClient[];
  defaultPaymentMethod?: PaymentMethodSimple;
  pricingRules?: PricingRules;
  fneSettings?: FneSettings;
  preselectedRoomId: string | null;
  onClose: () => void;
  onConfirm: (payload: {
    room: SimpleRoom;
    guestName: string;
    guestPhone?: string;
    durationMinutes: number;
    durationLabel: string;
    amount: number;
    depositAmount: number;
    paymentMethod: PaymentMethodSimple;
    paymentDetail?: string;
    paymentRef?: string;
    fneInvoiceType?: FneInvoiceType;
    clientNcc?: string;
    notes?: string;
    appliedPricingNote?: string;
    openReceiptAfter: boolean;
  }) => void;
}) {
  const freeRooms = rooms.filter((r) => r.status === 'libre');
  const [roomId, setRoomId] = useState('');
  const [presetId, setPresetId] = useState('2h');
  const [customHours, setCustomHours] = useState('1');
  const [customMinutes, setCustomMinutes] = useState('30');
  const [guestName, setGuestName] = useState('');
  const [guestPhone, setGuestPhone] = useState('');
  const [customAmount, setCustomAmount] = useState('');
  const [customDeposit, setCustomDeposit] = useState('');
  const [notes, setNotes] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethodSimple>(defaultPaymentMethod);
  const [paymentDetail, setPaymentDetail] = useState('Wave');
  const [paymentRef, setPaymentRef] = useState('');
  const [fneInvoiceType, setFneInvoiceType] = useState<FneInvoiceType>(
    fneSettings?.defaultInvoiceType || 'B2C'
  );
  const [clientNcc, setClientNcc] = useState('');
  const [openReceiptAfter, setOpenReceiptAfter] = useState(true);

  useEffect(() => {
    if (!open) return;
    const defaultRoom =
      freeRooms.find((r) => r.id === preselectedRoomId) || freeRooms[0] || rooms[0];
    setRoomId(defaultRoom?.id || '');
    setPresetId('2h');
    setCustomHours('1');
    setCustomMinutes('30');
    setGuestName('');
    setGuestPhone('');
    setCustomAmount('');
    setCustomDeposit('');
    setNotes('');
    setPaymentMethod(defaultPaymentMethod);
    setPaymentDetail('Wave');
    setPaymentRef('');
    setFneInvoiceType(fneSettings?.defaultInvoiceType || 'B2C');
    setClientNcc('');
    setOpenReceiptAfter(true);
  }, [open, preselectedRoomId, defaultPaymentMethod, fneSettings?.defaultInvoiceType]); // eslint-disable-line react-hooks/exhaustive-deps

  const matchedClient = useMemo(() => {
    const key = normalizePhoneKey(guestPhone);
    if (key.length < 6) return null;
    return clients.find((c) => c.phoneKey === key) || null;
  }, [guestPhone, clients]);

  // Auto-fill guest name when typing a known client's phone
  useEffect(() => {
    if (matchedClient && !guestName.trim() && matchedClient.name !== 'Client de passage') {
      setGuestName(matchedClient.name);
    }
  }, [matchedClient]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!open) return null;

  const selectedRoom = rooms.find((r) => r.id === roomId) || freeRooms[0];
  const preset = DURATION_PRESETS.find((p) => p.id === presetId);
  const customTotalMinutes = Math.max(
    1,
    Math.min(
      4320,
      Math.max(0, Number(customHours) || 0) * 60 + Math.max(0, Number(customMinutes) || 0)
    )
  );
  const durationMinutes = presetId === 'custom' ? customTotalMinutes : preset?.minutes || 120;
  const durationLabel =
    presetId === 'custom' ? formatDurationFrench(durationMinutes) : preset?.label || '2 h';

  const baseAutoAmount = calculateRoomPrice(selectedRoom, durationMinutes);
  const pricingAdjusted = computeAdjustedRoomPrice({
    basePrice: baseAutoAmount,
    clientVisits: matchedClient?.visits || 0,
    clientVip: Boolean(matchedClient?.vip),
    rules: pricingRules,
  });
  const autoAmount = pricingAdjusted.finalPrice;
  const displayedAmount = customAmount !== '' ? Math.max(0, Number(customAmount) || 0) : autoAmount;
  const fneTaxPreview = fneSettings?.enabled
    ? computeFneTaxBreakdown(
        displayedAmount,
        fneSettings.taxRatePercent,
        fneSettings.priceIncludesTax
      )
    : null;
  const finalAmount =
    fneSettings?.enabled && !fneSettings.priceIncludesTax && fneTaxPreview
      ? fneTaxPreview.ttc
      : displayedAmount;
  const displayedDeposit =
    customDeposit !== ''
      ? Math.max(0, Math.min(finalAmount, Number(customDeposit) || 0))
      : finalAmount;
  const remaining = Math.max(0, finalAmount - displayedDeposit);

  const now = new Date();
  const projectedEnd = new Date(now.getTime() + durationMinutes * 60 * 1000).toISOString();

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRoom) return;
    unlockAudio();
    const appliedPricingNote =
      pricingAdjusted.appliedRules.length > 0 && customAmount === ''
        ? pricingAdjusted.appliedRules.join(', ')
        : undefined;
    onConfirm({
      room: selectedRoom,
      guestName: guestName.trim() || 'Client de passage',
      ...(guestPhone.trim() ? { guestPhone: guestPhone.trim() } : {}),
      durationMinutes,
      durationLabel,
      amount: finalAmount,
      depositAmount: displayedDeposit,
      paymentMethod,
      ...(paymentMethod === 'Mobile Money' && paymentDetail ? { paymentDetail } : {}),
      ...(paymentMethod === 'Mobile Money' && paymentRef.trim()
        ? { paymentRef: paymentRef.trim().slice(0, 64) }
        : {}),
      ...(fneSettings?.enabled ? { fneInvoiceType } : {}),
      ...(fneSettings?.enabled && clientNcc.trim() ? { clientNcc: clientNcc.trim().toUpperCase() } : {}),
      ...(notes.trim() ? { notes: notes.trim() } : {}),
      ...(appliedPricingNote ? { appliedPricingNote } : {}),
      openReceiptAfter,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#111827]/45 backdrop-blur-xs p-0 sm:p-4 no-print"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-md bg-white border border-[#E5E7EB] rounded-t-3xl sm:rounded-2xl shadow-2xl overflow-hidden max-h-[90dvh] overflow-y-auto app-scroll pb-safe-modal">
        <div className="flex items-start justify-between gap-3 px-4 py-3 border-b border-[#E5E7EB]">
          <div>
            <h2 className="font-display text-lg font-semibold text-[#111827] tracking-tight">
              Nouvelle entrée
            </h2>
            <p className="text-xs text-[#6B7280] mt-0.5">
              Durée exacte, acompte/reste à payer et suivi du client.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-[#6B7280] hover:text-[#111827] hover:bg-[#F6F7F9]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {freeRooms.length === 0 ? (
          <div className="p-8 text-center space-y-4">
            <p className="text-sm text-[#4B5563]">
              Toutes les chambres sont actuellement occupées, en ménage ou hors service.
            </p>
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2.5 rounded-xl bg-[#111827] text-white text-sm font-medium"
            >
              Compris
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="p-5 space-y-4">
            {/* Room selector */}
            <div>
              <label className="block text-xs font-medium text-[#374151] mb-1">Chambre</label>
              <select
                value={selectedRoom?.id || ''}
                onChange={(e) => {
                  setRoomId(e.target.value);
                  setCustomAmount('');
                  setCustomDeposit('');
                }}
                required
                className="w-full h-10 px-3 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-sm font-medium text-[#111827] focus:bg-white focus:border-[#2563EB]"
              >
                {freeRooms.map((r) => (
                  <option key={r.id} value={r.id}>
                    Ch. {r.number} — {r.name} ({formatFCFA(r.rate1h)} / h)
                  </option>
                ))}
              </select>
            </div>

            {/* Duration picker buttons */}
            <div>
              <label className="block text-xs font-medium text-[#374151] mb-1.5">
                Durée du séjour
              </label>
              <div className="grid grid-cols-3 gap-2">
                {DURATION_PRESETS.map((p) => {
                  const active = presetId === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        setPresetId(p.id);
                        setCustomAmount('');
                        setCustomDeposit('');
                      }}
                      className={`h-10 rounded-xl border text-xs sm:text-sm font-semibold transition-all whitespace-nowrap ${
                        active
                          ? 'bg-[#2563EB] border-[#2563EB] text-white shadow-xs'
                          : 'bg-white border-[#E5E7EB] text-[#111827] hover:border-[#94A3B8]'
                      }`}
                    >
                      {p.label}
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => {
                    setPresetId('custom');
                    setCustomAmount('');
                    setCustomDeposit('');
                  }}
                  className={`h-10 rounded-xl border text-xs sm:text-sm font-semibold transition-all whitespace-nowrap ${
                    presetId === 'custom'
                      ? 'bg-[#2563EB] border-[#2563EB] text-white shadow-xs'
                      : 'bg-white border-[#E5E7EB] text-[#111827] hover:border-[#94A3B8]'
                  }`}
                >
                  Temps perso
                </button>
              </div>

              {presetId === 'custom' && (
                <div className="mt-2.5 grid grid-cols-2 gap-2.5 bg-[#F6F7F9] border border-[#E5E7EB] rounded-xl p-3">
                  <div>
                    <label className="block text-[11px] font-medium text-[#4B5563] mb-1">
                      Heures
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={72}
                      value={customHours}
                      onChange={(e) => {
                        setCustomHours(e.target.value);
                        setCustomAmount('');
                        setCustomDeposit('');
                      }}
                      className="w-full h-9 px-3 rounded-lg bg-white border border-[#E5E7EB] text-sm font-mono text-[#111827] tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[#4B5563] mb-1">
                      Minutes
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={59}
                      value={customMinutes}
                      onChange={(e) => {
                        setCustomMinutes(e.target.value);
                        setCustomAmount('');
                        setCustomDeposit('');
                      }}
                      className="w-full h-9 px-3 rounded-lg bg-white border border-[#E5E7EB] text-sm font-mono text-[#111827] tabular-nums"
                    />
                  </div>
                  <p className="col-span-2 text-[11px] text-[#6B7280] tabular-nums">
                    Durée totale : <strong className="text-[#111827]">{durationLabel}</strong> · calcul auto ({formatFCFA(selectedRoom?.rate1h || 0)} / h)
                  </p>
                </div>
              )}
            </div>

            {/* Projected departure time banner */}
            <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-[#EFF6FF] border border-[#BFDBFE]">
              <div className="flex items-center gap-2 text-[#1E40AF]">
                <Clock className="w-4 h-4 shrink-0" />
                <span className="text-xs font-medium">Alerte programmée à</span>
              </div>
              <span className="font-mono text-base font-bold text-[#1D4ED8] tabular-nums">
                {formatTimeShort(projectedEnd)}
              </span>
            </div>

            {/* Optional client info */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#374151] mb-1">
                  Téléphone / WhatsApp
                </label>
                <input
                  type="tel"
                  inputMode="tel"
                  value={guestPhone}
                  onChange={(e) => setGuestPhone(e.target.value)}
                  placeholder="Ex. 2250700000000"
                  maxLength={24}
                  className="w-full h-10 px-3 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-sm font-mono text-[#111827] tabular-nums focus:bg-white focus:border-[#2563EB]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#374151] mb-1">
                  Client (facultatif)
                </label>
                <input
                  type="text"
                  value={guestName}
                  onChange={(e) => setGuestName(e.target.value)}
                  placeholder="Client de passage"
                  maxLength={80}
                  className="w-full h-10 px-3 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-sm text-[#111827] focus:bg-white focus:border-[#2563EB]"
                />
              </div>
            </div>

            {/* Known client VIP / flagged indicator */}
            {matchedClient && (matchedClient.flagged || matchedClient.vip || matchedClient.visits > 0) && (
              <div
                className={`rounded-xl px-3 py-2 text-xs border flex items-start gap-2 ${
                  matchedClient.flagged
                    ? 'bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]'
                    : 'bg-[#EFF6FF] border-[#BFDBFE] text-[#1E40AF]'
                }`}
              >
                {matchedClient.flagged ? (
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#DC2626]" />
                ) : (
                  <Star className="w-4 h-4 shrink-0 mt-0.5 text-[#2563EB]" />
                )}
                <div className="min-w-0">
                  <p className="font-semibold">
                    {matchedClient.flagged
                      ? `Client à surveiller : ${matchedClient.name}`
                      : matchedClient.vip
                      ? `Client VIP · ${matchedClient.visits} passage(s)`
                      : `Client connu · ${matchedClient.visits} passage(s)`}
                  </p>
                  {matchedClient.notes && (
                    <p className="opacity-90 mt-0.5">{matchedClient.notes}</p>
                  )}
                </div>
              </div>
            )}

            {/* Dynamic pricing breakdown notice */}
            {pricingAdjusted.appliedRules.length > 0 && customAmount === '' && (
              <div className="rounded-xl px-3 py-2 bg-[#ECFDF5] border border-[#A7F3D0] text-xs text-[#065F46] flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium">
                  Tarif auto ajusté : {pricingAdjusted.appliedRules.join(' · ')}
                </span>
                <span className="font-mono tabular-nums text-[11px] opacity-85 line-through">
                  {formatFCFA(baseAutoAmount)}
                </span>
              </div>
            )}

            {/* Price, Deposit & Payment method */}
            <div className="grid grid-cols-3 gap-2.5">
              <div>
                <label className="block text-xs font-medium text-[#374151] mb-1">
                  Total (FCFA)
                </label>
                <input
                  type="number"
                  min={0}
                  value={customAmount !== '' ? customAmount : String(autoAmount)}
                  onChange={(e) => setCustomAmount(e.target.value)}
                  className="w-full h-10 px-2.5 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-sm font-mono font-semibold text-[#111827] tabular-nums focus:bg-white focus:border-[#2563EB]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#374151] mb-1">
                  Payé / Acompte
                </label>
                <input
                  type="number"
                  min={0}
                  value={customDeposit !== '' ? customDeposit : String(finalAmount)}
                  onChange={(e) => setCustomDeposit(e.target.value)}
                  className="w-full h-10 px-2.5 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-sm font-mono text-[#111827] tabular-nums focus:bg-white focus:border-[#2563EB]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#374151] mb-1">Paiement</label>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value as PaymentMethodSimple)}
                  className="w-full h-10 px-2 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-xs text-[#111827]"
                >
                  <option value="Espèces">Espèces</option>
                  <option value="Mobile Money">Mobile Money</option>
                  <option value="Carte">Carte</option>
                </select>
              </div>
            </div>

            {paymentMethod === 'Mobile Money' && (
              <div className="space-y-2">
                <div>
                  <label className="block text-xs font-medium text-[#374151] mb-1">
                    Opérateur Mobile Money
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {MOBILE_MONEY_OPERATORS.map((op) => (
                      <button
                        key={op}
                        type="button"
                        onClick={() => setPaymentDetail(op)}
                        className={`h-8 px-2.5 rounded-lg border text-xs font-medium transition-colors ${
                          paymentDetail === op
                            ? 'bg-[#111827] border-[#111827] text-white'
                            : 'bg-[#F6F7F9] border-[#E5E7EB] text-[#374151] hover:bg-[#EFF1F5]'
                        }`}
                      >
                        {op}
                      </button>
                    ))}
                  </div>
                </div>
                <input
                  type="text"
                  value={paymentRef}
                  onChange={(e) => setPaymentRef(e.target.value)}
                  placeholder="Réf. transaction SMS (ex. T2410.1234 — optionnel)"
                  maxLength={64}
                  className="w-full h-9 px-3 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-xs font-mono text-[#111827]"
                />
              </div>
            )}

            {fneSettings?.enabled && (
              <div className="rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] p-3 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#111827]">
                    Facture normalisée FNE
                  </span>
                  {fneTaxPreview && (
                    <span className="text-[11px] font-mono text-[#4B5563] tabular-nums">
                      HT {formatFCFA(fneTaxPreview.ht)} · TVA {fneTaxPreview.taxRatePercent}% ({formatFCFA(fneTaxPreview.tva)})
                      {!fneSettings.priceIncludesTax ? ` · TTC ${formatFCFA(fneTaxPreview.ttc)}` : ''}
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={fneInvoiceType}
                    onChange={(e) => setFneInvoiceType(e.target.value as FneInvoiceType)}
                    aria-label="Type de facture FNE"
                    className="h-9 px-2.5 rounded-lg bg-white border border-[#E5E7EB] text-xs"
                  >
                    <option value="B2C">B2C — Particulier</option>
                    <option value="B2B">B2B — Entreprise</option>
                    <option value="B2G">B2G — État</option>
                    <option value="B2F">B2F — Étranger</option>
                  </select>
                  <input
                    type="text"
                    value={clientNcc}
                    onChange={(e) => setClientNcc(e.target.value.toUpperCase())}
                    placeholder={fneInvoiceType === 'B2B' ? 'NCC client (recommandé)' : 'NCC client (optionnel)'}
                    maxLength={32}
                    className="h-9 px-2.5 rounded-lg bg-white border border-[#E5E7EB] text-xs font-mono uppercase"
                  />
                </div>
              </div>
            )}

            {remaining > 0 && (
              <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-[#FFFBEB] border border-[#FDE68A] text-xs tabular-nums">
                <span className="text-[#92400E]">Acompte encaissé : {formatFCFA(displayedDeposit)}</span>
                <span className="text-[#B45309] font-bold">Reste : {formatFCFA(remaining)}</span>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-[#374151] mb-1">
                Note (facultatif)
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Ex. Caution déposée, demande spéciale…"
                maxLength={140}
                className="w-full h-9 px-3 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-xs text-[#111827]"
              />
            </div>

            {/* Open printable receipt toggle */}
            <label className="flex items-center gap-2.5 text-xs text-[#374151] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={openReceiptAfter}
                onChange={(e) => setOpenReceiptAfter(e.target.checked)}
                className="w-4 h-4 rounded accent-[#2563EB]"
              />
              <Printer className="w-3.5 h-3.5 text-[#6B7280]" />
              <span>Afficher le reçu à imprimer pour le client</span>
            </label>

            <div className="flex items-center justify-between pt-2 border-t border-[#F1F5F9]">
              <span className="text-xs text-[#6B7280] tabular-nums">
                Encaissé : <strong className="text-[#111827] text-sm">{formatFCFA(displayedDeposit)}</strong>
              </span>
              <button
                type="submit"
                className="px-5 h-11 rounded-xl bg-[#111827] text-white text-sm font-semibold hover:bg-[#1F2937] active:scale-[0.99] transition-all whitespace-nowrap"
              >
                Lancer le chrono
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
