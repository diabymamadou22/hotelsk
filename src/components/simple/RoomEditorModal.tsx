import React, { useEffect, useRef, useState } from 'react';
import { Trash2, Upload, X } from 'lucide-react';
import { CustomGalleryImage, createCustomImageEntry } from '../../lib/customGallery';
import { safeId } from '../../lib/format';
import { BRAND_IMAGES, SUITE_GALLERY } from '../../lib/seedData';
import { SimpleRoom, SimpleRoomStatus, SimpleUnitType } from '../../lib/simpleStore';
import { MoneyInput } from './MoneyInput';

export function RoomEditorModal({
  open,
  room,
  existingRooms = [],
  defaultUnitType = 'chambre',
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
  existingRooms?: SimpleRoom[];
  defaultUnitType?: SimpleUnitType;
  focusPrice?: boolean;
  customImages: CustomGalleryImage[];
  resolveUrl: (url?: string) => string | undefined;
  onClose: () => void;
  onSave: (room: SimpleRoom) => void;
  onDelete: (roomId: string) => void;
  onAddCustomImage: (img: CustomGalleryImage) => void;
}) {
  const [unitType, setUnitType] = useState<SimpleUnitType>(defaultUnitType);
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
  const [r12h, setR12h] = useState('35000');
  const [r1d, setR1d] = useState('55000');
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const rate1hRef = useRef<HTMLInputElement | null>(null);
  const rate2hAptRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setConfirmDelete(false);
    if (room) {
      const t: SimpleUnitType = room.unitType === 'appartement' ? 'appartement' : 'chambre';
      setUnitType(t);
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
      setR12h(String(room.rate12h ?? room.rateNight));
      setR1d(String(room.rate1d ?? Math.round(((room.rate12h ?? room.rateNight) * 1.5) / 500) * 500));
    } else {
      setUnitType(defaultUnitType);
      setRNumber('');
      setRName('');
      setRCat(defaultUnitType === 'appartement' ? 'Exécutive' : 'Supérieure');
      setRStatus('libre');
      setRNotes('');
      setRImg(
        defaultUnitType === 'appartement'
          ? BRAND_IMAGES.salonTerrasse
          : BRAND_IMAGES.chambreAmbre
      );
      setR1h('10000');
      setR2h(defaultUnitType === 'appartement' ? '15000' : '15000');
      setR3h('20000');
      setR6h('32000');
      setRNight('52000');
      setR12h('35000');
      setR1d('55000');
    }
    if (focusPrice) {
      setTimeout(() => {
        const target =
          (room?.unitType || defaultUnitType) === 'appartement'
            ? rate2hAptRef.current
            : rate1hRef.current;
        target?.focus();
        target?.select();
      }, 60);
    }
  }, [open, room, focusPrice, defaultUnitType]);

  if (!open) return null;

  const isApt = unitType === 'appartement';

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const num = rNumber.trim();
    const name = rName.trim();
    if (!num || !name) {
      setError(
        isApt
          ? 'Veuillez saisir le numéro et le nom de l’appartement.'
          : 'Veuillez saisir le numéro et le nom de la chambre.'
      );
      return;
    }
    const duplicate = existingRooms.find(
      (r) => r.id !== room?.id && r.number.trim().toLowerCase() === num.toLowerCase()
    );
    if (duplicate) {
      setError(
        `Le numéro « ${num} » est déjà utilisé par ${
          duplicate.unitType === 'appartement' ? 'Appart.' : 'Ch.'
        } ${duplicate.number} (${duplicate.name}).`
      );
      return;
    }
    setError(null);
    const v2h = Math.max(0, Number(r2h) || 0);
    const v12h = Math.max(0, Number(r12h) || 0);
    const v1d = Math.max(0, Number(r1d) || 0);
    const v1h = isApt ? Math.max(0, Math.round(v2h / 2 / 100) * 100) : Math.max(0, Number(r1h) || 0);
    onSave({
      id: room?.id || safeId(isApt ? 'apt' : 'rm'),
      number: num,
      name,
      unitType,
      category: rCat,
      imageUrl: rImg || BRAND_IMAGES.chambreAmbre,
      rate1h: v1h,
      rate2h: v2h,
      rate3h: Math.max(0, Number(r3h) || 0),
      rate6h: Math.max(0, Number(r6h) || 0),
      rateNight: isApt ? v12h : Math.max(0, Number(rNight) || 0),
      ...(isApt ? { rate12h: v12h, rate1d: v1d } : {}),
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
        <div className="flex items-center justify-between px-4 py-3 border-b border-[#E5E7EB]">
          <h3 className="font-display text-lg font-semibold text-[#111827]">
            {room
              ? `Modifier ${isApt ? 'Appart.' : 'Chambre'} ${room.number}`
              : isApt
              ? 'Nouvel appartement'
              : 'Nouvelle chambre'}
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

          {/* Type switcher */}
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#F3F4F6] border border-[#E5E7EB]">
            <button
              type="button"
              onClick={() => setUnitType('chambre')}
              className={`h-9 rounded-lg text-xs font-semibold transition-all ${
                !isApt ? 'bg-white text-[#111827] shadow-xs' : 'text-[#6B7280] hover:text-[#111827]'
              }`}
            >
              Chambre d’hôtel
            </button>
            <button
              type="button"
              onClick={() => setUnitType('appartement')}
              className={`h-9 rounded-lg text-xs font-semibold transition-all ${
                isApt ? 'bg-white text-[#111827] shadow-xs' : 'text-[#6B7280] hover:text-[#111827]'
              }`}
            >
              Appartement (2h / 12h / 1j)
            </button>
          </div>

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
              <label className="block text-xs font-medium text-[#374151] mb-1">
                {isApt ? 'Nom de l’appartement' : 'Nom de la chambre'}
              </label>
              <input
                value={rName}
                onChange={(e) => setRName(e.target.value)}
                required
                placeholder={isApt ? 'Ex. Appart. Meublé A1' : 'Ex. Chambre Confort'}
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

          {/* Hourly / apartment rates with live 3-digit spacing */}
          {isApt ? (
            <div className="space-y-3 pt-2 border-t border-[#F1F5F9]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#111827]">
                  Tarifs de l’appartement (FCFA)
                </span>
                <span className="text-[11px] text-[#6B7280]">Espacement 3 chiffres auto</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-[#1D4ED8] mb-1">
                    Prix 2 h
                  </label>
                  <MoneyInput
                    ref={rate2hAptRef}
                    value={r2h}
                    onValueChange={setR2h}
                    placeholder="15 000"
                    className="w-full h-11 px-3 rounded-xl bg-[#EFF6FF] border border-[#BFDBFE] text-sm font-mono font-semibold text-[#111827] focus:bg-white focus:border-[#2563EB] tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#111827] mb-1">
                    Prix 12 h
                  </label>
                  <MoneyInput
                    value={r12h}
                    onValueChange={setR12h}
                    placeholder="35 000"
                    className="w-full h-11 px-3 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-sm font-mono font-semibold text-[#111827] focus:bg-white focus:border-[#2563EB] tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#065F46] mb-1">
                    Prix 1 jour (24 h)
                  </label>
                  <MoneyInput
                    value={r1d}
                    onValueChange={setR1d}
                    placeholder="55 000"
                    className="w-full h-11 px-3 rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] text-sm font-mono font-semibold text-[#111827] focus:bg-white focus:border-[#059669] tabular-nums"
                  />
                </div>
              </div>
            </div>
          ) : (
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
                  <MoneyInput
                    ref={rate1hRef}
                    value={r1h}
                    onValueChange={setR1h}
                    placeholder="10 000"
                    className="w-full h-10 px-2.5 rounded-lg bg-[#EFF6FF] border border-[#BFDBFE] text-sm font-mono font-semibold text-[#111827] focus:bg-white focus:border-[#2563EB] tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[#6B7280] mb-1">2 h</label>
                  <MoneyInput
                    value={r2h}
                    onValueChange={setR2h}
                    className="w-full h-10 px-2 rounded-lg bg-[#F6F7F9] border border-[#E5E7EB] text-sm font-mono text-[#111827] focus:bg-white focus:border-[#2563EB] tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[#6B7280] mb-1">3 h</label>
                  <MoneyInput
                    value={r3h}
                    onValueChange={setR3h}
                    className="w-full h-10 px-2 rounded-lg bg-[#F6F7F9] border border-[#E5E7EB] text-sm font-mono text-[#111827] focus:bg-white focus:border-[#2563EB] tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[#6B7280] mb-1">6 h</label>
                  <MoneyInput
                    value={r6h}
                    onValueChange={setR6h}
                    className="w-full h-10 px-2 rounded-lg bg-[#F6F7F9] border border-[#E5E7EB] text-sm font-mono text-[#111827] focus:bg-white focus:border-[#2563EB] tabular-nums"
                  />
                </div>
                <div className="col-span-2">
                  <label className="block text-[11px] text-[#6B7280] mb-1">Nuitée (12 h)</label>
                  <MoneyInput
                    value={rNight}
                    onValueChange={setRNight}
                    className="w-full h-10 px-2.5 rounded-lg bg-[#F6F7F9] border border-[#E5E7EB] text-sm font-mono text-[#111827] focus:bg-white focus:border-[#2563EB] tabular-nums"
                  />
                </div>
              </div>
            </div>
          )}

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
              {room
                ? 'Enregistrer'
                : isApt
                ? 'Ajouter l’appartement'
                : 'Ajouter la chambre'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
