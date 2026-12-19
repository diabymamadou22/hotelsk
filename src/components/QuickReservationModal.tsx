import React, { useEffect, useMemo, useState } from 'react';
import { useApp } from '../context/AppContext';
import { formatFCFA, getRoomPackageRate } from '../lib/format';
import { PACKAGE_HOURS, PACKAGE_LABELS, PackageType } from '../types';
import { Modal } from './ui/Shared';

const PACKAGES: PackageType[] = ['1h', '2h', '3h', '6h', 'demi_nuit', 'nuitee'];

export function QuickReservationModal() {
  const {
    quickReserveOpen,
    setQuickReserveOpen,
    preselectedRoomId,
    rooms,
    customers,
    createReservationOrCheckIn,
  } = useApp();

  const availableRooms = useMemo(
    () => rooms.filter((r) => r.status === 'libre' || r.id === preselectedRoomId),
    [rooms, preselectedRoomId]
  );

  const [roomId, setRoomId] = useState('');
  const [packageType, setPackageType] = useState<PackageType>('2h');
  const [mode, setMode] = useState<'now' | 'later'>('now');
  const [startDateTime, setStartDateTime] = useState('');
  const [customerId, setCustomerId] = useState('');
  const [customerName, setCustomerName] = useState('Client de passage');
  const [customerPhone, setCustomerPhone] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (quickReserveOpen) {
      const target = preselectedRoomId || availableRooms[0]?.id || rooms[0]?.id || '';
      setRoomId(target);
      setPackageType('2h');
      setMode('now');
      const d = new Date(Date.now() + 3600 * 1000);
      const localIso = new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
      setStartDateTime(localIso);
      setCustomerId('');
      setCustomerName('Client de passage');
      setCustomerPhone('');
      setNotes('');
    }
  }, [quickReserveOpen, preselectedRoomId, availableRooms, rooms]);

  const selectedRoom = rooms.find((r) => r.id === roomId) || null;
  const computedRate = selectedRoom ? getRoomPackageRate(selectedRoom, packageType) : 0;

  const handleCustomerPick = (id: string) => {
    setCustomerId(id);
    const c = customers.find((x) => x.id === id);
    if (c) {
      setCustomerName(c.fullName);
      setCustomerPhone(c.phone);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRoom) return;
    setSubmitting(true);
    const start = mode === 'now' ? new Date() : new Date(startDateTime || Date.now());
    const end = new Date(start.getTime() + PACKAGE_HOURS[packageType] * 3600 * 1000);
    await createReservationOrCheckIn({
      room: selectedRoom,
      customerId: customerId || undefined,
      customerName: customerName.trim() || 'Client de passage',
      customerPhone: customerPhone.trim() || undefined,
      packageType,
      roomAmount: computedRate,
      startTimeIso: start.toISOString(),
      expectedEndIso: end.toISOString(),
      isFutureReservation: mode === 'later',
      notes: notes.trim() || undefined,
    });
    setSubmitting(false);
    setQuickReserveOpen(false);
  };

  return (
    <Modal
      open={quickReserveOpen}
      onClose={() => setQuickReserveOpen(false)}
      title={mode === 'now' ? 'Check-in express' : 'Nouvelle réservation'}
      subtitle="Contrôle automatique des conflits et tarification FCFA"
    >
      <form onSubmit={handleSubmit} className="space-y-5">
        {/* Segmented mode switch */}
        <div className="grid grid-cols-2 gap-1 p-1 bg-[#0B0B0D] rounded-lg border border-white/8">
          <button
            type="button"
            onClick={() => setMode('now')}
            className={`py-2 text-xs font-medium rounded-md transition-colors ${
              mode === 'now' ? 'bg-[#D4AF6A] text-[#0B0B0D]' : 'text-[#A6A095] hover:text-[#F5F2EB]'
            }`}
          >
            Arrivée immédiate
          </button>
          <button
            type="button"
            onClick={() => setMode('later')}
            className={`py-2 text-xs font-medium rounded-md transition-colors ${
              mode === 'later' ? 'bg-[#D4AF6A] text-[#0B0B0D]' : 'text-[#A6A095] hover:text-[#F5F2EB]'
            }`}
          >
            Réserver un créneau
          </button>
        </div>

        {/* Room selector */}
        <div>
          <label className="block text-xs text-[#A6A095] mb-1.5">Chambre</label>
          <select
            value={roomId}
            onChange={(e) => setRoomId(e.target.value)}
            required
            className="w-full h-11 px-3 rounded-lg bg-[#0B0B0D] border border-white/12 text-sm text-[#F5F2EB] focus:border-[#D4AF6A]"
          >
            {rooms.map((r) => (
              <option key={r.id} value={r.id}>
                {r.number} — {r.name} ({r.category}) · {r.status === 'libre' ? 'Libre' : r.status}
              </option>
            ))}
          </select>
        </div>

        {/* Package grid */}
        <div>
          <label className="block text-xs text-[#A6A095] mb-1.5">Formule de séjour</label>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {PACKAGES.map((pkg) => {
              const price = selectedRoom ? getRoomPackageRate(selectedRoom, pkg) : 0;
              const active = packageType === pkg;
              return (
                <button
                  key={pkg}
                  type="button"
                  onClick={() => setPackageType(pkg)}
                  className={`p-3 rounded-lg border text-left transition-colors ${
                    active
                      ? 'border-[#D4AF6A] bg-[#D4AF6A]/10 text-[#F5F2EB]'
                      : 'border-white/8 bg-[#0B0B0D] text-[#A6A095] hover:border-white/20'
                  }`}
                >
                  <div className="text-xs font-medium">{PACKAGE_LABELS[pkg]}</div>
                  <div className="font-mono text-xs tabular-nums text-[#D4AF6A] mt-1">
                    {formatFCFA(price)}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {mode === 'later' && (
          <div>
            <label className="block text-xs text-[#A6A095] mb-1.5">Date et heure d’arrivée prévue</label>
            <input
              type="datetime-local"
              value={startDateTime}
              onChange={(e) => setStartDateTime(e.target.value)}
              required
              className="w-full h-11 px-3 rounded-lg bg-[#0B0B0D] border border-white/12 text-sm text-[#F5F2EB] focus:border-[#D4AF6A]"
            />
          </div>
        )}

        {/* Loyalty customer optional link */}
        <div className="grid sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <label className="block text-xs text-[#A6A095] mb-1.5">Client fidélité (optionnel)</label>
            <select
              value={customerId}
              onChange={(e) => handleCustomerPick(e.target.value)}
              className="w-full h-11 px-3 rounded-lg bg-[#0B0B0D] border border-white/12 text-sm text-[#F5F2EB] focus:border-[#D4AF6A]"
            >
              <option value="">— Passage anonyme / nouveau client —</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.fullName} · {c.tier} ({c.pointsBalance} pts)
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs text-[#A6A095] mb-1.5">Nom ou référence</label>
            <input
              type="text"
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              maxLength={140}
              required
              className="w-full h-11 px-3 rounded-lg bg-[#0B0B0D] border border-white/12 text-sm text-[#F5F2EB] focus:border-[#D4AF6A]"
            />
          </div>
          <div>
            <label className="block text-xs text-[#A6A095] mb-1.5">Téléphone (push / reçu)</label>
            <input
              type="tel"
              value={customerPhone}
              onChange={(e) => setCustomerPhone(e.target.value)}
              placeholder="07 XX XX XX XX"
              maxLength={32}
              className="w-full h-11 px-3 rounded-lg bg-[#0B0B0D] border border-white/12 text-sm text-[#F5F2EB] focus:border-[#D4AF6A]"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs text-[#A6A095] mb-1.5">Remarque interne</label>
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Ex : préférence fraîcheur, facture B2B…"
            maxLength={500}
            className="w-full h-11 px-3 rounded-lg bg-[#0B0B0D] border border-white/12 text-sm text-[#F5F2EB] focus:border-[#D4AF6A]"
          />
        </div>

        <div className="pt-4 border-t border-white/8 flex items-center justify-between gap-4">
          <div>
            <p className="text-xs text-[#A6A095]">Montant chambre TTC</p>
            <p className="font-mono text-xl tabular-nums text-[#E4C585]">{formatFCFA(computedRate)}</p>
          </div>
          <button
            type="submit"
            disabled={submitting || !selectedRoom}
            className="px-6 py-3 rounded-lg bg-[#D4AF6A] text-[#0B0B0D] text-sm font-semibold hover:bg-[#E4C585] disabled:opacity-50 transition-colors whitespace-nowrap"
          >
            {submitting
              ? 'Enregistrement…'
              : mode === 'now'
              ? 'Ouvrir le séjour'
              : 'Confirmer'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
