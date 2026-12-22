import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { formatDateTime, formatTimeShort } from './format';
import {
  ActiveStay,
  ExpenseItem,
  SimpleSettings,
  StayHistoryItem,
  formatPaymentLabel,
  getBalanceBreakdown,
} from './simpleStore';

// jsPDF default Helvetica uses Latin-1; normalize spaces/arrows/dashes so FCFA never shows garbled glyphs.
function cleanPdfText(input: string): string {
  return String(input || '')
    .replace(/[\u00a0\u202f]/g, ' ')
    .replace(/[–—]/g, '-')
    .replace(/→/g, '->')
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/…/g, '...')
    .replace(/×/g, 'x');
}

function pdfFCFA(amount: number): string {
  const n = Math.round(Number(amount) || 0);
  const abs = Math.abs(n)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return `${n < 0 ? '-' : ''}${abs} FCFA`;
}

function safeFileName(prefix: string, suffix?: string): string {
  const datePart = new Date().toISOString().slice(0, 10);
  const cleanSuffix = (suffix || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `${prefix}${cleanSuffix ? `-${cleanSuffix}` : ''}-${datePart}.pdf`;
}

const OBSIDIAN: [number, number, number] = [11, 13, 17];
const CHAMPAGNE: [number, number, number] = [214, 180, 120];
const SLATE_TEXT: [number, number, number] = [31, 41, 55];
const MUTED_TEXT: [number, number, number] = [107, 114, 128];
const SURFACE_BG: [number, number, number] = [246, 247, 249];
const BORDER_COLOR: [number, number, number] = [229, 231, 235];
const GREEN_TEXT: [number, number, number] = [5, 150, 105];
const RED_TEXT: [number, number, number] = [220, 38, 38];

type JsPdfWithAutoTable = jsPDF & { lastAutoTable?: { finalY: number } };

function getLastTableY(doc: JsPdfWithAutoTable, fallback: number): number {
  return doc.lastAutoTable?.finalY ?? fallback;
}

function drawBoutiqueHeader(
  doc: jsPDF,
  settings: SimpleSettings,
  title: string,
  subtitle: string
): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  doc.setFillColor(...OBSIDIAN);
  doc.rect(0, 0, pageWidth, 30, 'F');
  doc.setFillColor(...CHAMPAGNE);
  doc.rect(0, 30, pageWidth, 1.2, 'F');

  doc.setTextColor(248, 246, 241);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text(cleanPdfText(settings.hotelName || 'HOTEL ESCAL'), 14, 13);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(198, 203, 214);
  const contact = [settings.hotelAddress, settings.hotelPhone].filter(Boolean).join('  |  ');
  if (contact) {
    doc.text(cleanPdfText(contact), 14, 20.5);
  }

  doc.setTextColor(...CHAMPAGNE);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text(cleanPdfText(title), pageWidth - 14, 13, { align: 'right' });

  doc.setTextColor(198, 203, 214);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text(cleanPdfText(subtitle), pageWidth - 14, 20.5, { align: 'right' });

  doc.setFontSize(7.5);
  doc.text(
    cleanPdfText(`Genere le ${formatDateTime(new Date().toISOString())}`),
    pageWidth - 14,
    26,
    { align: 'right' }
  );

  return 38;
}

function drawKpiRow(
  doc: jsPDF,
  startY: number,
  items: { label: string; value: string; hint?: string; tone?: 'default' | 'green' | 'red' }[]
): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 14;
  const gap = 3.5;
  const cardW = (pageWidth - margin * 2 - gap * (items.length - 1)) / items.length;
  const cardH = 19;

  items.forEach((item, idx) => {
    const x = margin + idx * (cardW + gap);
    doc.setFillColor(...SURFACE_BG);
    doc.setDrawColor(...BORDER_COLOR);
    doc.setLineWidth(0.3);
    doc.roundedRect(x, startY, cardW, cardH, 2, 2, 'FD');

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(...MUTED_TEXT);
    doc.text(cleanPdfText(item.label), x + 3.5, startY + 5.8);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    if (item.tone === 'green') doc.setTextColor(...GREEN_TEXT);
    else if (item.tone === 'red') doc.setTextColor(...RED_TEXT);
    else doc.setTextColor(...SLATE_TEXT);
    doc.text(cleanPdfText(item.value), x + 3.5, startY + 12.2);

    if (item.hint) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.8);
      doc.setTextColor(...MUTED_TEXT);
      doc.text(cleanPdfText(item.hint), x + 3.5, startY + 16.5);
    }
  });

  return startY + cardH + 6;
}

function addFooters(doc: jsPDF, hotelName: string): void {
  const pageCount = doc.getNumberOfPages();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  for (let i = 1; i <= pageCount; i += 1) {
    doc.setPage(i);
    doc.setDrawColor(...BORDER_COLOR);
    doc.setLineWidth(0.25);
    doc.line(14, pageHeight - 11, pageWidth - 14, pageHeight - 11);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(...MUTED_TEXT);
    doc.text(cleanPdfText(`${hotelName} - Document genere automatiquement`), 14, pageHeight - 6.5);
    doc.text(`Page ${i} / ${pageCount}`, pageWidth - 14, pageHeight - 6.5, { align: 'right' });
  }
}

export function exportActivityPdf(params: {
  settings: SimpleSettings;
  periodLabel: string;
  history: StayHistoryItem[];
  expenses: ExpenseItem[];
}): void {
  const { settings, periodLabel, history, expenses } = params;
  const doc: JsPdfWithAutoTable = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

  const totalBilled = history.reduce((acc, h) => acc + h.amount, 0);
  const totalCollected = history.reduce(
    (acc, h) => acc + getBalanceBreakdown(h.amount, h.depositAmount).paid,
    0
  );
  const totalRemaining = Math.max(0, totalBilled - totalCollected);
  const totalExpenses = expenses.reduce((acc, e) => acc + e.amount, 0);
  const netCollected = totalCollected - totalExpenses;

  let cashTotal = 0;
  let mobileTotal = 0;
  let cardTotal = 0;
  const mobileOps: Record<string, number> = {};

  for (const h of history) {
    const paid = getBalanceBreakdown(h.amount, h.depositAmount).paid;
    if (h.paymentMethod === 'Mobile Money') {
      mobileTotal += paid;
      const op = (h.paymentDetail || 'Non precise').trim();
      mobileOps[op] = (mobileOps[op] || 0) + paid;
    } else if (h.paymentMethod === 'Carte') {
      cardTotal += paid;
    } else {
      cashTotal += paid;
    }
  }

  let y = drawBoutiqueHeader(doc, settings, 'RAPPORT D ACTIVITE', `Periode : ${periodLabel}`);

  y = drawKpiRow(doc, y, [
    { label: 'Recettes facturees', value: pdfFCFA(totalBilled), hint: `${history.length} passage(s)` },
    {
      label: 'Total encaisse',
      value: pdfFCFA(totalCollected),
      hint: totalRemaining > 0 ? `Reste: ${pdfFCFA(totalRemaining)}` : 'Tout est solde',
      tone: 'green',
    },
    { label: 'Depenses', value: pdfFCFA(-totalExpenses), hint: `${expenses.length} sortie(s)`, tone: 'red' },
    { label: 'Net encaisse', value: pdfFCFA(netCollected), tone: netCollected >= 0 ? 'green' : 'red' },
  ]);

  const mobileOpSummary = Object.entries(mobileOps)
    .sort((a, b) => b[1] - a[1])
    .map(([op, val]) => `${op}: ${pdfFCFA(val)}`)
    .join(' | ');

  autoTable(doc, {
    startY: y,
    margin: { left: 14, right: 14 },
    head: [['Mode de paiement', 'Montant encaisse', 'Details']],
    body: [
      ['Especes', pdfFCFA(cashTotal), ''],
      ['Mobile Money', pdfFCFA(mobileTotal), cleanPdfText(mobileOpSummary || '-')],
      ['Carte bancaire', pdfFCFA(cardTotal), ''],
    ],
    theme: 'grid',
    headStyles: { fillColor: OBSIDIAN, textColor: [255, 255, 255], fontSize: 8 },
    bodyStyles: { fontSize: 8, textColor: SLATE_TEXT },
    columnStyles: {
      1: { halign: 'right', fontStyle: 'bold', cellWidth: 38 },
      0: { cellWidth: 38 },
    },
  });

  y = getLastTableY(doc, y + 25) + 7;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(...SLATE_TEXT);
  doc.text(cleanPdfText(`Detail des passages (${history.length})`), 14, y);
  y += 3;

  autoTable(doc, {
    startY: y,
    margin: { left: 14, right: 14 },
    head: [['Recu', 'Unite', 'Client', 'Duree', 'Paiement', 'Encaisse', 'Reste', 'Total']],
    body:
      history.length === 0
        ? [['-', '-', 'Aucun passage sur cette periode', '-', '-', '-', '-', '-']]
        : history.map((h) => {
            const { paid, remaining } = getBalanceBreakdown(h.amount, h.depositAmount);
            const unitCell =
              h.roomNumber === 'REST'
                ? 'Resto'
                : h.roomNumber === 'PISC'
                ? 'Pisc.'
                : h.roomNumber === 'ESP'
                ? 'Espace'
                : h.roomNumber === 'EVT'
                ? 'Even.'
                : h.roomNumber;
            return [
              cleanPdfText(h.receiptNumber || '-'),
              cleanPdfText(unitCell),
              cleanPdfText(h.guestName),
              cleanPdfText(h.durationLabel),
              cleanPdfText(formatPaymentLabel(h.paymentMethod, h.paymentDetail)),
              pdfFCFA(paid),
              remaining > 0 ? pdfFCFA(remaining) : '-',
              pdfFCFA(h.amount),
            ];
          }),
    theme: 'striped',
    headStyles: { fillColor: OBSIDIAN, textColor: [255, 255, 255], fontSize: 7.5 },
    bodyStyles: { fontSize: 7.3, textColor: SLATE_TEXT },
    alternateRowStyles: { fillColor: [249, 250, 251] },
    columnStyles: {
      0: { cellWidth: 22 },
      1: { cellWidth: 14 },
      5: { halign: 'right' },
      6: { halign: 'right' },
      7: { halign: 'right', fontStyle: 'bold' },
    },
  });

  y = getLastTableY(doc, y + 20) + 7;

  if (expenses.length > 0) {
    if (y > 245) {
      doc.addPage();
      y = 20;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(...SLATE_TEXT);
    doc.text(cleanPdfText(`Detail des depenses (${expenses.length})`), 14, y);
    y += 3;

    autoTable(doc, {
      startY: y,
      margin: { left: 14, right: 14 },
      head: [['Date', 'Libelle', 'Categorie', 'Mode', 'Caissier', 'Montant']],
      body: expenses.map((e) => [
        cleanPdfText(formatDateTime(e.createdAt)),
        cleanPdfText(e.label),
        cleanPdfText(e.category),
        cleanPdfText(e.paymentMethod),
        cleanPdfText(e.cashierName || '-'),
        pdfFCFA(-e.amount),
      ]),
      theme: 'striped',
      headStyles: { fillColor: [127, 29, 29], textColor: [255, 255, 255], fontSize: 7.5 },
      bodyStyles: { fontSize: 7.3, textColor: SLATE_TEXT },
      columnStyles: {
        5: { halign: 'right', fontStyle: 'bold' },
      },
    });
  }

  addFooters(doc, settings.hotelName || 'HOTEL ESCAL');
  doc.save(safeFileName('rapport-activite', periodLabel));
}

export function exportCashRegisterPdf(params: {
  settings: SimpleSettings;
  periodLabel: string;
  sales: StayHistoryItem[];
  activeStays: ActiveStay[];
  expenses: ExpenseItem[];
}): void {
  const { settings, periodLabel, sales, activeStays, expenses } = params;
  const doc: JsPdfWithAutoTable = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

  let cashSales = 0;
  let mobileSales = 0;
  let cardSales = 0;
  let pendingDue = 0;
  const mobileOps: Record<string, { count: number; amount: number }> = {};

  for (const h of sales) {
    const { paid, remaining } = getBalanceBreakdown(h.amount, h.depositAmount);
    pendingDue += remaining;
    if (h.paymentMethod === 'Mobile Money') {
      mobileSales += paid;
      const op = (h.paymentDetail || 'Non precise').trim();
      const prev = mobileOps[op] || { count: 0, amount: 0 };
      mobileOps[op] = { count: prev.count + 1, amount: prev.amount + paid };
    } else if (h.paymentMethod === 'Carte') {
      cardSales += paid;
    } else {
      cashSales += paid;
    }
  }

  const cashExps = expenses
    .filter((e) => e.paymentMethod === 'Espèces')
    .reduce((acc, e) => acc + e.amount, 0);
  const mobileExps = expenses
    .filter((e) => e.paymentMethod === 'Mobile Money')
    .reduce((acc, e) => acc + e.amount, 0);
  const cardExps = expenses
    .filter((e) => e.paymentMethod === 'Carte')
    .reduce((acc, e) => acc + e.amount, 0);
  const allExps = cashExps + mobileExps + cardExps;
  const totalCollected = cashSales + mobileSales + cardSales;
  const netTotal = totalCollected - allExps;
  const activeDeposits = activeStays.reduce(
    (acc, s) => acc + getBalanceBreakdown(s.amount, s.depositAmount).paid,
    0
  );

  let y = drawBoutiqueHeader(doc, settings, 'RAPPORT DE CAISSE', `Periode : ${periodLabel}`);

  y = drawKpiRow(doc, y, [
    { label: 'Total encaisse', value: pdfFCFA(totalCollected), hint: `${sales.length} encaissement(s)`, tone: 'green' },
    { label: 'Total depenses', value: pdfFCFA(-allExps), hint: `${expenses.length} sortie(s)`, tone: 'red' },
    { label: 'Solde net', value: pdfFCFA(netTotal), tone: netTotal >= 0 ? 'green' : 'red' },
    {
      label: 'Reste a encaisser',
      value: pdfFCFA(pendingDue),
      hint: activeDeposits > 0 ? `Acomptes en cours: ${pdfFCFA(activeDeposits)}` : undefined,
    },
  ]);

  autoTable(doc, {
    startY: y,
    margin: { left: 14, right: 14 },
    head: [['Mode', 'Recettes encaissees', 'Depenses', 'Solde net']],
    body: [
      ['Especes', pdfFCFA(cashSales), pdfFCFA(-cashExps), pdfFCFA(cashSales - cashExps)],
      ['Mobile Money', pdfFCFA(mobileSales), pdfFCFA(-mobileExps), pdfFCFA(mobileSales - mobileExps)],
      ['Carte bancaire', pdfFCFA(cardSales), pdfFCFA(-cardExps), pdfFCFA(cardSales - cardExps)],
    ],
    theme: 'grid',
    headStyles: { fillColor: OBSIDIAN, textColor: [255, 255, 255], fontSize: 8 },
    bodyStyles: { fontSize: 8, textColor: SLATE_TEXT },
    columnStyles: {
      1: { halign: 'right' },
      2: { halign: 'right' },
      3: { halign: 'right', fontStyle: 'bold' },
    },
  });

  y = getLastTableY(doc, y + 25) + 5;

  const opEntries = Object.entries(mobileOps).sort((a, b) => b[1].amount - a[1].amount);
  if (opEntries.length > 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...MUTED_TEXT);
    doc.text(
      cleanPdfText(
        `Ventilation Mobile Money : ${opEntries
          .map(([op, info]) => `${op} (${info.count}) = ${pdfFCFA(info.amount)}`)
          .join('  |  ')}`
      ),
      14,
      y
    );
    y += 6;
  } else {
    y += 2;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(...SLATE_TEXT);
  doc.text(cleanPdfText(`Recettes obtenues (${sales.length})`), 14, y);
  y += 3;

  autoTable(doc, {
    startY: y,
    margin: { left: 14, right: 14 },
    head: [['Heure', 'Recu', 'Unite', 'Client', 'Mode', 'Ref.', 'Encaisse', 'Reste']],
    body:
      sales.length === 0
        ? [['-', '-', '-', 'Aucun encaissement', '-', '-', '-', '-']]
        : sales.map((h) => {
            const { paid, remaining } = getBalanceBreakdown(h.amount, h.depositAmount);
            const unitCell =
              h.roomNumber === 'REST'
                ? 'Resto'
                : h.roomNumber === 'PISC'
                ? 'Pisc.'
                : h.roomNumber === 'ESP'
                ? 'Espace'
                : h.roomNumber === 'EVT'
                ? 'Even.'
                : h.roomNumber;
            return [
              cleanPdfText(formatTimeShort(h.endedAt)),
              cleanPdfText(h.receiptNumber || '-'),
              cleanPdfText(unitCell),
              cleanPdfText(h.guestName),
              cleanPdfText(formatPaymentLabel(h.paymentMethod, h.paymentDetail)),
              cleanPdfText(h.paymentRef || '-'),
              pdfFCFA(paid),
              remaining > 0 ? pdfFCFA(remaining) : '-',
            ];
          }),
    theme: 'striped',
    headStyles: { fillColor: OBSIDIAN, textColor: [255, 255, 255], fontSize: 7.4 },
    bodyStyles: { fontSize: 7.2, textColor: SLATE_TEXT },
    columnStyles: {
      0: { cellWidth: 13 },
      1: { cellWidth: 20 },
      2: { cellWidth: 14 },
      6: { halign: 'right', fontStyle: 'bold' },
      7: { halign: 'right' },
    },
  });

  y = getLastTableY(doc, y + 20) + 7;

  if (expenses.length > 0) {
    if (y > 245) {
      doc.addPage();
      y = 20;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(...SLATE_TEXT);
    doc.text(cleanPdfText(`Depenses / sorties (${expenses.length})`), 14, y);
    y += 3;

    autoTable(doc, {
      startY: y,
      margin: { left: 14, right: 14 },
      head: [['Heure', 'Libelle', 'Categorie', 'Mode', 'Caissier', 'Montant']],
      body: expenses.map((e) => [
        cleanPdfText(formatTimeShort(e.createdAt)),
        cleanPdfText(e.label),
        cleanPdfText(e.category),
        cleanPdfText(e.paymentMethod),
        cleanPdfText(e.cashierName || '-'),
        pdfFCFA(-e.amount),
      ]),
      theme: 'striped',
      headStyles: { fillColor: [127, 29, 29], textColor: [255, 255, 255], fontSize: 7.4 },
      bodyStyles: { fontSize: 7.2, textColor: SLATE_TEXT },
      columnStyles: {
        5: { halign: 'right', fontStyle: 'bold' },
      },
    });
  }

  addFooters(doc, settings.hotelName || 'HOTEL ESCAL');
  doc.save(safeFileName('rapport-caisse', periodLabel));
}
