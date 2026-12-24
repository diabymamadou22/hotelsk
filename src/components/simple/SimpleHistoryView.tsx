import { useMemo, useState } from 'react';
import {
  Check,
  Download,
  MessageCircle,
  Printer,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { exportToCsv, formatDateTime, formatFCFA, formatTimeShort } from '../../lib/format';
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
  nowMs,
  isManager,
  onOpenReceipt,
  onDeleteHistoryItem,
  onSettleHistoryItem,
  onClear,
  onClearAuditLog,
}: {
  history: StayHistoryItem[];
  expenses: ExpenseItem[];
  rooms: SimpleRoom[];
  auditLog: AuditLogItem[];
  settings?: SimpleSettings;
  nowMs: number;
  isManager: boolean;
  onOpenReceipt: (receipt: ReceiptData) => void;
  onDeleteHistoryItem: (id: string) => void;
  onSettleHistoryItem?: (id: string) => void;
  onClear: () => void;
  onClearAuditLog: () => void;
  onNotify?: (msg: string, tone?: 'ok' | 'err' | 'warn') => void;
}) {
  const [subTab, setSubTab] = useState<HistorySubTab>('passages');
  const [range, setRange] = useState<DateRange>('today');
  const [serviceFilter, setServiceFilter] = useState<
    'all' | 'chambres' | 'appartements' | 'piscine'
  >('all');
  const [search, setSearch] = useState('');
  const [onlyUnpaid, setOnlyUnpaid] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const activeSubTab: HistorySubTab = isManager ? subTab : 'passages';

  const apartmentNumbers = useMemo(() => {
    const set = new Set<string>();
    for (const r of rooms) {
      if (r.unitType === 'appartement') set.add(r.number);
    }
    return set;
  }, [rooms]);

  const classifyService = (
    h: StayHistoryItem
  ): 'chambres' | 'appartements' | 'piscine' | null => {
    if (h.roomNumber === 'REST') return null;
    if (h.roomNumber === 'PISC' || h.roomNumber === 'ESP' || h.roomNumber === 'EVT') {
      return 'piscine';
    }
    if (apartmentNumbers.has(h.roomNumber)) return 'appartements';
    return 'chambres';
  };

  const buildVisitMessage = (item: StayHistoryItem) => {
    if (
      item.roomNumber === 'REST' ||
      item.roomNumber === 'PISC' ||
      item.roomNumber === 'ESP' ||
      item.roomNumber === 'EVT'
    ) {
      return `Bonjour ${item.guestName}, merci pour votre visite (${formatEntryUnitLabel(item.roomNumber, item.roomName)}).`;
    }
    const unit = apartmentNumbers.has(item.roomNumber) ? 'Appartement' : 'Chambre';
    return `Bonjour ${item.guestName}, merci pour votre passage en ${unit} ${item.roomNumber}.`;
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
    const counts = { all: 0, chambres: 0, appartements: 0, piscine: 0 };
    for (const h of history) {
      if (!isInRange(h.endedAt, range, nowMs)) continue;
      counts.all += 1;
      const svc = classifyService(h);
      if (svc) counts[svc] += 1;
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

  return (
    <div className="space-y-3">
      {/* Header (archives & CSV only — financial KPIs, PDF & WhatsApp live in Caisse) */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-semibold text-[#111827] tracking-tight leading-none">
            Historique
          </h1>
          <p className="text-xs text-[#6B7280] mt-1">
            Archives des passages, recherche et réimpression de reçus
          </p>
        </div>
        {filteredHistory.length > 0 && activeSubTab === 'passages' && (
          <button
            type="button"
            onClick={handleExport}
            className="h-9 px-3.5 rounded-xl bg-white border border-[#E5E7EB] text-xs font-semibold text-[#111827] hover:bg-[#F6F7F9] inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Exporter CSV</span>
          </button>
        )}
      </div>

      {/* Sub-tabs: Admin sees Passages / Statistiques / Journal; Caissier sees Passages only */}
      <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-2.5">
        {isManager && (
          <div className="grid grid-cols-3 sm:flex items-center gap-1 p-1 bg-[#EAECEF] rounded-xl w-full sm:w-fit">
            {([
              { id: 'passages', label: 'Passages' },
              { id: 'stats', label: 'Statistiques' },
              { id: 'journal', label: `Journal (${auditLog.length})` },
            ] as const).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id)}
                className={`px-2 sm:px-3.5 py-2 sm:py-1.5 rounded-lg text-[11px] sm:text-xs font-semibold whitespace-nowrap truncate transition-all ${
                  activeSubTab === t.id
                    ? 'bg-white text-[#111827] shadow-xs'
                    : 'text-[#6B7280] hover:text-[#111827]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        )}

        {/* Date range filter */}
        {activeSubTab === 'passages' && (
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

      {/* PASSAGES TAB */}
      {activeSubTab === 'passages' && (
        <div className="space-y-3">
          {/* Service filter chips */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 -mx-3 px-3 sm:mx-0 sm:px-0">
            {([
              { id: 'all', label: 'Tout', activeCls: 'bg-[#111827] border-[#111827] text-white' },
              { id: 'chambres', label: 'Chambres', activeCls: 'bg-[#2563EB] border-[#2563EB] text-white' },
              { id: 'appartements', label: 'Appart.', activeCls: 'bg-[#16A34A] border-[#16A34A] text-white' },
              { id: 'piscine', label: 'Piscine & Espace', activeCls: 'bg-[#0891B2] border-[#0891B2] text-white' },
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

          <div className="flex flex-col sm:flex-row sm:items-center gap-2">
            <div className="relative w-full sm:flex-1 sm:min-w-[200px]">
              <Search className="w-4 h-4 text-[#9CA3AF] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Client, chambre, reçu ou réf. paiement…"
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
            <div className="flex items-center gap-2 w-full sm:w-auto">
              <button
                type="button"
                onClick={() => setOnlyUnpaid((prev) => !prev)}
                className={`flex-1 sm:flex-none h-10 px-3.5 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors ${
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
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        onClear();
                        setConfirmClear(false);
                      }}
                      className="h-10 px-3 rounded-xl bg-[#DC2626] text-white text-xs font-semibold whitespace-nowrap"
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
                    className="h-10 px-3.5 rounded-xl bg-white border border-[#E5E7EB] text-xs font-medium text-[#DC2626] hover:bg-[#FEF2F2] inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Vider</span>
                  </button>
                )
              )}
            </div>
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
                      <div className="flex flex-wrap items-center gap-1.5 pt-1.5 border-t border-[#F1F5F9]">
                        <button
                          type="button"
                          onClick={openItemReceipt}
                          className="flex-1 min-w-[92px] h-10 px-2.5 rounded-xl border border-[#E5E7EB] bg-white hover:bg-[#F6F7F9] text-xs font-semibold text-[#111827] inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                        >
                          <Printer className="w-3.5 h-3.5 shrink-0" />
                          <span>Reçu</span>
                        </button>
                        {remaining > 0 && onSettleHistoryItem && (
                          <button
                            type="button"
                            onClick={() => onSettleHistoryItem(item.id)}
                            className="flex-1 min-w-[104px] h-10 px-2.5 rounded-xl bg-[#059669] hover:bg-[#047857] text-white text-xs font-semibold inline-flex items-center justify-center gap-1 whitespace-nowrap"
                          >
                            <Check className="w-3.5 h-3.5 shrink-0" />
                            <span>Encaisser</span>
                          </button>
                        )}
                        {item.guestPhone && (
                          <a
                            href={buildWhatsAppHref(item.guestPhone, buildVisitMessage(item))}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={`WhatsApp ${item.guestPhone}`}
                            className="w-10 h-10 rounded-xl border border-[#BBF7D0] bg-[#F0FDF4] text-[#15803D] flex items-center justify-center shrink-0"
                          >
                            <MessageCircle className="w-4 h-4" />
                          </a>
                        )}
                        {isManager &&
                          (confirmDeleteId === item.id ? (
                            <div className="inline-flex items-center gap-1 shrink-0 ml-auto">
                              <button
                                type="button"
                                onClick={() => {
                                  onDeleteHistoryItem(item.id);
                                  setConfirmDeleteId(null);
                                }}
                                className="h-10 px-2.5 rounded-xl bg-[#DC2626] text-white text-xs font-semibold"
                              >
                                Oui
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="h-10 px-2.5 rounded-xl border border-[#E5E7EB] bg-white text-xs text-[#6B7280]"
                              >
                                Non
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(item.id)}
                              aria-label="Supprimer cette ligne"
                              className="w-10 h-10 rounded-xl border border-transparent hover:border-[#FECACA] hover:bg-[#FEF2F2] text-[#9CA3AF] hover:text-[#DC2626] flex items-center justify-center shrink-0"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          ))}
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
                                href={buildWhatsAppHref(item.guestPhone, buildVisitMessage(item))}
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
                            {isManager &&
                              (confirmDeleteId === item.id ? (
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      onDeleteHistoryItem(item.id);
                                      setConfirmDeleteId(null);
                                    }}
                                    className="h-8 px-2 rounded-lg bg-[#DC2626] text-white text-[11px] font-semibold"
                                  >
                                    Oui
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(null)}
                                    className="h-8 px-2 rounded-lg border border-[#E5E7EB] bg-white text-[11px] text-[#6B7280]"
                                  >
                                    Non
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(item.id)}
                                  title="Supprimer cette ligne"
                                  className="w-8 h-8 rounded-lg border border-transparent hover:border-[#FECACA] hover:bg-[#FEF2F2] inline-flex items-center justify-center text-[#9CA3AF] hover:text-[#DC2626]"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              ))}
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

      {isManager && activeSubTab === 'stats' && (
        <StatisticsPanel history={history} expenses={expenses} rooms={rooms} nowMs={nowMs} />
      )}

      {isManager && activeSubTab === 'journal' && (
        <AuditLogPanel entries={auditLog} isManager={isManager} onClear={onClearAuditLog} />
      )}
    </div>
  );
}
