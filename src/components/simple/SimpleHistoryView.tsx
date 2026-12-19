import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Lock,
  MessageCircle,
  Plus,
  Printer,
  Search,
  Trash2,
  Wallet,
} from 'lucide-react';
import { exportToCsv, formatDateTime, formatFCFA, formatTimeShort, safeId } from '../../lib/format';
import {
  AuditLogItem,
  CashShift,
  EXPENSE_CATEGORIES,
  ExpenseCategory,
  ExpenseItem,
  PaymentMethodSimple,
  SimpleRoom,
  SimpleSettings,
  StayHistoryItem,
  buildWhatsAppHref,
  getBalanceBreakdown,
  isSameLocalDay,
} from '../../lib/simpleStore';
import { AuditLogPanel } from './AuditLogPanel';
import { ReceiptData } from './SimpleReceiptModal';
import { StatisticsPanel } from './StatisticsPanel';

type HistorySubTab = 'passages' | 'stats' | 'depenses' | 'caisse' | 'journal';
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
  cashShifts,
  rooms,
  auditLog,
  settings,
  nowMs,
  isManager,
  activeCashierName,
  onOpenReceipt,
  onDeleteHistoryItem,
  onClear,
  onClearAuditLog,
  onAddExpense,
  onDeleteExpense,
  onOpenShift,
  onCloseShift,
  onNotify,
}: {
  history: StayHistoryItem[];
  expenses: ExpenseItem[];
  cashShifts: CashShift[];
  rooms: SimpleRoom[];
  auditLog: AuditLogItem[];
  settings: SimpleSettings;
  nowMs: number;
  isManager: boolean;
  activeCashierName: string;
  onOpenReceipt: (receipt: ReceiptData) => void;
  onDeleteHistoryItem: (id: string) => void;
  onClear: () => void;
  onClearAuditLog: () => void;
  onAddExpense: (item: ExpenseItem) => void;
  onDeleteExpense: (id: string) => void;
  onOpenShift: (openingFloat: number) => void;
  onCloseShift: (shiftId: string, countedCash: number, notes: string) => void;
  onNotify: (msg: string, tone?: 'ok' | 'err' | 'warn') => void;
}) {
  const [subTab, setSubTab] = useState<HistorySubTab>('passages');
  const [range, setRange] = useState<DateRange>('today');
  const [search, setSearch] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);
  const [copiedSummary, setCopiedSummary] = useState(false);

  // Expense form
  const [expLabel, setExpLabel] = useState('');
  const [expCat, setExpCat] = useState<ExpenseCategory>('Ménage');
  const [expAmount, setExpAmount] = useState('');
  const [expMethod, setExpMethod] = useState<PaymentMethodSimple>('Espèces');

  // Cash shift form
  const [openingFloat, setOpeningFloat] = useState('0');
  const [countedCash, setCountedCash] = useState('');
  const [shiftNotes, setShiftNotes] = useState('');

  const filteredHistory = useMemo(() => {
    const q = search.trim().toLowerCase();
    return history.filter((h) => {
      if (!isInRange(h.endedAt, range, nowMs)) return false;
      if (!q) return true;
      return (
        h.guestName.toLowerCase().includes(q) ||
        (h.guestPhone || '').toLowerCase().includes(q) ||
        h.roomNumber.toLowerCase().includes(q) ||
        h.roomName.toLowerCase().includes(q) ||
        (h.receiptNumber || '').toLowerCase().includes(q) ||
        (h.cashierName || '').toLowerCase().includes(q)
      );
    });
  }, [history, range, search, nowMs]);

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
      const cur = map.get(key) || { label: `Ch. ${h.roomNumber}`, count: 0, total: 0 };
      cur.count += 1;
      cur.total += h.amount;
      map.set(key, cur);
    }
    return Array.from(map.values()).sort((a, b) => b.total - a.total)[0] || null;
  }, [filteredHistory]);

  // Open cash shift live math
  const openShift = cashShifts.find((s) => s.status === 'ouverte') || null;
  const shiftStats = useMemo(() => {
    if (!openShift) return null;
    const openedMs = new Date(openShift.openedAt).getTime();
    const shiftSales = history.filter((h) => new Date(h.endedAt).getTime() >= openedMs);
    const shiftExps = expenses.filter((e) => new Date(e.createdAt).getTime() >= openedMs);
    const cashSales = shiftSales
      .filter((h) => !h.paymentMethod || h.paymentMethod === 'Espèces')
      .reduce((acc, h) => acc + getBalanceBreakdown(h.amount, h.depositAmount).paid, 0);
    const mobileSales = shiftSales
      .filter((h) => h.paymentMethod === 'Mobile Money')
      .reduce((acc, h) => acc + getBalanceBreakdown(h.amount, h.depositAmount).paid, 0);
    const cardSales = shiftSales
      .filter((h) => h.paymentMethod === 'Carte')
      .reduce((acc, h) => acc + getBalanceBreakdown(h.amount, h.depositAmount).paid, 0);
    const cashExps = shiftExps
      .filter((e) => e.paymentMethod === 'Espèces')
      .reduce((acc, e) => acc + e.amount, 0);
    const expectedCash = openShift.openingFloat + cashSales - cashExps;
    return { cashSales, mobileSales, cardSales, cashExps, expectedCash, count: shiftSales.length };
  }, [openShift, history, expenses]);

  const todayCashPaid = todayItems
    .filter((h) => !h.paymentMethod || h.paymentMethod === 'Espèces')
    .reduce((acc, h) => acc + getBalanceBreakdown(h.amount, h.depositAmount).paid, 0);
  const todayMobilePaid = todayItems
    .filter((h) => h.paymentMethod === 'Mobile Money')
    .reduce((acc, h) => acc + getBalanceBreakdown(h.amount, h.depositAmount).paid, 0);
  const todayCardPaid = todayItems
    .filter((h) => h.paymentMethod === 'Carte')
    .reduce((acc, h) => acc + getBalanceBreakdown(h.amount, h.depositAmount).paid, 0);

  const todayLabel = new Date(nowMs).toLocaleDateString('fr-FR');
  const dailySummaryMsg = [
    `Bilan du jour — ${settings.hotelName} (${todayLabel})`,
    `Passages : ${todayItems.length}`,
    `Espèces : ${formatFCFA(todayCashPaid)}`,
    `Mobile Money : ${formatFCFA(todayMobilePaid)}`,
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
        'Chambre',
        'Nom',
        'Client',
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
        h.roomNumber,
        h.roomName,
        h.guestName,
        h.guestPhone || '',
        h.durationLabel,
        h.paymentMethod || 'Espèces',
        getBalanceBreakdown(h.amount, h.depositAmount).paid,
        h.amount,
        h.cashierName || '',
        formatDateTime(h.startedAt),
        formatDateTime(h.endedAt),
      ])
    );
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
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-semibold text-[#111827] tracking-tight">
            Historique & Caisse
          </h1>
          <p className="text-sm text-[#6B7280] mt-0.5 tabular-nums">
            {history.length} passage{history.length > 1 ? 's' : ''} enregistré{history.length > 1 ? 's' : ''} · {expenses.length} dépense{expenses.length > 1 ? 's' : ''}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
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

      {/* Sub-tabs: Passages / Statistiques / Dépenses / Caisse / Journal */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-[#EAECEF] rounded-xl w-fit max-w-full overflow-x-auto">
          {([
            { id: 'passages', label: 'Passages' },
            { id: 'stats', label: 'Statistiques' },
            { id: 'depenses', label: `Dépenses (${filteredExpenses.length})` },
            { id: 'caisse', label: openShift ? 'Caisse (ouverte)' : 'Caisse' },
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
        {(subTab === 'passages' || subTab === 'depenses') && (
          <div className="flex items-center gap-1 overflow-x-auto max-w-full">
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
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-4 h-4 text-[#9CA3AF] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Rechercher client, chambre, téléphone ou n° reçu…"
                className="w-full h-10 pl-9 pr-3 rounded-xl bg-white border border-[#E5E7EB] text-xs sm:text-sm text-[#111827] focus:border-[#2563EB]"
              />
            </div>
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
            <div className="bg-white border border-[#E5E7EB] rounded-2xl p-10 text-center">
              <p className="font-display text-lg font-semibold text-[#111827]">
                Aucun passage trouvé
              </p>
              <p className="text-sm text-[#6B7280] mt-1">
                Changez la période ou la recherche pour voir vos anciens séjours.
              </p>
            </div>
          ) : (
            <div className="bg-white border border-[#E5E7EB] rounded-2xl overflow-x-auto">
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
                          <div className="font-semibold text-[#111827] text-xs sm:text-sm">
                            <span className="font-mono tabular-nums mr-1.5">{item.roomNumber}</span>
                            <span className="text-[#6B7280] font-normal">{item.roomName}</span>
                          </div>
                          <p className="font-mono text-[10px] text-[#9CA3AF]">
                            {item.receiptNumber || `REC-${item.id.slice(-4).toUpperCase()}`}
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
                                  `Bonjour ${item.guestName}, merci pour votre passage en Chambre ${item.roomNumber}.`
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
                          <span>{item.paymentMethod || 'Espèces'}</span>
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
                                  ...(item.cashierName ? { cashierName: item.cashierName } : {}),
                                  statusLabel: 'Terminé',
                                })
                              }
                              title="Imprimer le reçu"
                              className="w-8 h-8 rounded-lg border border-[#E5E7EB] bg-white hover:bg-[#F6F7F9] inline-flex items-center justify-center text-[#111827]"
                            >
                              <Printer className="w-3.5 h-3.5" />
                            </button>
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
          )}
        </div>
      )}

      {/* DEPENSES TAB */}
      {subTab === 'depenses' && (
        <div className="space-y-4">
          <form
            onSubmit={handleAddExpSubmit}
            className="bg-white border border-[#E5E7EB] rounded-2xl p-4 grid sm:grid-cols-12 gap-2.5 items-end"
          >
            <label className="sm:col-span-4 block">
              <span className="block text-[11px] font-medium text-[#374151] mb-1">
                Libellé de la dépense
              </span>
              <input
                value={expLabel}
                onChange={(e) => setExpLabel(e.target.value)}
                required
                placeholder="Ex. Eau minérale, savon, plombier…"
                className="w-full h-10 px-3 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-sm text-[#111827]"
              />
            </label>
            <label className="sm:col-span-3 block">
              <span className="block text-[11px] font-medium text-[#374151] mb-1">Catégorie</span>
              <select
                value={expCat}
                onChange={(e) => setExpCat(e.target.value as ExpenseCategory)}
                className="w-full h-10 px-2.5 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-xs text-[#111827]"
              >
                {EXPENSE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
            <label className="sm:col-span-2 block">
              <span className="block text-[11px] font-medium text-[#374151] mb-1">Montant (FCFA)</span>
              <input
                type="number"
                inputMode="numeric"
                min={1}
                required
                value={expAmount}
                onChange={(e) => setExpAmount(e.target.value)}
                placeholder="5000"
                className="w-full h-10 px-2.5 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-sm font-mono tabular-nums"
              />
            </label>
            <label className="sm:col-span-2 block">
              <span className="block text-[11px] font-medium text-[#374151] mb-1">Payé par</span>
              <select
                value={expMethod}
                onChange={(e) => setExpMethod(e.target.value as PaymentMethodSimple)}
                className="w-full h-10 px-2 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-xs text-[#111827]"
              >
                <option value="Espèces">Espèces</option>
                <option value="Mobile Money">Mobile Money</option>
                <option value="Carte">Carte</option>
              </select>
            </label>
            <button
              type="submit"
              className="sm:col-span-1 h-10 rounded-xl bg-[#111827] text-white text-xs font-semibold hover:bg-[#1F2937] inline-flex items-center justify-center"
              title="Ajouter la dépense"
            >
              <Plus className="w-4 h-4" />
            </button>
          </form>

          {filteredExpenses.length === 0 ? (
            <div className="bg-white border border-[#E5E7EB] rounded-2xl p-10 text-center">
              <p className="font-display text-lg font-semibold text-[#111827]">
                Aucune dépense sur cette période
              </p>
              <p className="text-sm text-[#6B7280] mt-1">
                Ajoutez vos achats (ménage, eau, électricité, réparations) pour suivre votre vrai bénéfice net.
              </p>
            </div>
          ) : (
            <div className="bg-white border border-[#E5E7EB] rounded-2xl divide-y divide-[#F1F5F9]">
              {filteredExpenses.map((e) => (
                <div key={e.id} className="px-4 py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[#111827] truncate">{e.label}</p>
                    <p className="text-[11px] text-[#6B7280] tabular-nums">
                      {e.category} · {e.paymentMethod} · {formatDateTime(e.createdAt)}
                      {e.cashierName ? ` · ${e.cashierName}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span className="font-mono text-sm font-bold text-[#DC2626] tabular-nums">
                      -{formatFCFA(e.amount)}
                    </span>
                    {isManager && (
                      <button
                        type="button"
                        onClick={() => onDeleteExpense(e.id)}
                        className="w-8 h-8 rounded-lg text-[#9CA3AF] hover:text-[#DC2626] hover:bg-[#FEF2F2] flex items-center justify-center"
                        title="Supprimer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* CAISSE / SHIFTS TAB */}
      {subTab === 'caisse' && (
        <div className="space-y-4">
          {openShift && shiftStats ? (
            <div className="bg-white border border-[#BFDBFE] rounded-2xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#2563EB]">
                    Caisse ouverte
                  </p>
                  <p className="text-sm text-[#4B5563] mt-0.5 tabular-nums">
                    Ouverte par <strong className="text-[#111827]">{openShift.openedBy}</strong> le{' '}
                    {formatDateTime(openShift.openedAt)}
                  </p>
                </div>
                <span className="font-mono text-sm font-bold text-[#111827] tabular-nums">
                  Fond : {formatFCFA(openShift.openingFloat)}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                <div className="p-3 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB]">
                  <span className="text-[#6B7280] block">Ventes espèces</span>
                  <span className="font-mono font-bold text-[#111827] tabular-nums">
                    +{formatFCFA(shiftStats.cashSales)}
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB]">
                  <span className="text-[#6B7280] block">Dépenses espèces</span>
                  <span className="font-mono font-bold text-[#DC2626] tabular-nums">
                    -{formatFCFA(shiftStats.cashExps)}
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB]">
                  <span className="text-[#6B7280] block">Mobile Money / Carte</span>
                  <span className="font-mono font-bold text-[#111827] tabular-nums">
                    {formatFCFA(shiftStats.mobileSales + shiftStats.cardSales)}
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-[#EFF6FF] border border-[#BFDBFE]">
                  <span className="text-[#1E40AF] font-medium block">Attendu en caisse</span>
                  <span className="font-mono text-base font-bold text-[#1D4ED8] tabular-nums">
                    {formatFCFA(shiftStats.expectedCash)}
                  </span>
                </div>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const counted = Math.max(0, Math.round(Number(countedCash) || 0));
                  onCloseShift(openShift.id, counted, shiftNotes.trim());
                  setCountedCash('');
                  setShiftNotes('');
                }}
                className="grid sm:grid-cols-3 gap-2.5 pt-2 border-t border-[#F1F5F9] items-end"
              >
                <label className="block">
                  <span className="block text-xs font-medium text-[#374151] mb-1">
                    Espèces comptées (FCFA)
                  </span>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    required
                    value={countedCash}
                    onChange={(e) => setCountedCash(e.target.value)}
                    placeholder={String(shiftStats.expectedCash)}
                    className="w-full h-10 px-3 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-sm font-mono font-bold tabular-nums"
                  />
                </label>
                <label className="block">
                  <span className="block text-xs font-medium text-[#374151] mb-1">
                    Remarque (passation de quart)
                  </span>
                  <input
                    value={shiftNotes}
                    onChange={(e) => setShiftNotes(e.target.value)}
                    placeholder="Ex. Passation équipe nuit…"
                    className="w-full h-10 px-3 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-sm"
                  />
                </label>
                <button
                  type="submit"
                  className="h-10 px-4 rounded-xl bg-[#111827] text-white text-xs font-semibold hover:bg-[#1F2937] inline-flex items-center justify-center gap-1.5"
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span>Clôturer la caisse</span>
                </button>
              </form>
            </div>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                onOpenShift(Math.max(0, Math.round(Number(openingFloat) || 0)));
              }}
              className="bg-white border border-[#E5E7EB] rounded-2xl p-5 flex flex-col sm:flex-row sm:items-end justify-between gap-4"
            >
              <div>
                <h2 className="font-display text-lg font-semibold text-[#111827] inline-flex items-center gap-2">
                  <Wallet className="w-5 h-5 text-[#2563EB]" />
                  <span>Ouvrir une session de caisse</span>
                </h2>
                <p className="text-xs text-[#6B7280] mt-0.5">
                  Indiquez le fond de caisse de départ pour suivre les écarts à la clôture.
                </p>
              </div>
              <div className="flex items-end gap-2">
                <label className="block">
                  <span className="block text-[11px] font-medium text-[#374151] mb-1">
                    Fond initial (FCFA)
                  </span>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    value={openingFloat}
                    onChange={(e) => setOpeningFloat(e.target.value)}
                    className="w-36 h-10 px-3 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-sm font-mono tabular-nums"
                  />
                </label>
                <button
                  type="submit"
                  className="h-10 px-4 rounded-xl bg-[#111827] text-white text-xs font-semibold hover:bg-[#1F2937] whitespace-nowrap"
                >
                  Ouvrir
                </button>
              </div>
            </form>
          )}

          {/* Closed shifts log */}
          <div className="bg-white border border-[#E5E7EB] rounded-2xl divide-y divide-[#F1F5F9]">
            <div className="px-4 py-3 text-xs font-semibold text-[#6B7280]">
              Sessions de caisse récentes
            </div>
            {cashShifts.filter((s) => s.status === 'cloturee').length === 0 ? (
              <p className="p-6 text-center text-xs text-[#6B7280]">
                Aucune clôture enregistrée pour l’instant.
              </p>
            ) : (
              cashShifts
                .filter((s) => s.status === 'cloturee')
                .map((s) => {
                  const diff = s.difference || 0;
                  return (
                    <div key={s.id} className="px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div>
                        <p className="font-semibold text-[#111827]">
                          {s.openedBy} · {formatDateTime(s.openedAt)} → {s.closedAt ? formatTimeShort(s.closedAt) : ''}
                        </p>
                        <p className="text-[#6B7280] tabular-nums">
                          Fond {formatFCFA(s.openingFloat)} · Attendu {formatFCFA(s.expectedCash)} · Compté {formatFCFA(s.countedCash || 0)}
                          {s.notes ? ` · ${s.notes}` : ''}
                        </p>
                      </div>
                      <span
                        className={`font-mono font-bold tabular-nums ${
                          diff === 0
                            ? 'text-[#059669]'
                            : diff > 0
                            ? 'text-[#2563EB]'
                            : 'text-[#DC2626]'
                        }`}
                      >
                        Écart : {diff > 0 ? '+' : ''}{formatFCFA(diff)}
                      </span>
                    </div>
                  );
                })
            )}
          </div>
        </div>
      )}

      {subTab === 'stats' && (
        <StatisticsPanel history={history} expenses={expenses} rooms={rooms} nowMs={nowMs} />
      )}

      {subTab === 'journal' && (
        <AuditLogPanel entries={auditLog} isManager={isManager} onClear={onClearAuditLog} />
      )}
    </div>
  );
}
