import React, { useEffect, useState } from 'react';
import { Clock, Coffee, Minus, Plus, Printer, Trash2, X } from 'lucide-react';
import { formatFCFA, formatTimeShort } from '../../lib/format';
import {
  ActiveStay,
  MOBILE_MONEY_OPERATORS,
  PRODUCT_CATEGORIES,
  PaymentMethodSimple,
  ProductCategory,
  SimpleRoom,
  StockProduct,
  calculateRoomPrice,
  formatDurationFrench,
  getBalanceBreakdown,
  isFoodProduct,
  sumConsumptions,
} from '../../lib/simpleStore';
import { MoneyInput } from './MoneyInput';

export function StayEditModal({
  stay,
  rooms,
  products = [],
  onClose,
  onSave,
  onExtend,
  onCancelStay,
  onOpenReceipt,
  onAddConsumption,
  onUpdateConsumptionQty,
  onRemoveConsumption,
}: {
  stay: ActiveStay | null;
  rooms: SimpleRoom[];
  products?: StockProduct[];
  onClose: () => void;
  onSave: (stayId: string, updates: {
    roomId: string;
    guestName: string;
    guestPhone?: string;
    amount: number;
    depositAmount: number;
    paymentMethod: PaymentMethodSimple;
    paymentDetail?: string;
    paymentRef?: string;
    notes?: string;
  }) => void;
  onExtend: (stay: ActiveStay, addMinutes: number, extraAmount: number, paidNow: boolean, labelSuffix: string) => void;
  onCancelStay: (stay: ActiveStay) => void;
  onOpenReceipt: (stay: ActiveStay) => void;
  onAddConsumption?: (stay: ActiveStay, product: StockProduct) => void;
  onUpdateConsumptionQty?: (stay: ActiveStay, consumptionId: string, delta: number) => void;
  onRemoveConsumption?: (stay: ActiveStay, consumptionId: string) => void;
}) {
  const [tab, setTab] = useState<'extend' | 'extras' | 'edit'>('extend');
  const [catFilter, setCatFilter] = useState<'all' | ProductCategory>('all');
  const [roomId, setRoomId] = useState('');
  const [guestName, setGuestName] = useState('');
  const [guestPhone, setGuestPhone] = useState('');
  const [amount, setAmount] = useState('0');
  const [deposit, setDeposit] = useState('0');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethodSimple>('Espèces');
  const [paymentDetail, setPaymentDetail] = useState('Wave');
  const [paymentRef, setPaymentRef] = useState('');
  const [notes, setNotes] = useState('');
  const [confirmCancel, setConfirmCancel] = useState(false);

  // Extend fields
  const [extMinutes, setExtMinutes] = useState(60);
  const [extCustomH, setExtCustomH] = useState('1');
  const [extCustomM, setExtCustomM] = useState('0');
  const [extCustomMode, setExtCustomMode] = useState(false);
  const [extPrice, setExtPrice] = useState('');
  const [extPaidNow, setExtPaidNow] = useState(true);

  const stayId = stay?.id || null;
  useEffect(() => {
    if (!stay) return;
    setTab('extend');
    setCatFilter('all');
    setRoomId(stay.roomId);
    setGuestName(stay.guestName);
    setGuestPhone(stay.guestPhone || '');
    setAmount(String(stay.amount));
    setDeposit(String(typeof stay.depositAmount === 'number' ? stay.depositAmount : stay.amount));
    setPaymentMethod(stay.paymentMethod || 'Espèces');
    setPaymentDetail(stay.paymentDetail || 'Wave');
    setPaymentRef(stay.paymentRef || '');
    setNotes(stay.notes || '');
    setConfirmCancel(false);
    setExtMinutes(60);
    setExtCustomMode(false);
    setExtCustomH('1');
    setExtCustomM('0');
    setExtPrice('');
    setExtPaidNow(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stayId]);

  useEffect(() => {
    if (!stay || tab === 'edit') return;
    setAmount(String(stay.amount));
    setDeposit(String(typeof stay.depositAmount === 'number' ? stay.depositAmount : stay.amount));
  }, [stay?.amount, stay?.depositAmount, tab]);

  if (!stay) return null;

  const currentRoom = rooms.find((r) => r.id === stay.roomId);
  const isApartment = currentRoom?.unitType === 'appartement';
  const unitShort = isApartment ? 'Appart.' : 'Ch.';
  const unitFull = isApartment ? 'Appartement' : 'Chambre';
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
      ...(paymentMethod === 'Mobile Money' ? { paymentDetail } : {}),
      ...(paymentMethod === 'Mobile Money' && paymentRef.trim()
        ? { paymentRef: paymentRef.trim().slice(0, 64) }
        : {}),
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
      className="fixed inset-0 z-[65] flex items-end sm:items-center justify-center bg-[#111827]/50 backdrop-blur-xs p-0 sm:p-4 no-print backdrop-enter"
      role="dialog"
      aria-modal="true"
      aria-label={`Gérer ${unitFull} ${stay.roomNumber}`}
    >
      <div className="w-full max-w-md bg-white border border-[#E5E7EB] rounded-t-3xl sm:rounded-2xl shadow-2xl max-h-[92dvh] overflow-y-auto app-scroll pb-safe-modal sm:pb-0 sheet-enter">
        <div className="sticky top-0 z-10 bg-white">
          <div className="w-10 h-1 rounded-full bg-[#D1D5DB] mx-auto pt-0 mt-2.5 mb-0.5 sm:hidden" aria-hidden="true" />
          <div className="flex items-start justify-between gap-2 px-4 py-3 border-b border-[#E5E7EB]">
            <div className="min-w-0">
              <h2 className="font-display text-lg font-semibold text-[#111827] truncate">
                {unitShort} {stay.roomNumber} · {stay.guestName}
              </h2>
              <p className="text-xs text-[#6B7280] mt-0.5 tabular-nums">
                Fin prévue à <strong className="text-[#111827]">{formatTimeShort(stay.endsAt)}</strong> · {stay.durationLabel}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fermer"
              className="w-10 h-10 sm:w-8 sm:h-8 rounded-xl flex items-center justify-center text-[#6B7280] hover:bg-[#F6F7F9] shrink-0"
            >
              <X className="w-5 h-5 sm:w-4 sm:h-4" />
            </button>
          </div>
        </div>

        {/* Sub-tabs */}
        <div className="px-4 pt-3">
          <div className="grid grid-cols-3 p-1 bg-[#F1F5F9] rounded-xl gap-1">
            <button
              type="button"
              onClick={() => setTab('extend')}
              className={`h-10 sm:h-8 rounded-lg text-xs sm:text-[11px] font-semibold transition-all tap-press ${
                tab === 'extend' ? 'bg-white text-[#111827] shadow-xs' : 'text-[#6B7280]'
              }`}
            >
              Prolonger
            </button>
            <button
              type="button"
              onClick={() => setTab('extras')}
              className={`h-10 sm:h-8 rounded-lg text-xs sm:text-[11px] font-semibold transition-all tap-press inline-flex items-center justify-center gap-1 ${
                tab === 'extras' ? 'bg-white text-[#111827] shadow-xs' : 'text-[#6B7280]'
              }`}
            >
              <Coffee className="w-3.5 h-3.5 sm:w-3 sm:h-3 shrink-0" />
              <span className="truncate">Extras</span>
              {(stay.consumptions?.length || 0) > 0 && (
                <span className="text-[10px] font-bold px-1.5 py-0 rounded-full bg-[#EFF6FF] text-[#2563EB] tabular-nums">
                  {stay.consumptions!.reduce((s, c) => s + c.qty, 0)}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setTab('edit')}
              className={`h-10 sm:h-8 rounded-lg text-xs sm:text-[11px] font-semibold transition-all tap-press ${
                tab === 'edit' ? 'bg-white text-[#111827] shadow-xs' : 'text-[#6B7280]'
              }`}
            >
              Modifier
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
                <MoneyInput
                  value={extPrice !== '' ? extPrice : String(autoExtPrice)}
                  onValueChange={setExtPrice}
                  suffix="F"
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
        ) : tab === 'extras' ? (
          <div className="p-4 space-y-3.5">
            {/* Active consumptions on this stay */}
            {(() => {
              const items = stay.consumptions || [];
              const extrasTotal = sumConsumptions(items);
              const { remaining: stayRemaining } = getBalanceBreakdown(
                stay.amount,
                stay.depositAmount
              );
              const activeProducts = products.filter(
                (p) =>
                  p.active &&
                  !isFoodProduct(p) &&
                  (catFilter === 'all' || p.category === catFilter)
              );
              return (
                <>
                  {items.length > 0 && (
                    <div className="rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] p-3 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-semibold uppercase tracking-wide text-[#4B5563]">
                          Consommations du séjour
                        </span>
                        <span className="text-xs font-bold text-[#111827] tabular-nums">
                          {formatFCFA(extrasTotal)}
                        </span>
                      </div>
                      <div className="divide-y divide-[#E5E7EB]">
                        {items.map((item) => {
                          const linkedProduct = products.find((p) => p.id === item.productId);
                          const canInc =
                            !linkedProduct ||
                            linkedProduct.trackStock === false ||
                            linkedProduct.stockQty > 0;
                          return (
                            <div
                              key={item.id}
                              className="py-1.5 flex items-center justify-between gap-2"
                            >
                              <div className="min-w-0">
                                <p className="text-xs font-semibold text-[#111827] truncate">
                                  {item.name}
                                </p>
                                <p className="text-[10px] text-[#6B7280] tabular-nums">
                                  {formatFCFA(item.unitPrice)} × {item.qty} ={' '}
                                  <strong className="text-[#111827]">
                                    {formatFCFA(item.unitPrice * item.qty)}
                                  </strong>
                                </p>
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  aria-label={`Retirer 1 ${item.name}`}
                                  onClick={() => onUpdateConsumptionQty?.(stay, item.id, -1)}
                                  className="w-7 h-7 rounded-lg border border-[#E5E7EB] bg-white hover:bg-[#F1F5F9] flex items-center justify-center text-[#111827]"
                                >
                                  <Minus className="w-3 h-3" />
                                </button>
                                <span className="w-6 text-center text-xs font-bold tabular-nums">
                                  {item.qty}
                                </span>
                                <button
                                  type="button"
                                  aria-label={`Ajouter 1 ${item.name}`}
                                  disabled={!canInc}
                                  onClick={() => onUpdateConsumptionQty?.(stay, item.id, 1)}
                                  className="w-7 h-7 rounded-lg border border-[#E5E7EB] bg-white hover:bg-[#F1F5F9] disabled:opacity-40 flex items-center justify-center text-[#111827]"
                                >
                                  <Plus className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  aria-label={`Supprimer ${item.name}`}
                                  onClick={() => onRemoveConsumption?.(stay, item.id)}
                                  className="w-7 h-7 rounded-lg flex items-center justify-center text-[#9CA3AF] hover:text-[#DC2626] hover:bg-[#FEF2F2]"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Category filter chips */}
                  <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                    {(['all', ...PRODUCT_CATEGORIES] as const).map((cat) => {
                      const active = catFilter === cat;
                      return (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => setCatFilter(cat)}
                          className={`h-7 px-2.5 rounded-full text-[11px] font-semibold shrink-0 border transition-colors ${
                            active
                              ? 'bg-[#111827] border-[#111827] text-white'
                              : 'bg-white border-[#E5E7EB] text-[#4B5563] hover:bg-[#F9FAFB]'
                          }`}
                        >
                          {cat === 'all' ? 'Tout' : cat}
                        </button>
                      );
                    })}
                  </div>

                  {/* Quick-add product catalog */}
                  {activeProducts.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-[#CBD5E1] p-4 text-center text-xs text-[#6B7280]">
                      Aucun article actif dans cette catégorie. Ajoutez vos produits dans Réglages &gt; Stock &amp; Minibar.
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-2">
                      {activeProducts.map((p) => {
                        const track = p.trackStock !== false;
                        const outOfStock = track && p.stockQty <= 0;
                        const lowStock = track && !outOfStock && p.stockQty <= p.minAlert;
                        return (
                          <button
                            key={p.id}
                            type="button"
                            disabled={outOfStock}
                            onClick={() => onAddConsumption?.(stay, p)}
                            className={`text-left rounded-xl border p-2.5 transition-all ${
                              outOfStock
                                ? 'bg-[#F9FAFB] border-[#E5E7EB] opacity-55 cursor-not-allowed'
                                : 'bg-white border-[#E5E7EB] hover:border-[#2563EB] hover:bg-[#EFF6FF]/40 active:scale-[0.98]'
                            }`}
                          >
                            <p className="text-xs font-semibold text-[#111827] leading-tight line-clamp-2">
                              {p.name}
                            </p>
                            <div className="mt-1.5 flex items-center justify-between gap-1">
                              <span className="text-[11px] font-bold text-[#2563EB] tabular-nums">
                                {formatFCFA(p.unitPrice)}
                              </span>
                              <span
                                className={`text-[10px] font-semibold px-1.5 py-0.5 rounded tabular-nums ${
                                  !track
                                    ? 'bg-[#F0FDF4] text-[#15803D]'
                                    : outOfStock
                                    ? 'bg-[#FEF2F2] text-[#DC2626]'
                                    : lowStock
                                    ? 'bg-[#FFFBEB] text-[#B45309]'
                                    : 'bg-[#F1F5F9] text-[#475569]'
                                }`}
                              >
                                {!track ? 'Dispo' : outOfStock ? 'Rupture' : `Stock: ${p.stockQty}`}
                              </span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {/* Stay total & receipt shortcut */}
                  <div className="pt-2 border-t border-[#F1F5F9] space-y-2">
                    <div className="flex items-center justify-between text-xs tabular-nums">
                      <span className="text-[#4B5563]">
                        Total séjour (extras : {formatFCFA(extrasTotal)})
                      </span>
                      <span className="text-sm font-bold text-[#111827]">
                        {formatFCFA(stay.amount)}
                      </span>
                    </div>
                    {stayRemaining > 0 && (
                      <div className="flex items-center justify-between px-3 py-1.5 rounded-lg bg-[#FFFBEB] border border-[#FDE68A] text-[11px] tabular-nums">
                        <span className="text-[#92400E] font-medium">Reste à encaisser</span>
                        <span className="text-[#B45309] font-bold">{formatFCFA(stayRemaining)}</span>
                      </div>
                    )}
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onOpenReceipt(stay)}
                        className="flex-1 h-10 rounded-xl border border-[#E5E7EB] bg-white hover:bg-[#F6F7F9] text-xs font-semibold text-[#111827] inline-flex items-center justify-center gap-1.5"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        <span>Voir reçu avec extras</span>
                      </button>
                      <button
                        type="button"
                        onClick={onClose}
                        className="h-10 px-4 rounded-xl bg-[#111827] text-white text-xs font-semibold hover:bg-[#1F2937]"
                      >
                        Terminer
                      </button>
                    </div>
                  </div>
                </>
              );
            })()}
          </div>
        ) : (
          <form onSubmit={handleSaveEdit} className="p-5 space-y-3.5">
            <label className="block">
              <span className="block text-xs font-medium text-[#374151] mb-1">
                {unitFull} (transfert possible)
              </span>
              <select
                value={roomId}
                onChange={(e) => setRoomId(e.target.value)}
                className="w-full h-10 px-3 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-sm text-[#111827]"
              >
                {transferableRooms.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.unitType === 'appartement' ? 'Appart.' : 'Ch.'} {r.number} — {r.name} {r.id === stay.roomId ? '(actuelle)' : '(libre)'}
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

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              <label className="block">
                <span className="block text-xs font-medium text-[#374151] mb-1">Total (FCFA)</span>
                <MoneyInput
                  value={amount}
                  onValueChange={setAmount}
                  className="w-full h-10 px-2.5 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-sm font-mono font-semibold text-[#111827] tabular-nums"
                />
              </label>
              <label className="block">
                <span className="flex items-center justify-between gap-1 text-xs font-medium text-[#374151] mb-1">
                  <span>Payé</span>
                  <span className="inline-flex items-center gap-1.5 text-[10px] font-semibold">
                    <button
                      type="button"
                      onClick={() => setDeposit(String(Math.max(0, Math.round(Number(amount) || 0))))}
                      className="text-[#2563EB] hover:underline"
                    >
                      Tout
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeposit('0')}
                      className="text-[#6B7280] hover:underline"
                    >
                      0
                    </button>
                  </span>
                </span>
                <MoneyInput
                  value={deposit}
                  onValueChange={setDeposit}
                  className="w-full h-10 px-2.5 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-sm font-mono text-[#111827] tabular-nums"
                />
              </label>
              <label className="block col-span-2 sm:col-span-1">
                <span className="block text-xs font-medium text-[#374151] mb-1">Paiement</span>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value as PaymentMethodSimple)}
                  className="w-full h-10 px-2.5 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-xs sm:text-sm text-[#111827]"
                >
                  <option value="Espèces">Espèces</option>
                  <option value="Mobile Money">Mobile Money</option>
                  <option value="Carte">Carte</option>
                </select>
              </label>
            </div>

            {paymentMethod === 'Mobile Money' && (
              <div className="space-y-2 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] p-2.5">
                <div className="flex flex-wrap gap-1.5">
                  {MOBILE_MONEY_OPERATORS.map((op) => (
                    <button
                      key={op}
                      type="button"
                      onClick={() => setPaymentDetail(op)}
                      className={`h-8 px-2.5 rounded-lg border text-[11px] font-semibold transition-colors ${
                        paymentDetail === op
                          ? 'bg-[#111827] border-[#111827] text-white'
                          : 'bg-white border-[#E5E7EB] text-[#374151]'
                      }`}
                    >
                      {op}
                    </button>
                  ))}
                </div>
                <label className="block">
                  <span className="block text-[11px] font-medium text-[#4B5563] mb-1">
                    Référence transaction (facultatif)
                  </span>
                  <input
                    value={paymentRef}
                    onChange={(e) => setPaymentRef(e.target.value)}
                    placeholder="Ex. T2410.1234"
                    maxLength={64}
                    className="w-full h-9 px-3 rounded-lg bg-white border border-[#E5E7EB] text-xs font-mono text-[#111827]"
                  />
                </label>
              </div>
            )}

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
