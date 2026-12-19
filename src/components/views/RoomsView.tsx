import React, { useMemo, useRef, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Clock, ImagePlus, Plus, Trash2, Upload, Wine, Wrench, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { formatFCFA, getCountdown, getRoomPackageRate } from '../../lib/format';
import { SUITE_GALLERY } from '../../lib/seedData';
import { CustomGalleryImage } from '../../lib/customGallery';
import { ROOM_STATUS_LABELS, Room, RoomStatus } from '../../types';
import { EmptyState, LuxuryImage, Modal, SectionHeader } from '../ui/Shared';

const STATUS_FILTER: { id: 'all' | RoomStatus; label: string }[] = [
  { id: 'all', label: 'Toutes' },
  { id: 'libre', label: 'Libres' },
  { id: 'occupee', label: 'Occupées' },
  { id: 'a_nettoyer', label: 'À nettoyer' },
  { id: 'reservee', label: 'Réservées' },
  { id: 'maintenance', label: 'Maintenance' },
];

type RoomsTab = 'planning' | 'gallery';
type GalleryFilter = 'all' | 'imagen' | 'custom';

interface UnifiedGalleryItem {
  id: string;
  label: string;
  category: string;
  description?: string;
  refUrl: string;
  source: 'imagen' | 'custom';
  customEntry?: CustomGalleryImage;
}

export function RoomsView() {
  const {
    rooms,
    reservations,
    stockItems,
    nowMs,
    profile,
    customImages,
    uploadCustomImages,
    deleteCustomImage,
    assignRoomImage,
    setQuickReserveOpen,
    setPreselectedRoomId,
    setRoute,
    extendReservation,
    addMinibarToReservation,
    updateRoomStatus,
    createStaffTask,
  } = useApp();

  const [activeTab, setActiveTab] = useState<RoomsTab>('planning');
  const [filter, setFilter] = useState<'all' | RoomStatus>('all');
  const [selectedRoom, setSelectedRoom] = useState<Room | null>(null);
  const [minibarItemId, setMinibarItemId] = useState('');
  const [minibarQty, setMinibarQty] = useState(1);

  // Gallery state
  const [galleryFilter, setGalleryFilter] = useState<GalleryFilter>('all');
  const [dragActive, setDragActive] = useState(false);
  const [assignTargets, setAssignTargets] = useState<Record<string, string>>({});
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [uploading, setUploading] = useState(false);

  const galleryFileInputRef = useRef<HTMLInputElement | null>(null);
  const roomFileInputRef = useRef<HTMLInputElement | null>(null);

  const isHousekeeping = profile?.role === 'menage';

  const filtered = useMemo(
    () => (filter === 'all' ? rooms : rooms.filter((r) => r.status === filter)),
    [rooms, filter]
  );

  const minibarProducts = useMemo(
    () => stockItems.filter((s) => s.salePrice > 0 && s.quantity > 0),
    [stockItems]
  );

  const galleryItems = useMemo<UnifiedGalleryItem[]>(() => {
    const customList: UnifiedGalleryItem[] = customImages.map((img) => ({
      id: img.id,
      label: img.label,
      category: img.category,
      refUrl: img.ref,
      source: 'custom',
      customEntry: img,
    }));
    const imagenList: UnifiedGalleryItem[] = SUITE_GALLERY.map((preset) => ({
      id: preset.id,
      label: preset.label,
      category: preset.category,
      description: preset.description,
      refUrl: preset.url,
      source: 'imagen',
    }));
    if (galleryFilter === 'custom') return customList;
    if (galleryFilter === 'imagen') return imagenList;
    return [...customList, ...imagenList];
  }, [customImages, galleryFilter]);

  const activeResFor = (room: Room) =>
    reservations.find((r) => r.roomId === room.id && (r.status === 'en_cours' || r.status === 'reservee'));

  const statusTextColor = (status: RoomStatus) => {
    switch (status) {
      case 'libre':
        return 'text-[#3FA678]';
      case 'occupee':
        return 'text-[#D4AF6A]';
      case 'a_nettoyer':
      case 'en_nettoyage':
        return 'text-[#D99B43]';
      case 'maintenance':
        return 'text-[#C85A53]';
      case 'reservee':
        return 'text-[#F5F2EB]';
    }
  };

  const handleGalleryUpload = async (files: FileList | File[] | null) => {
    if (!files || files.length === 0) return;
    setUploading(true);
    try {
      await uploadCustomImages(files, 'Mes images');
    } finally {
      setUploading(false);
      if (galleryFileInputRef.current) galleryFileInputRef.current.value = '';
    }
  };

  const handleRoomDirectUpload = async (files: FileList | null) => {
    if (!files || files.length === 0 || !selectedRoom) return;
    setUploading(true);
    try {
      const created = await uploadCustomImages(files, selectedRoom.category);
      if (created[0]) {
        await assignRoomImage(selectedRoom, created[0].ref);
        setSelectedRoom({ ...selectedRoom, imageUrl: created[0].ref });
      }
    } finally {
      setUploading(false);
      if (roomFileInputRef.current) roomFileInputRef.current.value = '';
    }
  };

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragActive(false);
    await handleGalleryUpload(e.dataTransfer.files);
  };

  const selectedRes = selectedRoom ? activeResFor(selectedRoom) : undefined;
  const activeLightboxItem = lightboxIndex !== null ? galleryItems[lightboxIndex] : null;

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Chambres & suites"
        subtitle={`${rooms.length} unités · ${SUITE_GALLERY.length + customImages.length} visuels disponibles dans la galerie`}
        action={
          <div className="flex flex-wrap items-center gap-2.5">
            {!isHousekeeping && (
              <button
                type="button"
                onClick={() => {
                  setActiveTab('gallery');
                  setTimeout(() => galleryFileInputRef.current?.click(), 50);
                }}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-[#D4AF6A]/40 text-[#E4C585] text-xs font-medium hover:bg-[#D4AF6A]/10 transition-colors whitespace-nowrap"
              >
                <ImagePlus className="w-4 h-4" />
                <span>Charger mes images</span>
              </button>
            )}
            {!isHousekeeping && (
              <button
                type="button"
                onClick={() => {
                  setPreselectedRoomId(null);
                  setQuickReserveOpen(true);
                }}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#D4AF6A] text-[#0B0B0D] text-xs font-semibold hover:bg-[#E4C585] transition-colors whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                <span>Check-in express</span>
              </button>
            )}
          </div>
        }
      />

      {/* Primary view switcher: Planning vs Galerie */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-[#131317] border border-white/8 rounded-xl w-fit">
          <button
            type="button"
            onClick={() => setActiveTab('planning')}
            className={`px-4 py-2 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
              activeTab === 'planning' ? 'bg-[#D4AF6A] text-[#0B0B0D]' : 'text-[#A6A095] hover:text-[#F5F2EB]'
            }`}
          >
            Planning chambres
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('gallery')}
            className={`px-4 py-2 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
              activeTab === 'gallery' ? 'bg-[#D4AF6A] text-[#0B0B0D]' : 'text-[#A6A095] hover:text-[#F5F2EB]'
            }`}
          >
            Galerie des suites
          </button>
        </div>

        {activeTab === 'planning' ? (
          <div className="flex flex-wrap items-center gap-1 p-1 bg-[#131317] border border-white/8 rounded-xl w-fit max-w-full overflow-x-auto">
            {STATUS_FILTER.map((tab) => {
              const active = filter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={`px-3.5 py-2 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                    active ? 'bg-white/10 text-[#F5F2EB]' : 'text-[#A6A095] hover:text-[#F5F2EB]'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-1 p-1 bg-[#131317] border border-white/8 rounded-xl w-fit">
            {([
              { id: 'all', label: `Toutes (${SUITE_GALLERY.length + customImages.length})` },
              { id: 'imagen', label: `Studio Imagen (${SUITE_GALLERY.length})` },
              { id: 'custom', label: `Mes images (${customImages.length})` },
            ] as const).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setGalleryFilter(tab.id)}
                className={`px-3.5 py-2 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                  galleryFilter === tab.id ? 'bg-white/10 text-[#F5F2EB]' : 'text-[#A6A095] hover:text-[#F5F2EB]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Hidden multi-file uploader for gallery */}
      <input
        ref={galleryFileInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => handleGalleryUpload(e.target.files)}
      />

      {activeTab === 'planning' ? (
        filtered.length === 0 ? (
          <EmptyState
            title="Aucune chambre dans ce filtre"
            description="Modifiez le filtre de statut pour afficher l’ensemble de vos chambres et suites."
            actionLabel="Afficher toutes"
            onAction={() => setFilter('all')}
          />
        ) : (
          <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-5">
            {filtered.map((room) => {
              const res = activeResFor(room);
              const cd = res && res.status === 'en_cours' ? getCountdown(res.expectedCheckOutTime, nowMs) : null;
              return (
                <div
                  key={room.id}
                  onClick={() => setSelectedRoom(room)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') setSelectedRoom(room);
                  }}
                  className="group bg-[#131317] border border-white/8 hover:border-[#D4AF6A]/40 rounded-2xl overflow-hidden text-left transition-colors cursor-pointer flex flex-col"
                >
                  <div className="relative aspect-[4/3] overflow-hidden bg-[#1A1A20]">
                    <LuxuryImage
                      src={room.imageUrl}
                      alt={room.name}
                      className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#131317] via-[#131317]/20 to-transparent" />
                    <div className="absolute bottom-3 left-4 right-4 flex items-end justify-between gap-2">
                      <span className="font-mono text-xl text-[#F5F2EB] tabular-nums">{room.number}</span>
                      <span className={`text-xs font-medium ${statusTextColor(room.status)}`}>
                        {ROOM_STATUS_LABELS[room.status]}
                      </span>
                    </div>
                  </div>

                  <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                    <div>
                      <h3 className="font-display text-xl text-[#F5F2EB] leading-snug">{room.name}</h3>
                      <p className="text-xs text-[#A6A095] mt-0.5">
                        {room.category} · {room.wing}
                      </p>
                    </div>

                    {cd ? (
                      <div className="pt-3 border-t border-white/8 flex items-center justify-between gap-2">
                        <span className="text-xs text-[#A6A095] truncate">{res?.customerName}</span>
                        <span
                          className={`inline-flex items-center gap-1 font-mono text-xs tabular-nums shrink-0 ${
                            cd.isOverdue ? 'text-[#C85A53]' : cd.isWarning ? 'text-[#D99B43]' : 'text-[#E4C585]'
                          }`}
                        >
                          <Clock className="w-3 h-3" />
                          {cd.label}
                        </span>
                      </div>
                    ) : (
                      <div className="pt-3 border-t border-white/8 flex items-center justify-between gap-2 text-xs tabular-nums">
                        <span className="text-[#A6A095]">2 h / nuit</span>
                        <span className="font-mono text-[#D4AF6A]">
                          {formatFCFA(room.rate2h)} / {formatFCFA(room.rateFullNight)}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : (
        /* Galerie visuelle des suites + import personnel */
        <div className="space-y-6">
          {/* Drag & drop / upload zone */}
          {!isHousekeeping && (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={handleDrop}
              className={`rounded-2xl border border-dashed p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition-colors ${
                dragActive
                  ? 'border-[#D4AF6A] bg-[#D4AF6A]/10'
                  : 'border-white/15 bg-[#131317] hover:border-[#D4AF6A]/40'
              }`}
            >
              <div className="flex items-start gap-4">
                <div className="w-11 h-11 rounded-xl bg-[#D4AF6A]/12 border border-[#D4AF6A]/25 flex items-center justify-center text-[#D4AF6A] shrink-0">
                  <Upload className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="font-display text-2xl text-[#F5F2EB] leading-tight">
                    Importer vos propres photos
                  </h2>
                  <p className="text-xs text-[#A6A095] mt-1 max-w-xl leading-relaxed">
                    Glissez-déposez ou sélectionnez vos photos JPG, PNG ou WebP depuis votre ordinateur ou téléphone. Elles sont enregistrées localement (mode hors-ligne inclus) et prêtes à être assignées à chaque suite.
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={uploading}
                onClick={() => galleryFileInputRef.current?.click()}
                className="px-5 py-2.5 rounded-lg bg-[#D4AF6A] text-[#0B0B0D] text-xs font-semibold hover:bg-[#E4C585] disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                {uploading ? 'Chargement…' : 'Sélectionner des fichiers'}
              </button>
            </div>
          )}

          {galleryItems.length === 0 ? (
            <EmptyState
              title="Aucune image importée"
              description="Chargez vos propres photographies de chambres depuis votre appareil pour les associer à vos suites."
              actionLabel="Importer des photos"
              onAction={() => galleryFileInputRef.current?.click()}
            />
          ) : (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {galleryItems.map((item, idx) => {
                const defaultRoomId = assignTargets[item.id] || rooms[0]?.id || '';
                const assignedRooms = rooms.filter((r) => r.imageUrl === item.refUrl);

                return (
                  <div
                    key={item.id}
                    className="bg-[#131317] border border-white/8 rounded-2xl overflow-hidden flex flex-col"
                  >
                    <button
                      type="button"
                      onClick={() => setLightboxIndex(idx)}
                      className="relative aspect-[4/3] overflow-hidden bg-[#1A1A20] group text-left"
                    >
                      <LuxuryImage
                        src={item.refUrl}
                        alt={item.label}
                        className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-[#131317]/90 via-transparent to-transparent" />
                      <div className="absolute bottom-3 left-4 right-4 flex items-end justify-between gap-2">
                        <span className="text-xs text-[#F5F2EB]/90 truncate">
                          {item.source === 'custom' ? 'Importée' : 'Studio Imagen'} · {item.category}
                        </span>
                      </div>
                    </button>

                    <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="font-display text-xl text-[#F5F2EB] leading-snug">{item.label}</h3>
                          {item.customEntry && !isHousekeeping && (
                            <button
                              type="button"
                              onClick={() => deleteCustomImage(item.customEntry!)}
                              className="p-1.5 text-[#A6A095] hover:text-[#C85A53] transition-colors shrink-0"
                              aria-label="Supprimer cette image"
                              title="Supprimer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                        {item.description && (
                          <p className="text-xs text-[#A6A095] mt-1 leading-relaxed">{item.description}</p>
                        )}
                        {assignedRooms.length > 0 && (
                          <p className="text-[11px] text-[#D4AF6A] mt-2">
                            Utilisée par : {assignedRooms.map((r) => `Ch. ${r.number}`).join(', ')}
                          </p>
                        )}
                      </div>

                      {!isHousekeeping && rooms.length > 0 && (
                        <div className="pt-3 border-t border-white/8 flex items-center gap-2">
                          <select
                            value={defaultRoomId}
                            onChange={(e) =>
                              setAssignTargets((prev) => ({ ...prev, [item.id]: e.target.value }))
                            }
                            className="flex-1 h-9 px-2.5 rounded-lg bg-[#0B0B0D] border border-white/12 text-xs text-[#F5F2EB] min-w-0"
                          >
                            {rooms.map((r) => (
                              <option key={r.id} value={r.id}>
                                Ch. {r.number} — {r.name}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={async () => {
                              const room = rooms.find((r) => r.id === defaultRoomId);
                              if (room) await assignRoomImage(room, item.refUrl);
                            }}
                            className="h-9 px-3.5 rounded-lg border border-[#D4AF6A]/45 text-xs font-medium text-[#E4C585] hover:bg-[#D4AF6A]/10 whitespace-nowrap shrink-0"
                          >
                            Appliquer
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Fullscreen Lightbox Modal for gallery preview */}
      {activeLightboxItem && lightboxIndex !== null && (
        <div
          className="fixed inset-0 z-50 bg-black/92 backdrop-blur-sm flex items-center justify-center p-4 no-print"
          role="dialog"
          aria-modal="true"
        >
          <button
            type="button"
            onClick={() => setLightboxIndex(null)}
            className="absolute top-4 right-4 min-w-[44px] min-h-[44px] rounded-full bg-white/10 text-[#F5F2EB] flex items-center justify-center hover:bg-white/20"
            aria-label="Fermer l’aperçu"
          >
            <X className="w-5 h-5" />
          </button>

          {galleryItems.length > 1 && (
            <>
              <button
                type="button"
                onClick={() =>
                  setLightboxIndex((lightboxIndex - 1 + galleryItems.length) % galleryItems.length)
                }
                className="absolute left-3 sm:left-6 min-w-[44px] min-h-[44px] rounded-full bg-white/10 text-[#F5F2EB] flex items-center justify-center hover:bg-white/20"
                aria-label="Image précédente"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
              <button
                type="button"
                onClick={() => setLightboxIndex((lightboxIndex + 1) % galleryItems.length)}
                className="absolute right-3 sm:right-6 min-w-[44px] min-h-[44px] rounded-full bg-white/10 text-[#F5F2EB] flex items-center justify-center hover:bg-white/20"
                aria-label="Image suivante"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            </>
          )}

          <div className="max-w-4xl w-full space-y-4">
            <div className="rounded-2xl overflow-hidden border border-white/10 bg-[#131317] aspect-[4/3] max-h-[72vh] mx-auto">
              <LuxuryImage
                src={activeLightboxItem.refUrl}
                alt={activeLightboxItem.label}
                className="w-full h-full object-cover"
              />
            </div>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-2">
              <div>
                <h3 className="font-display text-2xl text-[#F5F2EB]">{activeLightboxItem.label}</h3>
                <p className="text-xs text-[#A6A095]">
                  {activeLightboxItem.source === 'custom' ? 'Photo importée' : 'Studio Imagen'} ·{' '}
                  {activeLightboxItem.category}
                  {activeLightboxItem.description ? ` · ${activeLightboxItem.description}` : ''}
                </p>
              </div>
              {!isHousekeeping && rooms.length > 0 && (
                <div className="flex items-center gap-2 shrink-0">
                  <select
                    value={assignTargets[activeLightboxItem.id] || rooms[0]?.id || ''}
                    onChange={(e) =>
                      setAssignTargets((prev) => ({
                        ...prev,
                        [activeLightboxItem.id]: e.target.value,
                      }))
                    }
                    className="h-10 px-3 rounded-lg bg-[#131317] border border-white/15 text-xs text-[#F5F2EB]"
                  >
                    {rooms.map((r) => (
                      <option key={r.id} value={r.id}>
                        Ch. {r.number} — {r.name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={async () => {
                      const targetId = assignTargets[activeLightboxItem.id] || rooms[0]?.id;
                      const room = rooms.find((r) => r.id === targetId);
                      if (room) await assignRoomImage(room, activeLightboxItem.refUrl);
                    }}
                    className="h-10 px-4 rounded-lg bg-[#D4AF6A] text-[#0B0B0D] text-xs font-semibold hover:bg-[#E4C585] whitespace-nowrap"
                  >
                    Assigner
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Hidden single-room uploader */}
      <input
        ref={roomFileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => handleRoomDirectUpload(e.target.files)}
      />

      {/* Room Detail & Actions Modal */}
      <Modal
        open={!!selectedRoom}
        onClose={() => setSelectedRoom(null)}
        title={selectedRoom ? `Chambre ${selectedRoom.number} — ${selectedRoom.name}` : ''}
        subtitle={
          selectedRoom
            ? `${selectedRoom.category} · ${selectedRoom.wing} · Statut : ${ROOM_STATUS_LABELS[selectedRoom.status]}`
            : ''
        }
      >
        {selectedRoom && (
          <div className="space-y-6">
            {/* Rates strip */}
            <div className="grid grid-cols-3 gap-2 text-xs">
              <div className="p-3 rounded-lg bg-[#0B0B0D] border border-white/8">
                <p className="text-[#A6A095]">1 heure</p>
                <p className="font-mono text-[#F5F2EB] tabular-nums mt-1">{formatFCFA(selectedRoom.rate1h)}</p>
              </div>
              <div className="p-3 rounded-lg bg-[#0B0B0D] border border-white/8">
                <p className="text-[#A6A095]">2 heures</p>
                <p className="font-mono text-[#F5F2EB] tabular-nums mt-1">{formatFCFA(selectedRoom.rate2h)}</p>
              </div>
              <div className="p-3 rounded-lg bg-[#0B0B0D] border border-white/8">
                <p className="text-[#A6A095]">Nuitée</p>
                <p className="font-mono text-[#D4AF6A] tabular-nums mt-1">{formatFCFA(selectedRoom.rateFullNight)}</p>
              </div>
            </div>

            {selectedRes ? (
              <div className="space-y-4 pt-4 border-t border-white/8">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-medium text-[#F5F2EB]">{selectedRes.customerName}</p>
                    <p className="text-xs text-[#A6A095] mt-0.5 tabular-nums">
                      Total actuel : {formatFCFA(selectedRes.totalAmount)} (chambre {formatFCFA(selectedRes.roomAmount)} · minibar {formatFCFA(selectedRes.minibarTotal)})
                    </p>
                  </div>
                </div>

                {!isHousekeeping && (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        await extendReservation(selectedRes, 1, getRoomPackageRate(selectedRoom, '1h'));
                      }}
                      className="px-4 py-2 rounded-lg border border-[#D4AF6A]/40 text-xs text-[#E4C585] hover:bg-[#D4AF6A]/10"
                    >
                      Prolonger +1 h
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await extendReservation(selectedRes, 2, getRoomPackageRate(selectedRoom, '2h'));
                      }}
                      className="px-4 py-2 rounded-lg border border-white/12 text-xs text-[#F5F2EB] hover:bg-white/5"
                    >
                      Prolonger +2 h
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedRoom(null);
                        setRoute('cashier');
                      }}
                      className="px-4 py-2 rounded-lg bg-[#D4AF6A] text-[#0B0B0D] text-xs font-semibold hover:bg-[#E4C585]"
                    >
                      Encaisser &amp; facturer FNE
                    </button>
                  </div>
                )}

                {!isHousekeeping && minibarProducts.length > 0 && (
                  <div className="pt-4 border-t border-white/8 space-y-3">
                    <p className="text-xs text-[#A6A095] flex items-center gap-1.5">
                      <Wine className="w-3.5 h-3.5 text-[#D4AF6A]" />
                      <span>Ajouter une consommation minibar</span>
                    </p>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <select
                        value={minibarItemId || minibarProducts[0]?.id || ''}
                        onChange={(e) => setMinibarItemId(e.target.value)}
                        className="flex-1 h-10 px-3 rounded-lg bg-[#0B0B0D] border border-white/12 text-xs text-[#F5F2EB]"
                      >
                        {minibarProducts.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name} ({formatFCFA(p.salePrice)}) · dispo : {p.quantity}
                          </option>
                        ))}
                      </select>
                      <input
                        type="number"
                        min={1}
                        max={20}
                        value={minibarQty}
                        onChange={(e) => setMinibarQty(Math.max(1, Number(e.target.value) || 1))}
                        className="w-20 h-10 px-3 rounded-lg bg-[#0B0B0D] border border-white/12 text-xs text-[#F5F2EB] tabular-nums"
                      />
                      <button
                        type="button"
                        onClick={async () => {
                          const prod = minibarProducts.find((p) => p.id === (minibarItemId || minibarProducts[0]?.id));
                          if (prod) await addMinibarToReservation(selectedRes, prod, minibarQty);
                        }}
                        className="px-4 h-10 rounded-lg border border-white/12 text-xs font-medium text-[#F5F2EB] hover:border-[#D4AF6A]/45 whitespace-nowrap"
                      >
                        Ajouter
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              !isHousekeeping && selectedRoom.status === 'libre' && (
                <button
                  type="button"
                  onClick={() => {
                    const id = selectedRoom.id;
                    setSelectedRoom(null);
                    setPreselectedRoomId(id);
                    setQuickReserveOpen(true);
                  }}
                  className="w-full py-3 rounded-lg bg-[#D4AF6A] text-[#0B0B0D] text-sm font-semibold hover:bg-[#E4C585] transition-colors"
                >
                  Ouvrir un séjour dans la chambre {selectedRoom.number}
                </button>
              )
            )}

            {/* Photo selector & direct upload for this room */}
            {!isHousekeeping && (
              <div className="pt-4 border-t border-white/8 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs text-[#A6A095]">Visuel de la suite</p>
                  <button
                    type="button"
                    onClick={() => roomFileInputRef.current?.click()}
                    disabled={uploading}
                    className="inline-flex items-center gap-1.5 text-xs text-[#E4C585] hover:text-[#D4AF6A]"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>{uploading ? 'Import…' : 'Importer depuis l’appareil'}</span>
                  </button>
                </div>
                <div className="grid grid-cols-5 gap-2">
                  {[
                    ...customImages.map((c) => ({ id: c.id, url: c.ref, label: c.label })),
                    ...SUITE_GALLERY.map((g) => ({ id: g.id, url: g.url, label: g.label })),
                  ]
                    .slice(0, 10)
                    .map((thumb) => {
                      const active = selectedRoom.imageUrl === thumb.url;
                      return (
                        <button
                          key={thumb.id}
                          type="button"
                          onClick={async () => {
                            await assignRoomImage(selectedRoom, thumb.url);
                            setSelectedRoom({ ...selectedRoom, imageUrl: thumb.url });
                          }}
                          title={thumb.label}
                          className={`relative aspect-[4/3] rounded-lg overflow-hidden border transition-all ${
                            active
                              ? 'border-[#D4AF6A] ring-1 ring-[#D4AF6A]'
                              : 'border-white/10 hover:border-white/30'
                          }`}
                        >
                          <LuxuryImage src={thumb.url} alt={thumb.label} className="w-full h-full object-cover" />
                          {active && (
                            <span className="absolute inset-0 bg-[#0B0B0D]/40 flex items-center justify-center text-[#D4AF6A]">
                              <Check className="w-4 h-4" />
                            </span>
                          )}
                        </button>
                      );
                    })}
                </div>
              </div>
            )}

            {/* Quick status controls */}
            <div className="pt-4 border-t border-white/8 space-y-3">
              <p className="text-xs text-[#A6A095]">Changer le statut opérationnel</p>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {(['libre', 'a_nettoyer', 'en_nettoyage', 'maintenance'] as RoomStatus[]).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={async () => {
                      await updateRoomStatus(selectedRoom, st);
                      if (st === 'maintenance') {
                        await createStaffTask({
                          roomId: selectedRoom.id,
                          roomNumber: selectedRoom.number,
                          taskType: 'maintenance',
                          priority: 'urgente',
                          notes: 'Signalé depuis le planning chambres',
                        });
                      }
                      setSelectedRoom({ ...selectedRoom, status: st });
                    }}
                    className={`py-2 px-3 rounded-lg border text-xs transition-colors ${
                      selectedRoom.status === st
                        ? 'border-[#D4AF6A] text-[#E4C585] bg-[#D4AF6A]/10'
                        : 'border-white/10 text-[#A6A095] hover:text-[#F5F2EB]'
                    }`}
                  >
                    {ROOM_STATUS_LABELS[st]}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={async () => {
                  await createStaffTask({
                    roomId: selectedRoom.id,
                    roomNumber: selectedRoom.number,
                    taskType: 'menage_express',
                    priority: 'haute',
                    notes: 'Demande de ménage express depuis la réception',
                  });
                }}
                className="inline-flex items-center gap-2 text-xs text-[#D4AF6A] hover:text-[#E4C585] pt-1"
              >
                <Wrench className="w-3.5 h-3.5" />
                <span>Créer une tâche d’étage prioritaire</span>
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
