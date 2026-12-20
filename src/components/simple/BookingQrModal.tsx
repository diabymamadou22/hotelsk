import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Download, Printer, X } from 'lucide-react';
import { SimpleSettings } from '../../lib/simpleStore';

export function BookingQrModal({
  open,
  settings,
  resolveUrl,
  onClose,
}: {
  open: boolean;
  settings: SimpleSettings;
  resolveUrl?: (url?: string) => string | undefined;
  onClose: () => void;
}) {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const bookingUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}?reserver=1${
          settings.cloudHotelId ? `&h=${encodeURIComponent(settings.cloudHotelId)}` : ''
        }`
      : '';

  useEffect(() => {
    if (!open || !bookingUrl) return;
    let active = true;
    QRCode.toDataURL(bookingUrl, {
      width: 560,
      margin: 2,
      color: { dark: '#111827', light: '#FFFFFF' },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [open, bookingUrl]);

  useEffect(() => {
    if (!open) return;
    const onAfterPrint = () => {
      document.body.classList.remove('printing-qr');
    };
    window.addEventListener('afterprint', onAfterPrint);
    return () => {
      document.body.classList.remove('printing-qr');
      window.removeEventListener('afterprint', onAfterPrint);
    };
  }, [open]);

  if (!open) return null;

  const logoSrc = resolveUrl ? resolveUrl(settings.receiptLogoUrl) : settings.receiptLogoUrl;

  const handlePrint = () => {
    document.body.classList.add('printing-qr');
    window.print();
    setTimeout(() => {
      document.body.classList.remove('printing-qr');
    }, 600);
  };

  return (
    <div
      id="printable-qr-portal"
      className="fixed inset-0 z-[70] flex items-center justify-center bg-[#111827]/60 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Fiche QR code de réservation"
    >
      <div className="w-full max-w-sm bg-white border border-[#E5E7EB] rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90dvh]">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#E5E7EB] no-print">
          <h2 className="font-display text-lg font-semibold text-[#111827]">
            Fiche QR de réservation
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-[#6B7280] hover:bg-[#F6F7F9]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Printable poster card */}
        <div className="overflow-y-auto p-5 bg-[#F9FAFB]">
          <div
            id="printable-qr-card"
            className="bg-white border border-[#E5E7EB] rounded-2xl p-6 text-center space-y-4"
          >
            <div className="space-y-1">
              {logoSrc && (
                <img
                  src={logoSrc}
                  alt={settings.hotelName}
                  referrerPolicy="no-referrer"
                  className="max-h-12 max-w-[140px] object-contain mx-auto mb-1"
                />
              )}
              <h3 className="font-display text-2xl font-bold text-[#111827] tracking-tight">
                {settings.hotelName}
              </h3>
              {settings.hotelAddress && (
                <p className="text-xs text-[#6B7280]">{settings.hotelAddress}</p>
              )}
            </div>

            <div className="bg-white border-2 border-[#111827] rounded-2xl p-3 inline-block mx-auto">
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt={`QR code réservation ${settings.hotelName}`}
                  className="w-48 h-48 object-contain"
                />
              ) : (
                <div className="w-48 h-48 flex items-center justify-center text-xs text-[#6B7280]">
                  Génération du QR…
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <p className="text-sm font-semibold text-[#111827]">
                Scannez pour réserver une chambre
              </p>
              <p className="text-xs text-[#4B5563] leading-relaxed">
                Consultez nos photos et tarifs par heure, puis envoyez votre demande sur WhatsApp
                avant votre arrivée.
              </p>
            </div>

            {settings.hotelPhone && (
              <div className="pt-3 border-t border-[#E5E7EB]">
                <p className="text-[11px] uppercase tracking-wider text-[#6B7280]">
                  Téléphone / WhatsApp
                </p>
                <p className="font-mono text-base font-bold text-[#111827] mt-0.5 tabular-nums">
                  {settings.hotelPhone}
                </p>
              </div>
            )}
          </div>
        </div>

        <div className="p-4 border-t border-[#E5E7EB] bg-white space-y-2 no-print">
          <button
            type="button"
            onClick={handlePrint}
            className="w-full h-11 rounded-xl bg-[#111827] text-white text-sm font-semibold hover:bg-[#1F2937] inline-flex items-center justify-center gap-2 transition-colors"
          >
            <Printer className="w-4 h-4" />
            <span>Imprimer la fiche QR</span>
          </button>
          <div className="grid grid-cols-2 gap-2">
            {qrDataUrl ? (
              <a
                href={qrDataUrl}
                download={`qr-reservation-${settings.hotelName.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'hotel'}.png`}
                className="h-9 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] hover:bg-[#EFF1F5] text-xs font-semibold text-[#111827] inline-flex items-center justify-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Télécharger QR</span>
              </a>
            ) : (
              <span />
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
