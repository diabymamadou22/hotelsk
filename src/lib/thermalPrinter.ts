import jsPDF from 'jspdf';
import { formatDateTime, formatFCFA, formatTimeShort } from './format';
import {
  SimpleSettings,
  formatEntryUnitLabel,
  formatPaymentLabel,
  getBalanceBreakdown,
  sumConsumptions,
} from './simpleStore';
import type { ReceiptData } from '../components/simple/SimpleReceiptModal';

/**
 * Strip diacritics & special whitespace so 80mm thermal printers (Xprinter K200,
 * POS-80) and standard PDF Helvetica render every character cleanly.
 */
function thermalText(raw: string): string {
  return String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\u00A0\u202F\u2009]/g, ' ')
    .replace(/[’‘]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, '-')
    .replace(/…/g, '...')
    .replace(/→/g, '->')
    .replace(/×/g, 'x')
    .replace(/[^\x20-\x7E\n]/g, ' ')
    .trim();
}

function thermalFCFA(amount: number): string {
  const n = Math.round(Number.isFinite(amount) ? amount : 0);
  return `${String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} FCFA`;
}

function padPair(left: string, right: string, width = 42): string {
  const l = thermalText(left);
  const r = thermalText(right);
  const space = width - l.length - r.length;
  if (space >= 1) return l + ' '.repeat(space) + r;
  const maxLeft = Math.max(8, width - r.length - 1);
  return `${l.slice(0, maxLeft)} ${r}`;
}

function wrapLine(text: string, width = 42): string[] {
  const clean = thermalText(text);
  if (!clean) return [];
  const words = clean.split(/\s+/);
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    if (!cur) {
      cur = w;
    } else if (cur.length + 1 + w.length <= width) {
      cur += ` ${w}`;
    } else {
      lines.push(cur);
      cur = w;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

export function buildTestReceipt(settings: SimpleSettings): ReceiptData {
  const now = new Date();
  const end = new Date(now.getTime() + 2 * 3600 * 1000);
  return {
    receiptNumber: 'TEST-80MM',
    roomNumber: '101',
    roomName: 'Ticket de test Xprinter',
    guestName: 'Test impression 80mm',
    durationLabel: '2 h',
    startedAt: now.toISOString(),
    endedAt: end.toISOString(),
    amount: 15000,
    depositAmount: 15000,
    paymentMethod: 'Espèces',
    statusLabel: 'En cours',
  };
}

/**
 * Generates raw ESC/POS bytes optimized for 80mm thermal printers (Xprinter K200 / K200L).
 */
export function buildEscPosReceiptBytes(
  receipt: ReceiptData,
  settings: SimpleSettings
): Uint8Array<ArrayBuffer> {
  const WIDTH = 42; // Safe default for 80mm rolls (Font A = 42-48 chars)
  const SEP = '-'.repeat(WIDTH);
  const DSEP = '='.repeat(WIDTH);
  const encoder = new TextEncoder();
  const chunks: number[] = [];

  const pushBytes = (...bytes: number[]) => chunks.push(...bytes);
  const pushText = (s: string) => {
    const encoded = encoder.encode(`${thermalText(s)}\n`);
    for (let i = 0; i < encoded.length; i += 1) chunks.push(encoded[i]);
  };
  const pushRawLine = (s: string) => {
    const encoded = encoder.encode(`${s}\n`);
    for (let i = 0; i < encoded.length; i += 1) chunks.push(encoded[i]);
  };

  const align = (mode: 0 | 1 | 2) => pushBytes(0x1b, 0x61, mode); // ESC a n
  const bold = (on: boolean) => pushBytes(0x1b, 0x45, on ? 1 : 0); // ESC E n
  const size = (doubleW: boolean, doubleH: boolean) =>
    pushBytes(0x1d, 0x21, (doubleW ? 0x10 : 0) | (doubleH ? 0x01 : 0)); // GS ! n

  // ESC @ — Initialize printer
  pushBytes(0x1b, 0x40);

  // Header
  align(1);
  bold(true);
  size(true, true);
  pushText(settings.hotelName || 'HOTEL');
  size(false, false);
  bold(false);
  if (settings.hotelAddress) {
    for (const l of wrapLine(settings.hotelAddress, WIDTH)) pushText(l);
  }
  if (settings.hotelPhone) pushText(`Tel : ${settings.hotelPhone}`);
  if (settings.fne?.enabled && receipt.fneReference && settings.fne.ncc) {
    pushText(`NCC : ${settings.fne.ncc}`);
  }
  pushRawLine(SEP);

  const isFood = receipt.roomNumber === 'REST';
  const isPoolOrSpace =
    receipt.roomNumber === 'PISC' || receipt.roomNumber === 'ESP' || receipt.roomNumber === 'EVT';
  const docTitle = receipt.fneReference
    ? 'FACTURE FNE'
    : isFood
    ? 'TICKET RESTAURANT'
    : receipt.roomNumber === 'EVT'
    ? 'RECU EVENEMENT'
    : isPoolOrSpace
    ? 'RECU PISCINE / ESPACE'
    : 'RECU DE SEJOUR';
  const unitHeading =
    isFood || isPoolOrSpace
      ? formatEntryUnitLabel(receipt.roomNumber, receipt.roomName)
      : `Ch. ${receipt.roomNumber} - ${receipt.roomName}`;

  // Identity
  align(0);
  bold(true);
  pushRawLine(padPair(docTitle, receipt.receiptNumber, WIDTH));
  bold(false);
  pushText(formatDateTime(receipt.startedAt));
  pushRawLine(SEP);

  // Room & times
  bold(true);
  pushRawLine(padPair(unitHeading, receipt.durationLabel, WIDTH));
  bold(false);
  if (!isFood && receipt.roomNumber !== 'PISC' && receipt.roomNumber !== 'ESP') {
    pushRawLine(padPair(`Entree : ${formatTimeShort(receipt.startedAt)}`, `Fin : ${formatTimeShort(receipt.endedAt)}`, WIDTH));
  }
  pushRawLine(padPair('Client', receipt.guestName, WIDTH));
  if (receipt.guestPhone) pushRawLine(padPair('Telephone', receipt.guestPhone, WIDTH));
  pushRawLine(
    padPair(
      'Paiement',
      formatPaymentLabel(receipt.paymentMethod, receipt.paymentDetail),
      WIDTH
    )
  );
  if (receipt.paymentRef) pushRawLine(padPair('Ref.', receipt.paymentRef, WIDTH));
  if (receipt.cashierName) pushRawLine(padPair('Caissier', receipt.cashierName, WIDTH));
  pushRawLine(SEP);

  // Extras breakdown
  const extrasTotal = sumConsumptions(receipt.extras);
  const roomSubtotal = Math.max(0, receipt.amount - extrasTotal);
  if (receipt.extras && receipt.extras.length > 0) {
    if (!isFood) {
      pushRawLine(padPair(`Sejour (${receipt.durationLabel})`, thermalFCFA(roomSubtotal), WIDTH));
    }
    for (const ex of receipt.extras) {
      pushRawLine(padPair(`${ex.qty}x ${ex.name}`, thermalFCFA(ex.unitPrice * ex.qty), WIDTH));
    }
    pushRawLine(SEP);
  }

  // Total
  bold(true);
  size(false, true);
  pushRawLine(padPair('TOTAL', thermalFCFA(receipt.amount), WIDTH));
  size(false, false);
  bold(false);

  const { paid, remaining } = getBalanceBreakdown(receipt.amount, receipt.depositAmount);
  if (remaining > 0) {
    pushRawLine(padPair('Acompte regle', thermalFCFA(paid), WIDTH));
    bold(true);
    pushRawLine(padPair('RESTE A PAYER', thermalFCFA(remaining), WIDTH));
    bold(false);
  }
  pushRawLine(DSEP);

  // Wi-Fi
  if (settings.wifiName || settings.wifiPassword) {
    align(1);
    pushText('Wi-Fi Invite');
    if (settings.wifiName) pushText(`Reseau : ${settings.wifiName}`);
    if (settings.wifiPassword) pushText(`Code : ${settings.wifiPassword}`);
    pushRawLine(SEP);
  }

  // Footer
  align(1);
  const footer =
    (settings.receiptFooterNote || '').trim() ||
    'Merci pour votre confiance.\nConservez ce recu jusqu\'a votre sortie.';
  for (const row of footer.split('\n')) {
    for (const wrapped of wrapLine(row, WIDTH)) pushText(wrapped);
  }
  pushText('');
  pushText(`Imprime le ${formatDateTime(new Date().toISOString())}`);

  // Feed 4 lines + GS V 66 0 (partial cut supported by Xprinter K200)
  pushBytes(0x1b, 0x64, 0x04);
  pushBytes(0x1d, 0x56, 0x42, 0x00);

  return new Uint8Array(chunks);
}

interface UsbDeviceLike {
  vendorId?: number;
  productId?: number;
  productName?: string;
  configuration?: {
    configurationValue: number;
    interfaces: {
      interfaceNumber: number;
      alternate: {
        endpoints: { endpointNumber: number; direction: string; type: string }[];
      };
    }[];
  } | null;
  open: () => Promise<void>;
  close: () => Promise<void>;
  selectConfiguration: (configValue: number) => Promise<void>;
  claimInterface: (interfaceNumber: number) => Promise<void>;
  releaseInterface: (interfaceNumber: number) => Promise<void>;
  transferOut: (endpointNumber: number, data: BufferSource) => Promise<unknown>;
}

interface NavigatorWithUsb extends Navigator {
  usb?: {
    requestDevice: (options: { filters: { vendorId?: number; classCode?: number }[] }) => Promise<UsbDeviceLike>;
  };
}

export function isWebUsbSupported(): boolean {
  return typeof navigator !== 'undefined' && Boolean((navigator as NavigatorWithUsb).usb);
}

/**
 * Direct WebUSB ESC/POS printing for Xprinter K200 (VID 0x2D37) & standard USB receipt printers.
 * Works on Chrome/Edge over HTTPS/localhost without requiring the Windows spooler driver.
 */
export async function printReceiptViaWebUsb(
  receipt: ReceiptData,
  settings: SimpleSettings
): Promise<{ ok: true; printerName: string } | { ok: false; message: string }> {
  const nav = navigator as NavigatorWithUsb;
  if (!nav.usb) {
    return {
      ok: false,
      message:
        'Impression USB directe non prise en charge par ce navigateur. Utilisez Google Chrome ou Microsoft Edge (en HTTPS), ou téléchargez le PDF 80 mm.',
    };
  }

  let device: UsbDeviceLike;
  try {
    // Filter first on Xprinter Vendor ID (0x2D37) & USB Printer Class (7)
    device = await nav.usb.requestDevice({
      filters: [{ vendorId: 0x2d37 }, { classCode: 7 }],
    });
  } catch (err) {
    const name = err instanceof Error ? err.name : '';
    if (name === 'NotFoundError') {
      return {
        ok: false,
        message:
          'Aucune imprimante USB sélectionnée. Sur Windows, si le pilote Xprinter est installé, il peut bloquer l’accès USB direct : utilisez « PDF 80 mm » ou « Imprimer (pilote) ».',
      };
    }
    return {
      ok: false,
      message: 'Sélection USB annulée ou bloquée par le navigateur.',
    };
  }

  const data = buildEscPosReceiptBytes(receipt, settings);
  let claimedInterface: number | null = null;
  try {
    await device.open();
    if (!device.configuration) {
      await device.selectConfiguration(1);
    }
    const interfaces = device.configuration?.interfaces || [];
    let targetInterface = -1;
    let outEndpoint = -1;

    for (const iface of interfaces) {
      const ep = iface.alternate.endpoints.find(
        (e) => e.direction === 'out' && e.type === 'bulk'
      );
      if (ep) {
        targetInterface = iface.interfaceNumber;
        outEndpoint = ep.endpointNumber;
        break;
      }
    }

    if (targetInterface < 0 || outEndpoint < 0) {
      return {
        ok: false,
        message:
          'Imprimante détectée mais aucun canal d’impression ESC/POS trouvé. Vérifiez le câble USB ou imprimez via PDF 80 mm.',
      };
    }

    await device.claimInterface(targetInterface);
    claimedInterface = targetInterface;
    await device.transferOut(outEndpoint, data);
    return {
      ok: true,
      printerName: device.productName || 'Xprinter 80mm',
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (/access denied|claim|busy|security/i.test(msg)) {
      return {
        ok: false,
        message:
          'Windows verrouille déjà cette Xprinter via son pilote. Ouvrez « PDF 80 mm » pour imprimer directement depuis Windows, ou retirez le pilote exclusif dans le Gestionnaire de périphériques.',
      };
    }
    return {
      ok: false,
      message:
        'Impossible d’envoyer le ticket en USB. Vérifiez que la Xprinter K200 est allumée et essayez « PDF 80 mm ».',
    };
  } finally {
    try {
      if (claimedInterface !== null) await device.releaseInterface(claimedInterface);
    } catch {
      // ignore cleanup error
    }
    try {
      await device.close();
    } catch {
      // ignore cleanup error
    }
  }
}

/**
 * Exports an exact 80mm thermal roll PDF so users can always print cleanly to Xprinter K200
 * from Windows, macOS, or Android PDF viewers even if the browser/iframe hides the printer.
 */
export function exportReceiptPdf80mm(receipt: ReceiptData, settings: SimpleSettings): void {
  const PAGE_W = 80;
  const M = 5;
  const CONTENT_W = PAGE_W - M * 2;
  const extrasTotal = sumConsumptions(receipt.extras);
  const roomSubtotal = Math.max(0, receipt.amount - extrasTotal);
  const { paid, remaining } = getBalanceBreakdown(receipt.amount, receipt.depositAmount);
  const footerText =
    (settings.receiptFooterNote || '').trim() ||
    'Merci pour votre confiance.\nConservez ce reçu jusqu’à votre sortie.';
  const footerLines = footerText.split('\n').filter(Boolean);

  // Compute comfortable exact roll height so Xprinter K200 cuts tightly
  const extraRowsCount = receipt.extras?.length || 0;
  const estimatedH =
    115 +
    (settings.hotelAddress ? 6 : 0) +
    (settings.hotelPhone ? 5 : 0) +
    (receipt.guestPhone ? 5 : 0) +
    (receipt.paymentRef ? 5 : 0) +
    (receipt.cashierName ? 5 : 0) +
    (extraRowsCount > 0 ? 10 + extraRowsCount * 5 : 0) +
    (remaining > 0 ? 12 : 0) +
    (settings.wifiName || settings.wifiPassword ? 16 : 0) +
    footerLines.length * 4.5;

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: [PAGE_W, Math.max(120, Math.round(estimatedH))],
  });

  let y = 9;
  const center = (txt: string, size = 9, bold = false, gap = 4.6) => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(size);
    const lines = doc.splitTextToSize(thermalText(txt), CONTENT_W);
    for (const l of lines) {
      doc.text(l, PAGE_W / 2, y, { align: 'center' });
      y += gap;
    }
  };
  const pair = (left: string, right: string, size = 8.5, bold = false, gap = 4.6) => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(size);
    doc.text(thermalText(left), M, y);
    doc.text(thermalText(right), PAGE_W - M, y, { align: 'right' });
    y += gap;
  };
  const dash = () => {
    doc.setDrawColor(140, 140, 140);
    doc.setLineDashPattern([1, 1], 0);
    doc.line(M, y, PAGE_W - M, y);
    doc.setLineDashPattern([], 0);
    y += 3.8;
  };

  center(settings.hotelName || 'HOTEL', 13, true, 5.8);
  if (settings.hotelAddress) center(settings.hotelAddress, 7.8, false, 3.8);
  if (settings.hotelPhone) center(`Tel : ${settings.hotelPhone}`, 7.8, false, 3.8);
  if (settings.fne?.enabled && receipt.fneReference && settings.fne.ncc) {
    center(`NCC : ${settings.fne.ncc}`, 7.5, false, 3.6);
  }
  y += 1;
  dash();

  const isFoodPdf = receipt.roomNumber === 'REST';
  const isPoolOrSpacePdf =
    receipt.roomNumber === 'PISC' || receipt.roomNumber === 'ESP' || receipt.roomNumber === 'EVT';
  const pdfDocTitle = receipt.fneReference
    ? 'Facture FNE'
    : isFoodPdf
    ? 'Ticket restaurant'
    : receipt.roomNumber === 'EVT'
    ? 'Recu evenement'
    : isPoolOrSpacePdf
    ? 'Recu piscine / espace'
    : 'Recu de sejour';
  const pdfUnitHeading =
    isFoodPdf || isPoolOrSpacePdf
      ? formatEntryUnitLabel(receipt.roomNumber, receipt.roomName)
      : `Ch. ${receipt.roomNumber} - ${receipt.roomName}`;

  pair(pdfDocTitle, receipt.receiptNumber, 8.8, true);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.text(thermalText(formatDateTime(receipt.startedAt)), M, y);
  y += 4.2;
  dash();

  pair(pdfUnitHeading, receipt.durationLabel, 9.2, true, 5);
  if (!isFoodPdf && receipt.roomNumber !== 'PISC' && receipt.roomNumber !== 'ESP') {
    pair(`Entree : ${formatTimeShort(receipt.startedAt)}`, `Fin : ${formatTimeShort(receipt.endedAt)}`, 8.5, false);
  }
  y += 0.5;
  dash();

  pair('Client', receipt.guestName, 8.2, false);
  if (receipt.guestPhone) pair('Telephone', receipt.guestPhone, 8.2, false);
  pair('Paiement', formatPaymentLabel(receipt.paymentMethod, receipt.paymentDetail), 8.2, false);
  if (receipt.paymentRef) pair('Ref.', receipt.paymentRef, 7.8, false);
  if (receipt.cashierName) pair('Servi par', receipt.cashierName, 8.2, false);
  dash();

  if (receipt.extras && receipt.extras.length > 0) {
    if (!isFoodPdf) {
      pair(`Sejour (${receipt.durationLabel})`, thermalFCFA(roomSubtotal), 8.2, false);
    }
    for (const ex of receipt.extras) {
      pair(`${ex.qty}x ${ex.name}`, thermalFCFA(ex.unitPrice * ex.qty), 8.2, false);
    }
    dash();
  }

  pair('TOTAL', thermalFCFA(receipt.amount), 11, true, 6);
  if (remaining > 0) {
    pair('Acompte regle', thermalFCFA(paid), 8.5, false);
    pair('RESTE A PAYER', thermalFCFA(remaining), 9, true);
  }
  dash();

  if (settings.wifiName || settings.wifiPassword) {
    center('Wi-Fi Invite', 8.2, true, 4);
    if (settings.wifiName) center(`Reseau : ${settings.wifiName}`, 7.8, false, 3.8);
    if (settings.wifiPassword) center(`Code : ${settings.wifiPassword}`, 8.2, true, 4.2);
    dash();
  }

  for (const row of footerLines) {
    center(row, 7.8, false, 3.9);
  }
  y += 1.5;
  center(`Imprime le ${formatDateTime(new Date().toISOString())}`, 7, false, 3.5);

  const safeNum = (receipt.receiptNumber || 'recu').replace(/[^a-zA-Z0-9_-]/g, '');
  doc.save(`ticket-80mm-${safeNum}.pdf`);
}

export function formatFCFAForTest(): string {
  return formatFCFA(15000);
}
