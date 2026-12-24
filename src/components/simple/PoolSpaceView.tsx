import React, { useEffect, useMemo, useState } from 'react';
import {
  Banknote,
  CalendarDays,
  Check,
  CreditCard,
  PartyPopper,
  Printer,
  Settings2,
  Smartphone,
  Trash2,
  Users,
  Waves,
} from 'lucide-react';
import { formatDateOnly, formatFCFA, formatSpacedNumber, formatTimeShort } from '../../lib/format';
import {
  DEFAULT_POOL_SPACE_SETTINGS,
  MOBILE_MONEY_OPERATORS,
  PaymentMethodSimple,
  PoolSpaceSettings,
  StayHistoryItem,
  formatPaymentLabel,
  getBalanceBreakdown,
  isSameLocalDay,
} from '../../lib/simpleStore';
import { loadServicePref, saveServicePref } from '../../lib/servicePrefs';
import { AdminDashboardOverview } from './AdminDashboardOverview';
import { MoneyInput } from './MoneyInput';
import { ReceiptData } from './SimpleReceiptModal';

type EntryTab = 'personne' | 'evenement';
type PersonKind = 'piscine' | 'espace';
type EventKind = 'mariage' | 'anniversaire' | 'autre';

const PAYMENT_OPTIONS: {
  value: PaymentMethodSimple;
  shortLabel: string;
  icon: typeof Banknote;
}[] = [
  { value: 'Espèces', shortLabel: 'Espèces', icon: Banknote },
  { value: 'Mobile Money', shortLabel: 'Mobile', icon: Smartphone },
  { value: 'Carte', shortLabel: 'Carte', icon: CreditCard },
];

export const POOL_SPACE_ROOM_CODES = ['PISC', 'ESP', 'EVT'] as const;

export function PoolSpaceView({
  history,
  poolSpace,
  defaultPaymentMethod,
  nowMs,
  isManager,
  onSavePoolSpace,
  onRecordEntry,
  onSettleHistoryItem,
  onDeleteHistoryItem,
  onOpenReceipt,
  onOpenCash,
}: {
  history: StayHistoryItem[];
  poolSpace?: PoolSpaceSettings;
  defaultPaymentMethod: PaymentMethodSimple;
  nowMs: number;
  isManager: boolean;
  onSavePoolSpace: (next: PoolSpaceSettings) => void;
  onRecordEntry: (params: {
    roomNumber: 'PISC' | 'ESP' | 'EVT';
    roomName: string;
    guestName: string;
    guestPhone?: string;
    durationLabel: string;
    amount: number;
    depositAmount: number;
    paymentMethod: PaymentMethodSimple;
    paymentDetail?: string;
    paymentRef?: string;
    notes?: string;
    openReceiptAfter: boolean;
  }) => void;
  onSettleHistoryItem: (id: string) => void;
  onDeleteHistoryItem: (id: string) => void;
  onOpenReceipt: (receipt: ReceiptData) => void;
  onOpenCash?: () => void;
}) {
  const prices: PoolSpaceSettings = useMemo(
    () => ({
      poolPerPerson: poolSpace?.poolPerPerson ?? DEFAULT_POOL_SPACE_SETTINGS.poolPerPerson,
      spaceEntryPerPerson:
        poolSpace?.spaceEntryPerPerson ?? DEFAULT_POOL_SPACE_SETTINGS.spaceEntryPerPerson,
      weddingPrice: poolSpace?.weddingPrice ?? DEFAULT_POOL_SPACE_SETTINGS.weddingPrice,
      birthdayPrice: poolSpace?.birthdayPrice ?? DEFAULT_POOL_SPACE_SETTINGS.birthdayPrice,
      otherEventPrice: poolSpace?.otherEventPrice ?? DEFAULT_POOL_SPACE_SETTINGS.otherEventPrice,
    }),
    [poolSpace]
  );

  // Collapsible tariff settings
  const [showRates, setShowRates] = useState(false);
  const [ratePool, setRatePool] = useState(String(prices.poolPerPerson));
  const [rateSpace, setRateSpace] = useState(String(prices.spaceEntryPerPerson));
  const [rateWedding, setRateWedding] = useState(String(prices.weddingPrice));
  const [rateBirthday, setRateBirthday] = useState(String(prices.birthdayPrice));
  const [rateOther, setRateOther] = useState(String(prices.otherEventPrice));

  useEffect(() => {
    setRatePool(String(prices.poolPerPerson));
    setRateSpace(String(prices.spaceEntryPerPerson));
    setRateWedding(String(prices.weddingPrice));
    setRateBirthday(String(prices.birthdayPrice));
    setRateOther(String(prices.otherEventPrice));
    setEventPrice((prev) => {
      if (eventDeposit !== '' || eventGuest.trim() !== '') return prev;
      return String(
        eventKind === 'mariage'
          ? prices.weddingPrice
          : eventKind === 'anniversaire'
          ? prices.birthdayPrice
          : prices.otherEventPrice
      );
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    prices.poolPerPerson,
    prices.spaceEntryPerPerson,
    prices.weddingPrice,
    prices.birthdayPrice,
    prices.otherEventPrice,
  ]);

  // Mode
  const [entryTab, setEntryTab] = useState<EntryTab>('personne');

  // Per-person form (initialized from remembered preference)
  const [personKind, setPersonKind] = useState<PersonKind>(
    () => loadServicePref('pool_person').personKind || 'piscine'
  );
  const [qty, setQty] = useState(1);
  const [customUnitPrice, setCustomUnitPrice] = useState('');
  const [personName, setPersonName] = useState('');
  const [personPhone, setPersonPhone] = useState('');
  const [personMethod, setPersonMethod] = useState<PaymentMethodSimple>(
    () => loadServicePref('pool_person').paymentMethod || defaultPaymentMethod
  );
  const [personOperator, setPersonOperator] = useState(
    () => loadServicePref('pool_person').paymentDetail || 'Wave'
  );
  const [personRef, setPersonRef] = useState('');

  // Event form
  const [eventKind, setEventKind] = useState<EventKind>('mariage');
  const [eventDate, setEventDate] = useState(() => {
    const d = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  });
  const [eventGuest, setEventGuest] = useState('');
  const [eventPhone, setEventPhone] = useState('');
  const [eventPrice, setEventPrice] = useState(String(prices.weddingPrice));
  const [eventDeposit, setEventDeposit] = useState('');
  const [eventNotes, setEventNotes] = useState('');
  const [eventMethod, setEventMethod] = useState<PaymentMethodSimple>(
    () => loadServicePref('pool_event').paymentMethod || defaultPaymentMethod
  );
  const [eventOperator, setEventOperator] = useState(
    () => loadServicePref('pool_event').paymentDetail || 'Wave'
  );
  const [eventRef, setEventRef] = useState('');

  const [openReceiptAfter, setOpenReceiptAfter] = useState(true);
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  useEffect(() => {
    if (!loadServicePref('pool_person').paymentMethod) {
      setPersonMethod(defaultPaymentMethod);
    }
    if (!loadServicePref('pool_event').paymentMethod) {
      setEventMethod(defaultPaymentMethod);
    }
  }, [defaultPaymentMethod]);

  // Sync default event price when switching eventKind or saved prices
  const selectEventKind = (kind: EventKind) => {
    setEventKind(kind);
    const preset =
      kind === 'mariage'
        ? prices.weddingPrice
        : kind === 'anniversaire'
        ? prices.birthdayPrice
        : prices.otherEventPrice;
    setEventPrice(String(preset));
    setEventDeposit('');
    setFormError(null);
  };

  const defaultUnitPrice =
    personKind === 'piscine' ? prices.poolPerPerson : prices.spaceEntryPerPerson;
  const activeUnitPrice =
    customUnitPrice !== '' ? Math.max(0, Number(customUnitPrice) || 0) : defaultUnitPrice;
  const totalPersonAmount = activeUnitPrice * Math.max(1, qty);

  const eventTotalAmount = Math.max(0, Number(eventPrice) || 0);
  const eventPaidAmount =
    eventDeposit !== ''
      ? Math.max(0, Math.min(eventTotalAmount, Number(eventDeposit) || 0))
      : eventTotalAmount;
  const eventRemaining = Math.max(0, eventTotalAmount - eventPaidAmount);

  // Filter Pool & Space journal entries from shared history
  const journal = useMemo(
    () =>
      history
        .filter((h) =>
          (POOL_SPACE_ROOM_CODES as readonly string[]).includes(h.roomNumber)
        )
        .sort((a, b) => new Date(b.endedAt).getTime() - new Date(a.endedAt).getTime()),
    [history]
  );

  const kpis = useMemo(() => {
    let todayTotal = 0;
    let todayEntries = 0;
    let pendingBalance = 0;
    let eventsCount = 0;
    for (const h of journal) {
      const { paid, remaining } = getBalanceBreakdown(h.amount, h.depositAmount);
      pendingBalance += remaining;
      if (isSameLocalDay(h.endedAt, nowMs)) {
        todayTotal += paid;
        if (h.roomNumber === 'PISC' || h.roomNumber === 'ESP') {
          const match = h.durationLabel.match(/^(\d+)\s*pers/i);
          todayEntries += match ? Number(match[1]) : 1;
        }
      }
      if (h.roomNumber === 'EVT') eventsCount += 1;
    }
    return { todayTotal, todayEntries, pendingBalance, eventsCount };
  }, [journal, nowMs]);

  const handleSaveRatesSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const next: PoolSpaceSettings = {
      poolPerPerson: Math.max(0, Number(ratePool) || 0),
      spaceEntryPerPerson: Math.max(0, Number(rateSpace) || 0),
      weddingPrice: Math.max(0, Number(rateWedding) || 0),
      birthdayPrice: Math.max(0, Number(rateBirthday) || 0),
      otherEventPrice: Math.max(0, Number(rateOther) || 0),
    };
    onSavePoolSpace(next);
    setCustomUnitPrice('');
    setEventPrice(
      String(
        eventKind === 'mariage'
          ? next.weddingPrice
          : eventKind === 'anniversaire'
          ? next.birthdayPrice
          : next.otherEventPrice
      )
    );
    setShowRates(false);
  };

  const handleSubmitPerson = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const safeQty = Math.max(1, qty);
    if (totalPersonAmount <= 0) {
      setFormError('Indiquez un prix unitaire supérieur à 0 FCFA.');
      return;
    }
    saveServicePref('pool_person', {
      personKind,
      paymentMethod: personMethod,
      ...(personMethod === 'Mobile Money' ? { paymentDetail: personOperator } : {}),
    });
    onRecordEntry({
      roomNumber: personKind === 'piscine' ? 'PISC' : 'ESP',
      roomName: personKind === 'piscine' ? 'Accès piscine' : 'Entrée espace',
      guestName: personName.trim() || 'Client de passage',
      ...(personPhone.trim() ? { guestPhone: personPhone.trim() } : {}),
      durationLabel: `${safeQty} pers. × ${formatSpacedNumber(activeUnitPrice)}`,
      amount: totalPersonAmount,
      depositAmount: totalPersonAmount,
      paymentMethod: personMethod,
      ...(personMethod === 'Mobile Money' ? { paymentDetail: personOperator } : {}),
      ...(personMethod === 'Mobile Money' && personRef.trim()
        ? { paymentRef: personRef.trim().slice(0, 64) }
        : {}),
      openReceiptAfter,
    });
    setQty(1);
    setPersonName('');
    setPersonPhone('');
    setPersonRef('');
    setCustomUnitPrice('');
  };

  const handleSubmitEvent = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!eventGuest.trim()) {
      setFormError('Veuillez saisir le nom du client pour la réservation d’espace.');
      return;
    }
    if (eventTotalAmount <= 0) {
      setFormError('Veuillez indiquer le prix de location de l’espace.');
      return;
    }
    const labelMap: Record<EventKind, string> = {
      mariage: 'Mariage',
      anniversaire: 'Anniversaire',
      autre: 'Événement',
    };
    const niceDate = eventDate
      ? new Date(`${eventDate}T12:00:00`).toLocaleDateString('fr-FR', {
          day: '2-digit',
          month: 'short',
          year: 'numeric',
        })
      : 'Date libre';

    saveServicePref('pool_event', {
      paymentMethod: eventMethod,
      ...(eventMethod === 'Mobile Money' ? { paymentDetail: eventOperator } : {}),
    });
    onRecordEntry({
      roomNumber: 'EVT',
      roomName: labelMap[eventKind],
      guestName: eventGuest.trim(),
      ...(eventPhone.trim() ? { guestPhone: eventPhone.trim() } : {}),
      durationLabel: niceDate,
      amount: eventTotalAmount,
      depositAmount: eventPaidAmount,
      paymentMethod: eventMethod,
      ...(eventMethod === 'Mobile Money' ? { paymentDetail: eventOperator } : {}),
      ...(eventMethod === 'Mobile Money' && eventRef.trim()
        ? { paymentRef: eventRef.trim().slice(0, 64) }
        : {}),
      ...(eventNotes.trim() ? { notes: eventNotes.trim() } : {}),
      openReceiptAfter,
    });
    setEventGuest('');
    setEventPhone('');
    setEventDeposit('');
    setEventNotes('');
    setEventRef('');
  };

  return (
    <div className="space-y-4">
      {/* Header & Tarifs toggle */}
      <div className="flex items-start sm:items-center justify-between gap-2">
        <div className="min-w-0">
          <h2 className="font-display text-xl sm:text-2xl font-semibold text-[#111827] tracking-tight leading-none">
            Piscine &amp; Espace
          </h2>
          <p className="mt-1 text-xs text-[#6B7280] tabular-nums leading-snug">
            Aujourd’hui :{' '}
            <strong className="text-[#111827] whitespace-nowrap">{formatFCFA(kpis.todayTotal)}</strong> ·{' '}
            {kpis.todayEntries} entrée{kpis.todayEntries > 1 ? 's' : ''}
            {kpis.pendingBalance > 0
              ? ` · Reste : ${formatFCFA(kpis.pendingBalance)}`
              : ''}
          </p>
        </div>
        {isManager && (
          <button
            type="button"
            onClick={() => setShowRates((prev) => !prev)}
            className={`h-10 px-3.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
              showRates
                ? 'bg-[#111827] border-[#111827] text-white'
                : 'bg-white border-[#E5E7EB] text-[#111827] hover:bg-[#F9FAFB]'
            }`}
          >
            <Settings2 className="w-4 h-4" />
            <span>Tarifs</span>
          </button>
        )}
      </div>

      {/* Dedicated Piscine & Espace Admin dashboard */}
      {isManager && (
        <AdminDashboardOverview
          serviceFilter="pool"
          history={history}
          rooms={[]}
          nowMs={nowMs}
          onOpenCash={onOpenCash}
        />
      )}

      {/* Collapsible editable tariffs panel (Admin only) */}
      {isManager && showRates && (
        <form
          onSubmit={handleSaveRatesSubmit}
          className="bg-white border border-[#BFDBFE] rounded-2xl p-4 space-y-3 shadow-xs"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-[#111827]">
              Modifier les tarifs Piscine &amp; Espace (FCFA)
            </h3>
            <span className="text-[11px] text-[#6B7280]">Espacement 3 chiffres auto</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
            <div>
              <label className="block text-[11px] font-semibold text-[#1D4ED8] mb-1">
                Accès piscine / pers.
              </label>
              <MoneyInput
                value={ratePool}
                onValueChange={setRatePool}
                placeholder="5 000"
                className="w-full h-10 px-3 rounded-xl bg-[#EFF6FF] border border-[#BFDBFE] text-sm font-mono font-semibold text-[#111827] tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#065F46] mb-1">
                Entrée espace / pers.
              </label>
              <MoneyInput
                value={rateSpace}
                onValueChange={setRateSpace}
                placeholder="2 000"
                className="w-full h-10 px-3 rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] text-sm font-mono font-semibold text-[#111827] tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#111827] mb-1">
                Location Mariage
              </label>
              <MoneyInput
                value={rateWedding}
                onValueChange={setRateWedding}
                placeholder="500 000"
                className="w-full h-10 px-3 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-sm font-mono font-semibold text-[#111827] tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#111827] mb-1">
                Location Anniversaire
              </label>
              <MoneyInput
                value={rateBirthday}
                onValueChange={setRateBirthday}
                placeholder="150 000"
                className="w-full h-10 px-3 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-sm font-mono font-semibold text-[#111827] tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#111827] mb-1">
                Autre événement
              </label>
              <MoneyInput
                value={rateOther}
                onValueChange={setRateOther}
                placeholder="100 000"
                className="w-full h-10 px-3 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-sm font-mono font-semibold text-[#111827] tabular-nums"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowRates(false)}
              className="h-9 px-3.5 rounded-xl border border-[#E5E7EB] text-xs font-medium text-[#4B5563]"
            >
              Annuler
            </button>
            <button
              type="submit"
              className="h-9 px-4 rounded-xl bg-[#111827] text-white text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Check className="w-3.5 h-3.5" />
              <span>Enregistrer les tarifs</span>
            </button>
          </div>
        </form>
      )}

      {/* Main grid: quick sale form + recent journal */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
        {/* Form card */}
        <section className="lg:col-span-3 bg-white border border-[#E5E7EB] rounded-2xl p-4 sm:p-5 space-y-4">
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#F3F4F6] border border-[#E5E7EB]">
            <button
              type="button"
              onClick={() => {
                setEntryTab('personne');
                setFormError(null);
              }}
              className={`h-10 px-2 rounded-lg text-[11px] sm:text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-all ${
                entryTab === 'personne'
                  ? 'bg-white text-[#111827] shadow-xs'
                  : 'text-[#6B7280] hover:text-[#111827]'
              }`}
            >
              <Waves className="w-4 h-4 text-[#2563EB] shrink-0" />
              <span className="sm:hidden">Par personne</span>
              <span className="hidden sm:inline">Entrée / personne</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setEntryTab('evenement');
                setFormError(null);
              }}
              className={`h-10 px-2 rounded-lg text-[11px] sm:text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-all ${
                entryTab === 'evenement'
                  ? 'bg-white text-[#111827] shadow-xs'
                  : 'text-[#6B7280] hover:text-[#111827]'
              }`}
            >
              <PartyPopper className="w-4 h-4 text-[#D97706] shrink-0" />
              <span>Mariage / Anniv.</span>
            </button>
          </div>

          {formError && (
            <p className="text-xs px-3 py-2 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B]">
              {formError}
            </p>
          )}

          {entryTab === 'personne' ? (
            <form onSubmit={handleSubmitPerson} className="space-y-4">
              {/* Piscine vs Espace simple */}
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setPersonKind('piscine');
                    setCustomUnitPrice('');
                  }}
                  className={`p-3 rounded-xl border text-left transition-all ${
                    personKind === 'piscine'
                      ? 'bg-[#EFF6FF] border-[#2563EB] ring-1 ring-[#2563EB]/20'
                      : 'bg-[#F9FAFB] border-[#E5E7EB] hover:bg-[#F3F4F6]'
                  }`}
                >
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[#111827]">
                    <Waves className="w-4 h-4 text-[#2563EB]" />
                    <span>Accès piscine</span>
                  </div>
                  <p className="mt-1 font-mono text-sm font-bold text-[#1D4ED8] tabular-nums">
                    {formatFCFA(prices.poolPerPerson)}
                  </p>
                  <p className="text-[11px] text-[#6B7280]">par personne</p>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPersonKind('espace');
                    setCustomUnitPrice('');
                  }}
                  className={`p-3 rounded-xl border text-left transition-all ${
                    personKind === 'espace'
                      ? 'bg-[#ECFDF5] border-[#059669] ring-1 ring-[#059669]/20'
                      : 'bg-[#F9FAFB] border-[#E5E7EB] hover:bg-[#F3F4F6]'
                  }`}
                >
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[#111827]">
                    <Users className="w-4 h-4 text-[#059669]" />
                    <span>Entrée espace seul</span>
                  </div>
                  <p className="mt-1 font-mono text-sm font-bold text-[#047857] tabular-nums">
                    {formatFCFA(prices.spaceEntryPerPerson)}
                  </p>
                  <p className="text-[11px] text-[#6B7280]">par personne</p>
                </button>
              </div>

              {/* Quantity stepper + quick buttons */}
              <div className="space-y-2">
                <label className="block text-xs font-medium text-[#374151]">
                  Nombre de personnes
                </label>
                <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                  <div className="flex items-center justify-between border border-[#E5E7EB] rounded-xl bg-[#F9FAFB] overflow-hidden sm:w-auto">
                    <button
                      type="button"
                      onClick={() => setQty((q) => Math.max(1, q - 1))}
                      className="w-12 sm:w-11 h-11 text-lg font-bold text-[#111827] hover:bg-[#E5E7EB]"
                    >
                      −
                    </button>
                    <span className="flex-1 sm:flex-none sm:w-12 text-center font-mono text-base font-bold text-[#111827] tabular-nums">
                      {qty}
                    </span>
                    <button
                      type="button"
                      onClick={() => setQty((q) => Math.min(200, q + 1))}
                      className="w-12 sm:w-11 h-11 text-lg font-bold text-[#111827] hover:bg-[#E5E7EB]"
                    >
                      +
                    </button>
                  </div>
                  <div className="grid grid-cols-5 gap-1.5 w-full sm:w-auto sm:flex">
                    {[1, 2, 4, 5, 10].map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => setQty(n)}
                        className={`h-10 sm:min-w-[40px] px-2 rounded-xl border text-xs font-semibold tabular-nums ${
                          qty === n
                            ? 'bg-[#111827] border-[#111827] text-white'
                            : 'bg-white border-[#E5E7EB] text-[#374151] hover:bg-[#F3F4F6]'
                        }`}
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Editable unit price + guest */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-xs font-medium text-[#374151] mb-1">
                    Prix / pers. (FCFA)
                  </label>
                  <MoneyInput
                    value={customUnitPrice !== '' ? customUnitPrice : String(defaultUnitPrice)}
                    onValueChange={setCustomUnitPrice}
                    suffix="F"
                    className="w-full h-11 px-3 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-sm font-mono font-bold text-[#111827] tabular-nums focus:bg-white focus:border-[#2563EB]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#374151] mb-1">
                    Nom (optionnel)
                  </label>
                  <input
                    type="text"
                    value={personName}
                    onChange={(e) => setPersonName(e.target.value)}
                    placeholder="Client de passage"
                    maxLength={80}
                    className="w-full h-11 px-3 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-sm text-[#111827]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#374151] mb-1">
                    Téléphone (optionnel)
                  </label>
                  <input
                    type="tel"
                    inputMode="tel"
                    value={personPhone}
                    onChange={(e) => setPersonPhone(e.target.value)}
                    placeholder="22507..."
                    maxLength={24}
                    className="w-full h-11 px-3 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-sm font-mono text-[#111827]"
                  />
                </div>
              </div>

              {/* Payment method */}
              <div className="space-y-2">
                <div className="grid grid-cols-3 gap-2">
                  {PAYMENT_OPTIONS.map((opt) => {
                    const Icon = opt.icon;
                    const active = personMethod === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setPersonMethod(opt.value)}
                        className={`h-11 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5 ${
                          active
                            ? 'bg-[#111827] border-[#111827] text-white'
                            : 'bg-[#F6F7F9] border-[#E5E7EB] text-[#374151]'
                        }`}
                      >
                        <Icon className="w-4 h-4 shrink-0" />
                        <span>{opt.shortLabel}</span>
                      </button>
                    );
                  })}
                </div>
                {personMethod === 'Mobile Money' && (
                  <div className="space-y-2 bg-[#F9FAFB] border border-[#E5E7EB] rounded-xl p-2.5">
                    <div className="flex flex-wrap gap-1.5">
                      {MOBILE_MONEY_OPERATORS.map((op) => (
                        <button
                          key={op}
                          type="button"
                          onClick={() => setPersonOperator(op)}
                          className={`h-9 px-3 rounded-lg border text-xs font-semibold ${
                            personOperator === op
                              ? 'bg-[#111827] border-[#111827] text-white'
                              : 'bg-white border-[#E5E7EB] text-[#374151]'
                          }`}
                        >
                          {op}
                        </button>
                      ))}
                    </div>
                    <input
                      type="text"
                      value={personRef}
                      onChange={(e) => setPersonRef(e.target.value)}
                      placeholder="Réf. transaction SMS (optionnel)"
                      maxLength={64}
                      className="w-full h-10 px-3 rounded-xl bg-white border border-[#E5E7EB] text-xs font-mono"
                    />
                  </div>
                )}
              </div>

              <label className="flex items-center gap-2 text-xs text-[#374151] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={openReceiptAfter}
                  onChange={(e) => setOpenReceiptAfter(e.target.checked)}
                  className="w-4 h-4 rounded accent-[#2563EB]"
                />
                <Printer className="w-4 h-4 text-[#6B7280]" />
                <span>Afficher le ticket / reçu après encaissement</span>
              </label>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-2 border-t border-[#F1F5F9]">
                <div className="flex items-baseline justify-between sm:block tabular-nums">
                  <p className="text-[11px] text-[#6B7280]">
                    {qty} × {formatSpacedNumber(activeUnitPrice)} FCFA
                  </p>
                  <p className="font-mono text-lg font-bold text-[#111827] whitespace-nowrap">
                    {formatFCFA(totalPersonAmount)}
                  </p>
                </div>
                <button
                  type="submit"
                  className="w-full sm:w-auto h-12 px-5 rounded-xl bg-[#111827] text-white text-sm font-semibold hover:bg-[#1F2937] active:scale-[0.98] whitespace-nowrap"
                >
                  Encaisser &amp; Reçu
                </button>
              </div>
            </form>
          ) : (
            <form onSubmit={handleSubmitEvent} className="space-y-4">
              {/* Event type selector */}
              <div className="grid grid-cols-3 gap-2">
                {([
                  { id: 'mariage', label: 'Mariage', price: prices.weddingPrice },
                  { id: 'anniversaire', label: 'Anniversaire', price: prices.birthdayPrice },
                  { id: 'autre', label: 'Autre', price: prices.otherEventPrice },
                ] as const).map((ev) => {
                  const active = eventKind === ev.id;
                  return (
                    <button
                      key={ev.id}
                      type="button"
                      onClick={() => selectEventKind(ev.id)}
                      className={`p-2.5 rounded-xl border text-left transition-all ${
                        active
                          ? 'bg-[#FFFBEB] border-[#D97706] ring-1 ring-[#D97706]/20'
                          : 'bg-[#F9FAFB] border-[#E5E7EB] hover:bg-[#F3F4F6]'
                      }`}
                    >
                      <p className="text-xs font-semibold text-[#111827] truncate">{ev.label}</p>
                      <p className="mt-0.5 font-mono text-[11px] font-bold text-[#B45309] tabular-nums truncate">
                        {formatFCFA(ev.price)}
                      </p>
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-medium text-[#374151] mb-1">
                    Nom du client / organisateur
                  </label>
                  <input
                    type="text"
                    required
                    value={eventGuest}
                    onChange={(e) => setEventGuest(e.target.value)}
                    placeholder="Ex. Famille Koné"
                    maxLength={80}
                    className="w-full h-11 px-3 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-sm text-[#111827]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#374151] mb-1">
                    Téléphone / WhatsApp
                  </label>
                  <input
                    type="tel"
                    inputMode="tel"
                    value={eventPhone}
                    onChange={(e) => setEventPhone(e.target.value)}
                    placeholder="22507..."
                    maxLength={24}
                    className="w-full h-11 px-3 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-sm font-mono text-[#111827]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-xs font-medium text-[#374151] mb-1 inline-flex items-center gap-1">
                    <CalendarDays className="w-3.5 h-3.5 text-[#6B7280]" />
                    Date
                  </label>
                  <input
                    type="date"
                    value={eventDate}
                    onChange={(e) => setEventDate(e.target.value)}
                    className="w-full h-11 px-3 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-sm text-[#111827]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#374151] mb-1">
                    Prix location (FCFA)
                  </label>
                  <MoneyInput
                    value={eventPrice}
                    onValueChange={setEventPrice}
                    suffix="F"
                    className="w-full h-11 px-3 rounded-xl bg-[#EFF6FF] border border-[#BFDBFE] text-sm font-mono font-bold text-[#111827] tabular-nums"
                  />
                </div>
                <div>
                  <label className="flex items-center justify-between gap-1 text-xs font-medium text-[#374151] mb-1">
                    <span>Acompte payé</span>
                    <span className="inline-flex items-center gap-1.5 text-[10px] font-semibold">
                      <button
                        type="button"
                        onClick={() => setEventDeposit('')}
                        className="text-[#2563EB] hover:underline"
                      >
                        Tout
                      </button>
                      <button
                        type="button"
                        onClick={() => setEventDeposit('0')}
                        className="text-[#6B7280] hover:underline"
                      >
                        0 F
                      </button>
                    </span>
                  </label>
                  <MoneyInput
                    value={eventDeposit !== '' ? String(eventPaidAmount) : String(eventTotalAmount)}
                    onValueChange={setEventDeposit}
                    suffix="F"
                    className="w-full h-11 px-3 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-sm font-mono font-semibold text-[#111827] tabular-nums"
                  />
                </div>
              </div>

              {eventRemaining > 0 && (
                <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-[#FFFBEB] border border-[#FDE68A] text-xs tabular-nums">
                  <span className="text-[#92400E]">Acompte : {formatFCFA(eventPaidAmount)}</span>
                  <span className="text-[#B45309] font-bold">
                    Reste à payer : {formatFCFA(eventRemaining)}
                  </span>
                </div>
              )}

              {/* Payment method */}
              <div className="space-y-2">
                <div className="grid grid-cols-3 gap-2">
                  {PAYMENT_OPTIONS.map((opt) => {
                    const Icon = opt.icon;
                    const active = eventMethod === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setEventMethod(opt.value)}
                        className={`h-11 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5 ${
                          active
                            ? 'bg-[#111827] border-[#111827] text-white'
                            : 'bg-[#F6F7F9] border-[#E5E7EB] text-[#374151]'
                        }`}
                      >
                        <Icon className="w-4 h-4 shrink-0" />
                        <span>{opt.shortLabel}</span>
                      </button>
                    );
                  })}
                </div>
                {eventMethod === 'Mobile Money' && (
                  <div className="space-y-2 bg-[#F9FAFB] border border-[#E5E7EB] rounded-xl p-2.5">
                    <div className="flex flex-wrap gap-1.5">
                      {MOBILE_MONEY_OPERATORS.map((op) => (
                        <button
                          key={op}
                          type="button"
                          onClick={() => setEventOperator(op)}
                          className={`h-9 px-3 rounded-lg border text-xs font-semibold ${
                            eventOperator === op
                              ? 'bg-[#111827] border-[#111827] text-white'
                              : 'bg-white border-[#E5E7EB] text-[#374151]'
                          }`}
                        >
                          {op}
                        </button>
                      ))}
                    </div>
                    <input
                      type="text"
                      value={eventRef}
                      onChange={(e) => setEventRef(e.target.value)}
                      placeholder="Réf. transaction SMS (optionnel)"
                      maxLength={64}
                      className="w-full h-10 px-3 rounded-xl bg-white border border-[#E5E7EB] text-xs font-mono"
                    />
                  </div>
                )}
              </div>

              <input
                type="text"
                value={eventNotes}
                onChange={(e) => setEventNotes(e.target.value)}
                placeholder="Notes (ex. Chaises, sonorisation, décoration, caution…)"
                maxLength={140}
                className="w-full h-10 px-3 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-xs text-[#111827]"
              />

              <label className="flex items-center gap-2 text-xs text-[#374151] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={openReceiptAfter}
                  onChange={(e) => setOpenReceiptAfter(e.target.checked)}
                  className="w-4 h-4 rounded accent-[#2563EB]"
                />
                <Printer className="w-4 h-4 text-[#6B7280]" />
                <span>Afficher le reçu après enregistrement</span>
              </label>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-2 border-t border-[#F1F5F9]">
                <div className="flex items-baseline justify-between sm:block tabular-nums">
                  <p className="text-[11px] text-[#6B7280]">
                    {eventRemaining > 0 ? 'Acompte encaissé' : 'Total encaissé'}
                  </p>
                  <p className="font-mono text-lg font-bold text-[#111827] whitespace-nowrap">
                    {formatFCFA(eventPaidAmount)}
                  </p>
                </div>
                <button
                  type="submit"
                  className="w-full sm:w-auto h-12 px-5 rounded-xl bg-[#111827] text-white text-sm font-semibold hover:bg-[#1F2937] active:scale-[0.98] whitespace-nowrap"
                >
                  Enregistrer &amp; Reçu
                </button>
              </div>
            </form>
          )}
        </section>

        {/* Journal Piscine & Espace */}
        <section className="lg:col-span-2 bg-white border border-[#E5E7EB] rounded-2xl overflow-hidden flex flex-col">
          <div className="px-4 py-3 border-b border-[#E5E7EB] flex items-center justify-between">
            <h3 className="text-sm font-semibold text-[#111827]">
              Journal Piscine &amp; Espace ({journal.length})
            </h3>
            {kpis.eventsCount > 0 && (
              <span className="text-[11px] font-semibold text-[#B45309] tabular-nums">
                {kpis.eventsCount} év.
              </span>
            )}
          </div>

          {journal.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#6B7280]">
              Aucune entrée piscine ou location d’espace enregistrée pour le moment.
            </div>
          ) : (
            <div className="divide-y divide-[#F1F5F9] max-h-[520px] overflow-y-auto app-scroll">
              {journal.map((h) => {
                const { paid, remaining } = getBalanceBreakdown(h.amount, h.depositAmount);
                const badgeCls =
                  h.roomNumber === 'PISC'
                    ? 'bg-[#EFF6FF] text-[#1D4ED8] border-[#BFDBFE]'
                    : h.roomNumber === 'ESP'
                    ? 'bg-[#ECFDF5] text-[#047857] border-[#A7F3D0]'
                    : 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]';
                return (
                  <div key={h.id} className="px-4 py-3 space-y-1.5 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span
                            className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold ${badgeCls}`}
                          >
                            {h.roomName}
                          </span>
                          <span className="font-semibold text-[#111827] truncate">
                            {h.guestName}
                          </span>
                        </div>
                        <p className="text-[11px] text-[#6B7280] mt-0.5 tabular-nums">
                          {h.durationLabel} · {formatDateOnly(h.endedAt)} {formatTimeShort(h.endedAt)}
                        </p>
                        <p className="text-[11px] text-[#6B7280]">
                          {formatPaymentLabel(h.paymentMethod, h.paymentDetail)}
                          {h.notes ? ` · ${h.notes}` : ''}
                        </p>
                      </div>
                      <div className="text-right shrink-0 tabular-nums">
                        <p className="font-mono font-bold text-[#111827]">
                          {formatFCFA(paid)}
                        </p>
                        {remaining > 0 && (
                          <p className="font-mono text-[10px] font-bold text-[#B45309]">
                            Reste {formatFCFA(remaining)}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-1.5 pt-1">
                      {remaining > 0 && (
                        <button
                          type="button"
                          onClick={() => onSettleHistoryItem(h.id)}
                          className="h-9 sm:h-8 px-3 sm:px-2.5 rounded-lg bg-[#059669] text-white text-[11px] font-semibold hover:bg-[#047857] whitespace-nowrap"
                        >
                          Encaisser solde
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          onOpenReceipt({
                            receiptNumber: h.receiptNumber || `REC-${h.id.slice(-4).toUpperCase()}`,
                            roomNumber: h.roomNumber,
                            roomName: h.roomName,
                            guestName: h.guestName,
                            guestPhone: h.guestPhone,
                            durationLabel: h.durationLabel,
                            startedAt: h.startedAt,
                            endedAt: h.endedAt,
                            amount: h.amount,
                            depositAmount: h.depositAmount,
                            paymentMethod: h.paymentMethod,
                            paymentDetail: h.paymentDetail,
                            paymentRef: h.paymentRef,
                            cashierName: h.cashierName,
                            statusLabel: remaining > 0 ? 'En cours' : 'Terminé',
                          })
                        }
                        aria-label="Voir le reçu"
                        className="h-9 sm:h-8 px-3 sm:px-2.5 rounded-lg border border-[#E5E7EB] bg-white hover:bg-[#F3F4F6] text-[11px] font-medium text-[#374151] inline-flex items-center gap-1 whitespace-nowrap"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        <span>Reçu</span>
                      </button>
                      {isManager &&
                        (confirmDeleteId === h.id ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                onDeleteHistoryItem(h.id);
                                setConfirmDeleteId(null);
                              }}
                              className="h-9 sm:h-8 px-2.5 rounded-lg bg-[#DC2626] text-white text-[11px] font-semibold"
                            >
                              Oui
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="h-9 sm:h-8 px-2.5 rounded-lg border border-[#E5E7EB] bg-white text-[11px] text-[#6B7280]"
                            >
                              Non
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(h.id)}
                            aria-label="Supprimer"
                            className="w-9 h-9 sm:w-8 sm:h-8 rounded-lg flex items-center justify-center text-[#9CA3AF] hover:text-[#DC2626] hover:bg-[#FEF2F2]"
                          >
                            <Trash2 className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                          </button>
                        ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
