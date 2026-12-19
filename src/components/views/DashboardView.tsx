import { useMemo } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowRight, Clock, Sparkles, TrendingUp, AlertTriangle } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  formatCompactFCFA,
  formatFCFA,
  getCountdown,
  getRoomPackageRate,
} from '../../lib/format';
import { PACKAGE_LABELS, PAYMENT_METHOD_LABELS, PaymentMethod } from '../../types';
import { BRAND_IMAGES } from '../../lib/seedData';
import { EmptyState, LuxuryImage, SectionHeader } from '../ui/Shared';

export function DashboardView() {
  const {
    rooms,
    reservations,
    payments,
    stockItems,
    staffTasks,
    nowMs,
    isManager,
    initializeDemoData,
    setRoute,
    setQuickReserveOpen,
    setPreselectedRoomId,
    extendReservation,
  } = useApp();

  const stats = useMemo(() => {
    const totalRooms = rooms.length;
    const occupied = rooms.filter((r) => r.status === 'occupee').length;
    const free = rooms.filter((r) => r.status === 'libre').length;
    const cleaning = rooms.filter((r) => r.status === 'a_nettoyer' || r.status === 'en_nettoyage').length;
    const maintenance = rooms.filter((r) => r.status === 'maintenance').length;
    const occupancyRate = totalRooms > 0 ? Math.round((occupied / totalRooms) * 100) : 0;

    const totalRevenue = payments.reduce((sum, p) => sum + p.amount, 0);
    const avgTicket = payments.length > 0 ? Math.round(totalRevenue / payments.length) : 0;

    const activeStays = reservations.filter((r) => r.status === 'en_cours');
    const expiringSoon = activeStays.filter((r) => {
      const cd = getCountdown(r.expectedCheckOutTime, nowMs);
      return cd.isWarning;
    });

    const lowStock = stockItems.filter((i) => i.quantity <= i.minThreshold);
    const openTasks = staffTasks.filter((t) => t.status !== 'terminee');

    return {
      totalRooms,
      occupied,
      free,
      cleaning,
      maintenance,
      occupancyRate,
      totalRevenue,
      avgTicket,
      activeStays,
      expiringSoon,
      lowStock,
      openTasks,
    };
  }, [rooms, reservations, payments, stockItems, staffTasks, nowMs]);

  const paymentBreakdown = useMemo(() => {
    const methods: PaymentMethod[] = ['orange_money', 'wave', 'mtn_momo', 'especes'];
    return methods.map((m) => ({
      name: PAYMENT_METHOD_LABELS[m],
      total: payments.filter((p) => p.method === m).reduce((acc, p) => acc + p.amount, 0),
    }));
  }, [payments]);

  const revenueCurve = useMemo(() => {
    const buckets: { label: string; montant: number }[] = [];
    for (let i = 5; i >= 0; i--) {
      const end = nowMs - i * 3600 * 1000 * 2;
      const start = end - 3600 * 1000 * 2;
      const d = new Date(end);
      const label = `${String(d.getHours()).padStart(2, '0')}h`;
      const sum = payments
        .filter((p) => {
          const t = new Date(p.paidAt).getTime();
          return t >= start && t <= end;
        })
        .reduce((acc, p) => acc + p.amount, 0);
      buckets.push({ label, montant: sum });
    }
    // If all buckets empty, distribute lightly only from real payments
    const hasAny = buckets.some((b) => b.montant > 0);
    if (!hasAny && payments.length > 0) {
      buckets[buckets.length - 1].montant = stats.totalRevenue;
    }
    return buckets;
  }, [payments, nowMs, stats.totalRevenue]);

  if (rooms.length === 0) {
    return (
      <div className="space-y-8">
        <div className="relative rounded-2xl overflow-hidden border border-white/10 min-h-[280px] flex items-end">
          <LuxuryImage
            src={BRAND_IMAGES.suiteRoyale}
            alt="Suite Signature L'Écrin"
            className="absolute inset-0 w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0B0B0D] via-[#0B0B0D]/60 to-transparent" />
          <div className="relative z-10 p-8 sm:p-10 max-w-2xl">
            <h1 className="font-display text-4xl sm:text-5xl text-[#F5F2EB] mb-2">
              Bienvenue sur L’Écrin
            </h1>
            <p className="text-sm text-[#F5F2EB]/80 leading-relaxed">
              Votre espace hôtelier Cloud Firestore est connecté et prêt. Initialisez la structure complète en un clic pour découvrir vos chambres, tarifs FCFA, entrepôts et factures FNE.
            </p>
          </div>
        </div>

        <EmptyState
          title="Aucune chambre configurée"
          description={
            isManager
              ? "Chargez la configuration de départ (8 suites et chambres, 3 entrepôts, stocks, clients fidélité et factures FNE) ou ajoutez vos chambres manuellement depuis l’administration."
              : "Demandez à un administrateur d’initialiser l’établissement pour commencer les opérations."
          }
          actionLabel={isManager ? 'Initialiser l’établissement' : undefined}
          onAction={isManager ? initializeDemoData : undefined}
        />
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <SectionHeader
        title="Tableau de bord"
        subtitle={`${stats.free} libre(s) · ${stats.occupied} occupée(s) · ${stats.cleaning} à préparer · ${stats.maintenance} maintenance`}
        action={
          <button
            type="button"
            onClick={() => setRoute('reports')}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-white/12 text-xs font-medium text-[#F5F2EB] hover:border-[#D4AF6A]/45 hover:text-[#E4C585] transition-colors whitespace-nowrap"
          >
            <span>Rapport financier</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        }
      />

      {/* Primary KPI row — single flat elevation, clean hairline dividers */}
      <div className="grid grid-cols-2 lg:grid-cols-4 bg-[#131317] border border-white/8 rounded-2xl divide-y lg:divide-y-0 lg:divide-x divide-white/8">
        <div className="p-5 sm:p-6">
          <p className="text-xs text-[#A6A095] mb-2">Taux d’occupation</p>
          <p className="font-mono text-2xl sm:text-3xl tabular-nums text-[#F5F2EB]">
            {stats.occupancyRate} %
          </p>
          <p className="text-xs text-[#A6A095] mt-1.5 tabular-nums">
            {stats.occupied} sur {stats.totalRooms} chambres
          </p>
        </div>
        <div className="p-5 sm:p-6">
          <p className="text-xs text-[#A6A095] mb-2">Encaissements enregistrés</p>
          <p className="font-mono text-2xl sm:text-3xl tabular-nums text-[#E4C585]">
            {formatCompactFCFA(stats.totalRevenue)}
          </p>
          <p className="text-xs text-[#A6A095] mt-1.5 tabular-nums">
            {payments.length} transaction(s)
          </p>
        </div>
        <div className="p-5 sm:p-6">
          <p className="text-xs text-[#A6A095] mb-2">Panier moyen</p>
          <p className="font-mono text-2xl sm:text-3xl tabular-nums text-[#F5F2EB]">
            {formatCompactFCFA(stats.avgTicket)}
          </p>
          <p className="text-xs text-[#A6A095] mt-1.5">Par séjour encaissé</p>
        </div>
        <div className="p-5 sm:p-6">
          <p className="text-xs text-[#A6A095] mb-2">Alertes opérationnelles</p>
          <p className="font-mono text-2xl sm:text-3xl tabular-nums text-[#D99B43]">
            {stats.expiringSoon.length + stats.lowStock.length}
          </p>
          <p className="text-xs text-[#A6A095] mt-1.5">
            {stats.expiringSoon.length} fin(s) · {stats.lowStock.length} stock(s) bas
          </p>
        </div>
      </div>

      {/* Analytics charts row */}
      <div className="grid lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 bg-[#131317] border border-white/8 rounded-2xl p-6 flex flex-col">
          <div className="flex items-center justify-between gap-4 mb-6">
            <div>
              <h2 className="font-display text-2xl text-[#F5F2EB]">Évolution des recettes</h2>
              <p className="text-xs text-[#A6A095] mt-0.5">Tranches de 2 heures en FCFA</p>
            </div>
            <TrendingUp className="w-4 h-4 text-[#D4AF6A] shrink-0" />
          </div>
          <div className="h-[240px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={revenueCurve} margin={{ top: 6, right: 12, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="goldFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#D4AF6A" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#D4AF6A" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="rgba(255,255,255,0.06)" vertical={false} />
                <XAxis
                  dataKey="label"
                  stroke="#A6A095"
                  fontSize={11}
                  tickLine={false}
                  axisLine={false}
                />
                <YAxis
                  stroke="#A6A095"
                  fontSize={11}
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={(v) => `${Math.round(v / 1000)}k`}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#1A1A20',
                    border: '1px solid rgba(212,175,106,0.28)',
                    borderRadius: '10px',
                    color: '#F5F2EB',
                    fontSize: '12px',
                  }}
                  formatter={(value) => [formatFCFA(Number(value) || 0), 'Recettes']}
                />
                <Area
                  type="monotone"
                  dataKey="montant"
                  stroke="#D4AF6A"
                  strokeWidth={2}
                  fill="url(#goldFill)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-5 bg-[#131317] border border-white/8 rounded-2xl p-6 flex flex-col">
          <div className="mb-6">
            <h2 className="font-display text-2xl text-[#F5F2EB]">Modes de paiement</h2>
            <p className="text-xs text-[#A6A095] mt-0.5">Mobile Money et espèces encaissés</p>
          </div>
          <div className="h-[240px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={paymentBreakdown} layout="vertical" margin={{ top: 0, right: 16, left: 10, bottom: 0 }}>
                <CartesianGrid stroke="rgba(255,255,255,0.06)" horizontal={false} />
                <XAxis
                  type="number"
                  stroke="#A6A095"
                  fontSize={11}
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={(v) => `${Math.round(v / 1000)}k`}
                />
                <YAxis
                  type="category"
                  dataKey="name"
                  width={95}
                  stroke="#F5F2EB"
                  fontSize={11}
                  tickLine={false}
                  axisLine={false}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#1A1A20',
                    border: '1px solid rgba(212,175,106,0.28)',
                    borderRadius: '10px',
                    color: '#F5F2EB',
                    fontSize: '12px',
                  }}
                  formatter={(value) => [formatFCFA(Number(value) || 0), 'Total']}
                />
                <Bar dataKey="total" fill="#D4AF6A" radius={[0, 6, 6, 0]} barSize={20} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Live stays & operational priorities */}
      <div className="grid lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 bg-[#131317] border border-white/8 rounded-2xl overflow-hidden">
          <div className="px-6 py-5 border-b border-white/8 flex items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-2xl text-[#F5F2EB]">Séjours en cours</h2>
              <p className="text-xs text-[#A6A095] mt-0.5">Chronomètres en direct et prolongations</p>
            </div>
            <button
              type="button"
              onClick={() => setRoute('rooms')}
              className="text-xs text-[#D4AF6A] hover:text-[#E4C585] transition-colors whitespace-nowrap"
            >
              Voir toutes les chambres
            </button>
          </div>

          {stats.activeStays.length === 0 ? (
            <div className="p-8 text-center">
              <p className="text-sm text-[#A6A095] mb-4">Aucun séjour actif actuellement.</p>
              <button
                type="button"
                onClick={() => {
                  setPreselectedRoomId(null);
                  setQuickReserveOpen(true);
                }}
                className="px-5 py-2 rounded-lg bg-[#D4AF6A] text-[#0B0B0D] text-xs font-semibold hover:bg-[#E4C585]"
              >
                Ouvrir un séjour
              </button>
            </div>
          ) : (
            <div className="divide-y divide-white/6">
              {stats.activeStays.map((res) => {
                const cd = getCountdown(res.expectedCheckOutTime, nowMs);
                const room = rooms.find((r) => r.id === res.roomId);
                const oneHourFee = room ? getRoomPackageRate(room, '1h') : 10000;
                return (
                  <div
                    key={res.id}
                    className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-white/[0.02] transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-sm text-[#F5F2EB] font-medium">
                        <span>Chambre {res.roomNumber}</span>
                        <span className="text-[#A6A095]/50">·</span>
                        <span className="truncate">{res.customerName}</span>
                      </div>
                      <p className="text-xs text-[#A6A095] mt-0.5 tabular-nums">
                        {PACKAGE_LABELS[res.packageType]} · {formatFCFA(res.totalAmount)}
                      </p>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <span
                        className={`inline-flex items-center gap-1.5 font-mono text-sm tabular-nums ${
                          cd.isOverdue
                            ? 'text-[#C85A53]'
                            : cd.isWarning
                            ? 'text-[#D99B43]'
                            : 'text-[#F5F2EB]'
                        }`}
                      >
                        <Clock className="w-3.5 h-3.5" />
                        <span>{cd.isOverdue ? `Dépassé ${cd.label}` : cd.label}</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => extendReservation(res, 1, oneHourFee)}
                        className="px-3 py-1.5 rounded-md border border-white/12 text-xs text-[#F5F2EB] hover:border-[#D4AF6A]/45 transition-colors whitespace-nowrap"
                      >
                        +1 h
                      </button>
                      <button
                        type="button"
                        onClick={() => setRoute('cashier')}
                        className="px-3 py-1.5 rounded-md bg-[#D4AF6A]/15 text-[#E4C585] text-xs font-medium hover:bg-[#D4AF6A]/25 transition-colors whitespace-nowrap"
                      >
                        Encaisser
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Right priority watch list */}
        <div className="lg:col-span-5 bg-[#131317] border border-white/8 rounded-2xl overflow-hidden">
          <div className="px-6 py-5 border-b border-white/8 flex items-center justify-between gap-4">
            <h2 className="font-display text-2xl text-[#F5F2EB]">Points d’attention</h2>
            <Sparkles className="w-4 h-4 text-[#D4AF6A] shrink-0" />
          </div>
          <div className="divide-y divide-white/6">
            {stats.lowStock.slice(0, 3).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setRoute('inventory')}
                className="w-full text-left px-6 py-4 flex items-center justify-between gap-3 hover:bg-white/[0.02] transition-colors"
              >
                <div className="min-w-0">
                  <p className="text-sm text-[#F5F2EB] truncate flex items-center gap-2">
                    <AlertTriangle className="w-3.5 h-3.5 text-[#D99B43] shrink-0" />
                    <span>{item.name}</span>
                  </p>
                  <p className="text-xs text-[#A6A095] mt-0.5 tabular-nums">
                    Stock restant : {item.quantity} {item.unit} · seuil {item.minThreshold}
                  </p>
                </div>
                <ArrowRight className="w-4 h-4 text-[#A6A095] shrink-0" />
              </button>
            ))}

            {stats.openTasks.slice(0, 3).map((task) => (
              <button
                key={task.id}
                type="button"
                onClick={() => setRoute('staff_mobile')}
                className="w-full text-left px-6 py-4 flex items-center justify-between gap-3 hover:bg-white/[0.02] transition-colors"
              >
                <div className="min-w-0">
                  <p className="text-sm text-[#F5F2EB] truncate">
                    Chambre {task.roomNumber} · {task.taskType.replace('_', ' ')}
                  </p>
                  <p className="text-xs text-[#A6A095] mt-0.5">
                    Priorité {task.priority} · {task.assignedToName || 'Non assignée'}
                  </p>
                </div>
                <ArrowRight className="w-4 h-4 text-[#A6A095] shrink-0" />
              </button>
            ))}

            {stats.lowStock.length === 0 && stats.openTasks.length === 0 && (
              <div className="p-8 text-center text-sm text-[#A6A095]">
                Toutes les alertes stocks et tâches d’étage sont à jour.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
