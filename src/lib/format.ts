import { CustomerTier, PackageType, Room } from '../types';

export function formatSpacedNumber(value: number | string): string {
  const num =
    typeof value === 'string'
      ? Number(value.replace(/[^\d-]/g, ''))
      : value;
  const rounded = Math.round(Number.isFinite(num) ? num : 0);
  const sign = rounded < 0 ? '-' : '';
  const absStr = String(Math.abs(rounded));
  return sign + absStr.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

export function formatFCFA(amount: number): string {
  return `${formatSpacedNumber(amount)} FCFA`;
}

export function formatCompactFCFA(amount: number): string {
  const n = Number.isFinite(amount) ? amount : 0;
  if (Math.abs(n) >= 1_000_000) {
    return `${(n / 1_000_000).toFixed(2).replace('.', ',')} M FCFA`;
  }
  if (Math.abs(n) >= 1_000) {
    return `${formatSpacedNumber(Math.round(n / 1_000))} k FCFA`;
  }
  return formatFCFA(n);
}

export function formatTimeShort(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
}

export function formatDateTime(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('fr-FR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatDateOnly(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('fr-FR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function getCountdown(targetIso: string, nowMs: number): {
  label: string;
  minutesLeft: number;
  isOverdue: boolean;
  isWarning: boolean;
} {
  const target = new Date(targetIso).getTime();
  if (Number.isNaN(target)) {
    return { label: '—', minutesLeft: 0, isOverdue: false, isWarning: false };
  }
  const diffSec = Math.floor((target - nowMs) / 1000);
  const absSec = Math.abs(diffSec);
  const h = Math.floor(absSec / 3600);
  const m = Math.floor((absSec % 3600) / 60);
  const s = absSec % 60;
  const pad = (v: number) => String(v).padStart(2, '0');
  const formatted = h > 0 ? `${h}h ${pad(m)}m` : `${pad(m)}:${pad(s)}`;
  const minutesLeft = diffSec / 60;

  if (diffSec < 0) {
    return { label: `+${formatted}`, minutesLeft, isOverdue: true, isWarning: true };
  }
  return {
    label: formatted,
    minutesLeft,
    isOverdue: false,
    isWarning: minutesLeft <= 15,
  };
}

export function getRoomPackageRate(room: Room, pkg: PackageType): number {
  switch (pkg) {
    case '1h':
      return room.rate1h;
    case '2h':
      return room.rate2h;
    case '3h':
      return room.rate3h;
    case '6h':
      return room.rate6h;
    case 'demi_nuit':
      return room.rateHalfNight;
    case 'nuitee':
      return room.rateFullNight;
  }
}

export function computeTaxBreakdown(totalTTC: number, taxRate: number, taxRegime: 'RNI' | 'RSI' | 'RME'): {
  amountHT: number;
  amountTVA: number;
  amountTTC: number;
  appliedRate: number;
} {
  const safeTTC = Math.max(0, Math.round(totalTTC));
  const appliedRate = taxRegime === 'RME' ? 0 : Math.max(0, taxRate);
  if (appliedRate === 0) {
    return { amountHT: safeTTC, amountTVA: 0, amountTTC: safeTTC, appliedRate: 0 };
  }
  const amountHT = Math.round(safeTTC / (1 + appliedRate / 100));
  const amountTVA = safeTTC - amountHT;
  return { amountHT, amountTVA, amountTTC: safeTTC, appliedRate };
}

export function formatFNENumber(year: number, sequence: number, isCreditNote = false): string {
  const padded = String(Math.max(1, sequence)).padStart(6, '0');
  return `${year}-${padded}-FNE${isCreditNote ? '-AV' : ''}`;
}

export function computeCustomerTier(totalSpentFCFA: number): CustomerTier {
  if (totalSpentFCFA >= 1_500_000) return 'Noir';
  if (totalSpentFCFA >= 650_000) return 'Or';
  if (totalSpentFCFA >= 250_000) return 'Argent';
  return 'Bronze';
}

export function safeId(prefix: string): string {
  const cleanPrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 16) || 'doc';
  const rand = Math.random().toString(36).slice(2, 8);
  return `${cleanPrefix}-${Date.now().toString(36)}-${rand}`;
}

export function sanitizeStr(value: string, maxLen: number): string {
  return (value || '').trim().slice(0, maxLen);
}

export function isValidB2BNcc(ncc: string): boolean {
  return /^[0-9]{7}[A-Z]$/.test(ncc.trim().toUpperCase());
}

export function exportToCsv(filename: string, headers: string[], rows: (string | number)[][]): void {
  const escapeCell = (val: string | number) => {
    const str = String(val ?? '');
    if (/[";\n,]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csv = [headers.map(escapeCell).join(';'), ...rows.map((r) => r.map(escapeCell).join(';'))].join('\n');
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
