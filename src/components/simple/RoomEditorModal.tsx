import React, { useEffect, useRef, useState } from 'react';
import { Trash2, Upload, X } from 'lucide-react';
import { CustomGalleryImage, createCustomImageEntry } from '../../lib/customGallery';
import { safeId } from '../../lib/format';
import { BRAND_IMAGES, SUITE_GALLERY } from '../../lib/seedData';
import { SimpleRoom, SimpleRoomStatus } from '../../lib/simpleStore';

export function RoomEditorModal({
  open,
  room,
  focusPrice = false,
  customImages,
  resolveUrl,
  onClose,
  onSave,
  onDelete,
  onAddCustomImage,
}: {
  open: boolean;
  room: SimpleRoom | null;
  focusPrice?: boolean;
  customImages: CustomGalleryImage[];
  resolveUrl: (url?: string) => string | undefined;
  onClose: () => void;
  onSave: (room: SimpleRoom) => void;
  onDelete: (roomId: string) => void;
  onAddCustomImage: (img: CustomGalleryImage) => void;
}) {
  const [rNumber, setRNumber] = useState('');
  const [rName, setRName] = useState('');
  const [rCat, setRCat] = useState<SimpleRoom['category']>('Supérieure');
  const [rStatus, setRStatus] = useState<SimpleRoomStatus>('libre');
  const [rNotes, setRNotes] = useState('');
  const [rImg, setRImg] = useState<string>(BRAND_IMAGES.chambreAmbre);
  const [r1h, setR1h] = useState('10000');
  const [r2h, setR2h] = useState('15000');
  const [r3h, setR3h] = useState('20000');
  const [r6h, setR6h] = useState('32000');
  const [rNight, setRNight] = useState('52000');
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const rate1hRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setConfirmDelete(false);
    if (room) {
      setRNumber(room.number);
      setRName(room.name);
      setRCat(room.category);
      setRStatus(room.status);
      setRNotes(room.notes || '');
      setRImg(room.imageUrl || BRAND_IMAGES.chambreAmbre);
      setR1h(String(room.rate1h));
      setR2h(String(room.rate2h));
      setR3h(String(room.rate3h));
      setR6h(String(room.rate6h));
      setRNight(String(room.rateNight));
    } else {
      setRNumber('');
      setRName('');
      setRCat('Supérieure');
      setRStatus('libre');
      setRNotes('');
      setRImg(BRAND_IMAGES.chambreAmbre);
      setR1h('10000');
      setR2h('15000');
      setR3h('20000');
      setR6h('32000');
      setRNight('52000');
    }
    if (focusPrice) {
      setTimeout(() => {
        rate1hRef.current?.focus();
        rate1hRef.current?.select();
      }, 60);
    }
  }, [open, room, focusPrice]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const num = rNumber.trim();
    const name = rName.trim();
    if (!num || !name) {
      setError('Veuillez saisir le numéro et le nom de la chambre.');
      return;
    }
    setError(null);
    onSave({
      id: room?.id || safeId('rm'),
      number: num,
      name,
      category: rCat,
      imageUrl: rImg || BRAND_IMAGES.chambreAmbre,
      rate1h: Math.max(0, Number(r1h) || 0),
      rate2h: Math.max(0, Number(r2h) || 0),
      rate3h: Math.max(0, Number(r3h) || 0),
      rate6h: Math.max(0, Number(r6h) || 0),
      rateNight: Math.max(0, Number(rNight) || 0),
      status: room?.status === 'occupee' ? 'occupee' : rStatus,
      ...(rNotes.trim() ? { notes: rNotes.trim() } : {}),
    });
    onClose();
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    setUploading(true);
    setError(null);
    try {
      const entry = await createCustomImageEntry(f, undefined, rCat);
      onAddCustomImage(entry);
      setRImg(entry.ref);
    } catch {
      setError('Impossible de charger cette image. Essayez une photo JPG ou PNG plus légère.');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const thumbs = [
    ...customImages.map((c) => ({ id: c.id, url: c.ref, label: c.label })),
    ...SUITE_GALLERY.map((g) => ({ id: g.id, url: g.url, label: g.label })),
  ].slice(0, 10);

  return (
    <div
      className="fixed inset-0 z-[65] flex items-end sm:items-center justify-center bg-[#111827]/50 backdrop-blur-xs p-0 sm:p-4 no-print"
      role="dialog"
      aria-modal="true"
      aria-label={room ? `Modifier Chambre ${room.number}` : 'Ajouter une chambre'}
    >
      <div className="w-full max-w-lg bg-white border border-[#E5E7EB] rounded-t-3xl sm:rounded-2xl shadow-2xl max-h-[90dvh] overflow-y-auto app-scroll pb-safe-modal">
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#E5E7EB]">
          <h3 className="font-display text-xl font-semibold text-[#111827]">
            {room ? `Modifier Chambre ${room.number}` : 'Nouvelle chambre'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-[#6B7280] hover:bg-[#F6F7F9]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {error && (
            <p className="text-xs px-3 py-2 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B]">
              {error}
            </p>
          )}

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#374151] mb-1">Numéro</label>
              <input
                value={rNumber}
                onChange={(e) => setRNumber(e.target.value)}
                required
                placeholder="Ex. 105"
                className="w-full h-10 px-3 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-sm font-mono text-[#111827] focus:bg-white focus:border-[#2563EB]"
              />
            </div>
            <div className="col-span-2">
              <label className="block text-xs font-medium text-[#374151] mb-1">Catégorie</label>
              <select
                value={rCat}
                onChange={(e) => setRCat(e.target.value as SimpleRoom['category'])}
                className="w-full h-10 px-3 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-sm text-[#111827]"
              >
                <option value="Standard">Standard</option>
                <option value="Supérieure">Supérieure</option>
                <option value="Exécutive">Exécutive</option>
                <option value="Suite">Suite</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#374151] mb-1">Nom de la chambre</label>
              <input
                value={rName}
                onChange={(e) => setRName(e.target.value)}
                required
                placeholder="Ex. Chambre Confort"
                className="w-full h-10 px-3 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-sm text-[#111827] focus:bg-white focus:border-[#2563EB]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#374151] mb-1">État</label>
              {room?.status === 'occupee' ? (
                <div className="h-10 px-3 rounded-xl bg-[#EFF6FF] border border-[#BFDBFE] flex items-center text-xs font-semibold text-[#1D4ED8]">
                  Occupée (séjour en cours)
                </div>
              ) : (
                <select
                  value={rStatus}
                  onChange={(e) => setRStatus(e.target.value as SimpleRoomStatus)}
                  className="w-full h-10 px-3 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-sm text-[#111827]"
                >
                  <option value="libre">Libre</option>
                  <option value="a_nettoyer">Ménage à faire</option>
                  <option value="maintenance">Hors service (Maintenance)</option>
                </select>
              )}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#374151] mb-1">
              Note interne de la chambre (facultatif)
            </label>
            <input
              value={rNotes}
              onChange={(e) => setRNotes(e.target.value)}
              placeholder="Ex. Clim à vérifier, télécommande neuve, caution 5 000 F…"
              maxLength={140}
              className="w-full h-10 px-3 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-sm text-[#111827] focus:bg-white focus:border-[#2563EB]"
            />
          </div>

          {/* Hourly rate & packages */}
          <div className="space-y-3 pt-2 border-t border-[#F1F5F9]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#111827]">
                Prix de la chambre (FCFA)
              </span>
              <button
                type="button"
                onClick={() => {
                  const base = Math.max(0, Number(r1h) || 0);
                  setR2h(String(Math.round((base * 1.8) / 100) * 100));
                  setR3h(String(Math.round((base * 2.5) / 100) * 100));
                  setR6h(String(Math.round((base * 4.2) / 100) * 100));
                  setRNight(String(Math.round((base * 7) / 100) * 100));
                }}
                className="text-[11px] font-semibold text-[#2563EB] hover:text-[#1D4ED8]"
              >
                Calculer auto depuis 1 h
              </button>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div className="col-span-3 sm:col-span-1">
                <label className="block text-[11px] font-semibold text-[#1D4ED8] mb-1">
                  Prix / 1 heure
                </label>
                <input
                  ref={rate1hRef}
                  type="number"
                  inputMode="numeric"
                  min={0}
                  value={r1h}
                  onChange={(e) => setR1h(e.target.value)}
                  placeholder="Ex. 5000"
                  className="w-full h-10 px-2.5 rounded-lg bg-[#EFF6FF] border border-[#BFDBFE] text-sm font-mono font-semibold text-[#111827] focus:bg-white focus:border-[#2563EB]"
                />
              </div>
              <div>
                <label className="block text-[11px] text-[#6B7280] mb-1">2 h</label>
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  value={r2h}
                  onChange={(e) => setR2h(e.target.value)}
                  className="w-full h-10 px-2 rounded-lg bg-[#F6F7F9] border border-[#E5E7EB] text-sm font-mono text-[#111827] focus:bg-white focus:border-[#2563EB]"
                />
              </div>
              <div>
                <label className="block text-[11px] text-[#6B7280] mb-1">3 h</label>
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  value={r3h}
                  onChange={(e) => setR3h(e.target.value)}
                  className="w-full h-10 px-2 rounded-lg bg-[#F6F7F9] border border-[#E5E7EB] text-sm font-mono text-[#111827] focus:bg-white focus:border-[#2563EB]"
                />
              </div>
              <div>
                <label className="block text-[11px] text-[#6B7280] mb-1">6 h</label>
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  value={r6h}
                  onChange={(e) => setR6h(e.target.value)}
                  className="w-full h-10 px-2 rounded-lg bg-[#F6F7F9] border border-[#E5E7EB] text-sm font-mono text-[#111827] focus:bg-white focus:border-[#2563EB]"
                />
              </div>
              <div className="col-span-2">
                <label className="block text-[11px] text-[#6B7280] mb-1">Nuitée (12 h)</label>
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  value={rNight}
                  onChange={(e) => setRNight(e.target.value)}
                  className="w-full h-10 px-2.5 rounded-lg bg-[#F6F7F9] border border-[#E5E7EB] text-sm font-mono text-[#111827] focus:bg-white focus:border-[#2563EB]"
                />
              </div>
            </div>
          </div>

          {/* Room photo picker */}
          <div className="space-y-2 pt-2 border-t border-[#F1F5F9]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-[#374151]">Photo de la chambre</span>
              <button
                type="button"
                disabled={uploading}
                onClick={() => fileRef.current?.click()}
                className="h-8 px-3 rounded-lg border border-[#E5E7EB] bg-white hover:bg-[#F6F7F9] text-xs font-medium text-[#111827] inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>{uploading ? 'Chargement…' : 'Ma photo'}</span>
              </button>
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handleFileChange}
              />
            </div>

            <div className="h-28 rounded-xl overflow-hidden bg-[#EFF1F5] border border-[#E5E7EB]">
              <img
                src={resolveUrl(rImg) || BRAND_IMAGES.chambreAmbre}
                alt="Aperçu"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>

            <div className="grid grid-cols-5 gap-1.5">
              {thumbs.map((t) => {
                const selected = rImg === t.url;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setRImg(t.url)}
                    title={t.label}
                    className={`aspect-[4/3] rounded-lg overflow-hidden border-2 transition-all ${
                      selected ? 'border-[#2563EB] ring-1 ring-[#2563EB]/30' : 'border-transparent hover:border-[#CBD5E1]'
                    }`}
                  >
                    <img
                      src={resolveUrl(t.url) || t.url}
                      alt={t.label}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#F1F5F9]">
            {room ? (
              confirmDelete ? (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      onDelete(room.id);
                      onClose();
                    }}
                    className="h-10 px-3 rounded-xl bg-[#DC2626] text-white text-xs font-semibold hover:bg-[#B91C1C]"
                  >
                    Oui, supprimer
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="h-10 px-2.5 rounded-xl border border-[#E5E7EB] text-xs text-[#6B7280]"
                  >
                    Non
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="h-10 px-3 rounded-xl border border-[#FECACA] bg-[#FEF2F2] text-[#DC2626] text-xs font-semibold hover:bg-[#FEE2E2] inline-flex items-center gap-1.5"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Supprimer</span>
                </button>
              )
            ) : (
              <span />
            )}

            <button
              type="submit"
              className="h-10 px-5 rounded-xl bg-[#111827] text-white text-sm font-semibold hover:bg-[#1F2937] ml-auto"
            >
              {room ? 'Enregistrer' : 'Ajouter la chambre'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
