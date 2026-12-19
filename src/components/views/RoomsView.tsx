import { useMemo, useState } from 'react';
import { Clock, Plus, Wine, Wrench } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { formatFCFA, getCountdown, getRoomPackageRate } from '../../lib/format';
import { ROOM_STATUS_LABELS, Room, RoomStatus } from '../../types';
import { EmptyState, LuxuryImage, Modal, SectionHeader } from '../ui/Shared';

const STATUS_FILTER: { id: 'all' | RoomStatus; label: string }[] = [
  { id: 'all', label: 'Toutes' },
  { id: 'libre', label: 'Libres' },
  { id: 'occupee', label: 'Occupées' },
  { id: 'a_nettoyer', label: 'À nettoyer' },
  { id: 'reservee', label: 'Réservées' },
  { id: 'maintenance', label: 'Maintenance' },
];

export function RoomsView() {
  const {
    rooms,
    reservations,
    stockItems,
    nowMs,
    profile,
    setQuickReserveOpen,
    setPreselectedRoomId,
    setRoute,
    extendReservation,
    addMinibarToReservation,
    updateRoomStatus,
    createStaffTask,
  } = useApp();

  const [filter, setFilter] = useState<'all' | RoomStatus>('all');
  const [selectedRoom, setSelectedRoom] = useState<Room | null>(null);
  const [minibarItemId, setMinibarItemId] = useState('');
  const [minibarQty, setMinibarQty] = useState(1);

  const isHousekeeping = profile?.role === 'menage';

  const filtered = useMemo(
    () => (filter === 'all' ? rooms : rooms.filter((r) => r.status === filter)),
    [rooms, filter]
  );

  const minibarProducts = useMemo(
    () => stockItems.filter((s) => s.salePrice > 0 && s.quantity > 0),
    [stockItems]
  );

  const activeResFor = (room: Room) =>
    reservations.find((r) => r.roomId === room.id && (r.status === 'en_cours' || r.status === 'reservee'));

  const statusTextColor = (status: RoomStatus) => {
    switch (status) {
      case 'libre':
        return 'text-[#3FA678]';
      case 'occupee':
        return 'text-[#D4AF6A]';
      case 'a_nettoyer':
      case 'en_nettoyage':
        return 'text-[#D99B43]';
      case 'maintenance':
        return 'text-[#C85A53]';
      case 'reservee':
        return 'text-[#F5F2EB]';
    }
  };

  const selectedRes = selectedRoom ? activeResFor(selectedRoom) : undefined;

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Chambres & suites"
        subtitle={`${rooms.length} unités · Suivi en temps réel des passages, prolongations et remises en état`}
        action={
          !isHousekeeping && (
            <button
              type="button"
              onClick={() => {
                setPreselectedRoomId(null);
                setQuickReserveOpen(true);
              }}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#D4AF6A] text-[#0B0B0D] text-xs font-semibold hover:bg-[#E4C585] transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>Check-in express</span>
            </button>
          )
        }
      />

      {/* Interactive filter tabs */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-[#131317] border border-white/8 rounded-xl w-fit max-w-full overflow-x-auto">
        {STATUS_FILTER.map((tab) => {
          const active = filter === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`px-3.5 py-2 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                active ? 'bg-[#D4AF6A] text-[#0B0B0D]' : 'text-[#A6A095] hover:text-[#F5F2EB]'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="Aucune chambre dans ce filtre"
          description="Modifiez le filtre de statut pour afficher l’ensemble de vos chambres et suites."
          actionLabel="Afficher toutes"
          onAction={() => setFilter('all')}
        />
      ) : (
        <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-5">
          {filtered.map((room) => {
            const res = activeResFor(room);
            const cd = res && res.status === 'en_cours' ? getCountdown(res.expectedCheckOutTime, nowMs) : null;
            return (
              <div
                key={room.id}
                onClick={() => setSelectedRoom(room)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') setSelectedRoom(room);
                }}
                className="group bg-[#131317] border border-white/8 hover:border-[#D4AF6A]/40 rounded-2xl overflow-hidden text-left transition-colors cursor-pointer flex flex-col"
              >
                <div className="relative aspect-[4/3] overflow-hidden bg-[#1A1A20]">
                  <LuxuryImage
                    src={room.imageUrl}
                    alt={room.name}
                    className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#131317] via-[#131317]/20 to-transparent" />
                  <div className="absolute bottom-3 left-4 right-4 flex items-end justify-between gap-2">
                    <span className="font-mono text-xl text-[#F5F2EB] tabular-nums">{room.number}</span>
                    <span className={`text-xs font-medium ${statusTextColor(room.status)}`}>
                      {ROOM_STATUS_LABELS[room.status]}
                    </span>
                  </div>
                </div>

                <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                  <div>
                    <h3 className="font-display text-xl text-[#F5F2EB] leading-snug">{room.name}</h3>
                    <p className="text-xs text-[#A6A095] mt-0.5">
                      {room.category} · {room.wing}
                    </p>
                  </div>

                  {cd ? (
                    <div className="pt-3 border-t border-white/8 flex items-center justify-between gap-2">
                      <span className="text-xs text-[#A6A095] truncate">{res?.customerName}</span>
                      <span
                        className={`inline-flex items-center gap-1 font-mono text-xs tabular-nums shrink-0 ${
                          cd.isOverdue ? 'text-[#C85A53]' : cd.isWarning ? 'text-[#D99B43]' : 'text-[#E4C585]'
                        }`}
                      >
                        <Clock className="w-3 h-3" />
                        {cd.isOverdue ? cd.label : cd.label}
                      </span>
                    </div>
                  ) : (
                    <div className="pt-3 border-t border-white/8 flex items-center justify-between gap-2 text-xs tabular-nums">
                      <span className="text-[#A6A095]">2 h / nuit</span>
                      <span className="font-mono text-[#D4AF6A]">
                        {formatFCFA(room.rate2h)} / {formatFCFA(room.rateFullNight)}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Room Detail & Actions Modal */}
      <Modal
        open={!!selectedRoom}
        onClose={() => setSelectedRoom(null)}
        title={selectedRoom ? `Chambre ${selectedRoom.number} — ${selectedRoom.name}` : ''}
        subtitle={
          selectedRoom
            ? `${selectedRoom.category} · ${selectedRoom.wing} · Statut : ${ROOM_STATUS_LABELS[selectedRoom.status]}`
            : ''
        }
      >
        {selectedRoom && (
          <div className="space-y-6">
            {/* Rates strip */}
            <div className="grid grid-cols-3 gap-2 text-xs">
              <div className="p-3 rounded-lg bg-[#0B0B0D] border border-white/8">
                <p className="text-[#A6A095]">1 heure</p>
                <p className="font-mono text-[#F5F2EB] tabular-nums mt-1">{formatFCFA(selectedRoom.rate1h)}</p>
              </div>
              <div className="p-3 rounded-lg bg-[#0B0B0D] border border-white/8">
                <p className="text-[#A6A095]">2 heures</p>
                <p className="font-mono text-[#F5F2EB] tabular-nums mt-1">{formatFCFA(selectedRoom.rate2h)}</p>
              </div>
              <div className="p-3 rounded-lg bg-[#0B0B0D] border border-white/8">
                <p className="text-[#A6A095]">Nuitée</p>
                <p className="font-mono text-[#D4AF6A] tabular-nums mt-1">{formatFCFA(selectedRoom.rateFullNight)}</p>
              </div>
            </div>

            {selectedRes ? (
              <div className="space-y-4 pt-4 border-t border-white/8">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-medium text-[#F5F2EB]">{selectedRes.customerName}</p>
                    <p className="text-xs text-[#A6A095] mt-0.5 tabular-nums">
                      Total actuel : {formatFCFA(selectedRes.totalAmount)} (chambre {formatFCFA(selectedRes.roomAmount)} · minibar {formatFCFA(selectedRes.minibarTotal)})
                    </p>
                  </div>
                </div>

                {!isHousekeeping && (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        await extendReservation(selectedRes, 1, getRoomPackageRate(selectedRoom, '1h'));
                      }}
                      className="px-4 py-2 rounded-lg border border-[#D4AF6A]/40 text-xs text-[#E4C585] hover:bg-[#D4AF6A]/10"
                    >
                      Prolonger +1 h
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await extendReservation(selectedRes, 2, getRoomPackageRate(selectedRoom, '2h'));
                      }}
                      className="px-4 py-2 rounded-lg border border-white/12 text-xs text-[#F5F2EB] hover:bg-white/5"
                    >
                      Prolonger +2 h
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedRoom(null);
                        setRoute('cashier');
                      }}
                      className="px-4 py-2 rounded-lg bg-[#D4AF6A] text-[#0B0B0D] text-xs font-semibold hover:bg-[#E4C585]"
                    >
                      Encaisser &amp; facturer FNE
                    </button>
                  </div>
                )}

                {/* Add minibar consumption */}
                {!isHousekeeping && minibarProducts.length > 0 && (
                  <div className="pt-4 border-t border-white/8 space-y-3">
                    <p className="text-xs text-[#A6A095] flex items-center gap-1.5">
                      <Wine className="w-3.5 h-3.5 text-[#D4AF6A]" />
                      <span>Ajouter une consommation minibar</span>
                    </p>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <select
                        value={minibarItemId || minibarProducts[0]?.id || ''}
                        onChange={(e) => setMinibarItemId(e.target.value)}
                        className="flex-1 h-10 px-3 rounded-lg bg-[#0B0B0D] border border-white/12 text-xs text-[#F5F2EB]"
                      >
                        {minibarProducts.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name} ({formatFCFA(p.salePrice)}) · dispo : {p.quantity}
                          </option>
                        ))}
                      </select>
                      <input
                        type="number"
                        min={1}
                        max={20}
                        value={minibarQty}
                        onChange={(e) => setMinibarQty(Math.max(1, Number(e.target.value) || 1))}
                        className="w-20 h-10 px-3 rounded-lg bg-[#0B0B0D] border border-white/12 text-xs text-[#F5F2EB] tabular-nums"
                      />
                      <button
                        type="button"
                        onClick={async () => {
                          const prod = minibarProducts.find((p) => p.id === (minibarItemId || minibarProducts[0]?.id));
                          if (prod) await addMinibarToReservation(selectedRes, prod, minibarQty);
                        }}
                        className="px-4 h-10 rounded-lg border border-white/12 text-xs font-medium text-[#F5F2EB] hover:border-[#D4AF6A]/45 whitespace-nowrap"
                      >
                        Ajouter
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              !isHousekeeping && selectedRoom.status === 'libre' && (
                <button
                  type="button"
                  onClick={() => {
                    const id = selectedRoom.id;
                    setSelectedRoom(null);
                    setPreselectedRoomId(id);
                    setQuickReserveOpen(true);
                  }}
                  className="w-full py-3 rounded-lg bg-[#D4AF6A] text-[#0B0B0D] text-sm font-semibold hover:bg-[#E4C585] transition-colors"
                >
                  Ouvrir un séjour dans la chambre {selectedRoom.number}
                </button>
              )
            )}

            {/* Quick status controls */}
            <div className="pt-4 border-t border-white/8 space-y-3">
              <p className="text-xs text-[#A6A095]">Changer le statut opérationnel</p>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {(['libre', 'a_nettoyer', 'en_nettoyage', 'maintenance'] as RoomStatus[]).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={async () => {
                      await updateRoomStatus(selectedRoom, st);
                      if (st === 'maintenance') {
                        await createStaffTask({
                          roomId: selectedRoom.id,
                          roomNumber: selectedRoom.number,
                          taskType: 'maintenance',
                          priority: 'urgente',
                          notes: 'Signalé depuis le planning chambres',
                        });
                      }
                      setSelectedRoom({ ...selectedRoom, status: st });
                    }}
                    className={`py-2 px-3 rounded-lg border text-xs transition-colors ${
                      selectedRoom.status === st
                        ? 'border-[#D4AF6A] text-[#E4C585] bg-[#D4AF6A]/10'
                        : 'border-white/10 text-[#A6A095] hover:text-[#F5F2EB]'
                    }`}
                  >
                    {ROOM_STATUS_LABELS[st]}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={async () => {
                  await createStaffTask({
                    roomId: selectedRoom.id,
                    roomNumber: selectedRoom.number,
                    taskType: 'menage_express',
                    priority: 'haute',
                    notes: 'Demande de ménage express depuis la réception',
                  });
                }}
                className="inline-flex items-center gap-2 text-xs text-[#D4AF6A] hover:text-[#E4C585] pt-1"
              >
                <Wrench className="w-3.5 h-3.5" />
                <span>Créer une tâche d’étage prioritaire</span>
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
