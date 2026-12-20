import React, { useEffect, useState } from 'react';
import { Clock, Plus, Printer, Trash2, X } from 'lucide-react';
import { formatFCFA, formatTimeShort } from '../../lib/format';
import {
  ActiveStay,
  PaymentMethodSimple,
  SimpleRoom,
  calculateRoomPrice,
  formatDurationFrench,
  getBalanceBreakdown,
} from '../../lib/simpleStore';

export function StayEditModal({
  stay,
  rooms,
  onClose,
  onSave,
  onExtend,
  onCancelStay,
  onOpenReceipt,
}: {
  stay: ActiveStay | null;
  rooms: SimpleRoom[];
  onClose: () => void;
  onSave: (stayId: string, updates: {
    roomId: string;
    guestName: string;
    guestPhone?: string;
    amount: number;
    depositAmount: number;
    paymentMethod: PaymentMethodSimple;
    notes?: string;
  }) => void;
  onExtend: (stay: ActiveStay, addMinutes: number, extraAmount: number, paidNow: boolean, labelSuffix: string) => void;
  onCancelStay: (stay: ActiveStay) => void;
  onOpenReceipt: (stay: ActiveStay) => void;
}) {
  const [tab, setTab] = useState<'extend' | 'edit'>('extend');
  const [roomId, setRoomId] = useState('');
  const [guestName, setGuestName] = useState('');
  const [guestPhone, setGuestPhone] = useState('');
  const [amount, setAmount] = useState('0');
  const [deposit, setDeposit] = useState('0');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethodSimple>('Espèces');
  const [notes, setNotes] = useState('');
  const [confirmCancel, setConfirmCancel] = useState(false);

  // Extend fields
  const [extMinutes, setExtMinutes] = useState(60);
  const [extCustomH, setExtCustomH] = useState('1');
  const [extCustomM, setExtCustomM] = useState('0');
  const [extCustomMode, setExtCustomMode] = useState(false);
  const [extPrice, setExtPrice] = useState('');
  const [extPaidNow, setExtPaidNow] = useState(true);

  useEffect(() => {
    if (!stay) return;
    setTab('extend');
    setRoomId(stay.roomId);
    setGuestName(stay.guestName);
    setGuestPhone(stay.guestPhone || '');
    setAmount(String(stay.amount));
    setDeposit(String(typeof stay.depositAmount === 'number' ? stay.depositAmount : stay.amount));
    setPaymentMethod(stay.paymentMethod || 'Espèces');
    setNotes(stay.notes || '');
    setConfirmCancel(false);
    setExtMinutes(60);
    setExtCustomMode(false);
    setExtCustomH('1');
    setExtCustomM('0');
    setExtPrice('');
    setExtPaidNow(true);
  }, [stay]);

  if (!stay) return null;

  const currentRoom = rooms.find((r) => r.id === stay.roomId);
  const effectiveExtMin = extCustomMode
    ? Math.max(5, Math.min(2880, (Number(extCustomH) || 0) * 60 + (Number(extCustomM) || 0)))
    : extMinutes;
  const autoExtPrice = calculateRoomPrice(currentRoom, effectiveExtMin);
  const finalExtPrice = extPrice !== '' ? Math.max(0, Number(extPrice) || 0) : autoExtPrice;
  const newEndMs = Math.max(Date.now(), new Date(stay.endsAt).getTime()) + effectiveExtMin * 60 * 1000;
  const { paid, remaining } = getBalanceBreakdown(
    Number(amount) || 0,
    Number(deposit) || 0
  );

  // Rooms eligible for transfer: current room + free rooms
  const transferableRooms = rooms.filter((r) => r.id === stay.roomId || r.status === 'libre');

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    const numAmt = Math.max(0, Math.round(Number(amount) || 0));
    const numDep = Math.max(0, Math.min(numAmt, Math.round(Number(deposit) || 0)));
    onSave(stay.id, {
      roomId: roomId || stay.roomId,
      guestName: guestName.trim() || 'Client de passage',
      ...(guestPhone.trim() ? { guestPhone: guestPhone.trim() } : {}),
      amount: numAmt,
      depositAmount: numDep,
      paymentMethod,
      ...(notes.trim() ? { notes: notes.trim() } : {}),
    });
    onClose();
  };

  const handleConfirmExtend = (e: React.FormEvent) => {
    e.preventDefault();
    const suffix = formatDurationFrench(effectiveExtMin).replace(/\s+/g, '');
    onExtend(stay, effectiveExtMin, finalExtPrice, extPaidNow, `+${suffix}`);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[65] flex items-end sm:items-center justify-center bg-[#111827]/50 backdrop-blur-xs p-0 sm:p-4 no-print"
      role="dialog"
      aria-modal="true"
      aria-label={`Gérer Chambre ${stay.roomNumber}`}
    >
      <div className="w-full max-w-md bg-white border border-[#E5E7EB] rounded-t-3xl sm:rounded-2xl shadow-2xl max-h-[90dvh] overflow-y-auto app-scroll pb-safe-modal">
        <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-[#E5E7EB]">
          <div className="min-w-0">
            <h2 className="font-display text-xl font-semibold text-[#111827] truncate">
              Ch. {stay.roomNumber} · {stay.guestName}
            </h2>
            <p className="text-xs text-[#6B7280] mt-0.5 tabular-nums">
              Fin prévue à <strong className="text-[#111827]">{formatTimeShort(stay.endsAt)}</strong> · {stay.durationLabel}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-[#6B7280] hover:bg-[#F6F7F9]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Sub-tabs */}
        <div className="px-5 pt-3">
          <div className="grid grid-cols-2 p-1 bg-[#F1F5F9] rounded-xl gap-1">
            <button
              type="button"
              onClick={() => setTab('extend')}
              className={`h-8 rounded-lg text-xs font-semibold transition-all ${
                tab === 'extend' ? 'bg-white text-[#111827] shadow-xs' : 'text-[#6B7280]'
              }`}
            >
              Prolonger
            </button>
            <button
              type="button"
              onClick={() => setTab('edit')}
              className={`h-8 rounded-lg text-xs font-semibold transition-all ${
                tab === 'edit' ? 'bg-white text-[#111827] shadow-xs' : 'text-[#6B7280]'
              }`}
            >
              Modifier / Annuler
            </button>
          </div>
        </div>

        {tab === 'extend' ? (
          <form onSubmit={handleConfirmExtend} className="p-5 space-y-4">
            <div className="grid grid-cols-3 gap-2">
              {([
                { label: '+30 min', min: 30 },
                { label: '+1 h', min: 60 },
                { label: '+2 h', min: 120 },
                { label: '+3 h', min: 180 },
                { label: 'Nuitée', min: 720 },
              ] as const).map((opt) => {
                const active = !extCustomMode && extMinutes === opt.min;
                return (
                  <button
                    key={opt.min}
                    type="button"
                    onClick={() => {
                      setExtCustomMode(false);
                      setExtMinutes(opt.min);
                      setExtPrice('');
                    }}
                    className={`h-10 rounded-xl border text-xs font-semibold transition-colors ${
                      active
                        ? 'bg-[#2563EB] border-[#2563EB] text-white'
                        : 'bg-[#F9FAFB] border-[#E5E7EB] text-[#111827] hover:border-[#94A3B8]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => {
                  setExtCustomMode(true);
                  setExtPrice('');
                }}
                className={`h-10 rounded-xl border text-xs font-semibold transition-colors ${
                  extCustomMode
                    ? 'bg-[#2563EB] border-[#2563EB] text-white'
                    : 'bg-[#F9FAFB] border-[#E5E7EB] text-[#111827] hover:border-[#94A3B8]'
                }`}
              >
                Perso
              </button>
            </div>

            {extCustomMode && (
              <div className="grid grid-cols-2 gap-2.5 bg-[#F6F7F9] border border-[#E5E7EB] rounded-xl p-3">
                <label className="block">
                  <span className="block text-[11px] text-[#4B5563] mb-1">Heures</span>
                  <input
                    type="number"
                    min={0}
                    max={48}
                    value={extCustomH}
                    onChange={(e) => {
                      setExtCustomH(e.target.value);
                      setExtPrice('');
                    }}
                    className="w-full h-9 px-2.5 rounded-lg bg-white border border-[#E5E7EB] text-sm font-mono tabular-nums"
                  />
                </label>
                <label className="block">
                  <span className="block text-[11px] text-[#4B5563] mb-1">Minutes</span>
                  <input
                    type="number"
                    min={0}
                    max={55}
                    step={5}
                    value={extCustomM}
                    onChange={(e) => {
                      setExtCustomM(e.target.value);
                      setExtPrice('');
                    }}
                    className="w-full h-9 px-2.5 rounded-lg bg-white border border-[#E5E7EB] text-sm font-mono tabular-nums"
                  />
                </label>
              </div>
            )}

            <div className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-[#EFF6FF] border border-[#BFDBFE] text-xs">
              <span className="text-[#1E40AF] inline-flex items-center gap-1.5 font-medium">
                <Clock className="w-3.5 h-3.5" />
                <span>Nouvelle fin prévue</span>
              </span>
              <span className="font-mono font-bold text-[#1D4ED8] text-sm tabular-nums">
                {formatTimeShort(new Date(newEndMs).toISOString())}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="block text-xs font-medium text-[#374151] mb-1">Supplément (FCFA)</span>
                <input
                  type="number"
                  min={0}
                  value={extPrice !== '' ? extPrice : String(autoExtPrice)}
                  onChange={(e) => setExtPrice(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-sm font-mono font-semibold text-[#111827] tabular-nums"
                />
              </label>
              <label className="block">
                <span className="block text-xs font-medium text-[#374151] mb-1">Règlement</span>
                <select
                  value={extPaidNow ? 'now' : 'later'}
                  onChange={(e) => setExtPaidNow(e.target.value === 'now')}
                  className="w-full h-10 px-3 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-xs font-medium text-[#111827]"
                >
                  <option value="now">Payé maintenant</option>
                  <option value="later">À payer à la sortie</option>
                </select>
              </label>
            </div>

            <div className="flex items-center gap-2 pt-2 border-t border-[#F1F5F9]">
              <button
                type="button"
                onClick={() => onOpenReceipt(stay)}
                className="h-10 px-3.5 rounded-xl border border-[#E5E7EB] bg-white hover:bg-[#F6F7F9] text-xs font-semibold text-[#111827] inline-flex items-center gap-1.5"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Reçu</span>
              </button>
              <button
                type="submit"
                className="flex-1 h-10 rounded-xl bg-[#111827] text-white text-xs sm:text-sm font-semibold hover:bg-[#1F2937] inline-flex items-center justify-center gap-1.5"
              >
                <Plus className="w-4 h-4" />
                <span>Prolonger (+{formatFCFA(finalExtPrice)})</span>
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleSaveEdit} className="p-5 space-y-3.5">
            <label className="block">
              <span className="block text-xs font-medium text-[#374151] mb-1">Chambre (transfert possible)</span>
              <select
                value={roomId}
                onChange={(e) => setRoomId(e.target.value)}
                className="w-full h-10 px-3 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-sm text-[#111827]"
              >
                {transferableRooms.map((r) => (
                  <option key={r.id} value={r.id}>
                    Ch. {r.number} — {r.name} {r.id === stay.roomId ? '(actuelle)' : '(libre)'}
                  </option>
                ))}
              </select>
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block">
                <span className="block text-xs font-medium text-[#374151] mb-1">Client</span>
                <input
                  value={guestName}
                  onChange={(e) => setGuestName(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-sm text-[#111827]"
                />
              </label>
              <label className="block">
                <span className="block text-xs font-medium text-[#374151] mb-1">Téléphone</span>
                <input
                  type="tel"
                  inputMode="tel"
                  value={guestPhone}
                  onChange={(e) => setGuestPhone(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-sm font-mono text-[#111827]"
                />
              </label>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <label className="block">
                <span className="block text-xs font-medium text-[#374151] mb-1">Total (FCFA)</span>
                <input
                  type="number"
                  min={0}
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  className="w-full h-10 px-2.5 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-sm font-mono font-semibold text-[#111827] tabular-nums"
                />
              </label>
              <label className="block">
                <span className="block text-xs font-medium text-[#374151] mb-1">Payé / Acompte</span>
                <input
                  type="number"
                  min={0}
                  value={deposit}
                  onChange={(e) => setDeposit(e.target.value)}
                  className="w-full h-10 px-2.5 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-sm font-mono text-[#111827] tabular-nums"
                />
              </label>
              <label className="block">
                <span className="block text-xs font-medium text-[#374151] mb-1">Paiement</span>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value as PaymentMethodSimple)}
                  className="w-full h-10 px-2 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-xs text-[#111827]"
                >
                  <option value="Espèces">Espèces</option>
                  <option value="Mobile Money">Mobile Money</option>
                  <option value="Carte">Carte</option>
                </select>
              </label>
            </div>

            {remaining > 0 && (
              <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-[#FFFBEB] border border-[#FDE68A] text-xs tabular-nums">
                <span className="text-[#92400E] font-medium">
                  Encaissé : {formatFCFA(paid)}
                </span>
                <span className="text-[#B45309] font-bold">
                  Reste : {formatFCFA(remaining)}
                </span>
              </div>
            )}

            <label className="block">
              <span className="block text-xs font-medium text-[#374151] mb-1">Note interne (facultatif)</span>
              <input
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Ex. Caution 5 000 F déposée, clé n°2…"
                className="w-full h-10 px-3 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-sm text-[#111827]"
              />
            </label>

            <button
              type="submit"
              className="w-full h-10 rounded-xl bg-[#111827] text-white text-sm font-semibold hover:bg-[#1F2937]"
            >
              Enregistrer les modifications
            </button>

            <div className="pt-3 border-t border-[#F1F5F9]">
              {confirmCancel ? (
                <div className="flex items-center justify-between gap-2 bg-[#FEF2F2] border border-[#FECACA] rounded-xl p-2.5">
                  <span className="text-xs font-medium text-[#991B1B]">
                    Libérer sans encaisser ?
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        onCancelStay(stay);
                        onClose();
                      }}
                      className="h-8 px-3 rounded-lg bg-[#DC2626] text-white text-xs font-semibold"
                    >
                      Oui, annuler
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmCancel(false)}
                      className="h-8 px-2.5 rounded-lg bg-white border border-[#E5E7EB] text-xs text-[#6B7280]"
                    >
                      Non
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmCancel(true)}
                  className="w-full h-9 rounded-xl border border-[#FECACA] bg-[#FEF2F2] text-[#DC2626] text-xs font-semibold hover:bg-[#FEE2E2] inline-flex items-center justify-center gap-1.5"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Annuler cette entrée (erreur de saisie)</span>
                </button>
              )}
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
