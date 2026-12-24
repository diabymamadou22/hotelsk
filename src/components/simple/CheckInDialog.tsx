import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Banknote,
  ChevronDown,
  ChevronUp,
  Clock,
  CreditCard,
  Printer,
  Smartphone,
  Star,
  X,
} from 'lucide-react';
import { unlockAudio } from '../../lib/alarmSound';
import { formatFCFA, formatTimeShort } from '../../lib/format';
import {
  APARTMENT_DURATION_PRESETS,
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
import { loadServicePref, saveServicePref } from '../../lib/servicePrefs';
import { MoneyInput } from './MoneyInput';

const PAYMENT_OPTIONS: {
  value: PaymentMethodSimple;
  label: string;
  shortLabel: string;
  icon: typeof Banknote;
}[] = [
  { value: 'Espèces', label: 'Espèces', shortLabel: 'Espèces', icon: Banknote },
  { value: 'Mobile Money', label: 'Mobile Money', shortLabel: 'Mobile', icon: Smartphone },
  { value: 'Carte', label: 'Carte', shortLabel: 'Carte', icon: CreditCard },
];

export function CheckInDialog({
  open,
  rooms,
  clients = [],
  defaultPaymentMethod = 'Espèces',
  pricingRules,
  fneSettings,
  preselectedRoomId,
  unitTypeFilter,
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
  unitTypeFilter?: 'chambre' | 'appartement';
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
  const scopedRooms = unitTypeFilter
    ? rooms.filter((r) =>
        unitTypeFilter === 'appartement'
          ? r.unitType === 'appartement'
          : r.unitType !== 'appartement'
      )
    : rooms;
  const freeRooms = scopedRooms.filter((r) => r.status === 'libre');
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
  const [showMoreOptions, setShowMoreOptions] = useState(false);

  useEffect(() => {
    if (!open) return;
    const defaultRoom =
      freeRooms.find((r) => r.id === preselectedRoomId) || freeRooms[0] || scopedRooms[0];
    const isAptDefault =
      unitTypeFilter === 'appartement' || defaultRoom?.unitType === 'appartement';
    const pref = loadServicePref(isAptDefault ? 'appartement' : 'chambre');
    const validPresets = isAptDefault ? APARTMENT_DURATION_PRESETS : DURATION_PRESETS;
    const fallbackPreset = isAptDefault ? '12h' : '2h';
    const resolvedPreset =
      pref.presetId &&
      (pref.presetId === 'custom' || validPresets.some((p) => p.id === pref.presetId))
        ? pref.presetId
        : fallbackPreset;
    setRoomId(defaultRoom?.id || '');
    setPresetId(resolvedPreset);
    setCustomHours('1');
    setCustomMinutes('30');
    setGuestName('');
    setGuestPhone('');
    setCustomAmount('');
    setCustomDeposit('');
    setNotes('');
    setPaymentMethod(pref.paymentMethod || defaultPaymentMethod);
    setPaymentDetail(pref.paymentDetail || 'Wave');
    setPaymentRef('');
    setFneInvoiceType(fneSettings?.defaultInvoiceType || 'B2C');
    setClientNcc('');
    setOpenReceiptAfter(true);
    setShowMoreOptions(Boolean(fneSettings?.enabled));
  }, [open, preselectedRoomId]); // eslint-disable-line react-hooks/exhaustive-deps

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

  const selectedRoom = freeRooms.find((r) => r.id === roomId) || freeRooms[0];
  const isApartment = selectedRoom?.unitType === 'appartement';
  const activePresets = isApartment ? APARTMENT_DURATION_PRESETS : DURATION_PRESETS;
  const preset = activePresets.find((p) => p.id === presetId) || (presetId === 'custom' ? undefined : activePresets[0]);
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
    saveServicePref(isApartment ? 'appartement' : 'chambre', {
      presetId,
      paymentMethod,
      ...(paymentMethod === 'Mobile Money' ? { paymentDetail } : {}),
    });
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
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#111827]/45 backdrop-blur-xs p-0 sm:p-4 no-print backdrop-enter"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-md bg-white border border-[#E5E7EB] rounded-t-3xl sm:rounded-2xl shadow-2xl overflow-hidden max-h-[92dvh] flex flex-col pb-safe-modal sm:pb-0 sheet-enter">
        <div className="w-10 h-1 rounded-full bg-[#D1D5DB] mx-auto mt-2.5 mb-0.5 shrink-0 sm:hidden" aria-hidden="true" />
        {/* Sticky modal header */}
        <div className="shrink-0 flex items-center justify-between gap-3 px-4 py-3 border-b border-[#E5E7EB] bg-white">
          <div className="min-w-0">
            <h2 className="font-display text-lg font-semibold text-[#111827] tracking-tight leading-tight">
              {unitTypeFilter === 'appartement'
                ? 'Entrée appartement'
                : unitTypeFilter === 'chambre'
                ? 'Entrée chambre'
                : 'Nouvelle entrée'}
            </h2>
            {selectedRoom && (
              <p className="text-xs text-[#6B7280] mt-0.5 tabular-nums truncate">
                {isApartment ? 'Appart.' : 'Ch.'} {selectedRoom.number} · {durationLabel} · fin {formatTimeShort(projectedEnd)}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="w-10 h-10 rounded-xl flex items-center justify-center text-[#6B7280] hover:text-[#111827] hover:bg-[#F6F7F9] shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {freeRooms.length === 0 ? (
          <div className="p-8 text-center space-y-4">
            <p className="text-sm text-[#4B5563]">
              {unitTypeFilter === 'appartement'
                ? 'Tous les appartements sont actuellement occupés, en ménage ou hors service.'
                : 'Toutes les chambres sont actuellement occupées, en ménage ou hors service.'}
            </p>
            <button
              type="button"
              onClick={onClose}
              className="px-5 h-11 rounded-xl bg-[#111827] text-white text-sm font-medium"
            >
              Compris
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="flex-1 min-h-0 flex flex-col">
            {/* Scrollable form body */}
            <div className="flex-1 min-h-0 overflow-y-auto app-scroll px-4 py-4 space-y-4">
              {/* Room selector */}
              <div>
                <label className="block text-xs font-medium text-[#374151] mb-1">
                  {isApartment ? 'Appartement' : 'Chambre'}
                </label>
                <select
                  value={selectedRoom?.id || ''}
                  onChange={(e) => {
                    const nextRoom = rooms.find((r) => r.id === e.target.value);
                    const nextKey = nextRoom?.unitType === 'appartement' ? 'appartement' : 'chambre';
                    const nextPref = loadServicePref(nextKey);
                    setRoomId(e.target.value);
                    if (nextRoom?.unitType === 'appartement') {
                      const validApt = APARTMENT_DURATION_PRESETS.some(
                        (p) => p.id === nextPref.presetId
                      );
                      setPresetId(validApt && nextPref.presetId ? nextPref.presetId : '12h');
                    } else if (presetId === '12h' || presetId === '1j') {
                      const validRoom = DURATION_PRESETS.some((p) => p.id === nextPref.presetId);
                      setPresetId(validRoom && nextPref.presetId ? nextPref.presetId : '2h');
                    }
                    if (nextPref.paymentMethod) setPaymentMethod(nextPref.paymentMethod);
                    if (nextPref.paymentDetail) setPaymentDetail(nextPref.paymentDetail);
                    setCustomAmount('');
                    setCustomDeposit('');
                  }}
                  required
                  className="w-full h-11 px-3 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-sm font-semibold text-[#111827] focus:bg-white focus:border-[#2563EB]"
                >
                  {freeRooms.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.unitType === 'appartement'
                        ? `Appart. ${r.number} — ${r.name} (2h : ${formatFCFA(r.rate2h)})`
                        : `Ch. ${r.number} — ${r.name} (${formatFCFA(r.rate1h)} / h)`}
                    </option>
                  ))}
                </select>
              </div>

              {/* Duration picker buttons */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-medium text-[#374151]">Durée du séjour</label>
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#1D4ED8] tabular-nums">
                    <Clock className="w-3.5 h-3.5" />
                    Fin {formatTimeShort(projectedEnd)}
                  </span>
                </div>
                <div className={`grid ${isApartment ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-3'} gap-2`}>
                  {activePresets.map((p) => {
                    const active = (preset?.id || presetId) === p.id;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          setPresetId(p.id);
                          setCustomAmount('');
                          setCustomDeposit('');
                        }}
                        className={`h-11 rounded-xl border text-xs sm:text-sm font-semibold transition-all whitespace-nowrap active:scale-[0.98] ${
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
                    className={`h-11 rounded-xl border text-xs sm:text-sm font-semibold transition-all whitespace-nowrap active:scale-[0.98] ${
                      presetId === 'custom'
                        ? 'bg-[#2563EB] border-[#2563EB] text-white shadow-xs'
                        : 'bg-white border-[#E5E7EB] text-[#111827] hover:border-[#94A3B8]'
                    }`}
                  >
                    Perso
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
                        inputMode="numeric"
                        min={0}
                        max={72}
                        value={customHours}
                        onChange={(e) => {
                          setCustomHours(e.target.value);
                          setCustomAmount('');
                          setCustomDeposit('');
                        }}
                        className="w-full h-11 px-3 rounded-xl bg-white border border-[#E5E7EB] text-sm font-mono text-[#111827] tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-[#4B5563] mb-1">
                        Minutes
                      </label>
                      <input
                        type="number"
                        inputMode="numeric"
                        min={0}
                        max={59}
                        value={customMinutes}
                        onChange={(e) => {
                          setCustomMinutes(e.target.value);
                          setCustomAmount('');
                          setCustomDeposit('');
                        }}
                        className="w-full h-11 px-3 rounded-xl bg-white border border-[#E5E7EB] text-sm font-mono text-[#111827] tabular-nums"
                      />
                    </div>
                    <p className="col-span-2 text-[11px] text-[#6B7280] tabular-nums">
                      Durée : <strong className="text-[#111827]">{durationLabel}</strong> · calcul auto ({formatFCFA(selectedRoom?.rate1h || 0)} / h)
                    </p>
                  </div>
                )}
              </div>

              {/* Payment method — 1-tap buttons */}
              <div className="space-y-2.5">
                <div className="grid grid-cols-3 gap-2">
                  {PAYMENT_OPTIONS.map((opt) => {
                    const Icon = opt.icon;
                    const active = paymentMethod === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setPaymentMethod(opt.value)}
                        className={`h-11 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-all whitespace-nowrap active:scale-[0.98] ${
                          active
                            ? 'bg-[#111827] border-[#111827] text-white'
                            : 'bg-[#F6F7F9] border-[#E5E7EB] text-[#374151] hover:bg-[#EFF1F5]'
                        }`}
                      >
                        <Icon className="w-4 h-4 shrink-0" />
                        <span>{opt.shortLabel}</span>
                      </button>
                    );
                  })}
                </div>

                {paymentMethod === 'Mobile Money' && (
                  <div className="space-y-2 bg-[#F9FAFB] border border-[#E5E7EB] rounded-xl p-2.5">
                    <div className="flex flex-wrap gap-1.5">
                      {MOBILE_MONEY_OPERATORS.map((op) => (
                        <button
                          key={op}
                          type="button"
                          onClick={() => setPaymentDetail(op)}
                          className={`h-9 px-3 rounded-lg border text-xs font-semibold transition-colors ${
                            paymentDetail === op
                              ? 'bg-[#111827] border-[#111827] text-white'
                              : 'bg-white border-[#E5E7EB] text-[#374151] hover:bg-[#EFF1F5]'
                          }`}
                        >
                          {op}
                        </button>
                      ))}
                    </div>
                    <input
                      type="text"
                      value={paymentRef}
                      onChange={(e) => setPaymentRef(e.target.value)}
                      placeholder="Réf. transaction SMS (optionnel)"
                      maxLength={64}
                      className="w-full h-10 px-3 rounded-xl bg-white border border-[#E5E7EB] text-xs font-mono text-[#111827]"
                    />
                  </div>
                )}
              </div>

              {/* Amount row */}
              <div>
                <label className="block text-xs font-medium text-[#374151] mb-1">
                  Montant total (FCFA)
                </label>
                <MoneyInput
                  value={customAmount !== '' ? customAmount : String(autoAmount)}
                  onValueChange={(raw) => setCustomAmount(raw)}
                  suffix="FCFA"
                  className="w-full h-11 px-3 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-base font-mono font-bold text-[#111827] tabular-nums focus:bg-white focus:border-[#2563EB]"
                />
                {pricingAdjusted.appliedRules.length > 0 && customAmount === '' && (
                  <p className="text-[11px] text-[#065F46] mt-1 tabular-nums">
                    Tarif auto ajusté : {pricingAdjusted.appliedRules.join(' · ')} (au lieu de{' '}
                    <span className="line-through">{formatFCFA(baseAutoAmount)}</span>)
                  </p>
                )}
              </div>

              {/* Optional client info */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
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
                    className="w-full h-11 px-3 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-sm font-mono text-[#111827] tabular-nums focus:bg-white focus:border-[#2563EB]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#374151] mb-1">
                    Nom client (facultatif)
                  </label>
                  <input
                    type="text"
                    value={guestName}
                    onChange={(e) => setGuestName(e.target.value)}
                    placeholder="Client de passage"
                    maxLength={80}
                    className="w-full h-11 px-3 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-sm text-[#111827] focus:bg-white focus:border-[#2563EB]"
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

              {/* Progressive disclosure for Acompte, Note, FNE */}
              <div className="border-t border-[#F1F5F9] pt-2">
                <button
                  type="button"
                  onClick={() => setShowMoreOptions((prev) => !prev)}
                  className="w-full h-10 px-3 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] text-xs font-semibold text-[#374151] hover:bg-[#F3F4F6] flex items-center justify-between"
                >
                  <span>
                    Acompte, note{fneSettings?.enabled ? ' et FNE' : ''}
                    {remaining > 0 ? ` (Reste ${formatFCFA(remaining)})` : ''}
                  </span>
                  {showMoreOptions ? (
                    <ChevronUp className="w-4 h-4 text-[#6B7280]" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-[#6B7280]" />
                  )}
                </button>

                {showMoreOptions && (
                  <div className="mt-3 space-y-3">
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-xs font-medium text-[#374151]">
                          Payé maintenant / Acompte
                        </label>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setCustomDeposit('')}
                            className="text-[11px] font-semibold text-[#2563EB] hover:underline"
                          >
                            Tout payé
                          </button>
                          <span className="text-[#CBD5E1]">·</span>
                          <button
                            type="button"
                            onClick={() => setCustomDeposit('0')}
                            className="text-[11px] font-semibold text-[#6B7280] hover:underline"
                          >
                            0 F
                          </button>
                        </div>
                      </div>
                      <MoneyInput
                        value={customDeposit !== '' ? customDeposit : String(finalAmount)}
                        onValueChange={(raw) => setCustomDeposit(raw)}
                        suffix="FCFA"
                        className="w-full h-11 px-3 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-sm font-mono text-[#111827] tabular-nums focus:bg-white focus:border-[#2563EB]"
                      />
                    </div>

                    {remaining > 0 && (
                      <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-[#FFFBEB] border border-[#FDE68A] text-xs tabular-nums">
                        <span className="text-[#92400E]">
                          Acompte : {formatFCFA(displayedDeposit)}
                        </span>
                        <span className="text-[#B45309] font-bold">
                          Reste : {formatFCFA(remaining)}
                        </span>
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
                            </span>
                          )}
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <select
                            value={fneInvoiceType}
                            onChange={(e) => setFneInvoiceType(e.target.value as FneInvoiceType)}
                            aria-label="Type de facture FNE"
                            className="h-10 px-2.5 rounded-lg bg-white border border-[#E5E7EB] text-xs"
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
                            placeholder={fneInvoiceType === 'B2B' ? 'NCC client' : 'NCC (optionnel)'}
                            maxLength={32}
                            className="h-10 px-2.5 rounded-lg bg-white border border-[#E5E7EB] text-xs font-mono uppercase"
                          />
                        </div>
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
                        className="w-full h-11 px-3 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-xs text-[#111827]"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Open printable receipt toggle */}
              <label className="flex items-center gap-2.5 text-xs text-[#374151] cursor-pointer select-none py-1">
                <input
                  type="checkbox"
                  checked={openReceiptAfter}
                  onChange={(e) => setOpenReceiptAfter(e.target.checked)}
                  className="w-5 h-5 rounded accent-[#2563EB]"
                />
                <Printer className="w-4 h-4 text-[#6B7280] shrink-0" />
                <span>Afficher le reçu après validation</span>
              </label>
            </div>

            {/* Sticky thumb-zone footer bar */}
            <div className="shrink-0 px-4 py-3 border-t border-[#E5E7EB] bg-white pb-safe-modal flex items-center justify-between gap-3">
              <div className="min-w-0 tabular-nums">
                <p className="text-[11px] text-[#6B7280] leading-none">
                  {remaining > 0 ? 'Acompte encaissé' : 'À encaisser'}
                </p>
                <p className="font-mono text-base font-bold text-[#111827] mt-0.5 truncate">
                  {formatFCFA(displayedDeposit)}
                </p>
              </div>
              <button
                type="submit"
                className="px-5 h-12 rounded-xl bg-[#111827] text-white text-sm font-semibold hover:bg-[#1F2937] active:scale-[0.98] transition-all whitespace-nowrap shrink-0"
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
