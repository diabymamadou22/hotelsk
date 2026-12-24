import { useMemo, useState } from 'react';
import { ArrowRight, ChevronDown, ChevronUp, TrendingDown, TrendingUp } from 'lucide-react';
import { formatFCFA } from '../../lib/format';
import {
  ExpenseItem,
  SimpleRoom,
  StayHistoryItem,
  getBalanceBreakdown,
  isSameLocalDay,
} from '../../lib/simpleStore';

type OverviewRange = 'today' | '7d' | '30d';
export type DashboardServiceScope = 'rooms' | 'apartments' | 'pool';

const RANGE_LABELS: Record<OverviewRange, string> = {
  today: 'Aujourd’hui',
  '7d': '7 jours',
  '30d': '30 jours',
};

const SERVICE_META: Record<
  DashboardServiceScope,
  {
    title: string;
    subtitle: string;
    badgeCls: string;
    barCls: string;
    accentText: string;
    borderCls: string;
    unitWord: string;
    unitWordPlural: string;
  }
> = {
  rooms: {
    title: 'Tableau de bord — Chambres',
    subtitle: 'Recettes et paiements des chambres',
    badgeCls: 'bg-[#EFF6FF] text-[#1D4ED8] border-[#BFDBFE]',
    barCls: 'bg-[#2563EB]',
    accentText: 'text-[#1D4ED8]',
    borderCls: 'border-[#BFDBFE]',
    unitWord: 'passage',
    unitWordPlural: 'passages',
  },
  apartments: {
    title: 'Tableau de bord — Appartements',
    subtitle: 'Recettes et paiements des appartements',
    badgeCls: 'bg-[#F0FDF4] text-[#15803D] border-[#BBF7D0]',
    barCls: 'bg-[#16A34A]',
    accentText: 'text-[#15803D]',
    borderCls: 'border-[#BBF7D0]',
    unitWord: 'location',
    unitWordPlural: 'locations',
  },
  pool: {
    title: 'Tableau de bord — Piscine & Espace',
    subtitle: 'Entrées piscine, espace et événements',
    badgeCls: 'bg-[#ECFEFF] text-[#0E7490] border-[#A5F3FC]',
    barCls: 'bg-[#0891B2]',
    accentText: 'text-[#0E7490]',
    borderCls: 'border-[#A5F3FC]',
    unitWord: 'ticket',
    unitWordPlural: 'tickets',
  },
};

function matchesOverviewRange(iso: string, range: OverviewRange, nowMs: number): boolean {
  if (range === 'today') return isSameLocalDay(iso, nowMs);
  const t = new Date(iso).getTime();
  if (isNaN(t)) return false;
  const days = range === '7d' ? 7 : 30;
  return nowMs - t <= days * 24 * 3600 * 1000;
}

export function AdminDashboardOverview({
  serviceFilter,
  history,
  expenses = [],
  rooms,
  nowMs,
  onOpenCash,
  onOpenService,
}: {
  serviceFilter?: DashboardServiceScope;
  history: StayHistoryItem[];
  expenses?: ExpenseItem[];
  rooms: SimpleRoom[];
  nowMs: number;
  onOpenCash?: () => void;
  onOpenService?: (svc: DashboardServiceScope) => void;
}) {
  const [range, setRange] = useState<OverviewRange>('today');
  const [collapsed, setCollapsed] = useState(false);

  const metrics = useMemo(() => {
    const aptNums = new Set<string>();
    for (const r of rooms) {
      if (r.unitType === 'appartement') aptNums.add(r.number);
    }

    const services = {
      rooms: {
        id: 'rooms' as const,
        label: 'Chambres',
        bar: 'bg-[#2563EB]',
        text: 'text-[#1D4ED8]',
        border: 'hover:border-[#93C5FD]',
        revenue: 0,
        count: 0,
      },
      apartments: {
        id: 'apartments' as const,
        label: 'Appartements',
        bar: 'bg-[#16A34A]',
        text: 'text-[#15803D]',
        border: 'hover:border-[#86EFAC]',
        revenue: 0,
        count: 0,
      },
      pool: {
        id: 'pool' as const,
        label: 'Piscine & Espace',
        bar: 'bg-[#0891B2]',
        text: 'text-[#0E7490]',
        border: 'hover:border-[#67E8F9]',
        revenue: 0,
        count: 0,
      },
    };

    const poolDetails = {
      piscine: { label: 'Piscine', revenue: 0, count: 0, bar: 'bg-[#2563EB]', text: 'text-[#1D4ED8]' },
      espace: { label: 'Espace seul', revenue: 0, count: 0, bar: 'bg-[#16A34A]', text: 'text-[#15803D]' },
      events: { label: 'Événements', revenue: 0, count: 0, bar: 'bg-[#D97706]', text: 'text-[#B45309]' },
    };

    let pendingDue = 0;
    let totalRevenue = 0;
    let salesCount = 0;
    let unpaidCount = 0;
    let cashTotal = 0;
    let mobileTotal = 0;
    let cardTotal = 0;

    for (const h of history) {
      if (!matchesOverviewRange(h.endedAt, range, nowMs)) continue;
      if (h.roomNumber === 'REST') continue;

      const isPoolEntry =
        h.roomNumber === 'PISC' || h.roomNumber === 'ESP' || h.roomNumber === 'EVT';
      const itemScope: DashboardServiceScope = isPoolEntry
        ? 'pool'
        : aptNums.has(h.roomNumber)
        ? 'apartments'
        : 'rooms';

      const { paid, remaining } = getBalanceBreakdown(h.amount, h.depositAmount);
      services[itemScope].revenue += paid;
      services[itemScope].count += 1;

      if (serviceFilter && itemScope !== serviceFilter) continue;

      totalRevenue += paid;
      pendingDue += remaining;
      salesCount += 1;
      if (remaining > 0) unpaidCount += 1;

      if (h.paymentMethod === 'Mobile Money') mobileTotal += paid;
      else if (h.paymentMethod === 'Carte') cardTotal += paid;
      else cashTotal += paid;

      if (itemScope === 'pool') {
        if (h.roomNumber === 'PISC') {
          poolDetails.piscine.revenue += paid;
          poolDetails.piscine.count += 1;
        } else if (h.roomNumber === 'ESP') {
          poolDetails.espace.revenue += paid;
          poolDetails.espace.count += 1;
        } else {
          poolDetails.events.revenue += paid;
          poolDetails.events.count += 1;
        }
      }
    }

    const totalExpenses = serviceFilter
      ? 0
      : expenses
          .filter((e) => matchesOverviewRange(e.createdAt, range, nowMs))
          .reduce((sum, e) => sum + e.amount, 0);
    const netProfit = totalRevenue - totalExpenses;
    const marginPct = totalRevenue > 0 ? Math.round((netProfit / totalRevenue) * 100) : 0;
    const avgTicket = salesCount > 0 ? Math.round(totalRevenue / salesCount) : 0;

    const list = [services.rooms, services.apartments, services.pool].map((s) => ({
      ...s,
      sharePct: totalRevenue > 0 ? Math.round((s.revenue / totalRevenue) * 100) : 0,
    }));

    return {
      totalRevenue,
      totalExpenses,
      netProfit,
      marginPct,
      avgTicket,
      salesCount,
      unpaidCount,
      pendingDue,
      cashTotal,
      mobileTotal,
      cardTotal,
      services: list,
      poolSubList: [poolDetails.piscine, poolDetails.espace, poolDetails.events],
    };
  }, [history, expenses, rooms, range, nowMs, serviceFilter]);

  // Dedicated per-service dashboard (Chambres, Appartements, Piscine & Espace)
  if (serviceFilter) {
    const meta = SERVICE_META[serviceFilter];
    const unitText = metrics.salesCount > 1 ? meta.unitWordPlural : meta.unitWord;
    const payBase = Math.max(1, metrics.totalRevenue);
    const cashPct = metrics.totalRevenue > 0 ? Math.round((metrics.cashTotal / payBase) * 100) : 0;
    const mobilePct = metrics.totalRevenue > 0 ? Math.round((metrics.mobileTotal / payBase) * 100) : 0;
    const cardPct = metrics.totalRevenue > 0 ? Math.max(0, 100 - cashPct - mobilePct) : 0;

    return (
      <section
        className={`relative overflow-hidden bg-white border ${meta.borderCls} rounded-2xl p-3.5 sm:p-4 space-y-3 shadow-xs`}
      >
        <span className={`absolute top-0 left-0 right-0 h-1 ${meta.barCls}`} />

        {/* Header + collapse toggle + range toggle */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-0.5">
          <div className="flex items-start justify-between gap-2 min-w-0">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="font-display text-sm sm:text-base font-bold text-[#111827] leading-tight truncate">
                  {meta.title}
                </h2>
                <span
                  className={`text-[10px] font-bold uppercase tracking-wide px-1.5 py-0.5 rounded-full border shrink-0 ${meta.badgeCls}`}
                >
                  Admin
                </span>
              </div>
              <p className="text-[11px] text-[#6B7280] mt-0.5 truncate">
                {meta.subtitle} ({RANGE_LABELS[range]})
              </p>
            </div>
            <button
              type="button"
              onClick={() => setCollapsed((prev) => !prev)}
              aria-label={collapsed ? 'Afficher le tableau de bord' : 'Réduire le tableau de bord'}
              className="sm:hidden w-8 h-8 rounded-lg border border-[#E5E7EB] bg-[#F9FAFB] text-[#4B5563] inline-flex items-center justify-center shrink-0"
            >
              {collapsed ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
            </button>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {!collapsed && (
              <div className="grid grid-cols-3 sm:flex items-center gap-1 p-1 bg-[#F3F4F6] border border-[#E5E7EB] rounded-xl w-full sm:w-auto">
                {(['today', '7d', '30d'] as const).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setRange(r)}
                    className={`h-8 px-2.5 rounded-lg text-[11px] font-semibold whitespace-nowrap transition-all tap-press ${
                      range === r
                        ? 'bg-white text-[#111827] shadow-xs'
                        : 'text-[#6B7280] hover:text-[#111827]'
                    }`}
                  >
                    {RANGE_LABELS[r]}
                  </button>
                ))}
              </div>
            )}
            <button
              type="button"
              onClick={() => setCollapsed((prev) => !prev)}
              aria-label={collapsed ? 'Afficher le tableau de bord' : 'Réduire le tableau de bord'}
              className="hidden sm:inline-flex h-9 w-9 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] hover:bg-[#F3F4F6] text-[#4B5563] items-center justify-center shrink-0"
            >
              {collapsed ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {!collapsed && (
          <>
            {/* 4 focused KPIs for this service */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
              <div className="rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] p-2.5 min-w-0">
                <p className="text-[11px] font-medium text-[#6B7280] truncate">Recettes</p>
                <p className={`font-mono text-sm sm:text-base font-bold tabular-nums mt-0.5 whitespace-nowrap truncate ${meta.accentText}`}>
                  {formatFCFA(metrics.totalRevenue)}
                </p>
                <p className="text-[10px] text-[#6B7280] tabular-nums truncate mt-0.5">
                  {metrics.salesCount} {unitText}
                </p>
              </div>

              <div className="rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] p-2.5 min-w-0">
                <p className="text-[11px] font-medium text-[#6B7280] truncate">Panier moyen</p>
                <p className="font-mono text-sm sm:text-base font-bold text-[#111827] tabular-nums mt-0.5 whitespace-nowrap truncate">
                  {formatFCFA(metrics.avgTicket)}
                </p>
                <p className="text-[10px] text-[#6B7280] truncate mt-0.5">Par {meta.unitWord}</p>
              </div>

              <div className="rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] p-2.5 min-w-0">
                <p className="text-[11px] font-medium text-[#6B7280] truncate">Esp. / Mobile</p>
                <p className="font-mono text-xs sm:text-sm font-bold text-[#059669] tabular-nums mt-0.5 whitespace-nowrap truncate">
                  {formatFCFA(metrics.cashTotal)}
                </p>
                <p className="font-mono text-[10px] font-semibold text-[#D97706] tabular-nums truncate mt-0.5">
                  Mob. {formatFCFA(metrics.mobileTotal)}
                  {metrics.cardTotal > 0 ? ` · C. ${formatFCFA(metrics.cardTotal)}` : ''}
                </p>
              </div>

              <div className="rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] p-2.5 min-w-0">
                <p className="text-[11px] font-medium text-[#6B7280] truncate">Reste à encaisser</p>
                <p
                  className={`font-mono text-sm sm:text-base font-bold tabular-nums mt-0.5 whitespace-nowrap truncate ${
                    metrics.pendingDue > 0 ? 'text-[#B45309]' : 'text-[#111827]'
                  }`}
                >
                  {formatFCFA(metrics.pendingDue)}
                </p>
                {onOpenCash ? (
                  <button
                    type="button"
                    onClick={onOpenCash}
                    className="mt-0.5 text-[10px] font-semibold text-[#2563EB] hover:underline inline-flex items-center gap-0.5"
                  >
                    <span>Voir caisse</span>
                    <ArrowRight className="w-3 h-3" />
                  </button>
                ) : (
                  <p className="text-[10px] text-[#6B7280] tabular-nums mt-0.5 truncate">
                    {metrics.unpaidCount > 0 ? `${metrics.unpaidCount} impayé(s)` : 'Tout réglé'}
                  </p>
                )}
              </div>
            </div>

            {/* Payment bar */}
            {metrics.totalRevenue > 0 && (
              <div className="space-y-1">
                <div className="h-2 w-full rounded-full bg-[#F1F5F9] overflow-hidden flex">
                  {metrics.cashTotal > 0 && (
                    <div className="bg-[#059669] h-full" style={{ width: `${Math.max(3, cashPct)}%` }} />
                  )}
                  {metrics.mobileTotal > 0 && (
                    <div className="bg-[#D97706] h-full" style={{ width: `${Math.max(3, mobilePct)}%` }} />
                  )}
                  {metrics.cardTotal > 0 && (
                    <div className="bg-[#2563EB] h-full" style={{ width: `${Math.max(3, cardPct)}%` }} />
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[10px] text-[#6B7280] tabular-nums">
                  <span>Espèces {cashPct}%</span>
                  <span>Mobile Money {mobilePct}%</span>
                  {metrics.cardTotal > 0 && <span>Carte {cardPct}%</span>}
                </div>
              </div>
            )}

            {/* Extra sub-breakdown tailored for Piscine & Espace */}
            {serviceFilter === 'pool' && (
              <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
                {metrics.poolSubList.map((sub) => (
                  <div
                    key={sub.label}
                    className="rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] px-2.5 py-2 min-w-0"
                  >
                    <p className={`text-[10px] sm:text-[11px] font-bold truncate ${sub.text}`}>
                      {sub.label}
                    </p>
                    <p className="font-mono text-xs sm:text-sm font-bold text-[#111827] tabular-nums whitespace-nowrap truncate mt-0.5">
                      {formatFCFA(sub.revenue)}
                    </p>
                    <p className="text-[10px] text-[#6B7280] tabular-nums truncate">
                      {sub.count} vente{sub.count > 1 ? 's' : ''}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </section>
    );
  }

  // Global overview mode (kept available if needed outside service pages)
  return (
    <section className="bg-white border border-[#E5E7EB] rounded-2xl p-4 sm:p-5 space-y-4 shadow-xs">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h2 className="font-display text-base sm:text-lg font-bold text-[#111827] leading-tight truncate">
              Tableau de bord patron
            </h2>
            <span className="text-[10px] font-bold uppercase tracking-wide px-2 py-0.5 rounded-full bg-[#EEF2FF] text-[#3730A3] border border-[#C7D2FE] shrink-0">
              Admin
            </span>
          </div>
          <p className="text-[11px] sm:text-xs text-[#6B7280] mt-0.5">
            Recettes, dépenses et rentabilité ({RANGE_LABELS[range]})
          </p>
        </div>

        <div className="grid grid-cols-3 sm:flex items-center gap-1 p-1 bg-[#F3F4F6] border border-[#E5E7EB] rounded-xl w-full sm:w-auto">
          {(['today', '7d', '30d'] as const).map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setRange(r)}
              className={`h-9 sm:h-8 px-2 sm:px-3 rounded-lg text-[11px] font-semibold whitespace-nowrap transition-all tap-press ${
                range === r
                  ? 'bg-white text-[#111827] shadow-xs'
                  : 'text-[#6B7280] hover:text-[#111827]'
              }`}
            >
              {RANGE_LABELS[r]}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-2.5">
        <div className="rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] p-2.5 sm:p-3 min-w-0">
          <p className="text-[11px] font-medium text-[#6B7280] truncate">Recettes encaissées</p>
          <p className="font-mono text-sm sm:text-lg font-bold text-[#059669] tabular-nums mt-0.5 whitespace-nowrap truncate">
            {formatFCFA(metrics.totalRevenue)}
          </p>
          <p className="text-[10px] text-[#6B7280] tabular-nums truncate mt-0.5">
            Esp. {formatFCFA(metrics.cashTotal)} · Mob. {formatFCFA(metrics.mobileTotal)}
          </p>
        </div>

        <div className="rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] p-2.5 sm:p-3 min-w-0">
          <p className="text-[11px] font-medium text-[#6B7280] truncate">Dépenses globales</p>
          <p className="font-mono text-sm sm:text-lg font-bold text-[#DC2626] tabular-nums mt-0.5 whitespace-nowrap truncate">
            -{formatFCFA(metrics.totalExpenses)}
          </p>
          <p className="text-[10px] text-[#6B7280] mt-0.5 truncate">Sorties de caisse</p>
        </div>

        <div
          className={`rounded-xl border p-2.5 sm:p-3 min-w-0 ${
            metrics.netProfit >= 0
              ? 'bg-[#ECFDF5] border-[#A7F3D0]'
              : 'bg-[#FEF2F2] border-[#FECACA]'
          }`}
        >
          <p
            className={`text-[11px] font-semibold inline-flex items-center gap-1 max-w-full ${
              metrics.netProfit >= 0 ? 'text-[#065F46]' : 'text-[#991B1B]'
            }`}
          >
            {metrics.netProfit >= 0 ? (
              <TrendingUp className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <TrendingDown className="w-3.5 h-3.5 shrink-0" />
            )}
            <span className="truncate">Bénéfice net</span>
          </p>
          <p
            className={`font-mono text-sm sm:text-lg font-bold tabular-nums mt-0.5 whitespace-nowrap truncate ${
              metrics.netProfit >= 0 ? 'text-[#047857]' : 'text-[#B91C1C]'
            }`}
          >
            {formatFCFA(metrics.netProfit)}
          </p>
          <p className="text-[10px] font-medium opacity-80 tabular-nums mt-0.5 truncate">
            {metrics.totalRevenue > 0 ? `Marge ${metrics.marginPct}%` : 'En attente de ventes'}
          </p>
        </div>

        <div className="rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] p-2.5 sm:p-3 min-w-0">
          <p className="text-[11px] font-medium text-[#6B7280] truncate">Reste à encaisser</p>
          <p
            className={`font-mono text-sm sm:text-lg font-bold tabular-nums mt-0.5 whitespace-nowrap truncate ${
              metrics.pendingDue > 0 ? 'text-[#B45309]' : 'text-[#111827]'
            }`}
          >
            {formatFCFA(metrics.pendingDue)}
          </p>
          {onOpenCash && (
            <button
              type="button"
              onClick={onOpenCash}
              className="mt-0.5 text-[10px] font-semibold text-[#2563EB] hover:underline inline-flex items-center gap-0.5"
            >
              <span>Détail &amp; clôture</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {metrics.totalRevenue > 0 && (
        <div className="space-y-1.5">
          <div className="h-2.5 w-full rounded-full bg-[#F1F5F9] overflow-hidden flex">
            {metrics.services.map((s) =>
              s.revenue > 0 ? (
                <div
                  key={s.id}
                  className={`${s.bar} h-full transition-all`}
                  style={{ width: `${Math.max(3, s.sharePct)}%` }}
                  title={`${s.label} : ${s.sharePct}%`}
                />
              ) : null
            )}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        {metrics.services.map((s) => (
          <button
            key={s.id}
            type="button"
            onClick={() => onOpenService?.(s.id)}
            className={`relative overflow-hidden rounded-xl bg-white border border-[#E5E7EB] ${s.border} px-3.5 py-2.5 text-left tap-press transition-colors`}
          >
            <span className={`absolute top-0 left-0 bottom-0 w-1 ${s.bar}`} />
            <div className="flex items-center justify-between gap-2 pl-1.5">
              <span className={`text-xs font-bold ${s.text}`}>{s.label}</span>
              <span className="text-[11px] font-semibold text-[#6B7280] tabular-nums">
                {s.sharePct}%
              </span>
            </div>
            <div className="flex items-baseline justify-between gap-2 pl-1.5 mt-0.5">
              <span className="font-mono text-sm sm:text-base font-bold text-[#111827] tabular-nums truncate">
                {formatFCFA(s.revenue)}
              </span>
              <span className="text-[10px] text-[#6B7280] whitespace-nowrap tabular-nums">
                {s.count} vente{s.count > 1 ? 's' : ''}
              </span>
            </div>
          </button>
        ))}
      </div>
    </section>
  );
}
