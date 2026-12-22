import jsPDF from 'jspdf';
import QRCode from 'qrcode';
import { formatFCFA } from './format';
import { SimpleRoom } from './simpleStore';

/**
 * Maps unshifted French AZERTY key characters back to digits 0-9.
 * Useful when a USB barcode/QR scanner configured in US QWERTY mode types
 * digits onto a French AZERTY OS keyboard layout.
 */
const AZERTY_DIGIT_MAP: Record<string, string> = {
  '&': '1',
  'é': '2',
  'É': '2',
  '"': '3',
  "'": '4',
  '(': '5',
  '-': '6',
  'è': '7',
  'È': '7',
  '_': '8',
  'ç': '9',
  'Ç': '9',
  'à': '0',
  'À': '0',
};

/**
 * Generates an AZERTY/QWERTY-safe uppercase alphanumeric QR payload for a room or apartment.
 * Prefix uses only E, S, C, H, P (identical physical keys on both French AZERTY and US QWERTY).
 */
export function getUnitQrPayload(room: SimpleRoom): string {
  const prefix = room.unitType === 'appartement' ? 'ESCP' : 'ESCH';
  const cleanNum = (room.number || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
  if (cleanNum.length > 0) {
    return `${prefix}${cleanNum}`;
  }
  const cleanId = (room.id || 'UNIT')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(-6);
  return `${prefix}${cleanId}`;
}

/**
 * Cleans up raw scanner input: strips whitespace/control characters,
 * extracts query param if a URL was scanned, and fixes common AZERTY digit shifts.
 */
export function normalizeScannedCode(raw: string): string {
  const trimmed = (raw || '').replace(/[\r\n\t]/g, '').trim();
  if (!trimmed) return '';

  // Support URL QR codes like ?unit=ESCH101 or ?room=rm-101
  if (trimmed.includes('://') || trimmed.includes('?')) {
    try {
      const url = new URL(trimmed, 'https://hotelescal.local');
      const fromParam =
        url.searchParams.get('unit') ||
        url.searchParams.get('room') ||
        url.searchParams.get('code');
      if (fromParam) return normalizeScannedCode(fromParam);
    } catch {
      // Fall through to raw normalization
    }
  }

  let mapped = '';
  for (const ch of trimmed) {
    mapped += AZERTY_DIGIT_MAP[ch] ?? ch;
  }

  return mapped
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

/**
 * Resolves a scanned barcode/QR string to a room or apartment in `rooms`.
 * Tolerates exact QR codes, raw room numbers, IDs, and QWERTY/AZERTY mismatches.
 */
export function findUnitByScannedCode(
  rooms: SimpleRoom[],
  rawInput: string
): SimpleRoom | null {
  const clean = normalizeScannedCode(rawInput);
  if (!clean) return null;

  // 1. Exact QR payload match (preferred)
  const byPayload = rooms.find((r) => getUnitQrPayload(r) === clean);
  if (byPayload) return byPayload;

  // 2. Exact room ID match (stripped alphanumeric)
  const byId = rooms.find(
    (r) => r.id.toUpperCase().replace(/[^A-Z0-9]/g, '') === clean
  );
  if (byId) return byId;

  // 3. Direct room number match (e.g. scanner or staff typed "101" or "A1")
  const byNumber = rooms.find((r) => {
    const n = (r.number || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    return n.length > 0 && n === clean;
  });
  if (byNumber) return byNumber;

  // 4. Handle QWERTY/AZERTY A<->Q and Z<->W swapped suffixes in alphanumeric unit numbers
  const swapAzertyLetters = (s: string) =>
    s
      .replace(/Q/g, 'A')
      .replace(/W/g, 'Z');
  const swapped = swapAzertyLetters(clean);
  const bySwapped = rooms.find(
    (r) =>
      swapAzertyLetters(getUnitQrPayload(r)) === swapped ||
      swapAzertyLetters((r.number || '').toUpperCase().replace(/[^A-Z0-9]/g, '')) === swapped
  );
  if (bySwapped) return bySwapped;

  // 5. Fallback: strip ESCH / ESCP / ESC prefix and match room number
  const stripped = clean.replace(/^(ESCH|ESCP|ESC|CH|APT)/, '');
  if (stripped.length > 0) {
    const byStripped = rooms.find((r) => {
      const n = (r.number || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
      return n === stripped;
    });
    if (byStripped) return byStripped;
  }

  return null;
}

export interface ScanPreferences {
  autoRegister: boolean;
  roomDurationMinutes: 60 | 120 | 180 | 360 | 720;
  apartmentDurationMinutes: 120 | 720 | 1440;
}

const SCAN_PREFS_KEY = 'escal_qr_scan_prefs_v1';

export const DEFAULT_SCAN_PREFS: ScanPreferences = {
  autoRegister: true,
  roomDurationMinutes: 120,
  apartmentDurationMinutes: 720,
};

export function loadScanPreferences(): ScanPreferences {
  try {
    const raw = localStorage.getItem(SCAN_PREFS_KEY);
    if (!raw) return DEFAULT_SCAN_PREFS;
    const p = JSON.parse(raw) as Partial<ScanPreferences>;
    return {
      autoRegister: typeof p.autoRegister === 'boolean' ? p.autoRegister : true,
      roomDurationMinutes: [60, 120, 180, 360, 720].includes(Number(p.roomDurationMinutes))
        ? (Number(p.roomDurationMinutes) as ScanPreferences['roomDurationMinutes'])
        : 120,
      apartmentDurationMinutes: [120, 720, 1440].includes(Number(p.apartmentDurationMinutes))
        ? (Number(p.apartmentDurationMinutes) as ScanPreferences['apartmentDurationMinutes'])
        : 720,
    };
  } catch {
    return DEFAULT_SCAN_PREFS;
  }
}

export function saveScanPreferences(prefs: ScanPreferences): void {
  try {
    localStorage.setItem(SCAN_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage errors
  }
}

export function getDurationLabelForMinutes(minutes: number): string {
  if (minutes === 60) return '1 h';
  if (minutes === 120) return '2 h';
  if (minutes === 180) return '3 h';
  if (minutes === 360) return '6 h';
  if (minutes === 720) return '12 h';
  if (minutes === 1440) return '1 jour';
  return `${Math.round(minutes / 60)} h`;
}

/** Generates a crisp high-contrast PNG data URL QR code optimized for USB barcode scanners. */
export async function generateUnitQrDataUrl(room: SimpleRoom, size = 320): Promise<string> {
  const payload = getUnitQrPayload(room);
  return QRCode.toDataURL(payload, {
    width: size,
    margin: 2,
    errorCorrectionLevel: 'H',
    color: { dark: '#000000', light: '#FFFFFF' },
  });
}

/** Downloads a single QR code card as a crisp printable PNG image. */
export async function downloadUnitQrPng(room: SimpleRoom, hotelName: string): Promise<void> {
  const qrUrl = await generateUnitQrDataUrl(room, 520);
  const img = new Image();
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error('QR load failed'));
    img.src = qrUrl;
  });

  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 820;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.strokeStyle = '#111827';
  ctx.lineWidth = 6;
  ctx.strokeRect(20, 20, 600, 780);

  ctx.fillStyle = '#111827';
  ctx.font = 'bold 28px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText((hotelName || 'HOTEL ESCAL').toUpperCase(), 320, 78);

  const isApt = room.unitType === 'appartement';
  ctx.fillStyle = isApt ? '#047857' : '#1D4ED8';
  ctx.font = 'bold 22px Arial, sans-serif';
  ctx.fillText(isApt ? 'APPARTEMENT' : 'CHAMBRE', 320, 118);

  ctx.fillStyle = '#111827';
  ctx.font = 'bold 46px Arial, sans-serif';
  ctx.fillText(`${isApt ? 'Appart.' : 'Ch.'} ${room.number}`, 320, 172);

  ctx.fillStyle = '#4B5563';
  ctx.font = '24px Arial, sans-serif';
  ctx.fillText(room.name.slice(0, 28), 320, 210);

  ctx.drawImage(img, 90, 232, 460, 460);

  ctx.fillStyle = '#111827';
  ctx.font = 'bold 28px monospace';
  ctx.fillText(getUnitQrPayload(room), 320, 728);

  ctx.fillStyle = '#4B5563';
  ctx.font = '20px Arial, sans-serif';
  const rateLine = isApt
    ? `2h: ${formatFCFA(room.rate2h)} | 12h: ${formatFCFA(room.rate12h ?? room.rateNight)} | 1j: ${formatFCFA(room.rate1d ?? 0)}`
    : `1h: ${formatFCFA(room.rate1h)} | 2h: ${formatFCFA(room.rate2h)} | 3h: ${formatFCFA(room.rate3h)}`;
  ctx.fillText(rateLine, 320, 768);

  const a = document.createElement('a');
  a.href = canvas.toDataURL('image/png');
  a.download = `QR-${isApt ? 'Appart' : 'Chambre'}-${room.number}.png`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

/** Generates and downloads a print-ready A4 PDF sheet containing QR codes for all rooms & apartments. */
export async function exportUnitsQrSheetPdf(
  rooms: SimpleRoom[],
  hotelName: string
): Promise<void> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = 210;
  const pageH = 297;
  const marginX = 12;
  const marginTop = 22;
  const cols = 3;
  const rows = 3;
  const gapX = 6;
  const gapY = 6;
  const cardW = (pageW - marginX * 2 - gapX * (cols - 1)) / cols;
  const cardH = (pageH - marginTop - 12 - gapY * (rows - 1)) / rows;
  const perPage = cols * rows;

  const drawHeader = (pageNum: number, totalPages: number) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.setTextColor(17, 24, 39);
    doc.text(`${(hotelName || 'HOTEL ESCAL').toUpperCase()} — Codes QR Chambres & Appartements`, marginX, 12);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(107, 114, 128);
    doc.text(
      `À scanner avec la douchette code-barres / QR pour enregistrer l’occupation immédiatement · Page ${pageNum}/${totalPages}`,
      marginX,
      17
    );
  };

  const totalPages = Math.max(1, Math.ceil(rooms.length / perPage));
  drawHeader(1, totalPages);

  for (let i = 0; i < rooms.length; i += 1) {
    if (i > 0 && i % perPage === 0) {
      doc.addPage();
      drawHeader(Math.floor(i / perPage) + 1, totalPages);
    }
    const room = rooms[i];
    const slot = i % perPage;
    const col = slot % cols;
    const row = Math.floor(slot / cols);
    const x = marginX + col * (cardW + gapX);
    const y = marginTop + row * (cardH + gapY);
    const isApt = room.unitType === 'appartement';

    doc.setDrawColor(17, 24, 39);
    doc.setLineWidth(0.45);
    doc.roundedRect(x, y, cardW, cardH, 2.5, 2.5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(isApt ? 4 : 29, isApt ? 120 : 78, isApt ? 87 : 216);
    doc.text(isApt ? 'APPARTEMENT' : 'CHAMBRE', x + cardW / 2, y + 6, { align: 'center' });

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.setTextColor(17, 24, 39);
    doc.text(`${isApt ? 'Apt.' : 'Ch.'} ${room.number}`, x + cardW / 2, y + 12.5, {
      align: 'center',
    });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(75, 85, 99);
    doc.text(room.name.slice(0, 24), x + cardW / 2, y + 17, { align: 'center' });

    const qrDataUrl = await generateUnitQrDataUrl(room, 320);
    const qrSize = Math.min(cardW - 14, 44);
    doc.addImage(qrDataUrl, 'PNG', x + (cardW - qrSize) / 2, y + 20, qrSize, qrSize);

    doc.setFont('courier', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(17, 24, 39);
    doc.text(getUnitQrPayload(room), x + cardW / 2, y + 20 + qrSize + 5.5, {
      align: 'center',
    });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(75, 85, 99);
    const rateLine = isApt
      ? `2h: ${formatFCFA(room.rate2h)} · 12h: ${formatFCFA(room.rate12h ?? room.rateNight)}`
      : `1h: ${formatFCFA(room.rate1h)} · 2h: ${formatFCFA(room.rate2h)}`;
    doc.text(rateLine, x + cardW / 2, y + cardH - 3.5, { align: 'center' });
  }

  const stamp = new Date().toISOString().slice(0, 10);
  doc.save(`QR-Codes-Chambres-Appartements-${stamp}.pdf`);
}
