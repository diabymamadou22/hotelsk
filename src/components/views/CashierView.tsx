import React, { useMemo, useState } from 'react';
import { Banknote, CheckCircle2, Lock, Smartphone, Unlock } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { computeTaxBreakdown, formatDateTime, formatFCFA, isValidB2BNcc } from '../../lib/format';
import { PAYMENT_METHOD_LABELS, PaymentMethod } from '../../types';
import { EmptyState, Modal, SectionHeader } from '../ui/Shared';

const METHODS: { id: PaymentMethod; label: string; hint: string }[] = [
  { id: 'orange_money', label: 'Orange Money', hint: 'Transfert OM CI' },
  { id: 'wave', label: 'Wave', hint: 'Paiement instantané' },
  { id: 'mtn_momo', label: 'MTN MoMo', hint: 'Mobile Money MTN' },
  { id: 'especes', label: 'Espèces', hint: 'Caisse rapide' },
];

export function CashierView() {
  const {
    reservations,
    payments,
    customers,
    activeCashSession,
    settings,
    openCashSession,
    closeCashSession,
    recordPaymentAndInvoice,
    setRoute,
    pushToast,
  } = useApp();

  const unpaidStays = useMemo(
    () => reservations.filter((r) => r.paymentStatus !== 'paye' && r.status !== 'annulee'),
    [reservations]
  );

  const [selectedResId, setSelectedResId] = useState<string>('');
  const [method, setMethod] = useState<PaymentMethod>('wave');
  const [operatorRef, setOperatorRef] = useState('');
  const [cashReceived, setCashReceived] = useState<string>('');
  const [redeemPts, setRedeemPts] = useState<number>(0);
  const [customerType, setCustomerType] = useState<'B2C' | 'B2B'>('B2C');
  const [customerNcc, setCustomerNcc] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [closeStay, setCloseStay] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  // Cash session modals
  const [openSessionModal, setOpenSessionModal] = useState(false);
  const [closeSessionModal, setCloseSessionModal] = useState(false);
  const [floatInput, setFloatInput] = useState('50000');
  const [countedInput, setCountedInput] = useState('');
  const [sessionNotes, setSessionNotes] = useState('');

  const selectedRes = useMemo(
    () => unpaidStays.find((r) => r.id === selectedResId) || unpaidStays[0] || null,
    [unpaidStays, selectedResId]
  );

  const linkedCustomer = useMemo(
    () => (selectedRes?.customerId ? customers.find((c) => c.id === selectedRes.customerId) || null : null),
    [selectedRes, customers]
  );

  const grossTotal = selectedRes ? Math.max(0, selectedRes.roomAmount + selectedRes.minibarTotal - selectedRes.discountAmount) : 0;
  const maxRedeem = linkedCustomer ? Math.min(linkedCustomer.pointsBalance, Math.floor(grossTotal / Math.max(1, settings.fcfaPerPoint))) : 0;
  const safeRedeem = Math.min(Math.max(0, redeemPts), maxRedeem);
  const discountFCFA = safeRedeem * settings.fcfaPerPoint;
  const netTTC = Math.max(0, grossTotal - discountFCFA);
  const tax = computeTaxBreakdown(netTTC, settings.tvaRate, settings.taxRegime);
  const cashNum = Number(cashReceived) || 0;
  const changeDue = method === 'especes' && cashNum > netTTC ? cashNum - netTTC : 0;

  const sessionCashTotal = useMemo(() => {
    if (!activeCashSession) return 0;
    return payments
      .filter((p) => p.sessionId === activeCashSession.id && p.method === 'especes')
      .reduce((acc, p) => acc + p.amount, 0);
  }, [payments, activeCashSession]);

  const sessionMobileTotal = useMemo(() => {
    if (!activeCashSession) return 0;
    return payments
      .filter((p) => p.sessionId === activeCashSession.id && p.method !== 'especes')
      .reduce((acc, p) => acc + p.amount, 0);
  }, [payments, activeCashSession]);

  const handlePay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRes) return;
    if (customerType === 'B2B' && !isValidB2BNcc(customerNcc)) {
      pushToast('NCC client invalide', 'Format attendu : 7 chiffres suivis d’une lettre majuscule (ex. 2408915K).', 'error');
      return;
    }
    if (method === 'especes' && cashReceived && cashNum < netTTC) {
      pushToast('Montant reçu insuffisant', `Le montant dû est de ${formatFCFA(netTTC)}.`, 'error');
      return;
    }

    setSubmitting(true);
    const inv = await recordPaymentAndInvoice({
      reservation: selectedRes,
      method,
      amount: netTTC,
      cashReceived: method === 'especes' ? cashNum || netTTC : undefined,
      operatorReference: method !== 'especes' ? operatorRef.trim() : undefined,
      pointsToRedeem: safeRedeem,
      customerType,
      customerNcc: customerType === 'B2B' ? customerNcc.trim().toUpperCase() : undefined,
      customerName: customerName.trim() || selectedRes.customerName,
      closeStay,
    });
    setSubmitting(false);

    if (inv) {
      setOperatorRef('');
      setCashReceived('');
      setRedeemPts(0);
      setCustomerNcc('');
      setCustomerName('');
      setSelectedResId('');
      setRoute('invoices');
    }
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Caisse rapide"
        subtitle="Encaissements Orange Money, Wave, MTN MoMo, espèces et émission FNE immédiate"
        action={
          activeCashSession ? (
            <button
              type="button"
              onClick={() => {
                setCountedInput(String(activeCashSession.openingFloat + sessionCashTotal));
                setCloseSessionModal(true);
              }}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-[#D4AF6A]/40 text-xs font-medium text-[#E4C585] hover:bg-[#D4AF6A]/10 transition-colors whitespace-nowrap"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>Clôturer la caisse</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setOpenSessionModal(true)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#D4AF6A] text-[#0B0B0D] text-xs font-semibold hover:bg-[#E4C585] transition-colors whitespace-nowrap"
            >
              <Unlock className="w-3.5 h-3.5" />
              <span>Ouvrir la caisse</span>
            </button>
          )
        }
      />

      {/* Active cash session summary */}
      {activeCashSession && (
        <div className="grid grid-cols-2 lg:grid-cols-4 bg-[#131317] border border-white/8 rounded-2xl divide-y lg:divide-y-0 lg:divide-x divide-white/8">
          <div className="p-5">
            <p className="text-xs text-[#A6A095]">Fond initial</p>
            <p className="font-mono text-lg tabular-nums text-[#F5F2EB] mt-1">
              {formatFCFA(activeCashSession.openingFloat)}
            </p>
          </div>
          <div className="p-5">
            <p className="text-xs text-[#A6A095]">Espèces encaissées</p>
            <p className="font-mono text-lg tabular-nums text-[#F5F2EB] mt-1">
              {formatFCFA(sessionCashTotal)}
            </p>
          </div>
          <div className="p-5">
            <p className="text-xs text-[#A6A095]">Mobile Money</p>
            <p className="font-mono text-lg tabular-nums text-[#E4C585] mt-1">
              {formatFCFA(sessionMobileTotal)}
            </p>
          </div>
          <div className="p-5">
            <p className="text-xs text-[#A6A095]">Espèces attendues</p>
            <p className="font-mono text-lg tabular-nums text-[#3FA678] mt-1">
              {formatFCFA(activeCashSession.openingFloat + sessionCashTotal)}
            </p>
          </div>
        </div>
      )}

      {unpaidStays.length === 0 ? (
        <EmptyState
          title="Aucun encaissement en attente"
          description="Tous les séjours en cours ou terminés ont été réglés. Ouvrez une nouvelle entrée pour encaisser un client."
          actionLabel="Voir les chambres"
          onAction={() => setRoute('rooms')}
        />
      ) : (
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          {/* Left: unpaid stays queue */}
          <div className="lg:col-span-5 bg-[#131317] border border-white/8 rounded-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-white/8">
              <h2 className="font-display text-2xl text-[#F5F2EB]">Dossiers à encaisser</h2>
              <p className="text-xs text-[#A6A095] mt-0.5">{unpaidStays.length} séjour(s) en attente</p>
            </div>
            <div className="divide-y divide-white/6">
              {unpaidStays.map((res) => {
                const active = selectedRes?.id === res.id;
                const due = Math.max(0, res.roomAmount + res.minibarTotal - res.discountAmount);
                return (
                  <button
                    key={res.id}
                    type="button"
                    onClick={() => {
                      setSelectedResId(res.id);
                      setRedeemPts(0);
                      setCustomerName(res.customerName);
                    }}
                    className={`w-full text-left px-5 py-4 flex items-center justify-between gap-3 transition-colors ${
                      active ? 'bg-[#D4AF6A]/10' : 'hover:bg-white/[0.02]'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className={`text-sm font-medium ${active ? 'text-[#E4C585]' : 'text-[#F5F2EB]'}`}>
                        Chambre {res.roomNumber} · {res.customerName}
                      </p>
                      <p className="text-xs text-[#A6A095] mt-0.5">
                        {formatDateTime(res.checkInTime)} · minibar {formatFCFA(res.minibarTotal)}
                      </p>
                    </div>
                    <span className="font-mono text-sm tabular-nums text-[#E4C585] shrink-0">
                      {formatFCFA(due)}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right: checkout form */}
          <form
            onSubmit={handlePay}
            className="lg:col-span-7 bg-[#131317] border border-white/8 rounded-2xl p-6 space-y-6"
          >
            <div className="flex items-start justify-between gap-4 pb-5 border-b border-white/8">
              <div>
                <h2 className="font-display text-2xl text-[#F5F2EB]">
                  {selectedRes ? `Règlement — Chambre ${selectedRes.roomNumber}` : 'Sélectionnez un séjour'}
                </h2>
                {selectedRes && (
                  <p className="text-xs text-[#A6A095] mt-1">
                    {selectedRes.customerName} · Base chambre {formatFCFA(selectedRes.roomAmount)} · Minibar{' '}
                    {formatFCFA(selectedRes.minibarTotal)}
                  </p>
                )}
              </div>
              <span className="font-mono text-xs text-[#A6A095] tabular-nums">
                TVA {settings.taxRegime === 'RME' ? '0' : settings.tvaRate} % ({settings.taxRegime})
              </span>
            </div>

            {/* Payment method buttons */}
            <div>
              <p className="text-xs text-[#A6A095] mb-2">Moyen de paiement</p>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {METHODS.map((m) => {
                  const active = method === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setMethod(m.id)}
                      className={`p-3 rounded-xl border text-left transition-colors ${
                        active
                          ? 'border-[#D4AF6A] bg-[#D4AF6A]/12 text-[#F5F2EB]'
                          : 'border-white/10 bg-[#0B0B0D] text-[#A6A095] hover:border-white/25'
                      }`}
                    >
                      {m.id === 'especes' ? (
                        <Banknote className={`w-4 h-4 mb-1.5 ${active ? 'text-[#D4AF6A]' : ''}`} />
                      ) : (
                        <Smartphone className={`w-4 h-4 mb-1.5 ${active ? 'text-[#D4AF6A]' : ''}`} />
                      )}
                      <p className="text-xs font-medium">{m.label}</p>
                      <p className="text-[11px] text-[#A6A095] mt-0.5">{m.hint}</p>
                    </button>
                  );
                })}
              </div>
            </div>

            {method === 'especes' ? (
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs text-[#A6A095] mb-1.5">Espèces reçues (FCFA)</label>
                  <input
                    type="number"
                    min={0}
                    value={cashReceived}
                    onChange={(e) => setCashReceived(e.target.value)}
                    placeholder={String(netTTC)}
                    className="w-full h-11 px-3 rounded-lg bg-[#0B0B0D] border border-white/12 text-sm font-mono tabular-nums text-[#F5F2EB] focus:border-[#D4AF6A]"
                  />
                </div>
                <div className="p-3 rounded-lg bg-[#0B0B0D] border border-white/8 flex flex-col justify-center">
                  <span className="text-xs text-[#A6A095]">Monnaie à rendre</span>
                  <span className="font-mono text-lg tabular-nums text-[#3FA678] mt-0.5">
                    {formatFCFA(changeDue)}
                  </span>
                </div>
              </div>
            ) : (
              <div>
                <label className="block text-xs text-[#A6A095] mb-1.5">
                  Référence transaction {PAYMENT_METHOD_LABELS[method]}
                </label>
                <input
                  type="text"
                  value={operatorRef}
                  onChange={(e) => setOperatorRef(e.target.value)}
                  placeholder="Ex : WV-2026-84102B ou OM-CI-..."
                  maxLength={100}
                  className="w-full h-11 px-3 rounded-lg bg-[#0B0B0D] border border-white/12 text-sm font-mono text-[#F5F2EB] focus:border-[#D4AF6A]"
                />
              </div>
            )}

            {/* Loyalty redemption */}
            {linkedCustomer && maxRedeem > 0 && (
              <div className="p-4 rounded-xl bg-[#0B0B0D] border border-[#D4AF6A]/25 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#E4C585]">
                    Points fidélité disponibles ({linkedCustomer.tier}) : {linkedCustomer.pointsBalance} pts
                  </span>
                  <span className="font-mono text-[#A6A095] tabular-nums">
                    1 pt = {settings.fcfaPerPoint} FCFA
                  </span>
                </div>
                <div className="flex items-center gap-3">
                  <input
                    type="range"
                    min={0}
                    max={maxRedeem}
                    value={safeRedeem}
                    onChange={(e) => setRedeemPts(Number(e.target.value))}
                    className="flex-1 accent-[#D4AF6A]"
                  />
                  <span className="font-mono text-xs tabular-nums text-[#F5F2EB] w-28 text-right">
                    -{formatFCFA(discountFCFA)}
                  </span>
                </div>
              </div>
            )}

            {/* FNE customer type B2C / B2B */}
            <div className="grid sm:grid-cols-2 gap-4 pt-2 border-t border-white/8">
              <div>
                <label className="block text-xs text-[#A6A095] mb-1.5">Type de facture FNE</label>
                <div className="grid grid-cols-2 gap-1 p-1 bg-[#0B0B0D] rounded-lg border border-white/8">
                  <button
                    type="button"
                    onClick={() => setCustomerType('B2C')}
                    className={`py-2 text-xs font-medium rounded-md ${
                      customerType === 'B2C' ? 'bg-[#D4AF6A] text-[#0B0B0D]' : 'text-[#A6A095]'
                    }`}
                  >
                    Particulier (B2C)
                  </button>
                  <button
                    type="button"
                    onClick={() => setCustomerType('B2B')}
                    className={`py-2 text-xs font-medium rounded-md ${
                      customerType === 'B2B' ? 'bg-[#D4AF6A] text-[#0B0B0D]' : 'text-[#A6A095]'
                    }`}
                  >
                    Entreprise (B2B)
                  </button>
                </div>
              </div>
              {customerType === 'B2B' ? (
                <div>
                  <label className="block text-xs text-[#A6A095] mb-1.5">NCC client (obligatoire B2B)</label>
                  <input
                    type="text"
                    value={customerNcc}
                    onChange={(e) => setCustomerNcc(e.target.value.toUpperCase())}
                    placeholder="2408915K"
                    maxLength={10}
                    required
                    className="w-full h-11 px-3 rounded-lg bg-[#0B0B0D] border border-white/12 text-sm font-mono text-[#F5F2EB] focus:border-[#D4AF6A]"
                  />
                </div>
              ) : (
                <div>
                  <label className="block text-xs text-[#A6A095] mb-1.5">Nom sur la facture</label>
                  <input
                    type="text"
                    value={customerName || selectedRes?.customerName || ''}
                    onChange={(e) => setCustomerName(e.target.value)}
                    maxLength={140}
                    className="w-full h-11 px-3 rounded-lg bg-[#0B0B0D] border border-white/12 text-sm text-[#F5F2EB] focus:border-[#D4AF6A]"
                  />
                </div>
              )}
            </div>

            <label className="flex items-center gap-2.5 text-xs text-[#A6A095] cursor-pointer">
              <input
                type="checkbox"
                checked={closeStay}
                onChange={(e) => setCloseStay(e.target.checked)}
                className="accent-[#D4AF6A] w-4 h-4"
              />
              <span>Libérer la chambre et créer automatiquement la tâche de ménage express</span>
            </label>

            {/* Totals & submit */}
            <div className="pt-5 border-t border-white/8 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div className="space-y-1 text-xs tabular-nums">
                <p className="text-[#A6A095]">
                  HT : <span className="font-mono text-[#F5F2EB]">{formatFCFA(tax.amountHT)}</span> · TVA ({tax.appliedRate}%) :{' '}
                  <span className="font-mono text-[#F5F2EB]">{formatFCFA(tax.amountTVA)}</span>
                </p>
                <p className="font-mono text-2xl text-[#E4C585]">{formatFCFA(tax.amountTTC)}</p>
              </div>
              <button
                type="submit"
                disabled={submitting || !selectedRes}
                className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-lg bg-[#D4AF6A] text-[#0B0B0D] text-sm font-semibold hover:bg-[#E4C585] disabled:opacity-50 transition-colors whitespace-nowrap"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>{submitting ? 'Émission…' : 'Valider & émettre FNE'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Open cash session modal */}
      <Modal
        open={openSessionModal}
        onClose={() => setOpenSessionModal(false)}
        title="Ouverture de caisse"
        maxWidth="max-w-md"
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await openCashSession(Number(floatInput) || 0, sessionNotes);
            setOpenSessionModal(false);
            setSessionNotes('');
          }}
          className="space-y-4"
        >
          <div>
            <label className="block text-xs text-[#A6A095] mb-1.5">Fond de caisse initial (FCFA)</label>
            <input
              type="number"
              min={0}
              value={floatInput}
              onChange={(e) => setFloatInput(e.target.value)}
              required
              className="w-full h-11 px-3 rounded-lg bg-[#0B0B0D] border border-white/12 text-sm font-mono tabular-nums text-[#F5F2EB]"
            />
          </div>
          <div>
            <label className="block text-xs text-[#A6A095] mb-1.5">Note de service</label>
            <input
              type="text"
              value={sessionNotes}
              onChange={(e) => setSessionNotes(e.target.value)}
              placeholder="Ex : Équipe nuit"
              className="w-full h-11 px-3 rounded-lg bg-[#0B0B0D] border border-white/12 text-sm text-[#F5F2EB]"
            />
          </div>
          <button
            type="submit"
            className="w-full py-3 rounded-lg bg-[#D4AF6A] text-[#0B0B0D] text-sm font-semibold hover:bg-[#E4C585]"
          >
            Ouvrir la session
          </button>
        </form>
      </Modal>

      {/* Close cash session modal */}
      <Modal
        open={closeSessionModal}
        onClose={() => setCloseSessionModal(false)}
        title="Clôture de caisse"
        subtitle={
          activeCashSession
            ? `Espèces attendues : ${formatFCFA(activeCashSession.openingFloat + sessionCashTotal)}`
            : ''
        }
        maxWidth="max-w-md"
      >
        {activeCashSession && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await closeCashSession(activeCashSession, Number(countedInput) || 0, sessionNotes);
              setCloseSessionModal(false);
              setSessionNotes('');
            }}
            className="space-y-4"
          >
            <div>
              <label className="block text-xs text-[#A6A095] mb-1.5">Espèces comptées en tiroir (FCFA)</label>
              <input
                type="number"
                min={0}
                value={countedInput}
                onChange={(e) => setCountedInput(e.target.value)}
                required
                className="w-full h-11 px-3 rounded-lg bg-[#0B0B0D] border border-white/12 text-sm font-mono tabular-nums text-[#F5F2EB]"
              />
            </div>
            <div>
              <label className="block text-xs text-[#A6A095] mb-1.5">Observations d’écart</label>
              <input
                type="text"
                value={sessionNotes}
                onChange={(e) => setSessionNotes(e.target.value)}
                className="w-full h-11 px-3 rounded-lg bg-[#0B0B0D] border border-white/12 text-sm text-[#F5F2EB]"
              />
            </div>
            <button
              type="submit"
              className="w-full py-3 rounded-lg bg-[#D4AF6A] text-[#0B0B0D] text-sm font-semibold hover:bg-[#E4C585]"
            >
              Confirmer la clôture
            </button>
          </form>
        )}
      </Modal>
    </div>
  );
}
