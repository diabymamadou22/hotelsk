import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Clock,
  Copy,
  MapPin,
  MessageCircle,
  Phone,
  X,
} from 'lucide-react';
import {
  fetchPublicHotelCatalog,
  fetchPublicHotelGallery,
  submitPublicBookingRequest,
} from '../../lib/cloudSync';
import { formatDateTime, formatFCFA, safeId } from '../../lib/format';
import { BRAND_IMAGES } from '../../lib/seedData';
import {
  SimpleReservation,
  SimpleRoom,
  SimpleSettings,
  buildTelHref,
  buildWhatsAppHref,
  calculateRoomPrice,
  formatDurationFrench,
} from '../../lib/simpleStore';

function toLocalDatetimeInput(date: Date): string {
  const pad = (v: number) => String(v).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`;
}

export function PublicBookingPage({
  rooms,
  settings,
  cloudHotelIdParam,
  resolveUrl,
  onSaveLocalReservation,
  onExitToManager,
}: {
  rooms: SimpleRoom[];
  settings: SimpleSettings;
  cloudHotelIdParam?: string | null;
  resolveUrl: (url?: string) => string | undefined;
  onSaveLocalReservation: (res: SimpleReservation) => void;
  onExitToManager?: () => void;
}) {
  const [liveRooms, setLiveRooms] = useState<SimpleRoom[]>(rooms);
  const [liveMeta, setLiveMeta] = useState({
    hotelName: settings.hotelName,
    hotelPhone: settings.hotelPhone,
    hotelAddress: settings.hotelAddress,
  });
  const [loadingCloud, setLoadingCloud] = useState(Boolean(cloudHotelIdParam));
  const [usingCloud, setUsingCloud] = useState(false);
  const [publicGalleryMap, setPublicGalleryMap] = useState<Record<string, string>>({});

  const [selectedRoom, setSelectedRoom] = useState<SimpleRoom | null>(null);
  const [guestName, setGuestName] = useState('');
  const [guestPhone, setGuestPhone] = useState('');
  const [arrivalLocal, setArrivalLocal] = useState(() =>
    toLocalDatetimeInput(new Date(Date.now() + 60 * 60 * 1000))
  );
  const [hours, setHours] = useState('2');
  const [minutes, setMinutes] = useState('0');
  const [notes, setNotes] = useState('');
  const [sentMessage, setSentMessage] = useState<string | null>(null);
  const [sentOnline, setSentOnline] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [copied, setCopied] = useState(false);

  // Sync local prop changes when not overridden by cloud
  useEffect(() => {
    if (!usingCloud) {
      setLiveRooms(rooms);
      setLiveMeta({
        hotelName: settings.hotelName,
        hotelPhone: settings.hotelPhone,
        hotelAddress: settings.hotelAddress,
      });
    }
  }, [rooms, settings, usingCloud]);

  // Load real live catalog from Firestore when URL has ?h={hotelId}
  useEffect(() => {
    if (!cloudHotelIdParam) {
      setLoadingCloud(false);
      return;
    }
    let active = true;
    setLoadingCloud(true);
    Promise.all([
      fetchPublicHotelCatalog(cloudHotelIdParam),
      fetchPublicHotelGallery(cloudHotelIdParam),
    ])
      .then(([data, galleryMap]) => {
        if (!active) return;
        if (galleryMap && Object.keys(galleryMap).length > 0) {
          setPublicGalleryMap(galleryMap);
        }
        if (data && data.rooms.length > 0) {
          setLiveRooms(data.rooms);
          setLiveMeta({
            hotelName: data.hotelName,
            hotelPhone: data.hotelPhone,
            hotelAddress: data.hotelAddress,
          });
          setUsingCloud(true);
        }
      })
      .catch(() => {
        // Fallback gracefully to local rooms
      })
      .finally(() => {
        if (active) setLoadingCloud(false);
      });
    return () => {
      active = false;
    };
  }, [cloudHotelIdParam]);

  const resolvePublicRoomImage = (url?: string): string => {
    if (!url) return BRAND_IMAGES.chambreAmbre;
    if (url.startsWith('custom-img:') && publicGalleryMap[url]) {
      return publicGalleryMap[url];
    }
    return resolveUrl(url) || BRAND_IMAGES.chambreAmbre;
  };

  const logoSrc = usingCloud ? undefined : resolveUrl(settings.receiptLogoUrl);
  const totalMinutes = Math.max(
    30,
    Math.max(0, Number(hours) || 0) * 60 + Math.max(0, Number(minutes) || 0)
  );
  const estAmount = calculateRoomPrice(selectedRoom || undefined, totalMinutes);
  const hotelHasPhone = Boolean(
    liveMeta.hotelPhone && liveMeta.hotelPhone.replace(/\D/g, '').length >= 6
  );

  const openRoom = (room: SimpleRoom) => {
    setSelectedRoom(room);
    setGuestName('');
    setGuestPhone('');
    setArrivalLocal(toLocalDatetimeInput(new Date(Date.now() + 60 * 60 * 1000)));
    setHours('2');
    setMinutes('0');
    setNotes('');
    setSentMessage(null);
    setSentOnline(false);
  };

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRoom) return;
    setSubmitting(true);
    const arrivalDate = new Date(arrivalLocal);
    const isoArrival = isNaN(arrivalDate.getTime())
      ? new Date(Date.now() + 60 * 60 * 1000).toISOString()
      : arrivalDate.toISOString();
    const durationLabel = formatDurationFrench(totalMinutes);

    const newRes: SimpleReservation = {
      id: safeId('res'),
      roomId: selectedRoom.id,
      roomNumber: selectedRoom.number,
      roomName: selectedRoom.name,
      guestName: guestName.trim() || 'Client',
      guestPhone: guestPhone.trim(),
      arrivalAt: isoArrival,
      durationMinutes: totalMinutes,
      durationLabel,
      amount: estAmount,
      ...(notes.trim() ? { notes: notes.trim() } : {}),
      status: 'en_attente',
      source: usingCloud ? 'public' : 'local',
      createdAt: new Date().toISOString(),
    };

    let deliveredOnline = false;
    if (cloudHotelIdParam) {
      try {
        await submitPublicBookingRequest(cloudHotelIdParam, newRes);
        deliveredOnline = true;
      } catch {
        deliveredOnline = false;
      }
    }
    if (!deliveredOnline) {
      onSaveLocalReservation(newRes);
    }

    const msg = [
      `Bonjour ${liveMeta.hotelName}, je souhaite réserver une chambre :`,
      `• Chambre : ${selectedRoom.number} — ${selectedRoom.name}`,
      `• Nom : ${guestName.trim() || 'Client'}`,
      guestPhone.trim() ? `• Téléphone : ${guestPhone.trim()}` : '',
      `• Arrivée : ${formatDateTime(isoArrival)}`,
      `• Durée : ${durationLabel} (estimé : ${formatFCFA(estAmount)})`,
      notes.trim() ? `• Note : ${notes.trim()}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    setSentOnline(deliveredOnline);
    setSentMessage(msg);
    setSubmitting(false);
  };

  const handleCopy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div className="h-[100dvh] w-full bg-[#0B0D11] text-[#F8F6F1] flex flex-col overflow-hidden relative">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 h-72 bg-[radial-gradient(ellipse_at_top,rgba(214,180,120,0.14),transparent_70%)]"
      />
      <header className="relative shrink-0 z-30 pt-safe px-safe bg-[#0D1016]/90 backdrop-blur-md border-b border-white/10">
        <div className="max-w-5xl h-14 sm:h-16 mx-auto px-4 sm:px-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {logoSrc ? (
              <img
                src={logoSrc}
                alt={liveMeta.hotelName}
                referrerPolicy="no-referrer"
                className="h-8 w-auto object-contain shrink-0 rounded-md"
              />
            ) : (
              <div className="w-9 h-9 rounded-full p-0.5 border border-[#D6B478]/40 bg-[#14171E] shrink-0">
                <img
                  src="/pwa-192x192.png"
                  alt={liveMeta.hotelName}
                  className="w-full h-full rounded-full object-cover"
                />
              </div>
            )}
            <span className="font-display text-xl sm:text-2xl font-bold tracking-tight text-[#F8F6F1] truncate">
              {liveMeta.hotelName}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {hotelHasPhone && (
              <a
                href={buildTelHref(liveMeta.hotelPhone)}
                className="h-9 px-3.5 rounded-xl bg-[#E3C58E] text-[#0B0D11] text-xs font-bold hover:bg-[#ECD3A3] inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Phone className="w-3.5 h-3.5" />
                <span>Appeler</span>
              </a>
            )}
            {onExitToManager && (
              <button
                type="button"
                onClick={onExitToManager}
                className="h-9 px-3 rounded-xl border border-white/15 bg-white/[0.06] text-xs font-medium text-[#E5E0D8] hover:bg-white/10 inline-flex items-center gap-1 whitespace-nowrap"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Gérant</span>
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="relative flex-1 min-h-0 overflow-y-auto app-scroll px-safe pb-safe w-full">
        <div className="max-w-5xl w-full mx-auto px-3 sm:px-5 py-5 sm:py-7 space-y-5">
        <section className="space-y-1.5">
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#F8F6F1] tracking-tight">
            Réserver une chambre
          </h1>
          {(liveMeta.hotelAddress || liveMeta.hotelPhone) && (
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 pt-1 text-xs text-[#B8AEA0]">
              {liveMeta.hotelAddress && (
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-[#D6B478]" />
                  <span>{liveMeta.hotelAddress}</span>
                </span>
              )}
              {liveMeta.hotelPhone && (
                <span className="inline-flex items-center gap-1.5 font-mono">
                  <Phone className="w-3.5 h-3.5 text-[#D6B478]" />
                  <span>{liveMeta.hotelPhone}</span>
                </span>
              )}
            </div>
          )}
        </section>

        {loadingCloud ? (
          <div className="bg-[#14171E] border border-white/10 rounded-2xl p-10 text-center text-sm text-[#B8AEA0]">
            Chargement des chambres et tarifs en direct…
          </div>
        ) : (
          <section className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {liveRooms
              .filter((r) => r.status !== 'maintenance')
              .map((room) => {
                const isFree = room.status === 'libre';
                return (
                  <article
                    key={room.id}
                    className="bg-[#14171E] border border-white/10 rounded-2xl overflow-hidden shadow-[0_18px_40px_rgba(0,0,0,0.35)] flex flex-col"
                  >
                    <div className="aspect-[16/10] bg-[#1C2029] overflow-hidden">
                      <img
                        src={resolvePublicRoomImage(room.imageUrl)}
                        alt={room.name}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="p-4 flex-1 flex flex-col justify-between gap-4">
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <h2 className="font-display text-xl font-bold text-[#F8F6F1] leading-tight">
                            Ch. {room.number} · {room.name}
                          </h2>
                          <span
                            className={`text-[11px] font-semibold shrink-0 ${
                              isFree ? 'text-[#4ADE80]' : 'text-[#FCD34D]'
                            }`}
                          >
                            {isFree ? 'Libre' : 'Sur demande'}
                          </span>
                        </div>
                        <p className="text-xs text-[#9B9488] mt-1">{room.category}</p>
                        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 mt-3 text-xs tabular-nums">
                          <span className="font-mono text-base font-bold text-[#E3C58E]">
                            {formatFCFA(room.rate1h)} / h
                          </span>
                          <span className="text-[#9B9488]">2 h : {formatFCFA(room.rate2h)}</span>
                          <span className="text-[#9B9488]">Nuitée : {formatFCFA(room.rateNight)}</span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => openRoom(room)}
                        className="w-full h-11 rounded-xl bg-[#E3C58E] text-[#0B0D11] text-sm font-bold hover:bg-[#ECD3A3] transition-colors"
                      >
                        {isFree ? 'Réserver cette chambre' : 'Demander un créneau'}
                      </button>
                    </div>
                  </article>
                );
              })}
          </section>
        )}
        </div>
      </main>

      {selectedRoom && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#0B0D11]/75 backdrop-blur-sm p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md bg-[#14171E] border border-white/10 rounded-t-3xl sm:rounded-2xl shadow-2xl max-h-[90dvh] overflow-y-auto app-scroll pb-safe-modal text-[#F8F6F1]">
            <div className="flex items-center justify-between px-5 py-4 border-b border-white/10">
              <div className="min-w-0">
                <h2 className="font-display text-xl font-semibold text-[#F8F6F1] truncate">
                  Chambre {selectedRoom.number} · {selectedRoom.name}
                </h2>
                <p className="text-xs text-[#E3C58E] font-mono tabular-nums">
                  {formatFCFA(selectedRoom.rate1h)} / heure
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedRoom(null)}
                aria-label="Fermer"
                className="w-9 h-9 rounded-xl flex items-center justify-center text-[#B8AEA0] hover:text-[#F8F6F1] hover:bg-white/10"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {sentMessage ? (
              <div className="p-6 space-y-4">
                <div className="rounded-2xl bg-[#16A34A]/15 border border-[#22C55E]/30 p-4 text-center space-y-1">
                  <p className="font-display text-lg font-bold text-[#86EFAC]">
                    {sentOnline ? 'Demande reçue par l’hôtel !' : 'Demande prête à envoyer'}
                  </p>
                  <p className="text-xs text-[#BBF7D0]/90">
                    {sentOnline
                      ? 'Vous pouvez aussi envoyer ce récapitulatif sur WhatsApp pour confirmation immédiate.'
                      : 'Envoyez ce message pour que l’équipe prépare votre chambre avant votre arrivée.'}
                  </p>
                </div>
                <pre className="whitespace-pre-wrap font-sans text-xs text-[#E5E0D8] bg-[#1C2029] border border-white/10 rounded-xl p-3.5 leading-relaxed">
                  {sentMessage}
                </pre>
                {hotelHasPhone ? (
                  <a
                    href={buildWhatsAppHref(liveMeta.hotelPhone, sentMessage)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full h-11 rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
                  >
                    <MessageCircle className="w-4 h-4" />
                    <span>Envoyer sur WhatsApp</span>
                  </a>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleCopy(sentMessage)}
                    className="w-full h-11 rounded-xl bg-[#E3C58E] text-[#0B0D11] text-sm font-bold inline-flex items-center justify-center gap-2 hover:bg-[#ECD3A3]"
                  >
                    {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                    <span>{copied ? 'Message copié' : 'Copier ma demande'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSelectedRoom(null)}
                  className="w-full h-9 text-xs font-medium text-[#B8AEA0] hover:text-[#F8F6F1]"
                >
                  Fermer
                </button>
              </div>
            ) : (
              <form onSubmit={handleConfirm} className="p-5 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[#C7B89C] mb-1">
                      Votre nom
                    </label>
                    <input
                      value={guestName}
                      onChange={(e) => setGuestName(e.target.value)}
                      required
                      placeholder="Ex. Kouassi Yao"
                      className="w-full h-10 px-3 rounded-xl bg-[#1C2029] border border-white/10 text-sm text-[#F8F6F1] placeholder:text-[#6B7280] focus:border-[#D6B478] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#C7B89C] mb-1">
                      Votre WhatsApp
                    </label>
                    <input
                      type="tel"
                      inputMode="tel"
                      value={guestPhone}
                      onChange={(e) => setGuestPhone(e.target.value)}
                      required
                      placeholder="Ex. 2250700000000"
                      className="w-full h-10 px-3 rounded-xl bg-[#1C2029] border border-white/10 text-sm font-mono text-[#F8F6F1] placeholder:text-[#6B7280] focus:border-[#D6B478] focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#C7B89C] mb-1">
                    Date et heure d’arrivée
                  </label>
                  <input
                    type="datetime-local"
                    value={arrivalLocal}
                    onChange={(e) => setArrivalLocal(e.target.value)}
                    required
                    className="w-full h-10 px-3 rounded-xl bg-[#1C2029] border border-white/10 text-sm font-mono text-[#F8F6F1] [color-scheme:dark] focus:border-[#D6B478] focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[#C7B89C] mb-1">Heures</label>
                    <input
                      type="number"
                      min={0}
                      max={48}
                      value={hours}
                      onChange={(e) => setHours(e.target.value)}
                      className="w-full h-10 px-3 rounded-xl bg-[#1C2029] border border-white/10 text-sm font-mono text-[#F8F6F1] focus:border-[#D6B478] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#C7B89C] mb-1">Minutes</label>
                    <input
                      type="number"
                      min={0}
                      max={55}
                      step={5}
                      value={minutes}
                      onChange={(e) => setMinutes(e.target.value)}
                      className="w-full h-10 px-3 rounded-xl bg-[#1C2029] border border-white/10 text-sm font-mono text-[#F8F6F1] focus:border-[#D6B478] focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#C7B89C] mb-1">
                    Préparation souhaitée (facultatif)
                  </label>
                  <input
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Ex. Allumer la clim, 2 serviettes…"
                    className="w-full h-10 px-3 rounded-xl bg-[#1C2029] border border-white/10 text-sm text-[#F8F6F1] placeholder:text-[#6B7280] focus:border-[#D6B478] focus:outline-none"
                  />
                </div>

                <div className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-[#D6B478]/12 border border-[#D6B478]/35 tabular-nums">
                  <span className="text-xs font-medium text-[#F3DFB8] inline-flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-[#D6B478]" />
                    <span>{formatDurationFrench(totalMinutes)}</span>
                  </span>
                  <span className="font-mono text-base font-bold text-[#E3C58E]">
                    {formatFCFA(estAmount)}
                  </span>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full h-11 rounded-xl bg-[#E3C58E] text-[#0B0D11] text-sm font-bold hover:bg-[#ECD3A3] disabled:opacity-50 transition-colors"
                >
                  {submitting ? 'Envoi…' : 'Confirmer et continuer vers WhatsApp'}
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
