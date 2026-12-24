import {
  BellOff,
  BellRing,
  Clock,
  LogOut,
  MessageCircle,
  Phone,
  Plus,
  Volume2,
} from 'lucide-react';
import { formatTimeShort } from '../../lib/format';
import {
  ActiveStay,
  SimpleRoom,
  buildTelHref,
  buildWhatsAppHref,
  formatTimerHMS,
} from '../../lib/simpleStore';

export function TimeUpAlertOverlay({
  overdueStays,
  rooms = [],
  hotelName,
  nowMs,
  onExtend,
  onSnooze,
  onFinish,
  onDismiss,
  onReplaySound,
}: {
  overdueStays: ActiveStay[];
  rooms?: SimpleRoom[];
  hotelName: string;
  nowMs: number;
  onExtend: (stay: ActiveStay, addMinutes: number) => void;
  onSnooze: (stay: ActiveStay, minutes: number) => void;
  onFinish: (stay: ActiveStay) => void;
  onDismiss: (stay: ActiveStay) => void;
  onReplaySound: () => void;
}) {
  if (overdueStays.length === 0) return null;

  const isAptStay = (s: ActiveStay) =>
    rooms.find((r) => r.id === s.roomId || r.number === s.roomNumber)?.unitType === 'appartement';
  const unitFull = (s: ActiveStay) => (isAptStay(s) ? 'Appartement' : 'Chambre');
  const unitShort = (s: ActiveStay) => (isAptStay(s) ? 'Appart.' : 'Ch.');

  const stay = overdueStays[0];
  const diffMs = nowMs - new Date(stay.endsAt).getTime();
  const hasPhone = Boolean(stay.guestPhone && stay.guestPhone.replace(/\D/g, '').length >= 6);
  const waMsg = `Bonjour ${stay.guestName !== 'Client de passage' ? stay.guestName : ''}, votre séjour (${stay.durationLabel}) en ${unitFull(stay)} ${stay.roomNumber} à ${hotelName} est arrivé à échéance à ${formatTimeShort(stay.endsAt)}. Souhaitez-vous prolonger ?`.replace(
    ' ,',
    ','
  );

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-[#111827]/70 backdrop-blur-sm p-4 no-print"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="time-up-title"
    >
      <div className="w-full max-w-md bg-white border-2 border-[#DC2626] rounded-3xl shadow-2xl overflow-y-auto max-h-[90dvh] app-scroll animate-alert-ring">
        {/* Crisp crimson header */}
        <div className="bg-[#DC2626] text-white px-5 py-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
              <BellRing className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-medium text-white/85">Temps écoulé — Alarme active</p>
              <h2 id="time-up-title" className="font-display text-2xl font-bold leading-tight truncate">
                {unitFull(stay)} {stay.roomNumber}
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onReplaySound}
            title="Rejouer la sonnerie"
            aria-label="Rejouer la sonnerie"
            className="w-9 h-9 rounded-xl bg-white/15 hover:bg-white/25 flex items-center justify-center transition-colors shrink-0"
          >
            <Volume2 className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* Room & overrun readout */}
          <div className="flex items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="text-base font-semibold text-[#111827] truncate">{stay.roomName}</p>
              <p className="text-sm text-[#6B7280] truncate">{stay.guestName}</p>
              <p className="text-xs text-[#6B7280] mt-1 inline-flex items-center gap-1.5 tabular-nums">
                <Clock className="w-3.5 h-3.5" />
                <span>
                  {stay.durationLabel} · fin {formatTimeShort(stay.endsAt)}
                </span>
              </p>
            </div>
            <div className="text-right shrink-0">
              <p className="text-[11px] font-medium text-[#DC2626]">Dépassé de</p>
              <p className="font-mono text-2xl font-bold text-[#DC2626] tabular-nums">
                +{formatTimerHMS(diffMs)}
              </p>
            </div>
          </div>

          {/* Quick call / WhatsApp buttons when phone number was entered */}
          {hasPhone && stay.guestPhone && (
            <div className="grid grid-cols-2 gap-2 pt-1">
              <a
                href={buildTelHref(stay.guestPhone)}
                className="h-10 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] hover:bg-[#EFF1F5] text-xs font-semibold text-[#111827] inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <Phone className="w-3.5 h-3.5 text-[#2563EB]" />
                <span>Appeler</span>
              </a>
              <a
                href={buildWhatsAppHref(stay.guestPhone, waMsg)}
                target="_blank"
                rel="noopener noreferrer"
                className="h-10 rounded-xl border border-[#BBF7D0] bg-[#F0FDF4] hover:bg-[#DCFCE7] text-xs font-semibold text-[#15803D] inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                <span>WhatsApp</span>
              </a>
            </div>
          )}

          {overdueStays.length > 1 && (
            <p className="text-xs text-[#991B1B] bg-[#FEF2F2] border border-[#FECACA] rounded-xl px-3.5 py-2">
              {overdueStays.length - 1} autre{overdueStays.length > 2 ? 's' : ''} unité{overdueStays.length > 2 ? 's' : ''} en alerte ({overdueStays.slice(1).map((s) => `${unitShort(s)} ${s.roomNumber}`).join(', ')}).
            </p>
          )}

          {/* Quick extend + snooze */}
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => onSnooze(stay, 5)}
              className="h-10 rounded-xl border border-[#FDE68A] bg-[#FFFBEB] text-xs font-semibold text-[#B45309] hover:bg-[#FEF3C7] inline-flex items-center justify-center gap-1 transition-colors whitespace-nowrap"
            >
              <Clock className="w-3.5 h-3.5" />
              <span>Rappel 5m</span>
            </button>
            <button
              type="button"
              onClick={() => onExtend(stay, 30)}
              className="h-10 rounded-xl border border-[#E5E7EB] bg-white text-xs font-semibold text-[#111827] hover:bg-[#F6F7F9] inline-flex items-center justify-center gap-1 transition-colors whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5 text-[#2563EB]" />
              <span>+30 min</span>
            </button>
            <button
              type="button"
              onClick={() => onExtend(stay, 60)}
              className="h-10 rounded-xl border border-[#BFDBFE] bg-[#EFF6FF] text-xs font-semibold text-[#1D4ED8] hover:bg-[#DBEAFE] inline-flex items-center justify-center gap-1 transition-colors whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>+1 h</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => onFinish(stay)}
            className="w-full h-11 rounded-xl bg-[#111827] text-white text-sm font-semibold hover:bg-[#1F2937] inline-flex items-center justify-center gap-2 transition-colors"
          >
            <LogOut className="w-4 h-4" />
            <span>Libérer ({unitShort(stay)} {stay.roomNumber})</span>
          </button>

          <button
            type="button"
            onClick={() => onDismiss(stay)}
            className="w-full py-2 text-xs font-medium text-[#6B7280] hover:text-[#111827] inline-flex items-center justify-center gap-1.5 transition-colors"
          >
            <BellOff className="w-3.5 h-3.5" />
            <span>Couper l’alarme (laisser en rouge)</span>
          </button>
        </div>
      </div>
    </div>
  );
}
