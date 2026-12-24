import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  Check,
  ExternalLink,
  Link2,
  MessageCircle,
  Pencil,
  Phone,
  Play,
  Plus,
  QrCode,
  Search,
  Sparkles,
  Star,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { BookingQrModal } from './BookingQrModal';
import { MoneyInput } from './MoneyInput';
import { formatDateTime, formatFCFA, formatTimeShort, safeId } from '../../lib/format';
import {
  ActiveStay,
  AggregatedClient,
  ClientProfile,
  SimpleReservation,
  SimpleRoom,
  SimpleSettings,
  buildTelHref,
  buildWhatsAppHref,
  calculateRoomPrice,
  findReservationConflict,
  formatDurationFrench,
  getBalanceBreakdown,
} from '../../lib/simpleStore';

function toLocalDatetimeInput(date: Date): string {
  const pad = (v: number) => String(v).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`;
}

export function SimpleReservationsView({
  reservations,
  rooms,
  stays,
  clients,
  settings,
  isManager = true,
  resolveUrl,
  onAddReservation,
  onUpdateReservation,
  onUpdateStatus,
  onDeleteReservation,
  onStartStayFromReservation,
  onSaveClientProfile,
  onOpenPublicPage,
  onNotify,
}: {
  reservations: SimpleReservation[];
  rooms: SimpleRoom[];
  stays: ActiveStay[];
  clients: AggregatedClient[];
  settings: SimpleSettings;
  isManager?: boolean;
  resolveUrl?: (url?: string) => string | undefined;
  onAddReservation: (res: SimpleReservation) => void;
  onUpdateReservation: (res: SimpleReservation) => void;
  onUpdateStatus: (id: string, status: SimpleReservation['status']) => void;
  onDeleteReservation: (id: string) => void;
  onStartStayFromReservation: (res: SimpleReservation) => void;
  onSaveClientProfile: (profile: ClientProfile) => void;
  onOpenPublicPage: () => void;
  onNotify: (msg: string, tone?: 'ok' | 'err' | 'warn') => void;
}) {
  const [subTab, setSubTab] = useState<'reservations' | 'clients'>('reservations');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingRes, setEditingRes] = useState<SimpleReservation | null>(null);
  const [qrOpen, setQrOpen] = useState(false);
  const [guestName, setGuestName] = useState('');
  const [guestPhone, setGuestPhone] = useState('');
  const [roomId, setRoomId] = useState<string>('');
  const [arrivalLocal, setArrivalLocal] = useState(() =>
    toLocalDatetimeInput(new Date(Date.now() + 60 * 60 * 1000))
  );
  const [hours, setHours] = useState('2');
  const [minutes, setMinutes] = useState('0');
  const [customAmount, setCustomAmount] = useState('');
  const [depositAmount, setDepositAmount] = useState('');
  const [notes, setNotes] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Clients directory state
  const [clientSearch, setClientSearch] = useState('');
  const [editingClient, setEditingClient] = useState<AggregatedClient | null>(null);
  const [cName, setCName] = useState('');
  const [cPhone, setCPhone] = useState('');
  const [cNotes, setCNotes] = useState('');
  const [cVip, setCVip] = useState(false);
  const [cFlagged, setCFlagged] = useState(false);

  const selectedRoom = rooms.find((r) => r.id === roomId) || rooms[0];
  const totalMinutes = Math.max(
    15,
    (Math.max(0, Number(hours) || 0) * 60) + Math.max(0, Number(minutes) || 0)
  );
  const autoAmount = calculateRoomPrice(selectedRoom, totalMinutes);
  const displayedAmount =
    customAmount !== '' ? Math.max(0, Number(customAmount) || 0) : autoAmount;
  const displayedDeposit =
    depositAmount !== '' ? Math.max(0, Math.min(displayedAmount, Number(depositAmount) || 0)) : 0;

  const arrivalIsoPreview = useMemo(() => {
    const d = new Date(arrivalLocal);
    return isNaN(d.getTime()) ? new Date(Date.now() + 60 * 60 * 1000).toISOString() : d.toISOString();
  }, [arrivalLocal]);

  const conflictWarning = useMemo(
    () =>
      findReservationConflict({
        roomId: roomId || undefined,
        arrivalAtIso: arrivalIsoPreview,
        durationMinutes: totalMinutes,
        excludeReservationId: editingRes?.id,
        reservations,
        stays,
      }),
    [roomId, arrivalIsoPreview, totalMinutes, editingRes?.id, reservations, stays]
  );

  const activeReservations = useMemo(
    () =>
      reservations
        .filter((r) => r.status !== 'arrivee' && r.status !== 'annulee')
        .sort((a, b) => new Date(a.arrivalAt).getTime() - new Date(b.arrivalAt).getTime()),
    [reservations]
  );

  const filteredClients = useMemo(() => {
    const q = clientSearch.trim().toLowerCase();
    if (!q) return clients;
    return clients.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        (c.notes || '').toLowerCase().includes(q)
    );
  }, [clients, clientSearch]);

  const openNewModal = () => {
    const defaultRoom = rooms.find((r) => r.status !== 'maintenance') || rooms[0];
    setEditingRes(null);
    setGuestName('');
    setGuestPhone('');
    setRoomId(defaultRoom?.id || '');
    setArrivalLocal(toLocalDatetimeInput(new Date(Date.now() + 60 * 60 * 1000)));
    setHours(defaultRoom?.unitType === 'appartement' ? '12' : '2');
    setMinutes('0');
    setCustomAmount('');
    setDepositAmount('0');
    setNotes('');
    setModalOpen(true);
  };

  const openEditModal = (res: SimpleReservation) => {
    setEditingRes(res);
    setGuestName(res.guestName);
    setGuestPhone(res.guestPhone || '');
    setRoomId(res.roomId || rooms[0]?.id || '');
    setArrivalLocal(toLocalDatetimeInput(new Date(res.arrivalAt)));
    setHours(String(Math.floor(res.durationMinutes / 60)));
    setMinutes(String(res.durationMinutes % 60));
    setCustomAmount(String(res.amount));
    setDepositAmount(String(res.depositAmount || 0));
    setNotes(res.notes || '');
    setModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const chosenRoom = rooms.find((r) => r.id === roomId);
    const payload: SimpleReservation = {
      id: editingRes?.id || safeId('res'),
      ...(chosenRoom
        ? {
            roomId: chosenRoom.id,
            roomNumber: chosenRoom.number,
            roomName: chosenRoom.name,
          }
        : {}),
      guestName: guestName.trim() || 'Client',
      guestPhone: guestPhone.trim(),
      arrivalAt: arrivalIsoPreview,
      durationMinutes: totalMinutes,
      durationLabel: formatDurationFrench(totalMinutes),
      amount: displayedAmount,
      depositAmount: displayedDeposit,
      ...(notes.trim() ? { notes: notes.trim() } : {}),
      status: editingRes?.status || 'en_attente',
      source: editingRes?.source || 'local',
      createdAt: editingRes?.createdAt || new Date().toISOString(),
    };
    if (editingRes) {
      onUpdateReservation(payload);
      onNotify(`Réservation de ${payload.guestName} mise à jour.`);
    } else {
      onAddReservation(payload);
      onNotify(`Réservation enregistrée pour ${payload.guestName}.`);
    }
    setModalOpen(false);
  };

  const handleCopyPublicLink = async () => {
    const url = `${window.location.origin}${window.location.pathname}?reserver=1${
      settings.cloudHotelId ? `&h=${encodeURIComponent(settings.cloudHotelId)}` : ''
    }`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedLink(true);
      onNotify(
        settings.cloudHotelId
          ? 'Lien client en ligne copié !'
          : 'Lien client copié (connectez le cloud dans Réglages pour le partager sur d’autres téléphones).'
      );
      setTimeout(() => setCopiedLink(false), 2500);
    } catch {
      onNotify('Copie du lien impossible sur ce navigateur.', 'err');
    }
  };

  const openClientEditor = (client: AggregatedClient | null) => {
    setEditingClient(
      client || {
        phoneKey: '',
        phone: '',
        name: '',
        visits: 0,
        totalSpent: 0,
        lastVisitAt: new Date().toISOString(),
      }
    );
    setCName(client?.name || '');
    setCPhone(client?.phone || '');
    setCNotes(client?.notes || '');
    setCVip(Boolean(client?.vip));
    setCFlagged(Boolean(client?.flagged));
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="font-display text-xl sm:text-2xl font-semibold text-[#111827] tracking-tight">
          {subTab === 'reservations' ? 'Réservations' : 'Clients'}
        </h1>
        {subTab === 'reservations' ? (
          <button
            type="button"
            onClick={openNewModal}
            className="h-9 px-3 rounded-xl bg-[#111827] text-white text-xs font-semibold hover:bg-[#1F2937] inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Nouvelle</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => openClientEditor(null)}
            className="h-9 px-3 rounded-xl bg-[#111827] text-white text-xs font-semibold hover:bg-[#1F2937] inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Ajouter</span>
          </button>
        )}
      </div>

      {/* Sub-tabs */}
      <div className="grid grid-cols-2 sm:flex items-center gap-1 p-1 bg-[#EAECEF] rounded-xl w-full sm:w-fit">
        <button
          type="button"
          onClick={() => setSubTab('reservations')}
          className={`px-2.5 sm:px-3.5 py-2 sm:py-1.5 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-all ${
            subTab === 'reservations' ? 'bg-white text-[#111827] shadow-xs' : 'text-[#6B7280]'
          }`}
        >
          <CalendarClock className="w-3.5 h-3.5 shrink-0" />
          <span>Réservations ({activeReservations.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setSubTab('clients')}
          className={`px-2.5 sm:px-3.5 py-2 sm:py-1.5 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-all ${
            subTab === 'clients' ? 'bg-white text-[#111827] shadow-xs' : 'text-[#6B7280]'
          }`}
        >
          <Users className="w-3.5 h-3.5 shrink-0" />
          <span>Clients ({clients.length})</span>
        </button>
      </div>

      {subTab === 'reservations' ? (
        <>
          {/* Public client booking page banner */}
          <div className="bg-white border border-[#E5E7EB] rounded-xl p-3 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
            <p className="text-xs sm:text-sm font-semibold text-[#111827]">
              Réservation en ligne
              {settings.cloudHotelId && (
                <span className="ml-1.5 text-[11px] font-semibold text-[#059669]">· En ligne</span>
              )}
            </p>
            <div className="grid grid-cols-3 sm:flex items-center gap-1.5 sm:gap-2 shrink-0 w-full lg:w-auto">
              <button
                type="button"
                onClick={() => setQrOpen(true)}
                className="h-10 px-2 sm:px-3.5 rounded-xl bg-[#111827] text-white text-[11px] sm:text-xs font-semibold hover:bg-[#1F2937] inline-flex items-center justify-center gap-1 whitespace-nowrap"
              >
                <QrCode className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                <span>QR code</span>
              </button>
              <button
                type="button"
                onClick={handleCopyPublicLink}
                className="h-10 px-2 sm:px-3.5 rounded-xl bg-[#EFF6FF] border border-[#BFDBFE] text-[11px] sm:text-xs font-semibold text-[#1D4ED8] hover:bg-[#DBEAFE] inline-flex items-center justify-center gap-1 whitespace-nowrap"
              >
                {copiedLink ? <Check className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" /> : <Link2 className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />}
                <span>{copiedLink ? 'Copié' : 'Lien'}</span>
              </button>
              <button
                type="button"
                onClick={onOpenPublicPage}
                className="h-10 px-2 sm:px-3.5 rounded-xl bg-white border border-[#E5E7EB] text-[11px] sm:text-xs font-semibold text-[#111827] hover:bg-[#F6F7F9] inline-flex items-center justify-center gap-1 whitespace-nowrap"
              >
                <ExternalLink className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                <span>Voir</span>
              </button>
            </div>
          </div>

          {activeReservations.length === 0 ? (
            <div className="bg-white border border-[#E5E7EB] rounded-2xl p-10 text-center space-y-3">
              <CalendarClock className="w-8 h-8 text-[#9CA3AF] mx-auto" />
              <p className="font-display text-lg font-semibold text-[#111827]">
                Aucune réservation en attente
              </p>
              <p className="text-sm text-[#6B7280]">
                Notez les demandes reçues par appel ou WhatsApp pour préparer les chambres à temps.
              </p>
            </div>
          ) : (
            <div className="grid md:grid-cols-2 gap-3.5">
              {activeReservations.map((res) => {
                const isReady = res.status === 'prete';
                const hasPhone = Boolean(res.guestPhone && res.guestPhone.replace(/\D/g, '').length >= 6);
                const { paid, remaining } = getBalanceBreakdown(res.amount, res.depositAmount || 0);
                const conflict = findReservationConflict({
                  roomId: res.roomId,
                  arrivalAtIso: res.arrivalAt,
                  durationMinutes: res.durationMinutes,
                  excludeReservationId: res.id,
                  reservations,
                  stays,
                });
                const linkedRoom = res.roomId
                  ? rooms.find((r) => r.id === res.roomId)
                  : res.roomNumber
                  ? rooms.find((r) => r.number === res.roomNumber)
                  : undefined;
                const isAptRes = linkedRoom?.unitType === 'appartement';
                const unitFull = isAptRes ? 'Appartement' : 'Chambre';
                const unitShort = isAptRes ? 'Appart.' : 'Ch.';
                const waConfirm = `Bonjour ${res.guestName}, votre réservation à ${settings.hotelName} (${res.roomNumber ? `${unitFull} ${res.roomNumber}` : 'unité choisie'}, ${res.durationLabel}) pour ${formatTimeShort(res.arrivalAt)} est ${isReady ? 'prête ! Nous vous attendons.' : 'bien confirmée.'}`;

                return (
                  <article
                    key={res.id}
                    className={`bg-white border rounded-2xl p-4 space-y-3.5 ${
                      conflict
                        ? 'border-[#F59E0B] ring-1 ring-[#F59E0B]/30'
                        : isReady
                        ? 'border-[#059669]/40'
                        : 'border-[#E5E7EB]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="font-display text-lg font-bold text-[#111827] truncate">
                            {res.guestName}
                          </h2>
                          <span
                            className={`text-[11px] font-semibold shrink-0 ${
                              isReady ? 'text-[#059669]' : 'text-[#D97706]'
                            }`}
                          >
                            {isReady ? 'Prête' : 'À préparer'}
                          </span>
                          {res.source === 'public' && (
                            <span className="text-[10px] font-semibold text-[#2563EB]">
                              En ligne
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-[#4B5563] mt-0.5 tabular-nums">
                          Arrivée : <strong className="text-[#111827]">{formatDateTime(res.arrivalAt)}</strong> · {res.durationLabel}
                        </p>
                        <p className="text-xs text-[#6B7280] mt-0.5 tabular-nums">
                          {res.roomNumber ? `${unitShort} ${res.roomNumber} — ${res.roomName}` : 'Chambre à attribuer'} · {formatFCFA(res.amount)}
                          {paid > 0 && ` (Acompte ${formatFCFA(paid)} · Reste ${formatFCFA(remaining)})`}
                        </p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => openEditModal(res)}
                          title="Modifier la réservation"
                          className="w-8 h-8 rounded-lg flex items-center justify-center text-[#6B7280] hover:text-[#111827] hover:bg-[#F6F7F9]"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        {isManager &&
                          (confirmDeleteId === res.id ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  onDeleteReservation(res.id);
                                  setConfirmDeleteId(null);
                                  onNotify(`Réservation de ${res.guestName} supprimée.`);
                                }}
                                className="h-8 px-2 rounded-lg bg-[#DC2626] text-white text-[11px] font-semibold"
                              >
                                Oui
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="h-8 px-2 rounded-lg border border-[#E5E7EB] bg-white text-[11px] text-[#6B7280]"
                              >
                                Non
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(res.id)}
                              title="Supprimer la réservation"
                              className="w-8 h-8 rounded-lg flex items-center justify-center text-[#9CA3AF] hover:text-[#DC2626] hover:bg-[#FEF2F2]"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          ))}
                      </div>
                    </div>

                    {conflict && (
                      <div className="flex items-start gap-2 px-3 py-2 rounded-xl bg-[#FFFBEB] border border-[#FDE68A] text-[11px] text-[#92400E]">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#D97706]" />
                        <span>{conflict}</span>
                      </div>
                    )}

                    {res.notes && (
                      <p className="text-xs text-[#4B5563] bg-[#F6F7F9] rounded-xl px-3 py-2">
                        Note : {res.notes}
                      </p>
                    )}

                    <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2 pt-1.5 border-t border-[#F1F5F9]">
                      {(hasPhone || !isReady) && (
                        <div className="flex items-center gap-1.5">
                          {hasPhone && (
                            <>
                              <a
                                href={buildTelHref(res.guestPhone)}
                                className="flex-1 sm:flex-none h-10 sm:h-9 px-2.5 sm:px-3 rounded-xl sm:rounded-lg border border-[#E5E7EB] bg-[#F9FAFB] hover:bg-[#EFF1F5] text-xs font-semibold text-[#111827] inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                              >
                                <Phone className="w-3.5 h-3.5 text-[#2563EB] shrink-0" />
                                <span>Appeler</span>
                              </a>
                              <a
                                href={buildWhatsAppHref(res.guestPhone, waConfirm)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="flex-1 sm:flex-none h-10 sm:h-9 px-2.5 sm:px-3 rounded-xl sm:rounded-lg border border-[#BBF7D0] bg-[#F0FDF4] hover:bg-[#DCFCE7] text-xs font-semibold text-[#15803D] inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                              >
                                <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                                <span>WhatsApp</span>
                              </a>
                            </>
                          )}
                          {!isReady && (
                            <button
                              type="button"
                              onClick={() => {
                                onUpdateStatus(res.id, 'prete');
                                onNotify(`Chambre marquée prête pour ${res.guestName}.`);
                              }}
                              className="flex-1 sm:flex-none h-10 sm:h-9 px-2.5 sm:px-3 rounded-xl sm:rounded-lg border border-[#FDE68A] bg-[#FFFBEB] hover:bg-[#FEF3C7] text-xs font-semibold text-[#B45309] inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                            >
                              <Sparkles className="w-3.5 h-3.5 shrink-0" />
                              <span>Prête</span>
                            </button>
                          )}
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={() => onStartStayFromReservation(res)}
                        className="w-full sm:w-auto h-10 sm:h-9 px-3.5 rounded-xl sm:rounded-lg bg-[#111827] text-white hover:bg-[#1F2937] text-xs font-semibold inline-flex items-center justify-center gap-1.5 sm:ml-auto whitespace-nowrap"
                      >
                        <Play className="w-3.5 h-3.5 shrink-0" />
                        <span>Démarrer</span>
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </>
      ) : (
        /* CLIENTS DIRECTORY */
        <div className="space-y-3">
          <div className="relative max-w-md">
            <Search className="w-4 h-4 text-[#9CA3AF] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={clientSearch}
              onChange={(e) => setClientSearch(e.target.value)}
              placeholder="Rechercher par nom, téléphone ou note…"
              className="w-full h-10 pl-9 pr-3 rounded-xl bg-white border border-[#E5E7EB] text-sm"
            />
          </div>

          {filteredClients.length === 0 ? (
            <div className="bg-white border border-[#E5E7EB] rounded-2xl p-10 text-center">
              <p className="font-display text-lg font-semibold text-[#111827]">
                Aucun client enregistré
              </p>
              <p className="text-sm text-[#6B7280] mt-1">
                Dès que vous saisissez le numéro d’un client à l’entrée ou en réservation, sa fiche apparaît ici automatiquement.
              </p>
            </div>
          ) : (
            <div className="grid md:grid-cols-2 gap-3">
              {filteredClients.map((c) => (
                <article
                  key={c.phoneKey}
                  className={`bg-white border rounded-2xl p-4 flex items-start justify-between gap-3 ${
                    c.flagged ? 'border-[#FECACA] bg-[#FEF2F2]/40' : 'border-[#E5E7EB]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-display text-base font-bold text-[#111827] truncate">
                        {c.name}
                      </h3>
                      {c.vip && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#1D4ED8]">
                          <Star className="w-3 h-3 fill-[#2563EB] text-[#2563EB]" /> VIP
                        </span>
                      )}
                      {c.flagged && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#DC2626]">
                          <AlertTriangle className="w-3 h-3" /> À surveiller
                        </span>
                      )}
                    </div>
                    <p className="font-mono text-xs text-[#4B5563] mt-0.5 tabular-nums">{c.phone}</p>
                    <p className="text-[11px] text-[#6B7280] mt-1 tabular-nums">
                      {c.visits} visite{c.visits > 1 ? 's' : ''} · {formatFCFA(c.totalSpent)} dépensés
                    </p>
                    {c.notes && (
                      <p className="text-xs text-[#374151] mt-1.5 bg-[#F6F7F9] rounded-lg px-2.5 py-1.5">
                        {c.notes}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <a
                      href={buildWhatsAppHref(c.phone, `Bonjour ${c.name}, `)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-8 h-8 rounded-lg border border-[#BBF7D0] bg-[#F0FDF4] text-[#15803D] flex items-center justify-center"
                      title="WhatsApp"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                    </a>
                    <button
                      type="button"
                      onClick={() => openClientEditor(c)}
                      className="w-8 h-8 rounded-lg border border-[#E5E7EB] bg-white text-[#111827] hover:bg-[#F6F7F9] flex items-center justify-center"
                      title="Modifier la fiche client"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      {/* New / Edit reservation modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#111827]/45 backdrop-blur-xs p-0 sm:p-4 no-print"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md bg-white border border-[#E5E7EB] rounded-t-3xl sm:rounded-2xl shadow-2xl max-h-[90dvh] overflow-y-auto app-scroll pb-safe-modal">
            <div className="flex items-center justify-between px-6 py-4 border-b border-[#E5E7EB]">
              <h2 className="font-display text-xl font-semibold text-[#111827]">
                {editingRes ? 'Modifier la réservation' : 'Nouvelle réservation'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Fermer"
                className="w-9 h-9 rounded-lg flex items-center justify-center text-[#6B7280] hover:bg-[#F6F7F9]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              {conflictWarning && (
                <div className="flex items-start gap-2 px-3 py-2.5 rounded-xl bg-[#FFFBEB] border border-[#FDE68A] text-xs text-[#92400E]">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#D97706]" />
                  <span>{conflictWarning}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#374151] mb-1">Nom du client</label>
                  <input
                    value={guestName}
                    onChange={(e) => setGuestName(e.target.value)}
                    required
                    placeholder="Ex. Fatou Koné"
                    className="w-full h-10 px-3 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-sm text-[#111827]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#374151] mb-1">Téléphone / WhatsApp</label>
                  <input
                    type="tel"
                    inputMode="tel"
                    value={guestPhone}
                    onChange={(e) => setGuestPhone(e.target.value)}
                    placeholder="Ex. 2250700000000"
                    className="w-full h-10 px-3 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-sm font-mono text-[#111827]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#374151] mb-1">
                  Chambre ou appartement souhaité
                </label>
                <select
                  value={roomId}
                  onChange={(e) => {
                    setRoomId(e.target.value);
                    setCustomAmount('');
                  }}
                  className="w-full h-10 px-3 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-sm text-[#111827]"
                >
                  {rooms.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.unitType === 'appartement' ? 'Appart.' : 'Ch.'} {r.number} — {r.name} (
                      {r.unitType === 'appartement'
                        ? `${formatFCFA(r.rate12h ?? r.rateNight)} / 12 h`
                        : `${formatFCFA(r.rate1h)} / h`}
                      )
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#374151] mb-1">
                  Date et heure d’arrivée prévue
                </label>
                <input
                  type="datetime-local"
                  value={arrivalLocal}
                  onChange={(e) => setArrivalLocal(e.target.value)}
                  required
                  className="w-full h-10 px-3 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-sm font-mono text-[#111827]"
                />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div>
                  <label className="block text-xs font-medium text-[#374151] mb-1">Heures</label>
                  <input
                    type="number"
                    min={0}
                    max={72}
                    value={hours}
                    onChange={(e) => {
                      setHours(e.target.value);
                      setCustomAmount('');
                    }}
                    className="w-full h-10 px-2.5 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#374151] mb-1">Minutes</label>
                  <input
                    type="number"
                    min={0}
                    max={59}
                    step={5}
                    value={minutes}
                    onChange={(e) => {
                      setMinutes(e.target.value);
                      setCustomAmount('');
                    }}
                    className="w-full h-10 px-2.5 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#374151] mb-1">Prix</label>
                  <MoneyInput
                    value={customAmount !== '' ? customAmount : String(autoAmount)}
                    onValueChange={setCustomAmount}
                    className="w-full h-10 px-2.5 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-sm font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#374151] mb-1">Acompte</label>
                  <MoneyInput
                    value={depositAmount}
                    onValueChange={setDepositAmount}
                    className="w-full h-10 px-2.5 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-sm font-mono tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#374151] mb-1">
                  Note de préparation (facultatif)
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Ex. Allumer la clim, 2 serviettes propres…"
                  className="w-full h-10 px-3 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-sm text-[#111827]"
                />
              </div>

              <button
                type="submit"
                className="w-full h-11 rounded-xl bg-[#111827] text-white text-sm font-semibold hover:bg-[#1F2937]"
              >
                {editingRes ? 'Enregistrer les modifications' : 'Enregistrer la réservation'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Client profile edit modal */}
      {editingClient && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#111827]/45 backdrop-blur-xs p-0 sm:p-4 no-print"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!cPhone.trim() || !cName.trim()) return;
              onSaveClientProfile({
                id: safeId('cli'),
                phone: cPhone.trim(),
                name: cName.trim(),
                ...(cNotes.trim() ? { notes: cNotes.trim() } : {}),
                vip: cVip,
                flagged: cFlagged,
                updatedAt: new Date().toISOString(),
              });
              setEditingClient(null);
              onNotify(`Fiche client de ${cName.trim()} enregistrée.`);
            }}
            className="w-full max-w-md bg-white border border-[#E5E7EB] rounded-t-3xl sm:rounded-2xl shadow-2xl p-6 pb-safe-modal max-h-[90dvh] overflow-y-auto app-scroll space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-xl font-semibold text-[#111827]">
                Fiche client
              </h2>
              <button
                type="button"
                onClick={() => setEditingClient(null)}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-[#6B7280] hover:bg-[#F6F7F9]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#374151] mb-1">Nom</label>
              <input
                value={cName}
                onChange={(e) => setCName(e.target.value)}
                required
                className="w-full h-10 px-3 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#374151] mb-1">Téléphone / WhatsApp</label>
              <input
                type="tel"
                value={cPhone}
                onChange={(e) => setCPhone(e.target.value)}
                required
                className="w-full h-10 px-3 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#374151] mb-1">Notes</label>
              <textarea
                rows={2}
                value={cNotes}
                onChange={(e) => setCNotes(e.target.value)}
                placeholder="Ex. Préfère la chambre 201, clim froide…"
                className="w-full p-3 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-sm resize-none"
              />
            </div>
            <div className="flex items-center gap-5 text-xs">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={cVip}
                  onChange={(e) => setCVip(e.target.checked)}
                  className="rounded accent-[#2563EB]"
                />
                <span className="font-medium text-[#1D4ED8]">Client VIP</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={cFlagged}
                  onChange={(e) => setCFlagged(e.target.checked)}
                  className="rounded accent-[#DC2626]"
                />
                <span className="font-medium text-[#DC2626]">À surveiller (alerte entrée)</span>
              </label>
            </div>
            <button
              type="submit"
              className="w-full h-10 rounded-xl bg-[#111827] text-white text-sm font-semibold hover:bg-[#1F2937]"
            >
              Enregistrer la fiche
            </button>
          </form>
        </div>
      )}

      <BookingQrModal
        open={qrOpen}
        settings={settings}
        resolveUrl={resolveUrl}
        onClose={() => setQrOpen(false)}
      />
    </div>
  );
}
