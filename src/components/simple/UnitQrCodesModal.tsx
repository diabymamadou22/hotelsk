import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  CheckCircle2,
  Download,
  FileDown,
  Printer,
  QrCode,
  ScanLine,
  X,
} from 'lucide-react';
import { formatFCFA } from '../../lib/format';
import { SimpleRoom } from '../../lib/simpleStore';
import {
  ScanPreferences,
  downloadUnitQrPng,
  exportUnitsQrSheetPdf,
  generateUnitQrDataUrl,
  getUnitQrPayload,
} from '../../lib/unitBarcode';

type QrFilter = 'all' | 'chambres' | 'appartements';

function UnitQrTile({
  room,
  hotelName,
  onSimulateScan,
}: {
  room: SimpleRoom;
  hotelName: string;
  onSimulateScan: (code: string) => void;
}) {
  const [qrUrl, setQrUrl] = useState('');
  const [downloading, setDownloading] = useState(false);
  const code = getUnitQrPayload(room);
  const isApt = room.unitType === 'appartement';

  useEffect(() => {
    let alive = true;
    generateUnitQrDataUrl(room, 260)
      .then((url) => {
        if (alive) setQrUrl(url);
      })
      .catch(() => {
        if (alive) setQrUrl('');
      });
    return () => {
      alive = false;
    };
  }, [room.id, room.number, room.unitType]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleDownload = async () => {
    setDownloading(true);
    try {
      await downloadUnitQrPng(room, hotelName);
    } finally {
      setDownloading(false);
    }
  };

  const statusBadge =
    room.status === 'libre'
      ? 'bg-[#ECFDF5] text-[#047857] border-[#A7F3D0]'
      : room.status === 'occupee'
      ? 'bg-[#EFF6FF] text-[#1D4ED8] border-[#BFDBFE]'
      : room.status === 'a_nettoyer'
      ? 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]'
      : 'bg-[#F1F5F9] text-[#475569] border-[#CBD5E1]';

  const statusLabel =
    room.status === 'libre'
      ? 'Libre'
      : room.status === 'occupee'
      ? 'Occupée'
      : room.status === 'a_nettoyer'
      ? 'Ménage'
      : 'HS';

  return (
    <div className="qr-unit-card bg-white border border-[#E5E7EB] rounded-2xl p-3.5 flex flex-col items-center text-center gap-2 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
      <div className="w-full flex items-center justify-between gap-1.5">
        <span
          className={`px-2 py-0.5 rounded-md border text-[10px] font-bold uppercase tracking-wider ${
            isApt
              ? 'bg-[#ECFDF5] text-[#047857] border-[#A7F3D0]'
              : 'bg-[#EFF6FF] text-[#1D4ED8] border-[#BFDBFE]'
          }`}
        >
          {isApt ? 'Appartement' : 'Chambre'}
        </span>
        <span className={`no-print px-2 py-0.5 rounded-md border text-[10px] font-semibold ${statusBadge}`}>
          {statusLabel}
        </span>
      </div>

      <div className="min-w-0 w-full">
        <p className="font-display text-lg font-bold text-[#111827] leading-tight truncate">
          {isApt ? 'Appart.' : 'Ch.'} {room.number}
        </p>
        <p className="text-xs text-[#6B7280] truncate">{room.name}</p>
      </div>

      <div className="w-36 h-36 sm:w-40 sm:h-40 rounded-xl border border-[#E5E7EB] bg-white p-1.5 flex items-center justify-center">
        {qrUrl ? (
          <img
            src={qrUrl}
            alt={`QR Code ${isApt ? 'Appartement' : 'Chambre'} ${room.number}`}
            className="w-full h-full object-contain"
          />
        ) : (
          <QrCode className="w-10 h-10 text-[#CBD5E1]" />
        )}
      </div>

      <p className="font-mono text-sm font-bold text-[#111827] tracking-wider">{code}</p>

      <p className="text-[11px] text-[#4B5563] tabular-nums leading-snug">
        {isApt
          ? `2h : ${formatFCFA(room.rate2h)} · 12h : ${formatFCFA(room.rate12h ?? room.rateNight)} · 1j : ${formatFCFA(room.rate1d ?? 0)}`
          : `1h : ${formatFCFA(room.rate1h)} · 2h : ${formatFCFA(room.rate2h)}`}
      </p>

      <div className="no-print w-full grid grid-cols-2 gap-1.5 pt-1 mt-auto">
        <button
          type="button"
          onClick={() => onSimulateScan(code)}
          className="h-9 px-2 rounded-lg bg-[#111827] text-white text-[11px] font-semibold hover:bg-[#1F2937] inline-flex items-center justify-center gap-1 whitespace-nowrap"
        >
          <ScanLine className="w-3.5 h-3.5 shrink-0" />
          <span>Tester scan</span>
        </button>
        <button
          type="button"
          onClick={handleDownload}
          disabled={downloading}
          className="h-9 px-2 rounded-lg border border-[#E5E7EB] bg-[#F9FAFB] text-[#111827] text-[11px] font-semibold hover:bg-[#EFF1F5] inline-flex items-center justify-center gap-1 whitespace-nowrap disabled:opacity-50"
        >
          <Download className="w-3.5 h-3.5 shrink-0" />
          <span>PNG</span>
        </button>
      </div>
    </div>
  );
}

export function UnitQrCodesModal({
  open,
  rooms,
  hotelName,
  scanPrefs,
  onUpdateScanPrefs,
  onScanCode,
  onClose,
}: {
  open: boolean;
  rooms: SimpleRoom[];
  hotelName: string;
  scanPrefs: ScanPreferences;
  onUpdateScanPrefs: (next: ScanPreferences) => void;
  onScanCode: (rawCode: string) => void;
  onClose: () => void;
}) {
  const [filter, setFilter] = useState<QrFilter>('all');
  const [manualCode, setManualCode] = useState('');
  const [exportingPdf, setExportingPdf] = useState(false);
  const scanInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setManualCode('');
    const t = setTimeout(() => scanInputRef.current?.focus(), 80);
    return () => clearTimeout(t);
  }, [open]);

  const filteredUnits = useMemo(() => {
    if (filter === 'chambres') return rooms.filter((r) => r.unitType !== 'appartement');
    if (filter === 'appartements') return rooms.filter((r) => r.unitType === 'appartement');
    return rooms;
  }, [rooms, filter]);

  const roomsCount = useMemo(
    () => rooms.filter((r) => r.unitType !== 'appartement').length,
    [rooms]
  );
  const aptCount = useMemo(
    () => rooms.filter((r) => r.unitType === 'appartement').length,
    [rooms]
  );

  if (!open) return null;

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const val = manualCode.trim();
    if (!val) return;
    setManualCode('');
    onClose();
    onScanCode(val);
  };

  const handlePrintSheet = () => {
    document.body.classList.add('printing-qr-sheet');
    const cleanup = () => {
      document.body.classList.remove('printing-qr-sheet');
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    window.print();
    setTimeout(cleanup, 1200);
  };

  const handleExportPdf = async () => {
    if (filteredUnits.length === 0) return;
    setExportingPdf(true);
    try {
      await exportUnitsQrSheetPdf(filteredUnits, hotelName);
    } finally {
      setExportingPdf(false);
    }
  };

  return createPortal(
    <div
      id="printable-qr-sheet-portal"
      className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-[#111827]/55 backdrop-blur-xs p-0 sm:p-4 backdrop-enter"
      role="dialog"
      aria-modal="true"
      aria-label="QR Codes des chambres et appartements"
    >
      <div className="w-full max-w-5xl bg-[#F6F7F9] border border-[#E5E7EB] rounded-t-3xl sm:rounded-2xl shadow-2xl max-h-[94dvh] flex flex-col overflow-hidden pb-safe-modal sm:pb-0 sheet-enter">
        <div className="no-print w-10 h-1 rounded-full bg-[#CBD5E1] mx-auto mt-2.5 shrink-0 sm:hidden" aria-hidden="true" />
        {/* Header */}
        <div className="no-print shrink-0 bg-white border-b border-[#E5E7EB] px-4 py-3 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 className="font-display text-lg sm:text-xl font-semibold text-[#111827] leading-tight inline-flex items-center gap-2">
              <QrCode className="w-5 h-5 text-[#2563EB] shrink-0" />
              <span>QR Codes &amp; Douchette</span>
            </h2>
            <p className="text-xs text-[#6B7280] mt-0.5">
              Scannez un QR code avec votre lecteur USB pour enregistrer l’occupation et ouvrir le reçu.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="w-10 h-10 rounded-xl flex items-center justify-center text-[#6B7280] hover:text-[#111827] hover:bg-[#F3F4F6] shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 min-h-0 overflow-y-auto app-scroll p-3.5 sm:p-5 space-y-4">
          {/* Print-only header */}
          <div className="hidden print:block text-center pb-3 mb-2 border-b border-[#111827]">
            <h1 className="text-xl font-bold uppercase">{hotelName || 'HOTEL ESCAL'}</h1>
            <p className="text-xs">Codes QR — Chambres &amp; Appartements</p>
          </div>

          {/* Scanner input + auto-registration config */}
          <section className="no-print bg-white border border-[#BFDBFE] rounded-2xl p-4 space-y-3">
            <form onSubmit={handleManualSubmit} className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1">
                <ScanLine className="w-4 h-4 text-[#2563EB] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  ref={scanInputRef}
                  data-qr-scanner="true"
                  type="text"
                  value={manualCode}
                  onChange={(e) => setManualCode(e.target.value)}
                  placeholder="Scannez ici avec la douchette (ex. ESCH101, 101, ESCPA1)…"
                  className="w-full h-11 pl-10 pr-3 rounded-xl bg-[#EFF6FF] border border-[#93C5FD] text-sm font-mono font-semibold text-[#111827] focus:bg-white focus:border-[#2563EB]"
                />
              </div>
              <button
                type="submit"
                className="h-11 px-5 rounded-xl bg-[#2563EB] text-white text-xs sm:text-sm font-semibold hover:bg-[#1D4ED8] inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <ScanLine className="w-4 h-4" />
                <span>Valider le scan</span>
              </button>
            </form>

            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pt-2 border-t border-[#F1F5F9]">
              <label className="flex items-center gap-2.5 text-xs font-semibold text-[#111827] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={scanPrefs.autoRegister}
                  onChange={(e) =>
                    onUpdateScanPrefs({ ...scanPrefs, autoRegister: e.target.checked })
                  }
                  className="w-4 h-4 rounded accent-[#2563EB]"
                />
                <CheckCircle2 className="w-4 h-4 text-[#059669] shrink-0" />
                <span>Enregistrer l’occupation directement + ouvrir le reçu au scan</span>
              </label>

              <div className="flex flex-wrap items-center gap-2 text-xs">
                <label className="inline-flex items-center gap-1.5 text-[#4B5563]">
                  <span className="font-medium">Durée chambre :</span>
                  <select
                    value={scanPrefs.roomDurationMinutes}
                    onChange={(e) =>
                      onUpdateScanPrefs({
                        ...scanPrefs,
                        roomDurationMinutes: Number(
                          e.target.value
                        ) as ScanPreferences['roomDurationMinutes'],
                      })
                    }
                    className="h-9 px-2.5 rounded-lg bg-[#F6F7F9] border border-[#E5E7EB] font-semibold text-[#111827]"
                  >
                    <option value={60}>1 h</option>
                    <option value={120}>2 h</option>
                    <option value={180}>3 h</option>
                    <option value={360}>6 h</option>
                    <option value={720}>Nuitée (12 h)</option>
                  </select>
                </label>

                <label className="inline-flex items-center gap-1.5 text-[#4B5563]">
                  <span className="font-medium">Durée appart. :</span>
                  <select
                    value={scanPrefs.apartmentDurationMinutes}
                    onChange={(e) =>
                      onUpdateScanPrefs({
                        ...scanPrefs,
                        apartmentDurationMinutes: Number(
                          e.target.value
                        ) as ScanPreferences['apartmentDurationMinutes'],
                      })
                    }
                    className="h-9 px-2.5 rounded-lg bg-[#F6F7F9] border border-[#E5E7EB] font-semibold text-[#111827]"
                  >
                    <option value={120}>2 h</option>
                    <option value={720}>12 h</option>
                    <option value={1440}>1 jour (24 h)</option>
                  </select>
                </label>
              </div>
            </div>

            <p className="text-[11px] text-[#4B5563]">
              Astuce : même lorsque cette fenêtre est fermée, vous pouvez pointer la douchette code-barres sur n’importe quel QR code et l’occupation sera enregistrée immédiatement (compatible claviers AZERTY et QWERTY).
            </p>
          </section>

          {/* Filter + Print/PDF actions */}
          <div className="no-print flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              {([
                { id: 'all', label: `Tous (${rooms.length})`, activeCls: 'bg-[#111827] border-[#111827] text-white' },
                { id: 'chambres', label: `Chambres (${roomsCount})`, activeCls: 'bg-[#2563EB] border-[#2563EB] text-white' },
                { id: 'appartements', label: `Appart. (${aptCount})`, activeCls: 'bg-[#16A34A] border-[#16A34A] text-white' },
              ] as const).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFilter(f.id)}
                  className={`h-9 px-3 rounded-xl border text-xs font-semibold whitespace-nowrap ${
                    filter === f.id
                      ? f.activeCls
                      : 'bg-white border-[#E5E7EB] text-[#374151] hover:bg-[#F9FAFB]'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleExportPdf}
                disabled={exportingPdf || filteredUnits.length === 0}
                className="h-9 px-3.5 rounded-xl bg-white border border-[#E5E7EB] text-xs font-semibold text-[#111827] hover:bg-[#F9FAFB] inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                <FileDown className="w-4 h-4 text-[#DC2626]" />
                <span>{exportingPdf ? 'Export…' : 'PDF (Tous)'}</span>
              </button>
              <button
                type="button"
                onClick={handlePrintSheet}
                disabled={filteredUnits.length === 0}
                className="h-9 px-3.5 rounded-xl bg-[#111827] text-white text-xs font-semibold hover:bg-[#1F2937] inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                <Printer className="w-4 h-4" />
                <span>Imprimer tout</span>
              </button>
            </div>
          </div>

          {/* Printable QR Grid */}
          {filteredUnits.length === 0 ? (
            <div className="bg-white border border-[#E5E7EB] rounded-2xl p-10 text-center text-sm text-[#6B7280]">
              Aucune chambre ou appartement dans cette catégorie.
            </div>
          ) : (
            <div className="qr-sheet-grid grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {filteredUnits.map((room) => (
                <UnitQrTile
                  key={room.id}
                  room={room}
                  hotelName={hotelName}
                  onSimulateScan={(code) => {
                    onClose();
                    onScanCode(code);
                  }}
                />
              ))}
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
