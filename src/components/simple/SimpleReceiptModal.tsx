import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, MessageCircle, Printer, Wifi, X } from 'lucide-react';
import { formatDateTime, formatFCFA, formatTimeShort } from '../../lib/format';
import {
  FneInvoiceType,
  PaymentMethodSimple,
  SimpleSettings,
  buildWhatsAppHref,
  computeFneTaxBreakdown,
  formatPaymentLabel,
  getBalanceBreakdown,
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
  fneReference?: string;
  fneInvoiceType?: FneInvoiceType;
  clientNcc?: string;
  cashierName?: string;
  statusLabel: 'En cours' | 'Terminé';
  /** Scannable live countdown & time-extension URL encoded as QR code on the receipt. */
  guestPassUrl?: string;
}

export function SimpleReceiptModal({
  receipt,
  settings,
  resolveUrl,
  onClose,
}: {
  receipt: ReceiptData | null;
  settings: SimpleSettings;
  resolveUrl?: (url?: string) => string | undefined;
  onClose: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const [fneQrUrl, setFneQrUrl] = useState<string | null>(null);
  const [guestQrUrl, setGuestQrUrl] = useState<string | null>(null);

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
    QRCode.toDataURL(payload, { width: 120, margin: 1 })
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
    QRCode.toDataURL(guestPassUrl, { width: 156, margin: 1 })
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
  const logoSrc = resolveUrl ? resolveUrl(settings.receiptLogoUrl) : settings.receiptLogoUrl;
  const wifiName = (settings.wifiName || '').trim();
  const wifiPassword = (settings.wifiPassword || '').trim();
  const hasWifi = Boolean(wifiName || wifiPassword);
  const paymentDisplay = formatPaymentLabel(receipt.paymentMethod, receipt.paymentDetail);
  const footerText =
    (settings.receiptFooterNote || '').trim() ||
    'Merci pour votre confiance.\nConservez ce reçu jusqu’à votre sortie.';

  const handlePrint = () => {
    document.body.classList.add('printing-receipt');
    window.print();
    setTimeout(() => {
      document.body.classList.remove('printing-receipt');
    }, 600);
  };

  const hasPhone = Boolean(receipt.guestPhone && receipt.guestPhone.replace(/\D/g, '').length >= 6);
  const waText = [
    `${fneActive ? 'Facture FNE' : 'Reçu'} ${receipt.fneReference || receipt.receiptNumber} — ${settings.hotelName}`,
    fneActive && settings.fne.ncc ? `NCC : ${settings.fne.ncc}` : '',
    `Chambre : ${receipt.roomNumber} · ${receipt.roomName}`,
    `Client : ${receipt.guestName}${receipt.clientNcc ? ` (NCC: ${receipt.clientNcc})` : ''}`,
    `Durée : ${receipt.durationLabel}`,
    `Entrée : ${formatTimeShort(receipt.startedAt)}`,
    `Sortie prévue : ${formatTimeShort(receipt.endedAt)}`,
    fneActive && fneTax
      ? `HT : ${formatFCFA(fneTax.ht)} · TVA ${fneTax.taxRatePercent}% : ${formatFCFA(fneTax.tva)} · TTC : ${formatFCFA(fneTax.ttc)} (${paymentDisplay})`
      : `Total : ${formatFCFA(receipt.amount)} (${paymentDisplay})`,
    remaining > 0 ? `Payé / Acompte : ${formatFCFA(paid)} · Reste : ${formatFCFA(remaining)}` : '',
    receipt.cashierName ? `Servi par : ${receipt.cashierName}` : '',
    hasWifi
      ? `Wi-Fi : ${settings.wifiName || '—'}${settings.wifiPassword ? ` / Code : ${settings.wifiPassword}` : ''}`
      : '',
    settings.hotelPhone ? `Contact : ${settings.hotelPhone}` : '',
    guestPassUrl ? `Suivre le temps restant / prolonger : ${guestPassUrl}` : '',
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

  return (
    <div
      id="printable-receipt-portal"
      className="fixed inset-0 z-[70] flex items-center justify-center bg-[#111827]/60 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Reçu client"
    >
      <div className="w-full max-w-sm bg-white border border-[#E5E7EB] rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90dvh]">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#E5E7EB] no-print">
          <h2 className="font-display text-lg font-semibold text-[#111827]">Reçu client (80mm)</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-[#6B7280] hover:bg-[#F6F7F9]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Printable 80mm-ready receipt body */}
        <div className="overflow-y-auto p-4 bg-[#F9FAFB]">
          <div
            id="printable-receipt"
            className="bg-white border border-dashed border-[#CBD5E1] rounded-xl p-4 font-mono text-[11px] text-[#111827] leading-snug"
          >
            <div className="text-center pb-2.5 border-b border-dashed border-[#CBD5E1]">
              {logoSrc && (
                <img
                  src={logoSrc}
                  alt={settings.hotelName}
                  referrerPolicy="no-referrer"
                  className="max-h-12 max-w-[140px] object-contain mx-auto mb-1.5"
                />
              )}
              <p className="font-display text-lg font-bold text-[#111827] tracking-tight">
                {settings.hotelName}
              </p>
              {settings.hotelAddress && (
                <p className="text-[10px] text-[#4B5563] mt-0.5">{settings.hotelAddress}</p>
              )}
              {settings.hotelPhone && (
                <p className="text-[10px] text-[#4B5563]">Tél : {settings.hotelPhone}</p>
              )}
              {fneActive && (
                <div className="text-[9px] text-[#4B5563] mt-1 space-y-0.5">
                  {settings.fne.ncc && <p>NCC : {settings.fne.ncc}</p>}
                  {settings.fne.rccm && <p>RCCM : {settings.fne.rccm}</p>}
                  <p>
                    {settings.fne.regimeFiscal} · {settings.fne.pointOfSale}
                  </p>
                </div>
              )}
              <p className="text-[10px] uppercase tracking-widest text-[#6B7280] mt-1.5 font-semibold">
                {fneActive ? 'Facture Normalisée (FNE)' : 'Reçu de séjour'}
              </p>
            </div>

            <div className="py-2.5 space-y-1 border-b border-dashed border-[#CBD5E1] tabular-nums">
              <div className="flex justify-between gap-2">
                <span className="text-[#6B7280]">N°</span>
                <span className="font-semibold">{receipt.receiptNumber}</span>
              </div>
              {fneActive && receipt.fneReference && (
                <>
                  <div className="flex justify-between gap-2">
                    <span className="text-[#6B7280]">Réf. FNE</span>
                    <span className="font-semibold text-[10px]">{receipt.fneReference}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[#6B7280]">Type</span>
                    <span className="font-semibold">
                      {receipt.fneInvoiceType || settings.fne.defaultInvoiceType}
                    </span>
                  </div>
                </>
              )}
              <div className="flex justify-between gap-2">
                <span className="text-[#6B7280]">Date</span>
                <span>{formatDateTime(receipt.startedAt)}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#6B7280]">Chambre</span>
                <span className="font-semibold text-right">
                  {receipt.roomNumber} · {receipt.roomName}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#6B7280]">Client</span>
                <span className="truncate max-w-[165px] text-right">{receipt.guestName}</span>
              </div>
              {receipt.clientNcc && (
                <div className="flex justify-between gap-2">
                  <span className="text-[#6B7280]">NCC client</span>
                  <span className="font-semibold">{receipt.clientNcc}</span>
                </div>
              )}
              {receipt.guestPhone && (
                <div className="flex justify-between gap-2">
                  <span className="text-[#6B7280]">Tél</span>
                  <span>{receipt.guestPhone}</span>
                </div>
              )}
              {receipt.cashierName && (
                <div className="flex justify-between gap-2">
                  <span className="text-[#6B7280]">Servi par</span>
                  <span>{receipt.cashierName}</span>
                </div>
              )}
            </div>

            <div className="py-2.5 space-y-1 border-b border-dashed border-[#CBD5E1] tabular-nums">
              <div className="flex justify-between gap-2">
                <span className="text-[#6B7280]">Durée</span>
                <span className="font-semibold">{receipt.durationLabel}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#6B7280]">Entrée</span>
                <span>{formatTimeShort(receipt.startedAt)}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#6B7280]">Sortie</span>
                <span className="font-bold text-[#111827]">{formatTimeShort(receipt.endedAt)}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#6B7280]">Paiement</span>
                <span className="text-right">{paymentDisplay}</span>
              </div>
            </div>

            <div className="py-2.5 space-y-1 tabular-nums">
              {fneActive && fneTax && (
                <>
                  <div className="flex justify-between gap-2 text-[10px]">
                    <span className="text-[#6B7280]">Total HT</span>
                    <span>{formatFCFA(fneTax.ht)}</span>
                  </div>
                  <div className="flex justify-between gap-2 text-[10px]">
                    <span className="text-[#6B7280]">TVA ({fneTax.taxRatePercent}%)</span>
                    <span>{formatFCFA(fneTax.tva)}</span>
                  </div>
                </>
              )}
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase">
                  {fneActive ? 'Total TTC' : 'Total'}
                </span>
                <span className="text-base font-bold text-[#111827]">
                  {formatFCFA(fneActive && fneTax ? fneTax.ttc : receipt.amount)}
                </span>
              </div>
              {remaining > 0 && (
                <>
                  <div className="flex justify-between gap-2 text-[10px]">
                    <span className="text-[#6B7280]">Acompte payé</span>
                    <span className="font-semibold text-[#059669]">{formatFCFA(paid)}</span>
                  </div>
                  <div className="flex justify-between gap-2 text-[10px]">
                    <span className="text-[#DC2626] font-semibold">Reste à payer</span>
                    <span className="font-bold text-[#DC2626]">{formatFCFA(remaining)}</span>
                  </div>
                </>
              )}
            </div>

            {guestQrUrl && (
              <div className="border-t border-dashed border-[#CBD5E1] py-2.5 text-center space-y-1">
                <img
                  src={guestQrUrl}
                  alt="QR code temps restant client"
                  className="w-28 h-28 mx-auto border border-[#E5E7EB] rounded-lg p-1 bg-white"
                />
                <p className="text-[10px] font-semibold text-[#111827]">
                  Temps restant &amp; prolongation
                </p>
                <p className="text-[9px] text-[#4B5563]">
                  Scannez pour voir le décompte exact ou ajouter du temps
                </p>
              </div>
            )}

            {fneQrUrl && (
              <div className="border-t border-dashed border-[#CBD5E1] py-2.5 text-center space-y-1">
                <img
                  src={fneQrUrl}
                  alt="QR code FNE"
                  className="w-24 h-24 mx-auto border border-[#E5E7EB] rounded-lg p-1 bg-white"
                />
                <p className="text-[9px] text-[#4B5563]">
                  Vérification FNE · {receipt.fneReference}
                </p>
              </div>
            )}

            {hasWifi && (
              <div className="border-t border-dashed border-[#CBD5E1] py-2 text-center space-y-0.5">
                <p className="text-[10px] font-semibold inline-flex items-center justify-center gap-1 text-[#111827]">
                  <Wifi className="w-3 h-3" />
                  <span>Wi-Fi gratuit</span>
                </p>
                {settings.wifiName && (
                  <p className="text-[10px] text-[#374151]">Réseau : {settings.wifiName}</p>
                )}
                {settings.wifiPassword && (
                  <p className="text-[10px] text-[#111827] font-semibold">
                    Code : {settings.wifiPassword}
                  </p>
                )}
              </div>
            )}

            <p className="text-center text-[10px] text-[#4B5563] pt-2.5 border-t border-dashed border-[#CBD5E1] whitespace-pre-line">
              {footerText}
            </p>
          </div>
        </div>

        <div className="p-4 border-t border-[#E5E7EB] bg-white space-y-2 no-print">
          <button
            type="button"
            onClick={handlePrint}
            className="w-full h-11 rounded-xl bg-[#111827] text-white text-sm font-semibold hover:bg-[#1F2937] inline-flex items-center justify-center gap-2 transition-colors"
          >
            <Printer className="w-4 h-4" />
            <span>Imprimer le reçu</span>
          </button>
          <div className="grid grid-cols-2 gap-2">
            {hasPhone && receipt.guestPhone ? (
              <a
                href={buildWhatsAppHref(receipt.guestPhone, waText)}
                target="_blank"
                rel="noopener noreferrer"
                className="h-9 rounded-xl border border-[#BBF7D0] bg-[#F0FDF4] hover:bg-[#DCFCE7] text-xs font-semibold text-[#15803D] inline-flex items-center justify-center gap-1.5"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                <span>WhatsApp</span>
              </a>
            ) : (
              <button
                type="button"
                onClick={handleCopy}
                className="h-9 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] hover:bg-[#EFF1F5] text-xs font-medium text-[#111827] inline-flex items-center justify-center gap-1.5"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-[#059669]" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'Copié !' : 'Copier'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="h-9 rounded-xl border border-[#E5E7EB] bg-white hover:bg-[#F6F7F9] text-xs font-medium text-[#4B5563]"
            >
              Fermer
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
