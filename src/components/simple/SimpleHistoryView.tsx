import { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  FileDown,
  MessageCircle,
  Printer,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { exportToCsv, formatDateTime, formatFCFA, formatTimeShort } from '../../lib/format';
import { exportActivityPdf } from '../../lib/pdfExport';
import {
  AuditLogItem,
  ExpenseItem,
  SimpleRoom,
  SimpleSettings,
  StayHistoryItem,
  buildWhatsAppHref,
  formatEntryUnitLabel,
  formatPaymentLabel,
  getBalanceBreakdown,
  isSameLocalDay,
} from '../../lib/simpleStore';
import { AuditLogPanel } from './AuditLogPanel';
import { ReceiptData } from './SimpleReceiptModal';
import { StatisticsPanel } from './StatisticsPanel';

type HistorySubTab = 'passages' | 'stats' | 'journal';
type DateRange = 'today' | 'yesterday' | '7d' | '30d' | 'all';

function isInRange(iso: string, range: DateRange, nowMs: number): boolean {
  if (range === 'all') return true;
  const d = new Date(iso);
  const t = d.getTime();
  if (isNaN(t)) return false;
  if (range === 'today') return isSameLocalDay(iso, nowMs);
  if (range === 'yesterday') return isSameLocalDay(iso, nowMs - 24 * 3600 * 1000);
  if (range === '7d') return nowMs - t <= 7 * 24 * 3600 * 1000;
  return nowMs - t <= 30 * 24 * 3600 * 1000;
}

export function SimpleHistoryView({
  history,
  expenses,
  rooms,
  auditLog,
  settings,
  nowMs,
  isManager,
  onOpenReceipt,
  onDeleteHistoryItem,
  onSettleHistoryItem,
  onClear,
  onClearAuditLog,
  onNotify,
}: {
  history: StayHistoryItem[];
  expenses: ExpenseItem[];
  rooms: SimpleRoom[];
  auditLog: AuditLogItem[];
  settings: SimpleSettings;
  nowMs: number;
  isManager: boolean;
  onOpenReceipt: (receipt: ReceiptData) => void;
  onDeleteHistoryItem: (id: string) => void;
  onSettleHistoryItem?: (id: string) => void;
  onClear: () => void;
  onClearAuditLog: () => void;
  onNotify: (msg: string, tone?: 'ok' | 'err' | 'warn') => void;
}) {
  const [subTab, setSubTab] = useState<HistorySubTab>('passages');
  const [range, setRange] = useState<DateRange>('today');
  const [serviceFilter, setServiceFilter] = useState<
    'all' | 'chambres' | 'appartements' | 'piscine' | 'nourriture'
  >('all');
  const [search, setSearch] = useState('');
  const [onlyUnpaid, setOnlyUnpaid] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [copiedSummary, setCopiedSummary] = useState(false);

  const apartmentNumbers = useMemo(() => {
    const set = new Set<string>();
    for (const r of rooms) {
      if (r.unitType === 'appartement') set.add(r.number);
    }
    return set;
  }, [rooms]);

  const classifyService = (
    h: StayHistoryItem
  ): 'chambres' | 'appartements' | 'piscine' | 'nourriture' => {
    if (h.roomNumber === 'REST') return 'nourriture';
    if (h.roomNumber === 'PISC' || h.roomNumber === 'ESP' || h.roomNumber === 'EVT') {
      return 'piscine';
    }
    if (apartmentNumbers.has(h.roomNumber)) return 'appartements';
    return 'chambres';
  };

  const getServiceBadge = (h: StayHistoryItem) => {
    if (h.roomNumber === 'REST') {
      return { label: 'Restaurant', cls: 'bg-[#FFF7ED] text-[#C2410C] border-[#FED7AA]' };
    }
    if (h.roomNumber === 'PISC') {
      return { label: 'Piscine', cls: 'bg-[#ECFEFF] text-[#0E7490] border-[#A5F3FC]' };
    }
    if (h.roomNumber === 'ESP') {
      return { label: 'Espace', cls: 'bg-[#ECFEFF] text-[#0E7490] border-[#A5F3FC]' };
    }
    if (h.roomNumber === 'EVT') {
      return { label: 'Événement', cls: 'bg-[#ECFEFF] text-[#0E7490] border-[#A5F3FC]' };
    }
    if (apartmentNumbers.has(h.roomNumber)) {
      return { label: 'Appart.', cls: 'bg-[#F0FDF4] text-[#15803D] border-[#BBF7D0]' };
    }
    return { label: 'Chambre', cls: 'bg-[#EFF6FF] text-[#1D4ED8] border-[#BFDBFE]' };
  };

  const serviceCounts = useMemo(() => {
    const counts = { all: 0, chambres: 0, appartements: 0, piscine: 0, nourriture: 0 };
    for (const h of history) {
      if (!isInRange(h.endedAt, range, nowMs)) continue;
      counts.all += 1;
      counts[classifyService(h)] += 1;
    }
    return counts;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [history, range, nowMs, apartmentNumbers]);

  const unpaidCount = useMemo(
    () =>
      history.filter(
        (h) =>
          isInRange(h.endedAt, range, nowMs) &&
          (serviceFilter === 'all' || classifyService(h) === serviceFilter) &&
          getBalanceBreakdown(h.amount, h.depositAmount).remaining > 0
      ).length,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [history, range, nowMs, serviceFilter, apartmentNumbers]
  );

  const filteredHistory = useMemo(() => {
    const q = search.trim().toLowerCase();
    return history.filter((h) => {
      if (!isInRange(h.endedAt, range, nowMs)) return false;
      if (serviceFilter !== 'all' && classifyService(h) !== serviceFilter) return false;
      if (onlyUnpaid && getBalanceBreakdown(h.amount, h.depositAmount).remaining <= 0) {
        return false;
      }
      if (!q) return true;
      return (
        h.guestName.toLowerCase().includes(q) ||
        (h.guestPhone || '').toLowerCase().includes(q) ||
        h.roomNumber.toLowerCase().includes(q) ||
        h.roomName.toLowerCase().includes(q) ||
        (h.receiptNumber || '').toLowerCase().includes(q) ||
        (h.fneReference || '').toLowerCase().includes(q) ||
        (h.paymentDetail || '').toLowerCase().includes(q) ||
        (h.paymentRef || '').toLowerCase().includes(q) ||
        (h.cashierName || '').toLowerCase().includes(q)
      );
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [history, range, serviceFilter, search, onlyUnpaid, nowMs, apartmentNumbers]);

  const filteredExpenses = useMemo(
    () => expenses.filter((e) => isInRange(e.createdAt, range, nowMs)),
    [expenses, range, nowMs]
  );

  // Today aggregates for daily report & active cash shift
  const todayItems = history.filter((h) => isSameLocalDay(h.endedAt, nowMs));
  const todayExpenses = expenses.filter((e) => isSameLocalDay(e.createdAt, nowMs));
  const todayRevenue = todayItems.reduce((acc, h) => acc + h.amount, 0);
  const todayExpensesTotal = todayExpenses.reduce((acc, e) => acc + e.amount, 0);
  const todayNet = todayRevenue - todayExpensesTotal;

  // Range aggregates
  const rangeRevenue = filteredHistory.reduce((acc, h) => acc + h.amount, 0);
  const rangeCollected = filteredHistory.reduce(
    (acc, h) => acc + getBalanceBreakdown(h.amount, h.depositAmount).paid,
    0
  );
  const rangePending = Math.max(0, rangeRevenue - rangeCollected);
  const rangeExpensesTotal = filteredExpenses.reduce((acc, e) => acc + e.amount, 0);
  const rangeNet = rangeRevenue - rangeExpensesTotal;

  const rangeCash = filteredHistory
    .filter((h) => !h.paymentMethod || h.paymentMethod === 'Espèces')
    .reduce((acc, h) => acc + getBalanceBreakdown(h.amount, h.depositAmount).paid, 0);
  const rangeMobile = filteredHistory
    .filter((h) => h.paymentMethod === 'Mobile Money')
    .reduce((acc, h) => acc + getBalanceBreakdown(h.amount, h.depositAmount).paid, 0);
  const rangeCard = filteredHistory
    .filter((h) => h.paymentMethod === 'Carte')
    .reduce((acc, h) => acc + getBalanceBreakdown(h.amount, h.depositAmount).paid, 0);

  // Top room in range
  const topRoom = useMemo(() => {
    const map = new Map<string, { label: string; count: number; total: number }>();
    for (const h of filteredHistory) {
      const key = h.roomNumber;
      const cur = map.get(key) || { label: formatEntryUnitLabel(h.roomNumber, h.roomName), count: 0, total: 0 };
      cur.count += 1;
      cur.total += h.amount;
      map.set(key, cur);
    }
    return Array.from(map.values()).sort((a, b) => b.total - a.total)[0] || null;
  }, [filteredHistory]);

  // Detailed payment method stats helper for Caisse
  const computePaymentStats = (
    sales: StayHistoryItem[],
    exps: ExpenseItem[],
    openingFloatVal: number
  ) => {
    let cashSales = 0;
    let cashCount = 0;
    let mobileSales = 0;
    let mobileCount = 0;
    let cardSales = 0;
    let cardCount = 0;
    let pendingDue = 0;
    const mobileOps: Record<string, { amount: number; count: number }> = {};

    for (const h of sales) {
      const { paid, remaining } = getBalanceBreakdown(h.amount, h.depositAmount);
      pendingDue += remaining;
      if (h.paymentMethod === 'Mobile Money') {
        mobileSales += paid;
        mobileCount += 1;
        const op = (h.paymentDetail || 'Non précisé').trim();
        const prev = mobileOps[op] || { amount: 0, count: 0 };
        mobileOps[op] = { amount: prev.amount + paid, count: prev.count + 1 };
      } else if (h.paymentMethod === 'Carte') {
        cardSales += paid;
        cardCount += 1;
      } else {
        cashSales += paid;
        cashCount += 1;
      }
    }

    const cashExps = exps
      .filter((e) => e.paymentMethod === 'Espèces')
      .reduce((acc, e) => acc + e.amount, 0);
    const mobileExps = exps
      .filter((e) => e.paymentMethod === 'Mobile Money')
      .reduce((acc, e) => acc + e.amount, 0);
    const cardExps = exps
      .filter((e) => e.paymentMethod === 'Carte')
      .reduce((acc, e) => acc + e.amount, 0);

    const totalCollected = cashSales + mobileSales + cardSales;
    const expectedCash = openingFloatVal + cashSales - cashExps;
    return {
      cashSales,
      cashCount,
      mobileSales,
      mobileCount,
      cardSales,
      cardCount,
      cashExps,
      mobileExps,
      cardExps,
      totalCollected,
      pendingDue,
      expectedCash,
      mobileOps: Object.entries(mobileOps).sort((a, b) => b[1].amount - a[1].amount),
      count: sales.length,
    };
  };

  const todayDayKey = new Date(nowMs).toDateString();
  const todayPaymentStats = useMemo(() => {
    const dayItems = history.filter((h) => isSameLocalDay(h.endedAt, nowMs));
    const dayExps = expenses.filter((e) => isSameLocalDay(e.createdAt, nowMs));
    return computePaymentStats(dayItems, dayExps, 0);
  }, [history, expenses, todayDayKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const todayCashPaid = todayPaymentStats.cashSales;
  const todayMobilePaid = todayPaymentStats.mobileSales;
  const todayCardPaid = todayPaymentStats.cardSales;

  const todayLabel = new Date(nowMs).toLocaleDateString('fr-FR');
  const todayMobileDetail =
    todayPaymentStats.mobileOps.length > 0
      ? ` (${todayPaymentStats.mobileOps.map(([op, info]) => `${op}: ${formatFCFA(info.amount)}`).join(', ')})`
      : '';
  const dailySummaryMsg = [
    `Bilan du jour — ${settings.hotelName} (${todayLabel})`,
    `Passages : ${todayItems.length}`,
    `Espèces : ${formatFCFA(todayCashPaid)}`,
    `Mobile Money : ${formatFCFA(todayMobilePaid)}${todayMobileDetail}`,
    `Carte : ${formatFCFA(todayCardPaid)}`,
    `Recettes : ${formatFCFA(todayRevenue)}`,
    todayExpensesTotal > 0 ? `Dépenses : -${formatFCFA(todayExpensesTotal)}` : '',
    `Bénéfice net : ${formatFCFA(todayNet)}`,
    topRoom ? `Meilleure chambre : ${topRoom.label} (${formatFCFA(topRoom.total)})` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const hotelDigits = (settings.hotelPhone || '').replace(/\D/g, '');
  const dailyWaHref =
    hotelDigits.length >= 6
      ? buildWhatsAppHref(settings.hotelPhone, dailySummaryMsg)
      : `https://wa.me/?text=${encodeURIComponent(dailySummaryMsg)}`;

  const handleCopySummary = async () => {
    try {
      await navigator.clipboard.writeText(dailySummaryMsg);
      setCopiedSummary(true);
      onNotify('Bilan du jour copié !');
      setTimeout(() => setCopiedSummary(false), 2000);
    } catch {
      onNotify('Copie impossible sur ce navigateur.', 'err');
    }
  };

  const handleExport = () => {
    exportToCsv(
      `historique-chambres-${new Date().toISOString().slice(0, 10)}.csv`,
      [
        'N° Reçu',
        'Réf. FNE',
        'Type FNE',
        'Chambre',
        'Nom',
        'Client',
        'NCC client',
        'Téléphone',
        'Durée',
        'Paiement',
        'Encaissé (FCFA)',
        'Total (FCFA)',
        'Caissier',
        'Arrivée',
        'Sortie',
      ],
      filteredHistory.map((h) => [
        h.receiptNumber || '',
        h.fneReference || '',
        h.fneInvoiceType || '',
        h.roomNumber,
        h.roomName,
        h.guestName,
        h.clientNcc || '',
        h.guestPhone || '',
        h.durationLabel,
        formatPaymentLabel(h.paymentMethod, h.paymentDetail),
        getBalanceBreakdown(h.amount, h.depositAmount).paid,
        h.amount,
        h.cashierName || '',
        formatDateTime(h.startedAt),
        formatDateTime(h.endedAt),
      ])
    );
  };

  const rangeLabelMap: Record<DateRange, string> = {
    today: 'Aujourd’hui',
    yesterday: 'Hier',
    '7d': '7 jours',
    '30d': '30 jours',
    all: 'Tout',
  };

  const handleExportPdf = () => {
    try {
      exportActivityPdf({
        settings,
        periodLabel: rangeLabelMap[range],
        history: filteredHistory,
        expenses: filteredExpenses,
      });
      onNotify('Rapport PDF téléchargé.');
    } catch {
      onNotify('Impossible de générer le PDF.', 'err');
    }
  };

  return (
    <div className="space-y-3">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="font-display text-xl sm:text-2xl font-semibold text-[#111827] tracking-tight">
          Historique
        </h1>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={handleExportPdf}
            className="h-9 px-3.5 rounded-xl bg-[#111827] text-white text-xs font-semibold hover:bg-[#1F2937] inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <FileDown className="w-3.5 h-3.5" />
            <span>PDF</span>
          </button>
          <button
            type="button"
            onClick={handleCopySummary}
            className="h-9 px-3 rounded-xl bg-white border border-[#E5E7EB] text-xs font-semibold text-[#111827] hover:bg-[#F6F7F9] inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            {copiedSummary ? <Check className="w-3.5 h-3.5 text-[#059669]" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copiedSummary ? 'Copié' : 'Copier bilan'}</span>
          </button>
          <a
            href={dailyWaHref}
            target="_blank"
            rel="noopener noreferrer"
            className="h-9 px-3.5 rounded-xl bg-[#F0FDF4] border border-[#BBF7D0] text-xs font-semibold text-[#15803D] hover:bg-[#DCFCE7] inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <MessageCircle className="w-3.5 h-3.5" />
            <span>Bilan WhatsApp</span>
          </a>
          {filteredHistory.length > 0 && (
            <button
              type="button"
              onClick={handleExport}
              className="h-9 px-3 rounded-xl bg-white border border-[#E5E7EB] text-xs font-medium text-[#111827] hover:bg-[#F6F7F9] inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>CSV</span>
            </button>
          )}
        </div>
      </div>

      {/* Sub-tabs: Passages / Statistiques / Journal */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-[#EAECEF] rounded-xl w-fit max-w-full overflow-x-auto no-scrollbar">
          {([
            { id: 'passages', label: 'Passages' },
            { id: 'stats', label: 'Statistiques' },
            { id: 'journal', label: `Journal (${auditLog.length})` },
          ] as const).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-all ${
                subTab === t.id
                  ? 'bg-white text-[#111827] shadow-xs'
                  : 'text-[#6B7280] hover:text-[#111827]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Date range filter */}
        {subTab === 'passages' && (
          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar max-w-full pb-0.5">
            {([
              { id: 'today', label: 'Aujourd’hui' },
              { id: 'yesterday', label: 'Hier' },
              { id: '7d', label: '7 jours' },
              { id: '30d', label: '30 jours' },
              { id: 'all', label: 'Tout' },
            ] as const).map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => setRange(r.id)}
                className={`h-8 px-2.5 rounded-lg text-xs font-medium whitespace-nowrap border transition-colors ${
                  range === r.id
                    ? 'bg-[#111827] border-[#111827] text-white'
                    : 'bg-white border-[#E5E7EB] text-[#4B5563] hover:text-[#111827]'
                }`}
              >
                {r.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Period Summary Strip */}
      <div className="bg-white border border-[#E5E7EB] rounded-2xl overflow-hidden">
        <div className="grid grid-cols-2 sm:grid-cols-4 divide-x divide-y sm:divide-y-0 divide-[#E5E7EB]">
          <div className="p-3.5">
            <p className="text-[11px] font-medium text-[#6B7280]">Recettes</p>
            <p className="font-display text-xl font-bold text-[#111827] mt-0.5 tabular-nums">
              {formatFCFA(rangeRevenue)}
            </p>
            <p className="text-[10px] text-[#6B7280] tabular-nums">
              {filteredHistory.length} passage{filteredHistory.length > 1 ? 's' : ''}
            </p>
          </div>
          <div className="p-3.5">
            <p className="text-[11px] font-medium text-[#6B7280]">Dépenses</p>
            <p className="font-display text-xl font-bold text-[#DC2626] mt-0.5 tabular-nums">
              -{formatFCFA(rangeExpensesTotal)}
            </p>
            <p className="text-[10px] text-[#6B7280] tabular-nums">
              {filteredExpenses.length} sortie{filteredExpenses.length > 1 ? 's' : ''}
            </p>
          </div>
          <div className="p-3.5">
            <p className="text-[11px] font-medium text-[#6B7280]">Bénéfice net</p>
            <p
              className={`font-display text-xl font-bold mt-0.5 tabular-nums ${
                rangeNet >= 0 ? 'text-[#059669]' : 'text-[#DC2626]'
              }`}
            >
              {formatFCFA(rangeNet)}
            </p>
            {rangePending > 0 && (
              <p className="text-[10px] font-semibold text-[#D97706] tabular-nums">
                Reste dû : {formatFCFA(rangePending)}
              </p>
            )}
          </div>
          <div className="p-3.5">
            <p className="text-[11px] font-medium text-[#6B7280]">Meilleure chambre</p>
            <p className="font-display text-lg font-bold text-[#111827] mt-0.5 truncate">
              {topRoom ? topRoom.label : '—'}
            </p>
            <p className="text-[10px] text-[#6B7280] tabular-nums">
              {topRoom ? `${topRoom.count} séjour(s) · ${formatFCFA(topRoom.total)}` : 'Aucune donnée'}
            </p>
          </div>
        </div>
        <div className="grid grid-cols-3 divide-x divide-[#F1F5F9] border-t border-[#E5E7EB] bg-[#F9FAFB] text-xs">
          <div className="px-4 py-2 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-0.5">
            <span className="text-[#6B7280]">Espèces</span>
            <span className="font-mono font-semibold text-[#111827] tabular-nums">
              {formatFCFA(rangeCash)}
            </span>
          </div>
          <div className="px-4 py-2 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-0.5">
            <span className="text-[#6B7280]">Mobile Money</span>
            <span className="font-mono font-semibold text-[#111827] tabular-nums">
              {formatFCFA(rangeMobile)}
            </span>
          </div>
          <div className="px-4 py-2 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-0.5">
            <span className="text-[#6B7280]">Carte</span>
            <span className="font-mono font-semibold text-[#111827] tabular-nums">
              {formatFCFA(rangeCard)}
            </span>
          </div>
        </div>
      </div>

      {/* PASSAGES TAB */}
      {subTab === 'passages' && (
        <div className="space-y-3">
          {/* Service filter chips */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 -mx-3 px-3 sm:mx-0 sm:px-0">
            {([
              { id: 'all', label: 'Tout', activeCls: 'bg-[#111827] border-[#111827] text-white' },
              { id: 'chambres', label: 'Chambres', activeCls: 'bg-[#2563EB] border-[#2563EB] text-white' },
              { id: 'appartements', label: 'Appart.', activeCls: 'bg-[#16A34A] border-[#16A34A] text-white' },
              { id: 'piscine', label: 'Piscine & Espace', activeCls: 'bg-[#0891B2] border-[#0891B2] text-white' },
              { id: 'nourriture', label: 'Nourriture', activeCls: 'bg-[#EA580C] border-[#EA580C] text-white' },
            ] as const).map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setServiceFilter(s.id)}
                className={`h-8 px-3 rounded-lg text-[11px] font-semibold whitespace-nowrap border inline-flex items-center gap-1.5 transition-colors tabular-nums ${
                  serviceFilter === s.id
                    ? s.activeCls
                    : 'bg-white border-[#E5E7EB] text-[#4B5563] hover:text-[#111827]'
                }`}
              >
                <span>{s.label}</span>
                <span className={serviceFilter === s.id ? 'opacity-85' : 'text-[#9CA3AF]'}>
                  {serviceCounts[s.id]}
                </span>
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-4 h-4 text-[#9CA3AF] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Rechercher client, chambre, reçu ou réf. paiement…"
                className="w-full h-10 pl-9 pr-9 rounded-xl bg-white border border-[#E5E7EB] text-xs sm:text-sm text-[#111827] focus:border-[#2563EB]"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  aria-label="Effacer la recherche"
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-[#6B7280] hover:text-[#111827] absolute right-1 top-1/2 -translate-y-1/2"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={() => setOnlyUnpaid((prev) => !prev)}
              className={`h-10 px-3.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                onlyUnpaid
                  ? 'bg-[#DC2626] border-[#DC2626] text-white'
                  : unpaidCount > 0
                  ? 'bg-[#FEF2F2] border-[#FECACA] text-[#B91C1C] hover:bg-[#FEE2E2]'
                  : 'bg-white border-[#E5E7EB] text-[#6B7280] hover:text-[#111827]'
              }`}
            >
              <span>Restes à payer</span>
              <span className="font-mono tabular-nums">({unpaidCount})</span>
            </button>
            {isManager && history.length > 0 && (
              confirmClear ? (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      onClear();
                      setConfirmClear(false);
                    }}
                    className="h-10 px-3 rounded-xl bg-[#DC2626] text-white text-xs font-semibold"
                  >
                    Tout vider
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClear(false)}
                    className="h-10 px-3 rounded-xl bg-white border border-[#E5E7EB] text-xs text-[#6B7280]"
                  >
                    Annuler
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmClear(true)}
                  className="h-10 px-3.5 rounded-xl bg-white border border-[#E5E7EB] text-xs font-medium text-[#DC2626] hover:bg-[#FEF2F2] inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Vider</span>
                </button>
              )
            )}
          </div>

          {filteredHistory.length === 0 ? (
            <div className="bg-white border border-[#E5E7EB] rounded-2xl p-10 text-center space-y-3">
              <p className="font-display text-lg font-semibold text-[#111827]">
                Aucun passage trouvé
              </p>
              <p className="text-sm text-[#6B7280]">
                Changez la période ou la recherche pour voir vos anciens séjours.
              </p>
              {range === 'today' && !search && !onlyUnpaid && history.length > 0 && (
                <button
                  type="button"
                  onClick={() => setRange('7d')}
                  className="h-10 px-4 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-xs font-semibold text-[#111827] hover:bg-[#EFF1F5]"
                >
                  Voir les 7 derniers jours
                </button>
              )}
            </div>
          ) : (
            <>
              {/* Mobile stacked cards — zero horizontal panning */}
              <div className="md:hidden space-y-2.5">
                {filteredHistory.map((item) => {
                  const { remaining } = getBalanceBreakdown(item.amount, item.depositAmount);
                  const openItemReceipt = () =>
                    onOpenReceipt({
                      receiptNumber: item.receiptNumber || `REC-${item.id.slice(-4).toUpperCase()}`,
                      roomNumber: item.roomNumber,
                      roomName: item.roomName,
                      guestName: item.guestName,
                      ...(item.guestPhone ? { guestPhone: item.guestPhone } : {}),
                      durationLabel: item.durationLabel,
                      startedAt: item.startedAt,
                      endedAt: item.endedAt,
                      amount: item.amount,
                      ...(typeof item.depositAmount === 'number'
                        ? { depositAmount: item.depositAmount }
                        : {}),
                      paymentMethod: item.paymentMethod || 'Espèces',
                      ...(item.paymentDetail ? { paymentDetail: item.paymentDetail } : {}),
                      ...(item.paymentRef ? { paymentRef: item.paymentRef } : {}),
                      ...(item.fneReference ? { fneReference: item.fneReference } : {}),
                      ...(item.fneInvoiceType ? { fneInvoiceType: item.fneInvoiceType } : {}),
                      ...(item.clientNcc ? { clientNcc: item.clientNcc } : {}),
                      ...(item.cashierName ? { cashierName: item.cashierName } : {}),
                      ...(item.consumptions && item.consumptions.length > 0
                        ? { extras: item.consumptions }
                        : {}),
                      statusLabel: 'Terminé',
                    });
                  return (
                    <article
                      key={`m-${item.id}`}
                      className="bg-white border border-[#E5E7EB] rounded-2xl p-3.5 space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <span
                            className={`inline-block px-1.5 py-0.5 rounded border text-[10px] font-semibold mb-1 ${
                              getServiceBadge(item).cls
                            }`}
                          >
                            {getServiceBadge(item).label}
                          </span>
                          <p className="text-sm font-bold text-[#111827] truncate">
                            {formatEntryUnitLabel(item.roomNumber, item.roomName)} · {item.guestName}
                          </p>
                          <p className="text-[11px] text-[#6B7280] tabular-nums mt-0.5 truncate">
                            {formatTimeShort(item.startedAt)} → {formatTimeShort(item.endedAt)} · {item.durationLabel}
                            {item.extensions > 0 ? ` (+${item.extensions})` : ''}
                          </p>
                          <p className="text-[11px] text-[#4B5563] mt-0.5 truncate">
                            {formatPaymentLabel(item.paymentMethod, item.paymentDetail)}
                            {item.paymentRef ? ` · Réf. ${item.paymentRef}` : ''}
                          </p>
                        </div>
                        <div className="text-right shrink-0 tabular-nums">
                          <p className="font-mono text-sm font-bold text-[#111827]">
                            {formatFCFA(item.amount)}
                          </p>
                          {remaining > 0 && (
                            <p className="text-[11px] font-semibold text-[#DC2626]">
                              Reste {formatFCFA(remaining)}
                            </p>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 pt-1 border-t border-[#F1F5F9]">
                        <button
                          type="button"
                          onClick={openItemReceipt}
                          className="flex-1 h-10 px-3 rounded-xl border border-[#E5E7EB] bg-white hover:bg-[#F6F7F9] text-xs font-semibold text-[#111827] inline-flex items-center justify-center gap-1.5"
                        >
                          <Printer className="w-4 h-4" />
                          <span>Reçu</span>
                        </button>
                        {remaining > 0 && onSettleHistoryItem && (
                          <button
                            type="button"
                            onClick={() => onSettleHistoryItem(item.id)}
                            className="flex-1 h-10 px-3 rounded-xl bg-[#059669] hover:bg-[#047857] text-white text-xs font-semibold inline-flex items-center justify-center gap-1"
                          >
                            <Check className="w-4 h-4" />
                            <span>Encaisser</span>
                          </button>
                        )}
                        {item.guestPhone && (
                          <a
                            href={buildWhatsAppHref(
                              item.guestPhone,
                              `Bonjour ${item.guestName}, merci pour votre passage en Chambre ${item.roomNumber}.`
                            )}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={`WhatsApp ${item.guestPhone}`}
                            className="w-10 h-10 rounded-xl border border-[#BBF7D0] bg-[#F0FDF4] text-[#15803D] flex items-center justify-center shrink-0"
                          >
                            <MessageCircle className="w-4 h-4" />
                          </a>
                        )}
                        {isManager && (
                          <button
                            type="button"
                            onClick={() => onDeleteHistoryItem(item.id)}
                            aria-label="Supprimer cette ligne"
                            className="w-10 h-10 rounded-xl border border-transparent hover:border-[#FECACA] hover:bg-[#FEF2F2] text-[#9CA3AF] hover:text-[#DC2626] flex items-center justify-center shrink-0"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>

              {/* Desktop table */}
              <div className="hidden md:block bg-white border border-[#E5E7EB] rounded-2xl overflow-x-auto">
                <table className="w-full text-left border-collapse min-w-[680px]">
                <thead>
                  <tr className="border-b border-[#E5E7EB] text-xs font-medium text-[#6B7280]">
                    <th className="py-3 px-4">Chambre / Reçu</th>
                    <th className="py-3 px-3">Client</th>
                    <th className="py-3 px-3">Durée</th>
                    <th className="py-3 px-3">Horaire</th>
                    <th className="py-3 px-3">Paiement</th>
                    <th className="py-3 px-3 text-right">Montant</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9] text-sm">
                  {filteredHistory.map((item) => {
                    const { remaining } = getBalanceBreakdown(item.amount, item.depositAmount);
                    return (
                      <tr key={item.id} className="hover:bg-[#F9FAFB] transition-colors">
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span
                              className={`inline-block px-1.5 py-0.5 rounded border text-[10px] font-semibold shrink-0 ${
                                getServiceBadge(item).cls
                              }`}
                            >
                              {getServiceBadge(item).label}
                            </span>
                            <div className="font-semibold text-[#111827] text-xs sm:text-sm">
                              {item.roomNumber === 'REST' ||
                              item.roomNumber === 'PISC' ||
                              item.roomNumber === 'ESP' ||
                              item.roomNumber === 'EVT' ? (
                                <span>{formatEntryUnitLabel(item.roomNumber, item.roomName)}</span>
                              ) : (
                                <>
                                  <span className="font-mono tabular-nums mr-1.5">{item.roomNumber}</span>
                                  <span className="text-[#6B7280] font-normal">{item.roomName}</span>
                                </>
                              )}
                            </div>
                          </div>
                          <p className="font-mono text-[10px] text-[#9CA3AF]">
                            {item.receiptNumber || `REC-${item.id.slice(-4).toUpperCase()}`}
                            {item.fneReference ? ` · ${item.fneReference}` : ''}
                            {item.cashierName ? ` · ${item.cashierName}` : ''}
                          </p>
                        </td>
                        <td className="py-3 px-3 text-[#111827]">
                          <div className="flex items-center gap-2">
                            <span className="text-xs sm:text-sm">{item.guestName}</span>
                            {item.guestPhone && (
                              <a
                                href={buildWhatsAppHref(
                                  item.guestPhone,
                                  item.roomNumber === 'REST' ||
                                    item.roomNumber === 'PISC' ||
                                    item.roomNumber === 'ESP' ||
                                    item.roomNumber === 'EVT'
                                    ? `Bonjour ${item.guestName}, merci pour votre visite (${formatEntryUnitLabel(item.roomNumber, item.roomName)}).`
                                    : `Bonjour ${item.guestName}, merci pour votre passage en Chambre ${item.roomNumber}.`
                                )}
                                target="_blank"
                                rel="noopener noreferrer"
                                title={`WhatsApp ${item.guestPhone}`}
                                className="text-[#16A34A] hover:text-[#15803D]"
                              >
                                <MessageCircle className="w-3.5 h-3.5" />
                              </a>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-3 text-xs text-[#4B5563]">
                          {item.durationLabel}
                          {item.extensions > 0 ? ` (+${item.extensions})` : ''}
                        </td>
                        <td className="py-3 px-3 font-mono text-xs text-[#6B7280] tabular-nums">
                          {formatTimeShort(item.startedAt)} → {formatTimeShort(item.endedAt)}
                        </td>
                        <td className="py-3 px-3 text-xs text-[#4B5563]">
                          <span>{formatPaymentLabel(item.paymentMethod, item.paymentDetail)}</span>
                          {item.paymentRef && (
                            <span className="block font-mono text-[10px] text-[#6B7280]">
                              Réf. {item.paymentRef}
                            </span>
                          )}
                          {remaining > 0 && (
                            <span className="block text-[10px] font-semibold text-[#DC2626] tabular-nums">
                              Reste {formatFCFA(remaining)}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-right font-mono font-semibold text-[#111827] tabular-nums">
                          {formatFCFA(item.amount)}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() =>
                                onOpenReceipt({
                                  receiptNumber: item.receiptNumber || `REC-${item.id.slice(-4).toUpperCase()}`,
                                  roomNumber: item.roomNumber,
                                  roomName: item.roomName,
                                  guestName: item.guestName,
                                  ...(item.guestPhone ? { guestPhone: item.guestPhone } : {}),
                                  durationLabel: item.durationLabel,
                                  startedAt: item.startedAt,
                                  endedAt: item.endedAt,
                                  amount: item.amount,
                                  ...(typeof item.depositAmount === 'number'
                                    ? { depositAmount: item.depositAmount }
                                    : {}),
                                  paymentMethod: item.paymentMethod || 'Espèces',
                                  ...(item.paymentDetail ? { paymentDetail: item.paymentDetail } : {}),
                                  ...(item.paymentRef ? { paymentRef: item.paymentRef } : {}),
                                  ...(item.fneReference ? { fneReference: item.fneReference } : {}),
                                  ...(item.fneInvoiceType ? { fneInvoiceType: item.fneInvoiceType } : {}),
                                  ...(item.clientNcc ? { clientNcc: item.clientNcc } : {}),
                                  ...(item.cashierName ? { cashierName: item.cashierName } : {}),
                                  ...(item.consumptions && item.consumptions.length > 0
                                    ? { extras: item.consumptions }
                                    : {}),
                                  statusLabel: 'Terminé',
                                })
                              }
                              title="Imprimer le reçu"
                              className="w-8 h-8 rounded-lg border border-[#E5E7EB] bg-white hover:bg-[#F6F7F9] inline-flex items-center justify-center text-[#111827]"
                            >
                              <Printer className="w-3.5 h-3.5" />
                            </button>
                            {remaining > 0 && onSettleHistoryItem && (
                              <button
                                type="button"
                                onClick={() => onSettleHistoryItem(item.id)}
                                title="Encaisser le solde restant"
                                className="h-8 px-2.5 rounded-lg bg-[#059669] hover:bg-[#047857] text-white text-[11px] font-semibold whitespace-nowrap inline-flex items-center gap-1"
                              >
                                <Check className="w-3 h-3" />
                                <span>Encaisser</span>
                              </button>
                            )}
                            {isManager && (
                              <button
                                type="button"
                                onClick={() => onDeleteHistoryItem(item.id)}
                                title="Supprimer cette ligne"
                                className="w-8 h-8 rounded-lg border border-transparent hover:border-[#FECACA] hover:bg-[#FEF2F2] inline-flex items-center justify-center text-[#9CA3AF] hover:text-[#DC2626]"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              </div>
            </>
          )}
        </div>
      )}

      {/* Dépenses et Caisse sont désormais dans l’onglet dédié Caisse */}

      {subTab === 'stats' && (
        <StatisticsPanel history={history} expenses={expenses} rooms={rooms} nowMs={nowMs} />
      )}

      {subTab === 'journal' && (
        <AuditLogPanel entries={auditLog} isManager={isManager} onClear={onClearAuditLog} />
      )}
    </div>
  );
}
