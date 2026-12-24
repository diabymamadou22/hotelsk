import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Award, Clock, TrendingUp, Users } from 'lucide-react';
import { formatFCFA } from '../../lib/format';
import {
  ExpenseItem,
  SimpleRoom,
  StayHistoryItem,
  formatEntryUnitLabel,
  getBalanceBreakdown,
} from '../../lib/simpleStore';

type StatsWindow = '7d' | '30d' | 'all';

function localDateKey(d: Date): string {
  const pad = (v: number) => String(v).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function StatisticsPanel({
  history,
  expenses,
  rooms,
  nowMs,
}: {
  history: StayHistoryItem[];
  expenses: ExpenseItem[];
  rooms: SimpleRoom[];
  nowMs: number;
}) {
  const [windowMode, setWindowMode] = useState<StatsWindow>('7d');

  const { scopedHistory, scopedExpenses } = useMemo(() => {
    if (windowMode === 'all') {
      return { scopedHistory: history, scopedExpenses: expenses };
    }
    const days = windowMode === '7d' ? 7 : 30;
    const cutoff = nowMs - days * 24 * 3600 * 1000;
    return {
      scopedHistory: history.filter((h) => new Date(h.endedAt).getTime() >= cutoff),
      scopedExpenses: expenses.filter((e) => new Date(e.createdAt).getTime() >= cutoff),
    };
  }, [history, expenses, windowMode, nowMs]);

  const totalRevenue = useMemo(
    () => scopedHistory.reduce((sum, h) => sum + getBalanceBreakdown(h.amount, h.depositAmount).paid, 0),
    [scopedHistory]
  );
  const totalExpenses = useMemo(
    () => scopedExpenses.reduce((sum, e) => sum + e.amount, 0),
    [scopedExpenses]
  );
  const netProfit = totalRevenue - totalExpenses;
  const avgTicket = scopedHistory.length > 0 ? Math.round(totalRevenue / scopedHistory.length) : 0;

  // Daily Revenue vs Expenses series
  const dailySeries = useMemo(() => {
    const numDays = windowMode === '30d' ? 30 : 7;
    const buckets: Array<{ key: string; label: string; recettes: number; depenses: number }> = [];
    const byKey = new Map<string, { key: string; label: string; recettes: number; depenses: number }>();

    if (windowMode === 'all') {
      for (const h of scopedHistory) {
        const d = new Date(h.endedAt);
        const key = localDateKey(d);
        if (!byKey.has(key)) {
          byKey.set(key, {
            key,
            label: `${d.getDate()}/${d.getMonth() + 1}`,
            recettes: 0,
            depenses: 0,
          });
        }
        byKey.get(key)!.recettes += getBalanceBreakdown(h.amount, h.depositAmount).paid;
      }
      for (const e of scopedExpenses) {
        const d = new Date(e.createdAt);
        const key = localDateKey(d);
        if (!byKey.has(key)) {
          byKey.set(key, {
            key,
            label: `${d.getDate()}/${d.getMonth() + 1}`,
            recettes: 0,
            depenses: 0,
          });
        }
        byKey.get(key)!.depenses += e.amount;
      }
      return Array.from(byKey.values())
        .sort((a, b) => a.key.localeCompare(b.key))
        .slice(-30);
    }

    for (let i = numDays - 1; i >= 0; i--) {
      const d = new Date(nowMs - i * 24 * 3600 * 1000);
      const key = localDateKey(d);
      const label =
        numDays <= 7
          ? d.toLocaleDateString('fr-FR', { weekday: 'short' }).replace('.', '')
          : `${d.getDate()}/${d.getMonth() + 1}`;
      const row = { key, label, recettes: 0, depenses: 0 };
      buckets.push(row);
      byKey.set(key, row);
    }

    for (const h of scopedHistory) {
      const row = byKey.get(localDateKey(new Date(h.endedAt)));
      if (row) row.recettes += getBalanceBreakdown(h.amount, h.depositAmount).paid;
    }
    for (const e of scopedExpenses) {
      const row = byKey.get(localDateKey(new Date(e.createdAt)));
      if (row) row.depenses += e.amount;
    }
    return buckets;
  }, [scopedHistory, scopedExpenses, windowMode, nowMs]);

  // Peak hours (check-in startedAt hour of day 0-23)
  const hourlySeries = useMemo(() => {
    const counts = new Array<number>(24).fill(0);
    for (const h of scopedHistory) {
      const d = new Date(h.startedAt);
      if (!isNaN(d.getTime())) counts[d.getHours()] += 1;
    }
    const maxCount = Math.max(0, ...counts);
    return counts.map((passages, hour) => ({
      hour,
      label: `${String(hour).padStart(2, '0')}h`,
      passages,
      isPeak: maxCount > 0 && passages === maxCount,
    }));
  }, [scopedHistory]);

  const peakHour = useMemo(() => {
    let best = hourlySeries[0];
    for (const row of hourlySeries) {
      if (row.passages > (best?.passages || 0)) best = row;
    }
    return best && best.passages > 0 ? best : null;
  }, [hourlySeries]);

  const apartmentNumbers = useMemo(() => {
    const set = new Set<string>();
    for (const r of rooms) {
      if (r.unitType === 'appartement') set.add(r.number);
    }
    return set;
  }, [rooms]);

  // Per-service revenue & share breakdown
  const serviceProfitability = useMemo(() => {
    const buckets = {
      chambres: { id: 'chambres', label: 'Chambres', color: 'bg-[#2563EB]', text: 'text-[#1D4ED8]', revenue: 0, count: 0 },
      appartements: { id: 'appartements', label: 'Appartements', color: 'bg-[#16A34A]', text: 'text-[#15803D]', revenue: 0, count: 0 },
      piscine: { id: 'piscine', label: 'Piscine & Espace', color: 'bg-[#0891B2]', text: 'text-[#0E7490]', revenue: 0, count: 0 },
    };
    for (const h of scopedHistory) {
      if (h.roomNumber === 'REST') continue;
      const paid = getBalanceBreakdown(h.amount, h.depositAmount).paid;
      if (h.roomNumber === 'PISC' || h.roomNumber === 'ESP' || h.roomNumber === 'EVT') {
        buckets.piscine.revenue += paid;
        buckets.piscine.count += 1;
      } else if (apartmentNumbers.has(h.roomNumber)) {
        buckets.appartements.revenue += paid;
        buckets.appartements.count += 1;
      } else {
        buckets.chambres.revenue += paid;
        buckets.chambres.count += 1;
      }
    }
    const list = [buckets.chambres, buckets.appartements, buckets.piscine];
    const sum = list.reduce((acc, b) => acc + b.revenue, 0);
    return list.map((b) => ({
      ...b,
      sharePct: sum > 0 ? Math.round((b.revenue / sum) * 100) : 0,
      avgTicket: b.count > 0 ? Math.round(b.revenue / b.count) : 0,
    }));
  }, [scopedHistory, apartmentNumbers]);

  // Top rooms / units ranking
  const topRooms = useMemo(() => {
    const map = new Map<string, { key: string; label: string; count: number; total: number }>();
    for (const h of scopedHistory) {
      const key = h.roomNumber;
      const isSpecial =
        h.roomNumber === 'REST' ||
        h.roomNumber === 'PISC' ||
        h.roomNumber === 'ESP' ||
        h.roomNumber === 'EVT';
      const label = isSpecial
        ? formatEntryUnitLabel(h.roomNumber, h.roomName)
        : `${apartmentNumbers.has(h.roomNumber) ? 'Appart.' : 'Ch.'} ${h.roomNumber} · ${h.roomName}`;
      const prev = map.get(key) || {
        key,
        label,
        count: 0,
        total: 0,
      };
      prev.count += 1;
      prev.total += getBalanceBreakdown(h.amount, h.depositAmount).paid;
      map.set(key, prev);
    }
    return Array.from(map.values())
      .sort((a, b) => b.total - a.total)
      .slice(0, 6);
  }, [scopedHistory, apartmentNumbers]);

  // Estimated occupancy rate over selected period (based on stay hours / (rooms * days * 24))
  const occupancyPct = useMemo(() => {
    if (rooms.length === 0 || scopedHistory.length === 0) return 0;
    const days = windowMode === '7d' ? 7 : windowMode === '30d' ? 30 : Math.max(1, dailySeries.length);
    const totalRoomMinutes = rooms.length * days * 24 * 60;
    let usedMinutes = 0;
    for (const h of scopedHistory) {
      const start = new Date(h.startedAt).getTime();
      const end = new Date(h.endedAt).getTime();
      if (!isNaN(start) && !isNaN(end) && end > start) {
        usedMinutes += Math.min(24 * 60, (end - start) / 60000);
      }
    }
    return Math.min(100, Math.round((usedMinutes / totalRoomMinutes) * 100));
  }, [rooms.length, scopedHistory, windowMode, dailySeries.length]);

  // Staff performance breakdown
  const staffBreakdown = useMemo(() => {
    const map = new Map<string, { name: string; count: number; total: number }>();
    for (const h of scopedHistory) {
      const name = h.cashierName || 'Gérant';
      const prev = map.get(name) || { name, count: 0, total: 0 };
      prev.count += 1;
      prev.total += getBalanceBreakdown(h.amount, h.depositAmount).paid;
      map.set(name, prev);
    }
    return Array.from(map.values()).sort((a, b) => b.total - a.total);
  }, [scopedHistory]);

  const maxRoomRev = topRooms[0]?.total || 1;

  return (
    <div className="space-y-4">
      {/* Period switcher */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <p className="text-xs text-[#6B7280]">
          Analyse des recettes, heures de pointe, occupation et meilleures unités.
        </p>
        <div className="grid grid-cols-3 sm:flex items-center gap-1 p-1 bg-[#EAECEF] rounded-xl w-full sm:w-auto">
          {([
            { id: '7d', label: '7 jours' },
            { id: '30d', label: '30 jours' },
            { id: 'all', label: 'Tout' },
          ] as const).map((w) => (
            <button
              key={w.id}
              type="button"
              onClick={() => setWindowMode(w.id)}
              className={`h-9 sm:h-auto px-2.5 sm:px-3 py-1 rounded-lg text-xs font-semibold transition-all whitespace-nowrap ${
                windowMode === w.id
                  ? 'bg-white text-[#111827] shadow-xs'
                  : 'text-[#6B7280] hover:text-[#111827]'
              }`}
            >
              {w.label}
            </button>
          ))}
        </div>
      </div>

      {/* KPI summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-3">
        <div className="bg-white border border-[#E5E7EB] rounded-2xl p-3 sm:p-4 min-w-0">
          <p className="text-[11px] font-medium text-[#6B7280] truncate">Recettes encaissées</p>
          <p className="font-mono sm:font-display text-sm sm:text-xl font-bold text-[#111827] tabular-nums mt-1 whitespace-nowrap truncate">
            {formatFCFA(totalRevenue)}
          </p>
          <p className="text-[10px] sm:text-[11px] text-[#6B7280] mt-0.5 tabular-nums truncate">
            {scopedHistory.length} passage{scopedHistory.length > 1 ? 's' : ''}
          </p>
        </div>
        <div className="bg-white border border-[#E5E7EB] rounded-2xl p-3 sm:p-4 min-w-0">
          <p className="text-[11px] font-medium text-[#6B7280] truncate">Bénéfice net</p>
          <p
            className={`font-mono sm:font-display text-sm sm:text-xl font-bold tabular-nums mt-1 whitespace-nowrap truncate ${
              netProfit >= 0 ? 'text-[#059669]' : 'text-[#DC2626]'
            }`}
          >
            {formatFCFA(netProfit)}
          </p>
          <p className="text-[10px] sm:text-[11px] text-[#6B7280] mt-0.5 tabular-nums truncate">
            Dép. : {formatFCFA(totalExpenses)}
          </p>
        </div>
        <div className="bg-white border border-[#E5E7EB] rounded-2xl p-3 sm:p-4 min-w-0">
          <p className="text-[11px] font-medium text-[#6B7280] truncate">Panier moyen</p>
          <p className="font-mono sm:font-display text-sm sm:text-xl font-bold text-[#2563EB] tabular-nums mt-1 whitespace-nowrap truncate">
            {formatFCFA(avgTicket)}
          </p>
          <p className="text-[10px] sm:text-[11px] text-[#6B7280] mt-0.5 tabular-nums truncate">
            Occupation : {occupancyPct}%
          </p>
        </div>
        <div className="bg-white border border-[#E5E7EB] rounded-2xl p-3 sm:p-4 min-w-0">
          <p className="text-[11px] font-medium text-[#6B7280] truncate">Heure de pointe</p>
          <p className="font-mono sm:font-display text-sm sm:text-xl font-bold text-[#D97706] tabular-nums mt-1 whitespace-nowrap truncate">
            {peakHour ? peakHour.label : '—'}
          </p>
          <p className="text-[10px] sm:text-[11px] text-[#6B7280] mt-0.5 tabular-nums truncate">
            {peakHour ? `${peakHour.passages} arrivée${peakHour.passages > 1 ? 's' : ''}` : 'Aucune donnée'}
          </p>
        </div>
      </div>

      {/* Per-service profitability comparison */}
      <section className="bg-white border border-[#E5E7EB] rounded-2xl p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display text-base font-semibold text-[#111827]">
            Rentabilité par service
          </h3>
          <span className="text-[11px] font-medium text-[#6B7280] tabular-nums">
            Marge globale :{' '}
            <strong className={netProfit >= 0 ? 'text-[#059669]' : 'text-[#DC2626]'}>
              {totalRevenue > 0 ? `${Math.round((netProfit / totalRevenue) * 100)}%` : '—'}
            </strong>
          </span>
        </div>
        {totalRevenue > 0 && (
          <div className="h-2.5 w-full rounded-full bg-[#F1F5F9] overflow-hidden flex">
            {serviceProfitability.map((s) =>
              s.revenue > 0 ? (
                <div
                  key={s.id}
                  className={`${s.color} h-full transition-all`}
                  style={{ width: `${Math.max(2, s.sharePct)}%` }}
                  title={`${s.label} : ${s.sharePct}%`}
                />
              ) : null
            )}
          </div>
        )}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          {serviceProfitability.map((s) => (
            <div
              key={s.id}
              className="rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] p-3 space-y-1"
            >
              <div className="flex items-center justify-between gap-2">
                <span className={`text-xs font-bold ${s.text}`}>{s.label}</span>
                <span className="text-[11px] font-semibold text-[#6B7280] tabular-nums">
                  {s.sharePct}%
                </span>
              </div>
              <p className="font-mono text-base font-bold text-[#111827] tabular-nums">
                {formatFCFA(s.revenue)}
              </p>
              <p className="text-[11px] text-[#6B7280] tabular-nums">
                {s.count} vente{s.count > 1 ? 's' : ''} · moy. {formatFCFA(s.avgTicket)}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Charts grid */}
      <div className="grid lg:grid-cols-2 gap-4">
        {/* Daily Revenue vs Expenses */}
        <section className="bg-white border border-[#E5E7EB] rounded-2xl p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-base font-semibold text-[#111827] inline-flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-[#2563EB]" />
              <span>Recettes vs Dépenses</span>
            </h3>
            <span className="text-[11px] text-[#6B7280]">FCFA</span>
          </div>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={dailySeries} margin={{ top: 8, right: 6, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#F1F5F9" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#6B7280' }} axisLine={false} tickLine={false} />
                <YAxis
                  tick={{ fontSize: 10, fill: '#6B7280' }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => (v >= 1000 ? `${Math.round(v / 1000)}k` : String(v))}
                />
                <Tooltip
                  formatter={(value: unknown, name: unknown) => [
                    formatFCFA(Number(value) || 0),
                    name === 'recettes' ? 'Recettes' : 'Dépenses',
                  ]}
                  contentStyle={{
                    borderRadius: '12px',
                    border: '1px solid #E5E7EB',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="recettes" fill="#2563EB" radius={[6, 6, 0, 0]} maxBarSize={28} />
                <Bar dataKey="depenses" fill="#EF4444" radius={[6, 6, 0, 0]} maxBarSize={28} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        {/* Peak Hours */}
        <section className="bg-white border border-[#E5E7EB] rounded-2xl p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-base font-semibold text-[#111827] inline-flex items-center gap-2">
              <Clock className="w-4 h-4 text-[#D97706]" />
              <span>Heures de pointe (arrivées)</span>
            </h3>
            <span className="text-[11px] text-[#6B7280]">00h – 23h</span>
          </div>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={hourlySeries} margin={{ top: 8, right: 6, left: -24, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#F1F5F9" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 10, fill: '#6B7280' }}
                  interval={2}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: '#6B7280' }} axisLine={false} tickLine={false} />
                <Tooltip
                  formatter={(value: unknown) => [
                    `${Number(value) || 0} arrivée${Number(value) > 1 ? 's' : ''}`,
                    'Passages',
                  ]}
                  contentStyle={{
                    borderRadius: '12px',
                    border: '1px solid #E5E7EB',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="passages" radius={[4, 4, 0, 0]} maxBarSize={16}>
                  {hourlySeries.map((entry) => (
                    <Cell key={entry.hour} fill={entry.isPeak ? '#D97706' : '#CBD5E1'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      {/* Bottom ranking grid */}
      <div className="grid lg:grid-cols-2 gap-4">
        {/* Top Rooms */}
        <section className="bg-white border border-[#E5E7EB] rounded-2xl p-4 sm:p-5 space-y-3">
          <h3 className="font-display text-base font-semibold text-[#111827] inline-flex items-center gap-2">
            <Award className="w-4 h-4 text-[#059669]" />
            <span>Meilleures unités &amp; services</span>
          </h3>
          {topRooms.length === 0 ? (
            <p className="text-xs text-[#6B7280] py-4 text-center">
              Aucun passage sur cette période.
            </p>
          ) : (
            <div className="space-y-3">
              {topRooms.map((r, idx) => {
                const pct = Math.max(6, Math.round((r.total / maxRoomRev) * 100));
                return (
                  <div key={r.key} className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-[#111827] truncate">
                        {idx + 1}. {r.label}
                      </span>
                      <span className="font-mono text-[#111827] font-semibold tabular-nums whitespace-nowrap">
                        {formatFCFA(r.total)}{' '}
                        <span className="text-[#6B7280] font-normal">({r.count})</span>
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-[#F1F5F9] overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          idx === 0 ? 'bg-[#059669]' : 'bg-[#2563EB]/80'
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Staff Performance */}
        <section className="bg-white border border-[#E5E7EB] rounded-2xl p-4 sm:p-5 space-y-3">
          <h3 className="font-display text-base font-semibold text-[#111827] inline-flex items-center gap-2">
            <Users className="w-4 h-4 text-[#2563EB]" />
            <span>Activité par opérateur</span>
          </h3>
          {staffBreakdown.length === 0 ? (
            <p className="text-xs text-[#6B7280] py-4 text-center">
              Aucun passage enregistré sur cette période.
            </p>
          ) : (
            <div className="divide-y divide-[#F1F5F9]">
              {staffBreakdown.map((s) => (
                <div key={s.name} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                  <div>
                    <p className="font-semibold text-[#111827]">{s.name}</p>
                    <p className="text-[#6B7280] tabular-nums">
                      {s.count} passage{s.count > 1 ? 's' : ''} clôturé{s.count > 1 ? 's' : ''}
                    </p>
                  </div>
                  <span className="font-mono font-bold text-[#111827] tabular-nums">
                    {formatFCFA(s.total)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
