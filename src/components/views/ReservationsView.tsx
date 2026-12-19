import { useMemo, useState } from 'react';
import { Check, Plus, Search, XCircle } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { formatDateTime, formatFCFA, getCountdown } from '../../lib/format';
import { PACKAGE_LABELS, ReservationStatus } from '../../types';
import { EmptyState, SectionHeader } from '../ui/Shared';

const STATUS_TABS: { id: 'all' | ReservationStatus; label: string }[] = [
  { id: 'all', label: 'Toutes' },
  { id: 'en_cours', label: 'En cours' },
  { id: 'reservee', label: 'Réservées' },
  { id: 'terminee', label: 'Terminées' },
  { id: 'annulee', label: 'Annulées' },
];

export function ReservationsView() {
  const {
    reservations,
    nowMs,
    setQuickReserveOpen,
    setPreselectedRoomId,
    activateReservedStay,
    cancelReservation,
    setRoute,
  } = useApp();

  const [tab, setTab] = useState<'all' | ReservationStatus>('all');
  const [search, setSearch] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return reservations.filter((r) => {
      if (tab !== 'all' && r.status !== tab) return false;
      if (!q) return true;
      return (
        r.customerName.toLowerCase().includes(q) ||
        r.roomNumber.toLowerCase().includes(q) ||
        (r.customerPhone || '').toLowerCase().includes(q)
      );
    });
  }, [reservations, tab, search]);

  const statusLabel = (s: ReservationStatus) => {
    switch (s) {
      case 'reservee':
        return { text: 'Réservée', color: 'text-[#F5F2EB]' };
      case 'en_cours':
        return { text: 'En cours', color: 'text-[#D4AF6A]' };
      case 'terminee':
        return { text: 'Terminée', color: 'text-[#3FA678]' };
      case 'annulee':
        return { text: 'Annulée', color: 'text-[#C85A53]' };
    }
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Réservations en temps réel"
        subtitle="Planning des séjours horaires, arrivées prévues et historique complet"
        action={
          <button
            type="button"
            onClick={() => {
              setPreselectedRoomId(null);
              setQuickReserveOpen(true);
            }}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#D4AF6A] text-[#0B0B0D] text-xs font-semibold hover:bg-[#E4C585] transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Nouvelle réservation</span>
          </button>
        }
      />

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-[#131317] border border-white/8 rounded-xl w-fit">
          {STATUS_TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-3.5 py-2 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                tab === t.id ? 'bg-[#D4AF6A] text-[#0B0B0D]' : 'text-[#A6A095] hover:text-[#F5F2EB]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-[#A6A095] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Rechercher client ou chambre…"
            className="w-full h-10 pl-9 pr-3 rounded-lg bg-[#131317] border border-white/10 text-xs text-[#F5F2EB] focus:border-[#D4AF6A]"
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="Aucune réservation trouvée"
          description="Créez une nouvelle entrée ou ajustez vos critères de recherche."
          actionLabel="Nouvelle réservation"
          onAction={() => setQuickReserveOpen(true)}
        />
      ) : (
        <div className="bg-[#131317] border border-white/8 rounded-2xl overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[760px]">
            <thead>
              <tr className="border-b border-white/8 text-[11px] font-medium text-[#A6A095]">
                <th className="py-3.5 px-5">Chambre</th>
                <th className="py-3.5 px-4">Client</th>
                <th className="py-3.5 px-4">Formule</th>
                <th className="py-3.5 px-4">Entrée / Sortie prévue</th>
                <th className="py-3.5 px-4">Statut</th>
                <th className="py-3.5 px-4 text-right">Total TTC</th>
                <th className="py-3.5 px-5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/6 text-sm">
              {filtered.map((res) => {
                const st = statusLabel(res.status);
                const cd = res.status === 'en_cours' ? getCountdown(res.expectedCheckOutTime, nowMs) : null;
                return (
                  <tr key={res.id} className="hover:bg-white/[0.02] transition-colors">
                    <td className="py-3.5 px-5 font-mono text-[#F5F2EB] tabular-nums">{res.roomNumber}</td>
                    <td className="py-3.5 px-4">
                      <p className="text-[#F5F2EB] font-medium">{res.customerName}</p>
                      {res.customerPhone && (
                        <p className="text-xs text-[#A6A095] font-mono tabular-nums">{res.customerPhone}</p>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-[#A6A095]">{PACKAGE_LABELS[res.packageType]}</td>
                    <td className="py-3.5 px-4 text-xs text-[#A6A095] tabular-nums">
                      <p>{formatDateTime(res.checkInTime)}</p>
                      <p className={cd?.isWarning ? 'text-[#D99B43]' : ''}>
                        → {formatDateTime(res.expectedCheckOutTime)}
                        {cd ? ` (${cd.isOverdue ? cd.label : cd.label})` : ''}
                      </p>
                    </td>
                    <td className={`py-3.5 px-4 text-xs font-medium ${st.color}`}>
                      {st.text}
                      {res.paymentStatus === 'paye' && (
                        <span className="text-[#3FA678] font-normal"> · payée</span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono text-[#E4C585] tabular-nums">
                      {formatFCFA(res.totalAmount)}
                    </td>
                    <td className="py-3.5 px-5 text-right">
                      <div className="inline-flex items-center gap-2">
                        {res.status === 'reservee' && (
                          <button
                            type="button"
                            onClick={() => activateReservedStay(res)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-[#D4AF6A] text-[#0B0B0D] text-xs font-semibold hover:bg-[#E4C585]"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>Arrivée</span>
                          </button>
                        )}
                        {res.status === 'en_cours' && res.paymentStatus !== 'paye' && (
                          <button
                            type="button"
                            onClick={() => setRoute('cashier')}
                            className="px-2.5 py-1.5 rounded-md border border-[#D4AF6A]/45 text-[#E4C585] text-xs hover:bg-[#D4AF6A]/10"
                          >
                            Encaisser
                          </button>
                        )}
                        {(res.status === 'reservee' || res.status === 'en_cours') && (
                          <button
                            type="button"
                            onClick={() => cancelReservation(res)}
                            className="p-1.5 text-[#A6A095] hover:text-[#C85A53]"
                            title="Annuler"
                            aria-label="Annuler la réservation"
                          >
                            <XCircle className="w-4 h-4" />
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
  );
}
