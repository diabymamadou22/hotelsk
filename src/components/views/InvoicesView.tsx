import { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import { collection, getDocs, limit, query } from 'firebase/firestore';
import { CheckCircle2, Copy, Download, FileMinus2, MessageCircle, Printer, Search } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { db } from '../../lib/firebase';
import { exportToCsv, formatDateTime, formatFCFA } from '../../lib/format';
import { Invoice, InvoiceLine, PAYMENT_METHOD_LABELS, PaymentMethod } from '../../types';
import { EmptyState, Modal, SectionHeader } from '../ui/Shared';

function buildWhatsAppReceiptUrl(phone: string | undefined, text: string): string {
  const digits = (phone || '').replace(/\D/g, '');
  const normalized =
    digits.length === 10
      ? `225${digits}`
      : digits.startsWith('00')
      ? digits.slice(2)
      : digits;
  const encoded = encodeURIComponent(text);
  return normalized.length >= 8
    ? `https://wa.me/${normalized}?text=${encoded}`
    : `https://wa.me/?text=${encoded}`;
}

export function InvoicesView() {
  const {
    user,
    invoices,
    invoiceLinesById,
    settings,
    isAdmin,
    issueCreditNote,
    markInvoiceCertified,
    pushToast,
    setRoute,
  } = useApp();
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | 'vente' | 'avoir'>('all');
  const [selected, setSelected] = useState<Invoice | null>(null);
  const [selectedLines, setSelectedLines] = useState<InvoiceLine[]>([]);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [printFormat, setPrintFormat] = useState<'a4' | 'thermal'>('a4');
  const [creditReason, setCreditReason] = useState('');
  const [creditModalInvoice, setCreditModalInvoice] = useState<Invoice | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return invoices.filter((inv) => {
      if (typeFilter !== 'all' && inv.invoiceType !== typeFilter) return false;
      if (!q) return true;
      return (
        inv.fneNumber.toLowerCase().includes(q) ||
        inv.customerName.toLowerCase().includes(q) ||
        (inv.customerNcc || '').toLowerCase().includes(q)
      );
    });
  }, [invoices, search, typeFilter]);

  useEffect(() => {
    if (!selected) {
      setQrDataUrl('');
      setSelectedLines([]);
      return;
    }
    QRCode.toDataURL(selected.qrPayload, {
      width: 160,
      margin: 1,
      color: { dark: '#0B0B0D', light: '#FFFFFF' },
    })
      .then((url) => setQrDataUrl(url))
      .catch(() => setQrDataUrl(''));

    if (!user) {
      setSelectedLines(invoiceLinesById[selected.id] || []);
      return;
    }

    getDocs(query(collection(db, 'invoices', selected.id, 'lines'), limit(40)))
      .then((snap) => setSelectedLines(snap.docs.map((d) => d.data() as InvoiceLine)))
      .catch(() => setSelectedLines(invoiceLinesById[selected.id] || []));
  }, [selected, user, invoiceLinesById]);

  const buildReceiptText = (inv: Invoice, lines: InvoiceLine[]) => {
    const linesText =
      lines.length > 0
        ? lines.map((l) => `• ${l.quantity}× ${l.description} : ${formatFCFA(l.totalTTC)}`).join('\n')
        : `• Prestation hôtelière : ${formatFCFA(inv.amountTTC)}`;
    const methodLabel = inv.paymentMethod
      ? PAYMENT_METHOD_LABELS[inv.paymentMethod as PaymentMethod] || inv.paymentMethod
      : 'Non précisé';
    return [
      `${settings.businessName}`,
      settings.address || '',
      settings.phone ? `Tél : ${settings.phone}` : '',
      `NCC : ${settings.ncc}${settings.rccm ? ` | RCCM : ${settings.rccm}` : ''}`,
      '----------------------------',
      `${inv.invoiceType === 'avoir' ? 'AVOIR FNE' : 'REÇU FNE'} : ${inv.fneNumber}`,
      `Date : ${formatDateTime(inv.issuedAt)}`,
      `Client : ${inv.customerName}${inv.customerNcc ? ` (NCC ${inv.customerNcc})` : ''}`,
      '----------------------------',
      linesText,
      '----------------------------',
      `Total HT : ${formatFCFA(inv.amountHT)}`,
      `TVA (${inv.taxRate}%) : ${formatFCFA(inv.amountTVA)}`,
      `NET TTC : ${formatFCFA(inv.amountTTC)}`,
      `Règlement : ${methodLabel}`,
      '----------------------------',
      'Merci pour votre visite à L’Écrin.',
    ]
      .filter(Boolean)
      .join('\n');
  };

  const handleExportCsv = () => {
    exportToCsv(
      `factures-fne-${new Date().toISOString().slice(0, 10)}.csv`,
      ['Numéro FNE', 'Type', 'Date', 'Client', 'Type Client', 'NCC Client', 'HT (FCFA)', 'TVA (FCFA)', 'TTC (FCFA)', 'Statut'],
      filtered.map((i) => [
        i.fneNumber,
        i.invoiceType,
        formatDateTime(i.issuedAt),
        i.customerName,
        i.customerType,
        i.customerNcc || '',
        i.amountHT,
        i.amountTVA,
        i.amountTTC,
        i.certificationStatus === 'certifiee_dgi' ? 'Certifiée DGI' : 'Préparée FNE',
      ])
    );
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Facturation électronique FNE"
        subtitle={`Émetteur NCC ${settings.ncc} · Régime ${settings.taxRegime} · TVA ${settings.taxRegime === 'RME' ? 0 : settings.tvaRate} %`}
        action={
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filtered.length === 0}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-white/12 text-xs text-[#F5F2EB] hover:border-[#D4AF6A]/45 disabled:opacity-40 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
        }
      />

      {/* Transparent compliance note */}
      <div className="p-4 rounded-xl bg-[#131317] border border-[#D4AF6A]/20 text-xs text-[#A6A095] leading-relaxed">
        Les factures respectent la structure obligatoire de la Facture Normalisée Électronique (DGI Côte d’Ivoire) : numérotation séquentielle annuelle continue, mentions NCC / RCCM / régime, ventilation HT / TVA 18 % / TTC, avoirs liés et QR code de contrôle. La signature serveur en direct s’active après raccordement de votre clé API officielle FNE.
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-[#131317] border border-white/8 rounded-xl w-fit">
          {([
            { id: 'all', label: 'Toutes' },
            { id: 'vente', label: 'Factures de vente' },
            { id: 'avoir', label: 'Avoirs' },
          ] as const).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTypeFilter(t.id)}
              className={`px-3.5 py-2 rounded-lg text-xs font-medium whitespace-nowrap ${
                typeFilter === t.id ? 'bg-[#D4AF6A] text-[#0B0B0D]' : 'text-[#A6A095] hover:text-[#F5F2EB]'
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
            placeholder="N° FNE, client ou NCC…"
            className="w-full h-10 pl-9 pr-3 rounded-lg bg-[#131317] border border-white/10 text-xs text-[#F5F2EB] focus:border-[#D4AF6A]"
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="Aucune facture FNE émise"
          description="Effectuez un encaissement depuis la caisse rapide pour générer automatiquement votre première facture normalisée."
          actionLabel="Aller à la caisse"
          onAction={() => setRoute('cashier')}
        />
      ) : (
        <div className="bg-[#131317] border border-white/8 rounded-2xl overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[780px]">
            <thead>
              <tr className="border-b border-white/8 text-[11px] font-medium text-[#A6A095]">
                <th className="py-3.5 px-5">Numéro FNE</th>
                <th className="py-3.5 px-4">Type</th>
                <th className="py-3.5 px-4">Client</th>
                <th className="py-3.5 px-4 text-right">HT</th>
                <th className="py-3.5 px-4 text-right">TVA</th>
                <th className="py-3.5 px-4 text-right">TTC</th>
                <th className="py-3.5 px-4">Certification</th>
                <th className="py-3.5 px-5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/6 text-sm">
              {filtered.map((inv) => (
                <tr key={inv.id} className="hover:bg-white/[0.02] transition-colors">
                  <td className="py-3.5 px-5 font-mono text-xs text-[#E4C585] tabular-nums">
                    {inv.fneNumber}
                  </td>
                  <td className="py-3.5 px-4 text-xs text-[#A6A095]">
                    {inv.invoiceType === 'vente' ? 'Vente' : 'Avoir'}
                  </td>
                  <td className="py-3.5 px-4">
                    <p className="text-[#F5F2EB]">{inv.customerName}</p>
                    <p className="text-xs text-[#A6A095]">
                      {inv.customerType}
                      {inv.customerNcc ? ` · NCC ${inv.customerNcc}` : ''}
                    </p>
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono text-xs tabular-nums text-[#A6A095]">
                    {formatFCFA(inv.amountHT)}
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono text-xs tabular-nums text-[#A6A095]">
                    {formatFCFA(inv.amountTVA)}
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono text-sm tabular-nums text-[#F5F2EB]">
                    {inv.invoiceType === 'avoir' ? '−' : ''}
                    {formatFCFA(inv.amountTTC)}
                  </td>
                  <td className="py-3.5 px-4 text-xs">
                    {inv.certificationStatus === 'certifiee_dgi' ? (
                      <span className="text-[#3FA678]">Certifiée DGI</span>
                    ) : (
                      <span className="text-[#D99B43]">Préparée FNE</span>
                    )}
                  </td>
                  <td className="py-3.5 px-5 text-right">
                    <div className="inline-flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setSelected(inv)}
                        className="px-3 py-1.5 rounded-md border border-white/12 text-xs text-[#F5F2EB] hover:border-[#D4AF6A]/45"
                      >
                        Aperçu
                      </button>
                      {inv.invoiceType === 'vente' && (
                        <button
                          type="button"
                          onClick={() => {
                            setCreditReason('');
                            setCreditModalInvoice(inv);
                          }}
                          className="p-1.5 text-[#A6A095] hover:text-[#D99B43]"
                          title="Émettre un avoir"
                          aria-label="Émettre une facture d'avoir"
                        >
                          <FileMinus2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Printable FNE Invoice / 80mm Thermal Receipt Modal */}
      <Modal
        open={!!selected}
        onClose={() => setSelected(null)}
        title={selected ? `Facture ${selected.fneNumber}` : ''}
        subtitle={selected ? formatDateTime(selected.issuedAt) : ''}
        maxWidth={printFormat === 'thermal' ? 'max-w-md' : 'max-w-2xl'}
      >
        {selected && (() => {
          const receiptText = buildReceiptText(selected, selectedLines);
          const waUrl = buildWhatsAppReceiptUrl(selected.customerPhone, receiptText);
          return (
            <div className="space-y-5">
              {/* Format switcher */}
              <div className="flex items-center justify-between gap-3 no-print">
                <div className="inline-flex items-center gap-1 p-1 bg-[#0B0B0D] border border-white/10 rounded-xl">
                  <button
                    type="button"
                    onClick={() => setPrintFormat('a4')}
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                      printFormat === 'a4'
                        ? 'bg-[#D4AF6A] text-[#0B0B0D]'
                        : 'text-[#A6A095] hover:text-[#F5F2EB]'
                    }`}
                  >
                    A4 Normalisé
                  </button>
                  <button
                    type="button"
                    onClick={() => setPrintFormat('thermal')}
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                      printFormat === 'thermal'
                        ? 'bg-[#D4AF6A] text-[#0B0B0D]'
                        : 'text-[#A6A095] hover:text-[#F5F2EB]'
                    }`}
                  >
                    Ticket 80mm
                  </button>
                </div>
              </div>

              {printFormat === 'a4' ? (
                <div className="print-surface bg-white text-[#111111] rounded-xl p-6 sm:p-8 space-y-6">
                  {/* Header */}
                  <div className="flex flex-col sm:flex-row justify-between gap-4 border-b border-neutral-200 pb-5">
                    <div>
                      <h3 className="font-display text-3xl text-[#0B0B0D] font-bold">{settings.businessName}</h3>
                      <p className="text-xs text-neutral-600 mt-1">{settings.address}</p>
                      {settings.phone && <p className="text-xs text-neutral-600">Tél : {settings.phone}</p>}
                      <p className="text-xs text-neutral-600">
                        NCC : <span className="font-mono font-semibold">{settings.ncc}</span>
                        {settings.rccm ? ` · RCCM : ${settings.rccm}` : ''}
                      </p>
                      <p className="text-xs text-neutral-600">
                        Régime : {settings.taxRegime} {settings.taxOffice ? `· ${settings.taxOffice}` : ''}
                      </p>
                    </div>
                    <div className="sm:text-right">
                      <p className="text-xs uppercase tracking-wider text-neutral-500">
                        {selected.invoiceType === 'vente' ? 'Facture Normalisée Électronique' : 'Facture d’Avoir FNE'}
                      </p>
                      <p className="font-mono text-base font-bold text-[#0B0B0D] mt-1 tabular-nums">
                        {selected.fneNumber}
                      </p>
                      <p className="text-xs text-neutral-600 mt-1">{formatDateTime(selected.issuedAt)}</p>
                    </div>
                  </div>

                  {/* Client block */}
                  <div className="grid sm:grid-cols-2 gap-4 text-xs">
                    <div>
                      <p className="text-neutral-500 uppercase tracking-wider mb-1">Client ({selected.customerType})</p>
                      <p className="text-sm font-semibold text-[#0B0B0D]">{selected.customerName}</p>
                      {selected.customerPhone && <p className="text-neutral-600">Tél : {selected.customerPhone}</p>}
                      {selected.customerNcc && (
                        <p className="text-neutral-700 font-mono">NCC : {selected.customerNcc}</p>
                      )}
                    </div>
                    <div className="sm:text-right">
                      <p className="text-neutral-500 uppercase tracking-wider mb-1">Règlement</p>
                      <p className="text-sm font-medium text-[#0B0B0D]">
                        {selected.paymentMethod
                          ? PAYMENT_METHOD_LABELS[selected.paymentMethod as PaymentMethod] || selected.paymentMethod
                          : 'Non précisé'}
                      </p>
                    </div>
                  </div>

                  {/* Lines */}
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="border-y border-neutral-300 text-neutral-600">
                        <th className="py-2 text-left">Désignation</th>
                        <th className="py-2 text-right">Qté</th>
                        <th className="py-2 text-right">PU HT</th>
                        <th className="py-2 text-right">Total TTC</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-200">
                      {selectedLines.length > 0 ? (
                        selectedLines.map((l) => (
                          <tr key={l.id}>
                            <td className="py-2.5 text-neutral-900">{l.description}</td>
                            <td className="py-2.5 text-right font-mono tabular-nums">{l.quantity}</td>
                            <td className="py-2.5 text-right font-mono tabular-nums">{formatFCFA(l.unitPriceHT)}</td>
                            <td className="py-2.5 text-right font-mono tabular-nums font-medium">{formatFCFA(l.totalTTC)}</td>
                          </tr>
                        ))
                      ) : (
                        <tr>
                          <td className="py-2.5 text-neutral-900">Prestation hôtelière — {selected.fneNumber}</td>
                          <td className="py-2.5 text-right font-mono tabular-nums">1</td>
                          <td className="py-2.5 text-right font-mono tabular-nums">{formatFCFA(selected.amountHT)}</td>
                          <td className="py-2.5 text-right font-mono tabular-nums font-medium">{formatFCFA(selected.amountTTC)}</td>
                        </tr>
                      )}
                    </tbody>
                  </table>

                  {/* Fiscal stamp & totals */}
                  <div className="flex flex-col sm:flex-row justify-between items-start sm:items-end gap-6 pt-4 border-t border-neutral-300">
                    <div className="flex items-center gap-4">
                      {qrDataUrl ? (
                        <img src={qrDataUrl} alt={`QR FNE ${selected.fneNumber}`} className="w-24 h-24 border border-neutral-300 p-1 rounded" />
                      ) : (
                        <div className="w-24 h-24 border border-neutral-300 rounded flex items-center justify-center text-[10px] text-neutral-500">
                          QR FNE
                        </div>
                      )}
                      <div className="text-[11px] text-neutral-600 max-w-[200px]">
                        <p className="font-bold text-[#0B0B0D]">Cachet FNE — DGI CI</p>
                        <p className="mt-0.5">
                          {selected.certificationStatus === 'certifiee_dgi'
                            ? 'Facture certifiée.'
                            : 'Préparation conforme prête pour transmission API DGI.'}
                        </p>
                      </div>
                    </div>
                    <div className="w-full sm:w-56 space-y-1.5 text-xs tabular-nums">
                      <div className="flex justify-between text-neutral-600">
                        <span>Total HT</span>
                        <span className="font-mono">{formatFCFA(selected.amountHT)}</span>
                      </div>
                      <div className="flex justify-between text-neutral-600">
                        <span>TVA ({selected.taxRate} %)</span>
                        <span className="font-mono">{formatFCFA(selected.amountTVA)}</span>
                      </div>
                      <div className="flex justify-between text-sm font-bold text-[#0B0B0D] pt-2 border-t border-neutral-300">
                        <span>Net à payer TTC</span>
                        <span className="font-mono">{formatFCFA(selected.amountTTC)}</span>
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                /* Authentic 80mm thermal ticket layout */
                <div className="print-thermal mx-auto w-full max-w-[302px] bg-white text-black rounded-lg p-4 font-mono text-[11px] leading-snug space-y-3 border border-neutral-300">
                  <div className="text-center border-b border-dashed border-neutral-400 pb-2.5 space-y-0.5">
                    <p className="text-sm font-bold tracking-wide uppercase">{settings.businessName}</p>
                    {settings.address && <p className="text-[10px] text-neutral-700">{settings.address}</p>}
                    {settings.phone && <p className="text-[10px] text-neutral-700">Tél : {settings.phone}</p>}
                    <p className="text-[10px]">NCC : {settings.ncc}</p>
                    {settings.rccm && <p className="text-[10px]">RCCM : {settings.rccm}</p>}
                  </div>

                  <div className="border-b border-dashed border-neutral-400 pb-2 space-y-0.5">
                    <p className="font-bold">
                      {selected.invoiceType === 'avoir' ? 'TICKET AVOIR FNE' : 'TICKET FNE'}
                    </p>
                    <p>{selected.fneNumber}</p>
                    <p className="text-[10px] text-neutral-700">{formatDateTime(selected.issuedAt)}</p>
                    <p>Client : {selected.customerName}</p>
                    {selected.customerPhone && <p className="text-[10px]">Tél : {selected.customerPhone}</p>}
                    {selected.customerNcc && <p className="text-[10px]">NCC : {selected.customerNcc}</p>}
                  </div>

                  <div className="border-b border-dashed border-neutral-400 pb-2 space-y-1.5">
                    {selectedLines.length > 0 ? (
                      selectedLines.map((l) => (
                        <div key={l.id}>
                          <p className="font-medium">{l.description}</p>
                          <div className="flex justify-between text-[10px] text-neutral-700 tabular-nums">
                            <span>{l.quantity} × {formatFCFA(l.unitPriceHT)} HT</span>
                            <span className="font-semibold text-black">{formatFCFA(l.totalTTC)}</span>
                          </div>
                        </div>
                      ))
                    ) : (
                      <div className="flex justify-between tabular-nums">
                        <span>Prestation hôtelière</span>
                        <span className="font-semibold">{formatFCFA(selected.amountTTC)}</span>
                      </div>
                    )}
                  </div>

                  <div className="border-b border-dashed border-neutral-400 pb-2 space-y-1 tabular-nums">
                    <div className="flex justify-between text-[10px]">
                      <span>Total HT</span>
                      <span>{formatFCFA(selected.amountHT)}</span>
                    </div>
                    <div className="flex justify-between text-[10px]">
                      <span>TVA ({selected.taxRate} %)</span>
                      <span>{formatFCFA(selected.amountTVA)}</span>
                    </div>
                    <div className="flex justify-between text-xs font-bold pt-1">
                      <span>NET TTC</span>
                      <span>{formatFCFA(selected.amountTTC)}</span>
                    </div>
                    <div className="flex justify-between text-[10px] pt-0.5">
                      <span>Paiement</span>
                      <span>
                        {selected.paymentMethod
                          ? PAYMENT_METHOD_LABELS[selected.paymentMethod as PaymentMethod] || selected.paymentMethod
                          : 'Non précisé'}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-col items-center gap-1.5 pt-1 text-center">
                    {qrDataUrl && (
                      <img src={qrDataUrl} alt={`QR ${selected.fneNumber}`} className="w-20 h-20" />
                    )}
                    <p className="text-[10px] text-neutral-700">
                      {selected.certificationStatus === 'certifiee_dgi'
                        ? 'FNE Certifiée DGI CI'
                        : 'FNE Préparée Localement'}
                    </p>
                    <p className="text-[10px] font-semibold pt-1">Merci pour votre visite.</p>
                  </div>
                </div>
              )}

              {/* Actions strip: Certify, Copy, WhatsApp, Print */}
              <div className="flex flex-wrap items-center justify-end gap-2.5 no-print">
                {isAdmin && selected.certificationStatus !== 'certifiee_dgi' && (
                  <button
                    type="button"
                    onClick={async () => {
                      await markInvoiceCertified(selected);
                      setSelected({ ...selected, certificationStatus: 'certifiee_dgi' });
                    }}
                    className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-lg border border-[#3FA678]/40 text-xs text-[#3FA678] hover:bg-[#3FA678]/10 whitespace-nowrap"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Certifier</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(receiptText);
                      pushToast('Reçu copié', 'Prêt à coller dans WhatsApp ou SMS.', 'success');
                    } catch {
                      pushToast('Copie impossible', 'Votre navigateur bloque le presse-papiers.', 'warning');
                    }
                  }}
                  className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-lg border border-white/14 text-xs text-[#F5F2EB] hover:border-[#D4AF6A]/45 whitespace-nowrap"
                >
                  <Copy className="w-4 h-4" />
                  <span>Copier le reçu</span>
                </button>
                <a
                  href={waUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-lg border border-[#3FA678]/45 bg-[#3FA678]/12 text-xs font-medium text-[#3FA678] hover:bg-[#3FA678]/20 whitespace-nowrap"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>WhatsApp</span>
                </a>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#D4AF6A] text-[#0B0B0D] text-xs font-semibold hover:bg-[#E4C585] whitespace-nowrap"
                >
                  <Printer className="w-4 h-4" />
                  <span>{printFormat === 'thermal' ? 'Imprimer 80mm' : 'Imprimer / PDF'}</span>
                </button>
              </div>
            </div>
          );
        })()}
      </Modal>

      {/* Credit Note Modal */}
      <Modal
        open={!!creditModalInvoice}
        onClose={() => setCreditModalInvoice(null)}
        title="Émettre une facture d’avoir FNE"
        subtitle={creditModalInvoice ? `Annulation ou correction de ${creditModalInvoice.fneNumber}` : ''}
        maxWidth="max-w-md"
      >
        {creditModalInvoice && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await issueCreditNote(creditModalInvoice, creditReason.trim() || 'Annulation commerciale');
              setCreditModalInvoice(null);
            }}
            className="space-y-4"
          >
            <p className="text-xs text-[#A6A095]">
              Un avoir numéroté dans la séquence annuelle continue sera créé pour un montant de{' '}
              <span className="font-mono text-[#E4C585]">{formatFCFA(creditModalInvoice.amountTTC)}</span>.
            </p>
            <div>
              <label className="block text-xs text-[#A6A095] mb-1.5">Motif de l’avoir</label>
              <input
                type="text"
                value={creditReason}
                onChange={(e) => setCreditReason(e.target.value)}
                required
                placeholder="Ex : Erreur de facturation ou geste commercial"
                maxLength={140}
                className="w-full h-11 px-3 rounded-lg bg-[#0B0B0D] border border-white/12 text-sm text-[#F5F2EB]"
              />
            </div>
            <button
              type="submit"
              className="w-full py-3 rounded-lg bg-[#D4AF6A] text-[#0B0B0D] text-sm font-semibold hover:bg-[#E4C585]"
            >
              Générer l’avoir FNE
            </button>
          </form>
        )}
      </Modal>
    </div>
  );
}
