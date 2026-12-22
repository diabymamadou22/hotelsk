import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, FileDown, MessageCircle, Plus, Printer, Trash2 } from 'lucide-react';
import { formatFCFA, formatTimeShort, safeId } from '../../lib/format';
import { exportCashRegisterPdf } from '../../lib/pdfExport';
import {
  ActiveStay,
  EXPENSE_CATEGORIES,
  ExpenseCategory,
  ExpenseItem,
  PaymentMethodSimple,
  SimpleRoom,
  SimpleSettings,
  StayHistoryItem,
  buildWhatsAppHref,
  formatEntryUnitLabel,
  formatPaymentLabel,
  getBalanceBreakdown,
  isSameLocalDay,
} from '../../lib/simpleStore';
import { ReceiptData } from './SimpleReceiptModal';
import { MoneyInput } from './MoneyInput';

type CashRange = 'today' | 'yesterday' | '7d' | '30d' | 'all';
type ModuleFilter = 'all' | 'chambres' | 'appartements' | 'piscine' | 'nourriture';

const MODULE_LABELS: Record<ModuleFilter, string> = {
  all: 'Tout',
  chambres: 'Chambres',
  appartements: 'Appart.',
  piscine: 'Piscine & Espace',
  nourriture: 'Nourriture',
};

const MODULE_ACTIVE_STYLES: Record<ModuleFilter, string> = {
  all: 'bg-[#111827] border-[#111827] text-white',
  chambres: 'bg-[#2563EB] border-[#2563EB] text-white',
  appartements: 'bg-[#16A34A] border-[#16A34A] text-white',
  piscine: 'bg-[#0891B2] border-[#0891B2] text-white',
  nourriture: 'bg-[#EA580C] border-[#EA580C] text-white',
};

const MODULE_BADGE_STYLES: Record<Exclude<ModuleFilter, 'all'>, { label: string; cls: string }> = {
  chambres: { label: 'Chambre', cls: 'bg-[#EFF6FF] text-[#1D4ED8] border-[#BFDBFE]' },
  appartements: { label: 'Appart.', cls: 'bg-[#F0FDF4] text-[#15803D] border-[#BBF7D0]' },
  piscine: { label: 'Piscine / Espace', cls: 'bg-[#ECFEFF] text-[#0E7490] border-[#A5F3FC]' },
  nourriture: { label: 'Restaurant', cls: 'bg-[#FFF7ED] text-[#C2410C] border-[#FED7AA]' },
};

const RANGE_LABELS: Record<CashRange, string> = {
  today: 'Aujourd’hui',
  yesterday: 'Hier',
  '7d': '7 jours',
  '30d': '30 jours',
  all: 'Tout',
};

function matchesRange(iso: string, range: CashRange, nowMs: number): boolean {
  const t = new Date(iso).getTime();
  if (isNaN(t)) return false;
  if (range === 'today') return isSameLocalDay(iso, nowMs);
  if (range === 'yesterday') return isSameLocalDay(iso, nowMs - 24 * 3600 * 1000);
  if (range === '7d') return nowMs - t <= 7 * 24 * 3600 * 1000;
  if (range === '30d') return nowMs - t <= 30 * 24 * 3600 * 1000;
  return true;
}

function formatEntryWhen(iso: string, range: CashRange): string {
  const time = formatTimeShort(iso);
  if (range === 'today' || range === 'yesterday') return time;
  const d = new Date(iso);
  if (isNaN(d.getTime())) return time;
  const day = d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' });
  return `${day} · ${time}`;
}

export function CashRegisterView({
  history,
  activeStays,
  expenses,
  rooms,
  settings,
  nowMs,
  isManager,
  activeCashierName,
  onAddExpense,
  onDeleteExpense,
  onSettleHistoryItem,
  onOpenReceipt,
  onNotify,
}: {
  history: StayHistoryItem[];
  activeStays: ActiveStay[];
  expenses: ExpenseItem[];
  rooms?: SimpleRoom[];
  settings: SimpleSettings;
  nowMs: number;
  isManager: boolean;
  activeCashierName: string;
  onAddExpense: (item: ExpenseItem) => void;
  onDeleteExpense: (id: string) => void;
  onSettleHistoryItem: (id: string) => void;
  onOpenReceipt: (receipt: ReceiptData) => void;
  onNotify: (msg: string, tone?: 'ok' | 'err' | 'warn') => void;
}) {
  const [range, setRange] = useState<CashRange>('today');
  const [moduleFilter, setModuleFilter] = useState<ModuleFilter>('all');
  const [onlyUnpaid, setOnlyUnpaid] = useState(false);
  const [showExpFormMobile, setShowExpFormMobile] = useState(false);

  // Expense form
  const [expLabel, setExpLabel] = useState('');
  const [expCat, setExpCat] = useState<ExpenseCategory>('Ménage');
  const [expAmount, setExpAmount] = useState('');
  const [expMethod, setExpMethod] = useState<PaymentMethodSimple>('Espèces');

  const apartmentNumbers = useMemo(() => {
    const set = new Set<string>();
    for (const r of rooms || []) {
      if (r.unitType === 'appartement') set.add(r.number);
    }
    return set;
  }, [rooms]);

  const classifyModule = (h: StayHistoryItem): Exclude<ModuleFilter, 'all'> => {
    if (h.roomNumber === 'PISC' || h.roomNumber === 'ESP' || h.roomNumber === 'EVT') {
      return 'piscine';
    }
    if (h.roomNumber === 'REST') return 'nourriture';
    if (apartmentNumbers.has(h.roomNumber)) return 'appartements';
    return 'chambres';
  };

  const rangeSales = useMemo(
    () => history.filter((h) => matchesRange(h.endedAt, range, nowMs)),
    [history, range, nowMs]
  );

  const moduleTotals = useMemo(() => {
    const totals: Record<Exclude<ModuleFilter, 'all'>, number> = {
      chambres: 0,
      appartements: 0,
      piscine: 0,
      nourriture: 0,
    };
    const counts: Record<ModuleFilter, number> = {
      all: rangeSales.length,
      chambres: 0,
      appartements: 0,
      piscine: 0,
      nourriture: 0,
    };
    for (const h of rangeSales) {
      const key = classifyModule(h);
      counts[key] += 1;
      totals[key] += getBalanceBreakdown(h.amount, h.depositAmount).paid;
    }
    return { counts, totals };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rangeSales, apartmentNumbers]);
  const moduleCounts = moduleTotals.counts;

  const filteredSales = useMemo(
    () =>
      moduleFilter === 'all'
        ? rangeSales
        : rangeSales.filter((h) => classifyModule(h) === moduleFilter),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rangeSales, moduleFilter, apartmentNumbers]
  );

  const visibleSales = useMemo(
    () =>
      onlyUnpaid
        ? filteredSales.filter((h) => getBalanceBreakdown(h.amount, h.depositAmount).remaining > 0)
        : filteredSales,
    [filteredSales, onlyUnpaid]
  );

  const filteredExpenses = useMemo(
    () => expenses.filter((e) => matchesRange(e.createdAt, range, nowMs)),
    [expenses, range, nowMs]
  );

  const math = useMemo(() => {
    let cashSales = 0;
    let mobileSales = 0;
    let cardSales = 0;
    let pendingDue = 0;
    let unpaidCount = 0;
    const mobileOps: Record<string, { amount: number; count: number }> = {};

    for (const h of filteredSales) {
      const { paid, remaining } = getBalanceBreakdown(h.amount, h.depositAmount);
      pendingDue += remaining;
      if (remaining > 0) unpaidCount += 1;
      if (h.paymentMethod === 'Mobile Money') {
        mobileSales += paid;
        const op = (h.paymentDetail || 'Non précisé').trim();
        const prev = mobileOps[op] || { amount: 0, count: 0 };
        mobileOps[op] = { amount: prev.amount + paid, count: prev.count + 1 };
      } else if (h.paymentMethod === 'Carte') {
        cardSales += paid;
      } else {
        cashSales += paid;
      }
    }

    const totalExps = filteredExpenses.reduce((acc, e) => acc + e.amount, 0);
    const totalCollected = cashSales + mobileSales + cardSales;
    const netTotal = totalCollected - totalExps;

    return {
      cashSales,
      mobileSales,
      cardSales,
      totalExps,
      totalCollected,
      netTotal,
      pendingDue,
      unpaidCount,
      mobileOps: Object.entries(mobileOps).sort((a, b) => b[1].amount - a[1].amount),
    };
  }, [filteredSales, filteredExpenses]);

  const activeDepositsTotal = useMemo(
    () =>
      activeStays.reduce((acc, s) => acc + getBalanceBreakdown(s.amount, s.depositAmount).paid, 0),
    [activeStays]
  );

  const hotelDigits = (settings.hotelPhone || '').replace(/\D/g, '');
  const periodLabel =
    moduleFilter === 'all'
      ? RANGE_LABELS[range]
      : `${RANGE_LABELS[range]} · ${MODULE_LABELS[moduleFilter]}`;

  const summaryMsg = [
    `Rapport de caisse — ${settings.hotelName} (${periodLabel})`,
    ...(moduleFilter === 'all'
      ? [
          `Chambres : ${formatFCFA(moduleTotals.totals.chambres)} (${moduleCounts.chambres})`,
          `Appartements : ${formatFCFA(moduleTotals.totals.appartements)} (${moduleCounts.appartements})`,
          `Piscine & Espace : ${formatFCFA(moduleTotals.totals.piscine)} (${moduleCounts.piscine})`,
          `Restaurant : ${formatFCFA(moduleTotals.totals.nourriture)} (${moduleCounts.nourriture})`,
        ]
      : []),
    `Encaissements : ${filteredSales.length}`,
    `Espèces : ${formatFCFA(math.cashSales)}`,
    `Mobile Money : ${formatFCFA(math.mobileSales)}${
      math.mobileOps.length > 0
        ? ` (${math.mobileOps.map(([op, info]) => `${op}: ${formatFCFA(info.amount)}`).join(', ')})`
        : ''
    }`,
    `Carte : ${formatFCFA(math.cardSales)}`,
    `Total encaissé : ${formatFCFA(math.totalCollected)}`,
    math.totalExps > 0 ? `Dépenses : -${formatFCFA(math.totalExps)}` : '',
    `Solde net : ${formatFCFA(math.netTotal)}`,
    math.pendingDue > 0 ? `Reste à encaisser : ${formatFCFA(math.pendingDue)}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const waHref =
    hotelDigits.length >= 6
      ? buildWhatsAppHref(settings.hotelPhone, summaryMsg)
      : `https://wa.me/?text=${encodeURIComponent(summaryMsg)}`;

  const totalForBar = Math.max(1, math.totalCollected);
  const cashPct = math.totalCollected > 0 ? Math.round((math.cashSales / totalForBar) * 100) : 0;
  const mobilePct = math.totalCollected > 0 ? Math.round((math.mobileSales / totalForBar) * 100) : 0;
  const cardPct = math.totalCollected > 0 ? Math.max(0, 100 - cashPct - mobilePct) : 0;

  const handleExportPdf = () => {
    try {
      exportCashRegisterPdf({
        settings,
        periodLabel,
        sales: filteredSales,
        activeStays,
        expenses: filteredExpenses,
      });
      onNotify('Rapport de caisse PDF téléchargé.');
    } catch {
      onNotify('Impossible de générer le PDF.', 'err');
    }
  };

  const handleAddExpSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const num = Math.max(0, Math.round(Number(expAmount) || 0));
    if (!expLabel.trim() || num <= 0) return;
    onAddExpense({
      id: safeId('exp'),
      label: expLabel.trim(),
      category: expCat,
      amount: num,
      paymentMethod: expMethod,
      cashierName: activeCashierName,
      createdAt: new Date().toISOString(),
    });
    setExpLabel('');
    setExpAmount('');
    onNotify(`Dépense enregistrée (-${formatFCFA(num)}).`);
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-semibold text-[#111827] tracking-tight leading-none">
            Caisse & Recettes
          </h1>
          <p className="text-xs text-[#6B7280] mt-1">
            Suivi direct des recettes obtenues, dépenses et soldes à encaisser
          </p>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleExportPdf}
            className="h-9 px-3.5 rounded-xl bg-[#111827] text-white text-xs font-semibold hover:bg-[#1F2937] inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <FileDown className="w-3.5 h-3.5" />
            <span>Exporter PDF</span>
          </button>
          <a
            href={waHref}
            target="_blank"
            rel="noopener noreferrer"
            className="h-9 px-3 rounded-xl bg-[#F0FDF4] border border-[#BBF7D0] text-xs font-semibold text-[#15803D] hover:bg-[#DCFCE7] inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <MessageCircle className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">WhatsApp</span>
          </a>
        </div>
      </div>

      {/* Period selector */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 -mx-3 px-3 sm:mx-0 sm:px-0">
        {(['today', 'yesterday', '7d', '30d', 'all'] as const).map((r) => (
          <button
            key={r}
            type="button"
            onClick={() => setRange(r)}
            className={`h-9 sm:h-8 px-3.5 sm:px-3 rounded-lg text-xs font-semibold whitespace-nowrap border transition-colors ${
              range === r
                ? 'bg-[#111827] border-[#111827] text-white'
                : 'bg-white border-[#E5E7EB] text-[#4B5563] hover:text-[#111827]'
            }`}
          >
            {RANGE_LABELS[r]}
          </button>
        ))}
      </div>

      {/* Module filter strip */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 -mx-3 px-3 sm:mx-0 sm:px-0">
        {(['all', 'chambres', 'appartements', 'piscine', 'nourriture'] as const).map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => setModuleFilter(m)}
            className={`h-9 sm:h-8 px-3 rounded-lg text-[11px] font-semibold whitespace-nowrap border inline-flex items-center gap-1.5 transition-colors tabular-nums tap-press ${
              moduleFilter === m
                ? MODULE_ACTIVE_STYLES[m]
                : 'bg-white border-[#E5E7EB] text-[#4B5563] hover:text-[#111827]'
            }`}
          >
            <span>{MODULE_LABELS[m]}</span>
            <span className={moduleFilter === m ? 'opacity-85' : 'text-[#9CA3AF]'}>
              {moduleCounts[m]}
            </span>
          </button>
        ))}
      </div>

      {/* Bilan séparé par service (tap to filter) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
        {([
          { id: 'chambres' as const, label: 'Chambres', bar: 'bg-[#2563EB]', activeBorder: 'border-[#2563EB] ring-1 ring-[#2563EB]/20', text: 'text-[#1D4ED8]' },
          { id: 'appartements' as const, label: 'Appartements', bar: 'bg-[#16A34A]', activeBorder: 'border-[#16A34A] ring-1 ring-[#16A34A]/20', text: 'text-[#15803D]' },
          { id: 'piscine' as const, label: 'Piscine & Espace', bar: 'bg-[#0891B2]', activeBorder: 'border-[#0891B2] ring-1 ring-[#0891B2]/20', text: 'text-[#0E7490]' },
          { id: 'nourriture' as const, label: 'Restaurant', bar: 'bg-[#EA580C]', activeBorder: 'border-[#EA580C] ring-1 ring-[#EA580C]/20', text: 'text-[#C2410C]' },
        ]).map((svc) => {
          const isSelected = moduleFilter === svc.id;
          return (
            <button
              key={svc.id}
              type="button"
              onClick={() => setModuleFilter((prev) => (prev === svc.id ? 'all' : svc.id))}
              className={`relative overflow-hidden bg-white border rounded-xl px-3 py-2.5 text-left tap-press ${
                isSelected ? svc.activeBorder : 'border-[#E5E7EB] hover:border-[#CBD5E1]'
              }`}
            >
              <span className={`absolute top-0 left-0 right-0 h-0.5 ${svc.bar}`} />
              <div className="flex items-center justify-between gap-1">
                <span className={`text-[11px] font-semibold truncate ${svc.text}`}>
                  {svc.label}
                </span>
                <span className="text-[10px] font-medium text-[#6B7280] tabular-nums shrink-0">
                  {moduleCounts[svc.id]}
                </span>
              </div>
              <p className="font-mono text-sm sm:text-base font-bold text-[#111827] mt-0.5 tabular-nums truncate">
                {formatFCFA(moduleTotals.totals[svc.id])}
              </p>
            </button>
          );
        })}
      </div>

      {/* KPI Strip */}
      <div className="bg-white border border-[#E5E7EB] rounded-2xl overflow-hidden">
        <div className="grid grid-cols-2 sm:grid-cols-4 divide-x divide-y sm:divide-y-0 divide-[#E5E7EB]">
          <div className="p-3.5">
            <p className="text-[11px] font-medium text-[#6B7280]">Total encaissé</p>
            <p className="font-mono text-lg sm:text-xl font-bold text-[#059669] mt-0.5 tabular-nums">
              {formatFCFA(math.totalCollected)}
            </p>
            <p className="text-[11px] text-[#6B7280] tabular-nums">
              {filteredSales.length} encaissement{filteredSales.length > 1 ? 's' : ''}
            </p>
          </div>
          <div className="p-3.5">
            <p className="text-[11px] font-medium text-[#6B7280]">Dépenses / sorties</p>
            <p className="font-mono text-lg sm:text-xl font-bold text-[#DC2626] mt-0.5 tabular-nums">
              -{formatFCFA(math.totalExps)}
            </p>
            <p className="text-[11px] text-[#6B7280] tabular-nums">
              {filteredExpenses.length} sortie{filteredExpenses.length > 1 ? 's' : ''}
            </p>
          </div>
          <div className="p-3.5">
            <p className="text-[11px] font-medium text-[#6B7280]">Solde net</p>
            <p
              className={`font-mono text-lg sm:text-xl font-bold mt-0.5 tabular-nums ${
                math.netTotal >= 0 ? 'text-[#111827]' : 'text-[#DC2626]'
              }`}
            >
              {formatFCFA(math.netTotal)}
            </p>
            <p className="text-[11px] text-[#6B7280]">{periodLabel}</p>
          </div>
          <div className="p-3.5">
            <p className="text-[11px] font-medium text-[#6B7280]">Reste à encaisser</p>
            <p
              className={`font-mono text-lg sm:text-xl font-bold mt-0.5 tabular-nums ${
                math.pendingDue > 0 ? 'text-[#B45309]' : 'text-[#111827]'
              }`}
            >
              {formatFCFA(math.pendingDue)}
            </p>
            <p className="text-[11px] text-[#6B7280] tabular-nums">
              {math.unpaidCount > 0
                ? `${math.unpaidCount} séjour(s) impayé(s)`
                : activeDepositsTotal > 0
                ? `En cours : ${formatFCFA(activeDepositsTotal)}`
                : 'Aucun solde en attente'}
            </p>
          </div>
        </div>

        {/* Payment method proportional bar & breakdown */}
        <div className="border-t border-[#E5E7EB] bg-[#F9FAFB] px-4 py-3 space-y-2.5">
          {math.totalCollected > 0 && (
            <div className="h-2 w-full rounded-full bg-[#E5E7EB] overflow-hidden flex">
              {math.cashSales > 0 && (
                <div className="bg-[#059669] h-full" style={{ width: `${cashPct}%` }} />
              )}
              {math.mobileSales > 0 && (
                <div className="bg-[#D97706] h-full" style={{ width: `${mobilePct}%` }} />
              )}
              {math.cardSales > 0 && (
                <div className="bg-[#2563EB] h-full" style={{ width: `${cardPct}%` }} />
              )}
            </div>
          )}
          <div className="grid sm:grid-cols-3 gap-3 text-xs">
            <div className="flex items-baseline justify-between gap-2">
              <span className="font-medium text-[#374151]">
                Espèces <span className="text-[#6B7280] tabular-nums">({cashPct}%)</span>
              </span>
              <span className="font-mono font-semibold text-[#111827] tabular-nums">
                {formatFCFA(math.cashSales)}
              </span>
            </div>
            <div>
              <div className="flex items-baseline justify-between gap-2">
                <span className="font-medium text-[#374151]">
                  Mobile Money <span className="text-[#6B7280] tabular-nums">({mobilePct}%)</span>
                </span>
                <span className="font-mono font-semibold text-[#111827] tabular-nums">
                  {formatFCFA(math.mobileSales)}
                </span>
              </div>
              {math.mobileOps.length > 0 && (
                <p className="text-[11px] text-[#6B7280] mt-0.5 tabular-nums">
                  {math.mobileOps.map(([op, info]) => `${op} ${formatFCFA(info.amount)}`).join(' · ')}
                </p>
              )}
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <span className="font-medium text-[#374151]">
                Carte <span className="text-[#6B7280] tabular-nums">({cardPct}%)</span>
              </span>
              <span className="font-mono font-semibold text-[#111827] tabular-nums">
                {formatFCFA(math.cardSales)}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Two-column ledger */}
      <div className="grid lg:grid-cols-5 gap-4 items-start">
        <section className="lg:col-span-3 bg-white border border-[#E5E7EB] rounded-2xl overflow-hidden">
          <div className="px-4 py-3 border-b border-[#E5E7EB] flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-[#111827]">
              Recettes obtenues ({visibleSales.length})
            </h2>
            {math.unpaidCount > 0 && (
              <button
                type="button"
                onClick={() => setOnlyUnpaid((prev) => !prev)}
                className={`h-7 px-2.5 rounded-lg text-[11px] font-semibold border whitespace-nowrap transition-colors ${
                  onlyUnpaid
                    ? 'bg-[#B45309] border-[#B45309] text-white'
                    : 'bg-[#FFFBEB] border-[#FDE68A] text-[#92400E]'
                }`}
              >
                Restes à payer ({math.unpaidCount})
              </button>
            )}
          </div>

          {activeStays.length > 0 && activeDepositsTotal > 0 && (
            <div className="px-4 py-2 bg-[#F9FAFB] border-b border-[#F1F5F9] text-[11px] text-[#4B5563] tabular-nums">
              Info : {formatFCFA(activeDepositsTotal)} déjà versés en acomptes sur {activeStays.length} séjour{activeStays.length > 1 ? 's' : ''} en cours (seront ajoutés à la sortie).
            </div>
          )}

          {visibleSales.length === 0 ? (
            <div className="p-8 text-center space-y-2.5 text-xs text-[#6B7280]">
              <p>
                {onlyUnpaid
                  ? 'Aucun reste à payer sur cette période.'
                  : 'Aucun encaissement enregistré sur cette période.'}
              </p>
              {onlyUnpaid && (
                <button
                  type="button"
                  onClick={() => setOnlyUnpaid(false)}
                  className="h-9 px-3.5 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-xs font-semibold text-[#111827] hover:bg-[#EFF1F5]"
                >
                  Afficher toutes les recettes
                </button>
              )}
              {!onlyUnpaid && range === 'today' && history.length > 0 && (
                <button
                  type="button"
                  onClick={() => setRange('7d')}
                  className="h-9 px-3.5 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-xs font-semibold text-[#111827] hover:bg-[#EFF1F5]"
                >
                  Voir les 7 derniers jours
                </button>
              )}
            </div>
          ) : (
            <div className="divide-y divide-[#F1F5F9] max-h-[520px] overflow-y-auto">
              {visibleSales.map((h) => {
                const { paid, remaining } = getBalanceBreakdown(h.amount, h.depositAmount);
                const svcKey = classifyModule(h);
                const svcBadge = MODULE_BADGE_STYLES[svcKey];
                return (
                  <div
                    key={h.id}
                    className="px-4 py-3 flex items-center justify-between gap-3 text-xs hover:bg-[#F9FAFB]"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          className={`px-1.5 py-0.5 rounded border text-[10px] font-bold shrink-0 ${svcBadge.cls}`}
                        >
                          {svcBadge.label}
                        </span>
                        <p className="font-semibold text-[#111827] truncate">
                          {formatEntryUnitLabel(h.roomNumber, h.roomName)} · {h.guestName}
                        </p>
                      </div>
                      <p className="text-[11px] text-[#6B7280] truncate tabular-nums mt-0.5">
                        {formatEntryWhen(h.endedAt, range)} · {formatPaymentLabel(h.paymentMethod, h.paymentDetail)}
                        {h.paymentRef ? ` · Réf ${h.paymentRef}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <div className="text-right tabular-nums">
                        <p className="font-mono font-bold text-[#111827]">{formatFCFA(paid)}</p>
                        {remaining > 0 && (
                          <p className="text-[10px] font-semibold text-[#B45309]">
                            Reste {formatFCFA(remaining)}
                          </p>
                        )}
                      </div>
                      {remaining > 0 && (
                        <button
                          type="button"
                          onClick={() => onSettleHistoryItem(h.id)}
                          className="h-9 sm:h-8 px-3 sm:px-2.5 rounded-lg bg-[#059669] text-white text-[11px] font-semibold hover:bg-[#047857] whitespace-nowrap"
                        >
                          Encaisser
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          onOpenReceipt({
                            receiptNumber: h.receiptNumber || h.id.slice(-6).toUpperCase(),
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
                            fneReference: h.fneReference,
                            fneInvoiceType: h.fneInvoiceType,
                            clientNcc: h.clientNcc,
                            cashierName: h.cashierName,
                            statusLabel: 'Terminé',
                            extras: h.consumptions,
                          })
                        }
                        title="Voir / imprimer le reçu"
                        aria-label="Voir le reçu"
                        className="w-10 h-10 sm:w-8 sm:h-8 rounded-lg border border-[#E5E7EB] bg-white hover:bg-[#F3F4F6] inline-flex items-center justify-center text-[#374151]"
                      >
                        <Printer className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="lg:col-span-2 bg-white border border-[#E5E7EB] rounded-2xl overflow-hidden">
          <div className="px-4 py-3 border-b border-[#E5E7EB] flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-[#111827]">
              Dépenses {moduleFilter === 'all' ? '/ sorties' : 'globales'} ({filteredExpenses.length})
            </h2>
            <button
              type="button"
              onClick={() => setShowExpFormMobile((prev) => !prev)}
              className="lg:hidden h-8 px-2.5 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-[#DC2626] text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap"
            >
              <span>{showExpFormMobile ? 'Fermer' : '+ Ajouter'}</span>
              {showExpFormMobile ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>
          </div>

          <form
            onSubmit={handleAddExpSubmit}
            className={`${
              showExpFormMobile ? 'block' : 'hidden'
            } lg:block p-3.5 border-b border-[#F1F5F9] space-y-2`}
          >
            <input
              value={expLabel}
              onChange={(e) => setExpLabel(e.target.value)}
              placeholder="Ex. Achat savon, carburant groupe…"
              required
              className="w-full h-11 sm:h-9 px-3 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-xs"
            />
            <div className="grid grid-cols-2 gap-2">
              <MoneyInput
                required
                value={expAmount}
                onValueChange={setExpAmount}
                placeholder="Montant (FCFA)"
                className="w-full h-11 sm:h-9 px-3 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-xs font-mono tabular-nums"
              />
              <select
                value={expMethod}
                onChange={(e) => setExpMethod(e.target.value as PaymentMethodSimple)}
                className="w-full h-11 sm:h-9 px-2.5 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-xs"
              >
                <option value="Espèces">Espèces</option>
                <option value="Mobile Money">Mobile Money</option>
                <option value="Carte">Carte</option>
              </select>
            </div>
            <div className="flex items-center gap-2">
              <select
                value={expCat}
                onChange={(e) => setExpCat(e.target.value as ExpenseCategory)}
                className="flex-1 h-11 sm:h-9 px-2.5 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-xs"
              >
                {EXPENSE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                className="h-11 sm:h-9 px-4 sm:px-3.5 rounded-xl bg-[#DC2626] text-white text-xs font-semibold hover:bg-[#B91C1C] inline-flex items-center gap-1 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Ajouter</span>
              </button>
            </div>
          </form>

          {filteredExpenses.length === 0 ? (
            <p className="p-6 text-center text-xs text-[#6B7280]">
              Aucune dépense sur cette période.
            </p>
          ) : (
            <div className="divide-y divide-[#F1F5F9] max-h-[360px] overflow-y-auto">
              {filteredExpenses.map((exp) => (
                <div key={exp.id} className="px-4 py-2.5 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <p className="font-semibold text-[#111827] truncate">{exp.label}</p>
                    <p className="text-[11px] text-[#6B7280] truncate tabular-nums">
                      {exp.category} · {exp.paymentMethod} · {formatEntryWhen(exp.createdAt, range)}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="font-mono font-bold text-[#DC2626] tabular-nums">
                      -{formatFCFA(exp.amount)}
                    </span>
                    {isManager && (
                      <button
                        type="button"
                        onClick={() => onDeleteExpense(exp.id)}
                        title="Supprimer cette dépense"
                        aria-label="Supprimer cette dépense"
                        className="w-9 h-9 sm:w-7 sm:h-7 rounded-lg flex items-center justify-center text-[#9CA3AF] hover:text-[#DC2626] hover:bg-[#FEF2F2]"
                      >
                        <Trash2 className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
