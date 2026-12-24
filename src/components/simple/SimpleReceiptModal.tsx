import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import QRCode from 'qrcode';
import {
  Check,
  Copy,
  FileDown,
  HelpCircle,
  MessageCircle,
  Printer,
  QrCode,
  Usb,
  Wifi,
  X,
} from 'lucide-react';
import { formatDateTime, formatFCFA, formatTimeShort } from '../../lib/format';
import {
  exportReceiptPdf80mm,
  isWebUsbSupported,
  printReceiptViaWebUsb,
} from '../../lib/thermalPrinter';
import {
  FneInvoiceType,
  PaymentMethodSimple,
  SimpleRoom,
  SimpleSettings,
  StayConsumption,
  buildWhatsAppHref,
  computeFneTaxBreakdown,
  formatEntryUnitLabel,
  formatPaymentLabel,
  getBalanceBreakdown,
  sumConsumptions,
} from '../../lib/simpleStore';

export interface ReceiptData {
  receiptNumber: string;
  roomNumber: string;
  roomName: string;
  guestName: string;
  guestPhone?: string;
  durationLabel: string;
  startedAt: string;
  endedAt: string;
  amount: number;
  depositAmount?: number;
  paymentMethod?: PaymentMethodSimple;
  paymentDetail?: string;
  paymentRef?: string;
  fneReference?: string;
  fneInvoiceType?: FneInvoiceType;
  clientNcc?: string;
  cashierName?: string;
  statusLabel: 'En cours' | 'Terminé';
  /** Optional minibar drinks & extras included in amount. */
  extras?: StayConsumption[];
  /** Scannable live countdown & time-extension URL encoded as QR code on the receipt. */
  guestPassUrl?: string;
}

export function SimpleReceiptModal({
  receipt,
  settings,
  rooms = [],
  resolveUrl,
  onClose,
}: {
  receipt: ReceiptData | null;
  settings: SimpleSettings;
  rooms?: SimpleRoom[];
  resolveUrl?: (url?: string) => string | undefined;
  onClose: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const [fneQrUrl, setFneQrUrl] = useState<string | null>(null);
  const [guestQrUrl, setGuestQrUrl] = useState<string | null>(null);
  const [usbPrinting, setUsbPrinting] = useState(false);
  const [printFeedback, setPrintFeedback] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);
  const [showPrinterHelp, setShowPrinterHelp] = useState(false);

  const fneActive = Boolean(settings.fne?.enabled && receipt?.fneReference);
  const fneTaxRate = settings.fne?.taxRatePercent ?? 0;
  const fnePriceIncludesTax = settings.fne?.priceIncludesTax ?? true;
  const fneShowQr = Boolean(settings.fne?.showQrOnReceipt);
  const fneNcc = settings.fne?.ncc || 'NCC-NC';
  const fneDefaultType = settings.fne?.defaultInvoiceType || 'B2C';
  const fneTax = receipt
    ? computeFneTaxBreakdown(receipt.amount, fneTaxRate, fnePriceIncludesTax)
    : null;
  const fneTtc = fneTax?.ttc ?? 0;
  const fneHt = fneTax?.ht ?? 0;
  const fneTva = fneTax?.tva ?? 0;
  const receiptRef = receipt?.fneReference || receipt?.receiptNumber || '';
  const receiptDate = receipt?.startedAt?.slice(0, 10) || '';
  const receiptInvoiceType = receipt?.fneInvoiceType || fneDefaultType;

  useEffect(() => {
    if (!receipt || !fneActive || !fneShowQr) {
      setFneQrUrl(null);
      return;
    }
    const payload = [
      'FNE',
      receiptRef,
      fneNcc,
      receiptDate,
      `TTC:${fneTtc}`,
      `HT:${fneHt}`,
      `TVA:${fneTva}`,
      receiptInvoiceType,
    ].join('|');
    let active = true;
    QRCode.toDataURL(payload, { width: 132, margin: 1, color: { dark: '#111827', light: '#FFFFFF' } })
      .then((url) => {
        if (active) setFneQrUrl(url);
      })
      .catch(() => {
        if (active) setFneQrUrl(null);
      });
    return () => {
      active = false;
    };
  }, [
    Boolean(receipt),
    fneActive,
    fneShowQr,
    receiptRef,
    fneNcc,
    receiptDate,
    fneTtc,
    fneHt,
    fneTva,
    receiptInvoiceType,
  ]);

  const guestPassUrl =
    receipt?.statusLabel === 'En cours' ? receipt.guestPassUrl || '' : '';

  useEffect(() => {
    if (!guestPassUrl) {
      setGuestQrUrl(null);
      return;
    }
    let active = true;
    QRCode.toDataURL(guestPassUrl, {
      width: 176,
      margin: 1,
      color: { dark: '#0B0D11', light: '#FFFFFF' },
    })
      .then((url) => {
        if (active) setGuestQrUrl(url);
      })
      .catch(() => {
        if (active) setGuestQrUrl(null);
      });
    return () => {
      active = false;
    };
  }, [guestPassUrl]);

  useEffect(() => {
    if (!receipt) return;
    const onAfterPrint = () => {
      document.body.classList.remove('printing-receipt');
    };
    window.addEventListener('afterprint', onAfterPrint);
    return () => {
      document.body.classList.remove('printing-receipt');
      window.removeEventListener('afterprint', onAfterPrint);
    };
  }, [receipt]);

  if (!receipt) return null;

  const { paid, remaining } = getBalanceBreakdown(receipt.amount, receipt.depositAmount);
  const extrasTotal = sumConsumptions(receipt.extras);
  const roomSubtotal = Math.max(0, receipt.amount - extrasTotal);
  const logoSrc = resolveUrl ? resolveUrl(settings.receiptLogoUrl) : settings.receiptLogoUrl;
  const wifiName = (settings.wifiName || '').trim();
  const wifiPassword = (settings.wifiPassword || '').trim();
  const hasWifi = Boolean(wifiName || wifiPassword);
  const paymentDisplay = formatPaymentLabel(receipt.paymentMethod, receipt.paymentDetail);
  const footerText =
    (settings.receiptFooterNote || '').trim() ||
    'Merci pour votre confiance.\nConservez ce reçu jusqu’à votre sortie.';

  const handlePrint = () => {
    setPrintFeedback(null);
    document.body.classList.add('printing-receipt');
    window.print();
    setTimeout(() => {
      document.body.classList.remove('printing-receipt');
    }, 800);
  };

  const handleUsbPrint = async () => {
    if (!receipt || usbPrinting) return;
    setUsbPrinting(true);
    setPrintFeedback(null);
    const res = await printReceiptViaWebUsb(receipt, settings);
    setUsbPrinting(false);
    if (res.ok) {
      setPrintFeedback({ tone: 'ok', text: `Ticket envoyé vers ${res.printerName}.` });
    } else {
      setPrintFeedback({ tone: 'err', text: res.message });
      setShowPrinterHelp(true);
    }
  };

  const handleDownloadPdf80 = () => {
    if (!receipt) return;
    setPrintFeedback(null);
    try {
      exportReceiptPdf80mm(receipt, settings);
      setPrintFeedback({
        tone: 'ok',
        text: 'Ticket PDF 80 mm téléchargé : ouvrez-le et imprimez vers votre Xprinter K200.',
      });
    } catch {
      setPrintFeedback({ tone: 'err', text: 'Impossible de créer le PDF 80 mm.' });
    }
  };

  const isSpecialEntry =
    receipt.roomNumber === 'REST' ||
    receipt.roomNumber === 'PISC' ||
    receipt.roomNumber === 'ESP' ||
    receipt.roomNumber === 'EVT';
  const linkedRoom = !isSpecialEntry
    ? rooms.find((r) => r.number === receipt.roomNumber)
    : undefined;
  const isApartmentReceipt = linkedRoom?.unitType === 'appartement';
  const unitWaLine = isSpecialEntry
    ? `Service : ${formatEntryUnitLabel(receipt.roomNumber, receipt.roomName)}`
    : `${isApartmentReceipt ? 'Appartement' : 'Chambre'} : ${receipt.roomNumber} · ${receipt.roomName}`;
  const unitCardTitle = isSpecialEntry
    ? formatEntryUnitLabel(receipt.roomNumber, receipt.roomName)
    : `${isApartmentReceipt ? 'Appart.' : 'Ch.'} ${receipt.roomNumber} · ${receipt.roomName}`;

  const hasPhone = Boolean(receipt.guestPhone && receipt.guestPhone.replace(/\D/g, '').length >= 6);
  const waText = [
    `${fneActive ? 'Facture FNE' : 'Reçu'} ${receipt.fneReference || receipt.receiptNumber} — ${settings.hotelName}`,
    fneActive && settings.fne.ncc ? `NCC : ${settings.fne.ncc}` : '',
    unitWaLine,
    `Client : ${receipt.guestName}${receipt.clientNcc ? ` (NCC: ${receipt.clientNcc})` : ''}`,
    `Durée : ${receipt.durationLabel}`,
    !isSpecialEntry ? `Entrée : ${formatTimeShort(receipt.startedAt)}` : '',
    !isSpecialEntry ? `Sortie prévue : ${formatTimeShort(receipt.endedAt)}` : '',
    receipt.extras && receipt.extras.length > 0
      ? `Extras : ${receipt.extras
          .map((e) => `${e.qty}× ${e.name} (${formatFCFA(e.unitPrice * e.qty)})`)
          .join(', ')}`
      : '',
    fneActive && fneTax
      ? `HT : ${formatFCFA(fneTax.ht)} · TVA ${fneTax.taxRatePercent}% : ${formatFCFA(fneTax.tva)} · TTC : ${formatFCFA(fneTax.ttc)} (${paymentDisplay})`
      : `Total : ${formatFCFA(receipt.amount)} (${paymentDisplay})`,
    receipt.paymentRef ? `Réf. transaction : ${receipt.paymentRef}` : '',
    remaining > 0 ? `Payé / Acompte : ${formatFCFA(paid)} · Reste : ${formatFCFA(remaining)}` : '',
    receipt.cashierName ? `Servi par : ${receipt.cashierName}` : '',
    hasWifi
      ? `Wi-Fi : ${settings.wifiName || '—'}${settings.wifiPassword ? ` / Code : ${settings.wifiPassword}` : ''}`
      : '',
    settings.hotelPhone ? `Contact : ${settings.hotelPhone}` : '',
    guestPassUrl ? `Suivre votre temps restant & prolonger : ${guestPassUrl}` : '',
    footerText.split('\n')[0] || '',
  ]
    .filter(Boolean)
    .join('\n');

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(waText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard restriction
    }
  };

  return createPortal(
    <div
      id="printable-receipt-portal"
      className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-[#0B0D11]/75 backdrop-blur-sm p-0 sm:p-4 backdrop-enter"
      role="dialog"
      aria-modal="true"
      aria-label="Reçu client"
    >
      <div className="w-full max-w-[410px] bg-[#14171E] sm:border border-white/10 rounded-t-3xl sm:rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[94dvh] pb-safe-modal sm:pb-0 sheet-enter">
        <div className="w-10 h-1 rounded-full bg-white/25 mx-auto mt-2.5 shrink-0 sm:hidden no-print" aria-hidden="true" />
        {/* Modal Header (no-print) */}
        <div className="shrink-0 flex items-center justify-between px-5 py-3 border-b border-white/10 no-print">
          <div>
            <h2 className="font-display text-base font-semibold text-[#F8F6F1]">
              {fneActive ? 'Facture normalisée (FNE)' : 'Reçu client'}
            </h2>
            <p className="text-[11px] text-[#B8AEA0] tabular-nums">
              {receipt.receiptNumber} · Format 80mm prêt à imprimer
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="w-10 h-10 rounded-xl flex items-center justify-center text-[#B8AEA0] hover:text-white hover:bg-white/10 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Printable 80mm-ready luxury hotel folio receipt */}
        <div className="overflow-y-auto app-scroll p-3.5 sm:p-5 bg-[#0D1016] print:p-0 print:bg-white">
          <div
            id="printable-receipt"
            className="bg-white rounded-2xl overflow-hidden shadow-[0_18px_48px_rgba(0,0,0,0.45)] border border-[#E5DCCB] text-[#111827] print:rounded-none print:shadow-none print:border-0"
          >
            {/* Subtle champagne accent bar on screen; hidden on thermal print */}
            <div className="h-1.5 w-full bg-gradient-to-r from-[#0B0D11] via-[#D6B478] to-[#0B0D11] no-print" />

            <div className="px-5 py-5 print:px-1 print:py-2 space-y-4">
              {/* Brand header */}
              <div className="text-center space-y-1 pb-3.5 border-b border-[#E7E2D8] print:border-dashed print:border-black">
                {logoSrc && (
                  <img
                    src={logoSrc}
                    alt={settings.hotelName}
                    referrerPolicy="no-referrer"
                    className="max-h-12 max-w-[140px] object-contain mx-auto mb-2"
                  />
                )}
                <p className="font-display text-xl font-bold tracking-tight text-[#0B0D11] leading-none">
                  {settings.hotelName}
                </p>
                {(settings.hotelAddress || settings.hotelPhone) && (
                  <p className="text-[11px] text-[#5B554C] print:text-black leading-snug pt-0.5">
                    {[settings.hotelAddress, settings.hotelPhone ? `Tél : ${settings.hotelPhone}` : '']
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                )}
                {fneActive && (
                  <div className="text-[10px] font-mono text-[#5B554C] print:text-black pt-0.5 space-y-0.5">
                    {settings.fne.ncc && <p>NCC : {settings.fne.ncc}</p>}
                    {settings.fne.rccm && <p>RCCM : {settings.fne.rccm}</p>}
                    <p>
                      {settings.fne.regimeFiscal} · {settings.fne.pointOfSale}
                    </p>
                  </div>
                )}
              </div>

              {/* Document identity + room spotlight */}
              <div className="flex items-start justify-between gap-2 text-xs">
                <div>
                  <p className="font-semibold text-[#0B0D11]">
                    {fneActive
                      ? 'Facture FNE'
                      : receipt.roomNumber === 'REST'
                      ? 'Ticket restaurant'
                      : receipt.roomNumber === 'EVT'
                      ? 'Reçu événement'
                      : receipt.roomNumber === 'PISC' || receipt.roomNumber === 'ESP'
                      ? 'Reçu piscine & espace'
                      : 'Reçu de séjour'}
                  </p>
                  <p className="text-[11px] text-[#6B7280] print:text-black tabular-nums">
                    {formatDateTime(receipt.startedAt)}
                  </p>
                </div>
                <div className="text-right font-mono tabular-nums">
                  <p className="font-bold text-[#0B0D11]">{receipt.receiptNumber}</p>
                  {fneActive && receipt.fneReference && (
                    <p className="text-[10px] text-[#5B554C] print:text-black">
                      {receipt.fneReference} · {receipt.fneInvoiceType || settings.fne.defaultInvoiceType}
                    </p>
                  )}
                </div>
              </div>

              {/* Room & Time Schedule Block */}
              <div className="rounded-xl bg-[#FAF8F4] border border-[#E8DFCE] p-3.5 print:bg-white print:border-y print:border-x-0 print:border-dashed print:border-black print:rounded-none space-y-2.5">
                <div className="flex items-baseline justify-between gap-2">
                  <p className="font-display text-base font-bold text-[#0B0D11] truncate">
                    {unitCardTitle}
                  </p>
                  <span className="text-xs font-semibold text-[#8B6A33] print:text-black whitespace-nowrap shrink-0 tabular-nums">
                    {receipt.durationLabel}
                  </span>
                </div>
                {receipt.roomNumber !== 'REST' &&
                  receipt.roomNumber !== 'PISC' &&
                  receipt.roomNumber !== 'ESP' && (
                    <div className="grid grid-cols-2 gap-3 pt-2 border-t border-[#EAE2D3] print:border-dashed print:border-black tabular-nums">
                      <div>
                        <p className="text-[10px] text-[#6B7280] print:text-black">Entrée</p>
                        <p className="font-mono text-sm font-bold text-[#0B0D11]">
                          {formatTimeShort(receipt.startedAt)}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="text-[10px] text-[#6B7280] print:text-black">
                          {receipt.statusLabel === 'Terminé' ? 'Sortie' : 'Sortie prévue'}
                        </p>
                        <p className="font-mono text-sm font-bold text-[#0B0D11]">
                          {formatTimeShort(receipt.endedAt)}
                        </p>
                      </div>
                    </div>
                  )}
              </div>

              {/* Guest & payment metadata */}
              <div className="space-y-1.5 text-xs tabular-nums pb-3 border-b border-[#E7E2D8] print:border-dashed print:border-black">
                <div className="flex justify-between gap-3">
                  <span className="text-[#6B7280] print:text-black">Client</span>
                  <span className="font-semibold text-[#0B0D11] text-right truncate max-w-[190px]">
                    {receipt.guestName}
                  </span>
                </div>
                {receipt.clientNcc && (
                  <div className="flex justify-between gap-3">
                    <span className="text-[#6B7280] print:text-black">NCC client</span>
                    <span className="font-mono font-semibold text-[#0B0D11]">{receipt.clientNcc}</span>
                  </div>
                )}
                {receipt.guestPhone && (
                  <div className="flex justify-between gap-3">
                    <span className="text-[#6B7280] print:text-black">Téléphone</span>
                    <span className="font-mono text-[#0B0D11]">{receipt.guestPhone}</span>
                  </div>
                )}
                <div className="flex justify-between gap-3">
                  <span className="text-[#6B7280] print:text-black">Paiement</span>
                  <span className="font-medium text-[#0B0D11] text-right">{paymentDisplay}</span>
                </div>
                {receipt.paymentRef && (
                  <div className="flex justify-between gap-3">
                    <span className="text-[#6B7280] print:text-black">Réf. transaction</span>
                    <span className="font-mono text-[#0B0D11] text-right break-all">
                      {receipt.paymentRef}
                    </span>
                  </div>
                )}
                {receipt.cashierName && (
                  <div className="flex justify-between gap-3">
                    <span className="text-[#6B7280] print:text-black">Servi par</span>
                    <span className="text-[#0B0D11]">{receipt.cashierName}</span>
                  </div>
                )}
              </div>

              {/* Itemized charges */}
              <div className="space-y-1.5 text-xs tabular-nums">
                {receipt.extras && receipt.extras.length > 0 && (
                  <>
                    {receipt.roomNumber !== 'REST' && (
                      <div className="flex justify-between gap-2 text-[#374151] print:text-black">
                        <span>Séjour ({receipt.durationLabel})</span>
                        <span className="font-mono font-medium">{formatFCFA(roomSubtotal)}</span>
                      </div>
                    )}
                    {receipt.extras.map((ex) => (
                      <div key={ex.id} className="flex justify-between gap-2 text-[#374151] print:text-black">
                        <span className="truncate">
                          {ex.qty}× {ex.name}
                        </span>
                        <span className="font-mono font-medium shrink-0">
                          {formatFCFA(ex.unitPrice * ex.qty)}
                        </span>
                      </div>
                    ))}
                  </>
                )}

                {fneActive && fneTax && (
                  <div className="pt-1.5 space-y-1 text-[11px] text-[#5B554C] print:text-black">
                    <div className="flex justify-between gap-2">
                      <span>Total HT</span>
                      <span className="font-mono">{formatFCFA(fneTax.ht)}</span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span>TVA ({fneTax.taxRatePercent}%)</span>
                      <span className="font-mono">{formatFCFA(fneTax.tva)}</span>
                    </div>
                  </div>
                )}

                {/* Highlighted Total band */}
                <div className="mt-2 rounded-xl bg-[#0B0D11] text-[#F8F6F1] px-3.5 py-3 flex items-baseline justify-between gap-2 print:bg-white print:text-black print:border-y-2 print:border-black print:rounded-none print:px-0 print:py-2">
                  <span className="text-xs font-semibold tracking-wide text-[#D6B478] print:text-black">
                    {fneActive ? 'Total TTC' : 'Total à payer'}
                  </span>
                  <span className="font-mono text-lg font-bold tracking-tight">
                    {formatFCFA(fneActive && fneTax ? fneTax.ttc : receipt.amount)}
                  </span>
                </div>

                {remaining > 0 && (
                  <div className="pt-1.5 space-y-1 text-[11px]">
                    <div className="flex justify-between gap-2">
                      <span className="text-[#6B7280] print:text-black">Acompte réglé</span>
                      <span className="font-mono font-semibold text-[#059669] print:text-black">
                        {formatFCFA(paid)}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="font-semibold text-[#B91C1C] print:text-black">
                        Reste à régler
                      </span>
                      <span className="font-mono font-bold text-[#B91C1C] print:text-black">
                        {formatFCFA(remaining)}
                      </span>
                    </div>
                  </div>
                )}
              </div>

              {/* Guest live QR pass */}
              {guestQrUrl && (
                <div className="rounded-xl border border-[#E8DFCE] bg-[#FAF8F4] p-3.5 text-center space-y-1.5 print:bg-white print:border-t print:border-x-0 print:border-b-0 print:border-dashed print:border-black print:rounded-none">
                  <div className="inline-block rounded-xl bg-white p-1.5 border border-[#E5DCCB] print:border-0">
                    <img
                      src={guestQrUrl}
                      alt="QR code suivi séjour client"
                      className="w-28 h-28 mx-auto"
                    />
                  </div>
                  <p className="text-xs font-semibold text-[#0B0D11] inline-flex items-center justify-center gap-1.5">
                    <QrCode className="w-3.5 h-3.5 text-[#8B6A33] no-print" />
                    <span>Votre pass séjour en direct</span>
                  </p>
                  <p className="text-[10px] text-[#5B554C] print:text-black leading-snug max-w-[240px] mx-auto">
                    Scannez pour voir le temps restant exact et prolonger depuis votre téléphone.
                  </p>
                </div>
              )}

              {/* FNE QR code */}
              {fneQrUrl && (
                <div className="border-t border-dashed border-[#CBD5E1] print:border-black pt-3 text-center space-y-1">
                  <img
                    src={fneQrUrl}
                    alt="QR code FNE"
                    className="w-24 h-24 mx-auto border border-[#E5E7EB] rounded-lg p-1 bg-white print:border-0"
                  />
                  <p className="text-[10px] font-mono text-[#5B554C] print:text-black">
                    Vérification FNE · {receipt.fneReference}
                  </p>
                </div>
              )}

              {/* Guest Wi-Fi strip */}
              {hasWifi && (
                <div className="rounded-xl border border-dashed border-[#D8CEBC] print:border-black px-3.5 py-2.5 text-center space-y-0.5">
                  <p className="text-[11px] font-semibold inline-flex items-center justify-center gap-1.5 text-[#0B0D11]">
                    <Wifi className="w-3.5 h-3.5 text-[#8B6A33] print:text-black" />
                    <span>Wi-Fi invité</span>
                  </p>
                  <p className="text-[11px] text-[#374151] print:text-black font-mono">
                    {settings.wifiName && <span>{settings.wifiName}</span>}
                    {settings.wifiName && settings.wifiPassword && <span> · </span>}
                    {settings.wifiPassword && (
                      <strong className="text-[#0B0D11]">{settings.wifiPassword}</strong>
                    )}
                  </p>
                </div>
              )}

              {/* Footer */}
              <p className="text-center text-[11px] text-[#6B7280] print:text-black pt-2 border-t border-[#EAE2D3] print:border-dashed print:border-black whitespace-pre-line leading-relaxed">
                {footerText}
              </p>
            </div>
          </div>
        </div>

        {/* Action bar (no-print) */}
        <div className="p-4 border-t border-white/10 bg-[#14171E] space-y-2 no-print">
          {printFeedback && (
            <p
              className={`text-[11px] rounded-lg px-3 py-2 border leading-snug ${
                printFeedback.tone === 'ok'
                  ? 'bg-[#052E16]/70 border-[#22C55E]/40 text-[#BBF7D0]'
                  : 'bg-[#450A0A]/80 border-[#F87171]/40 text-[#FECACA]'
              }`}
            >
              {printFeedback.text}
            </p>
          )}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={handlePrint}
              className="h-12 sm:h-11 rounded-xl bg-[#E3C58E] text-[#0B0D11] text-xs sm:text-sm font-bold hover:bg-[#ECD3A3] tap-press inline-flex items-center justify-center gap-1.5"
            >
              <Printer className="w-4 h-4 shrink-0" />
              <span>Imprimer 80mm</span>
            </button>
            <a
              href={
                hasPhone && receipt.guestPhone
                  ? buildWhatsAppHref(receipt.guestPhone, waText)
                  : `https://wa.me/?text=${encodeURIComponent(waText)}`
              }
              target="_blank"
              rel="noopener noreferrer"
              className="h-12 sm:h-11 rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white text-xs sm:text-sm font-bold tap-press inline-flex items-center justify-center gap-1.5"
            >
              <MessageCircle className="w-4 h-4 shrink-0" />
              <span>WhatsApp</span>
            </a>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={handleDownloadPdf80}
              className="h-10 rounded-xl border border-[#E3C58E]/40 bg-[#E3C58E]/10 hover:bg-[#E3C58E]/20 text-[11px] sm:text-xs font-semibold text-[#F5DEB3] inline-flex items-center justify-center gap-1.5 transition-colors"
            >
              <FileDown className="w-3.5 h-3.5 shrink-0" />
              <span>PDF 80mm</span>
            </button>
            <button
              type="button"
              onClick={handleUsbPrint}
              disabled={usbPrinting}
              title={
                isWebUsbSupported()
                  ? 'Envoi direct ESC/POS vers Xprinter K200 en USB'
                  : 'Disponible sur Chrome / Edge en HTTPS'
              }
              className="h-10 rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 text-[11px] sm:text-xs font-semibold text-[#F8F6F1] inline-flex items-center justify-center gap-1 transition-colors disabled:opacity-60 whitespace-nowrap"
            >
              <Usb className="w-3.5 h-3.5 text-[#D6B478] shrink-0" />
              <span>{usbPrinting ? 'Envoi…' : 'USB K200'}</span>
            </button>
            <button
              type="button"
              onClick={handleCopy}
              className="h-10 rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 text-[11px] sm:text-xs font-semibold text-[#F8F6F1] inline-flex items-center justify-center gap-1 transition-colors"
            >
              {copied ? (
                <Check className="w-3.5 h-3.5 text-[#86EFAC] shrink-0" />
              ) : (
                <Copy className="w-3.5 h-3.5 text-[#D6B478] shrink-0" />
              )}
              <span>{copied ? 'Copié' : 'Copier'}</span>
            </button>
          </div>
          {showPrinterHelp && (
            <div className="rounded-xl bg-[#0B0D11] border border-white/10 p-3 text-[11px] text-[#D6CFC2] space-y-1.5 leading-relaxed">
              <p className="font-semibold text-[#F8F6F1]">
                Xprinter K200 introuvable après installation du pilote :
              </p>
              <ol className="list-decimal list-inside space-y-1">
                <li>
                  Sur Windows, ouvrez <strong>Panneau de configuration → Imprimantes</strong>, vérifiez que la Xprinter (<strong>POS-80</strong>) est bien sur le port <strong>USB001 / USB002</strong> actif et imprimez une <em>Page de test</em>.
                </li>
                <li>
                  Si le pilote n’apparaît pas ici, cliquez <strong>PDF 80mm</strong> puis ouvrez le fichier avec Windows/Chrome pour imprimer directement sur la Xprinter.
                </li>
                <li>
                  Ouvrez l’application directement dans <strong>Google Chrome</strong> ou <strong>Microsoft Edge</strong> (hors fenêtre intégrée) pour afficher toutes les imprimantes installées.
                </li>
                <li>
                  Le bouton <strong>USB K200</strong> fonctionne sans pilote si Windows n’a pas encore verrouillé le port USB.
                </li>
              </ol>
            </div>
          )}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setShowPrinterHelp((v) => !v)}
              className="h-10 rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 text-xs font-medium text-[#D6CFC2] inline-flex items-center justify-center gap-1.5 transition-colors"
            >
              <HelpCircle className="w-3.5 h-3.5 text-[#D6B478]" />
              <span>Aide Xprinter</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="h-10 rounded-xl border border-white/15 bg-transparent hover:bg-white/5 text-xs font-semibold text-[#B8AEA0] transition-colors"
            >
              Fermer
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
