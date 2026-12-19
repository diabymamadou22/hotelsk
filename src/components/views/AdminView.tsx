import React, { useEffect, useRef, useState } from 'react';
import { Check, Lock, Plus, ShieldCheck, Trash2, Upload, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { formatFCFA, safeId } from '../../lib/format';
import { PIN_ROLE_META, PIN_ROLE_ORDER, PinRole } from '../../lib/pinAuth';
import { BRAND_IMAGES, SUITE_GALLERY } from '../../lib/seedData';
import { ROLE_LABELS, Room, RoomCategory, UserRole } from '../../types';
import { LuxuryImage, Modal, SectionHeader } from '../ui/Shared';

type AdminTab = 'fiscal' | 'rooms' | 'team' | 'security' | 'audit';

export function AdminView() {
  const {
    settings,
    rooms,
    usersList,
    auditLogs,
    isAdmin,
    user,
    isPinSession,
    pinLockEnabled,
    customImages,
    getRoomGallery,
    addImageToRoomGallery,
    removeImageFromRoomGallery,
    setPrimaryRoomImage,
    uploadCustomImages,
    updateSettings,
    saveRoom,
    deleteRoom,
    updateUserRole,
    initializeDemoData,
    updateRolePin,
    togglePinLockEnabled,
    lockApp,
    signIn,
  } = useApp();

  const [tab, setTab] = useState<AdminTab>('fiscal');
  const [form, setForm] = useState(settings);

  useEffect(() => {
    setForm(settings);
  }, [settings]);

  // Role PIN change state
  const [selectedPinRole, setSelectedPinRole] = useState<PinRole>('super_admin');
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [pinMsg, setPinMsg] = useState<{ type: 'error' | 'success'; text: string } | null>(null);
  const [pinSaving, setPinSaving] = useState(false);

  // Room editor modal
  const [roomModalOpen, setRoomModalOpen] = useState(false);
  const [editingRoom, setEditingRoom] = useState<Room | null>(null);
  const [rNumber, setRNumber] = useState('');
  const [rName, setRName] = useState('');
  const [rWing, setRWing] = useState('Aile Prestige');
  const [rFloor, setRFloor] = useState('1');
  const [rCategory, setRCategory] = useState<RoomCategory>('Supérieure');
  const [rImageUrl, setRImageUrl] = useState<string>(BRAND_IMAGES.chambreAmbre);
  const [r1h, setR1h] = useState('10000');
  const [r2h, setR2h] = useState('15000');
  const [r3h, setR3h] = useState('20000');
  const [r6h, setR6h] = useState('32000');
  const [rHalf, setRHalf] = useState('38000');
  const [rFull, setRFull] = useState('52000');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const openNewRoom = () => {
    setEditingRoom(null);
    setRNumber('');
    setRName('');
    setRWing('Aile Jardin');
    setRFloor('1');
    setRCategory('Supérieure');
    setRImageUrl(BRAND_IMAGES.chambreAmbre);
    setR1h('10000');
    setR2h('15000');
    setR3h('20000');
    setR6h('32000');
    setRHalf('38000');
    setRFull('52000');
    setRoomModalOpen(true);
  };

  const openEditRoom = (r: Room) => {
    setEditingRoom(r);
    setRNumber(r.number);
    setRName(r.name);
    setRWing(r.wing);
    setRFloor(String(r.floor));
    setRCategory(r.category);
    setRImageUrl(
      r.imageUrl || (r.category === 'Suite Signature' ? BRAND_IMAGES.suiteObsidienne : BRAND_IMAGES.chambreAmbre)
    );
    setR1h(String(r.rate1h));
    setR2h(String(r.rate2h));
    setR3h(String(r.rate3h));
    setR6h(String(r.rate6h));
    setRHalf(String(r.rateHalfNight));
    setRFull(String(r.rateFullNight));
    setRoomModalOpen(true);
  };

  const handleSaveRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    await saveRoom({
      id: editingRoom?.id || safeId('ch'),
      number: rNumber.trim(),
      name: rName.trim(),
      wing: rWing.trim() || 'Aile Principale',
      floor: Math.max(0, Number(rFloor) || 0),
      category: rCategory,
      status: editingRoom?.status || 'libre',
      rate1h: Number(r1h) || 0,
      rate2h: Number(r2h) || 0,
      rate3h: Number(r3h) || 0,
      rate6h: Number(r6h) || 0,
      rateHalfNight: Number(rHalf) || 0,
      rateFullNight: Number(rFull) || 0,
      imageUrl: rImageUrl,
    });
    setRoomModalOpen(false);
  };

  const handleChangePin = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinMsg(null);
    if (!/^[0-9]{4,8}$/.test(newPin.trim())) {
      setPinMsg({ type: 'error', text: 'Le nouveau code PIN doit contenir entre 4 et 8 chiffres.' });
      return;
    }
    if (newPin.trim() !== confirmPin.trim()) {
      setPinMsg({ type: 'error', text: 'La confirmation du nouveau code PIN ne correspond pas.' });
      return;
    }
    setPinSaving(true);
    const res = await updateRolePin(selectedPinRole, currentPin, newPin);
    setPinSaving(false);
    if (!res.ok) {
      setPinMsg({ type: 'error', text: res.error || 'Modification impossible.' });
      return;
    }
    setPinMsg({
      type: 'success',
      text: `Code PIN ${PIN_ROLE_META[selectedPinRole].label} mis à jour avec succès.`,
    });
    setCurrentPin('');
    setNewPin('');
    setConfirmPin('');
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Administration"
        subtitle="Paramètres fiscaux FNE, tarification par chambre, sécurité PIN, équipe et journal d’audit"
        action={
          rooms.length === 0 && (
            <button
              type="button"
              onClick={initializeDemoData}
              className="px-4 py-2 rounded-lg border border-[#D4AF6A]/45 text-xs text-[#E4C585] hover:bg-[#D4AF6A]/10 whitespace-nowrap"
            >
              Initialiser les données de départ
            </button>
          )
        }
      />

      <div className="flex flex-wrap items-center gap-1 p-1 bg-[#131317] border border-white/8 rounded-xl w-fit">
        {([
          { id: 'fiscal', label: 'Fiscalité & FNE' },
          { id: 'rooms', label: 'Chambres & Tarifs' },
          { id: 'team', label: 'Équipe & Rôles' },
          { id: 'security', label: 'Sécurité & PIN' },
          { id: 'audit', label: 'Journal d’audit' },
        ] as const).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`px-4 py-2 rounded-lg text-xs font-medium whitespace-nowrap ${
              tab === t.id ? 'bg-[#D4AF6A] text-[#0B0B0D]' : 'text-[#A6A095] hover:text-[#F5F2EB]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Fiscal & Establishment tab */}
      {tab === 'fiscal' && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await updateSettings({
              businessName: form.businessName.trim(),
              address: form.address?.trim(),
              phone: form.phone?.trim(),
              email: form.email?.trim(),
              ncc: form.ncc.trim().toUpperCase(),
              rccm: form.rccm?.trim(),
              taxRegime: form.taxRegime,
              taxOffice: form.taxOffice?.trim(),
              tvaRate: Number(form.tvaRate) || 0,
              fneSequenceYear: Number(form.fneSequenceYear) || new Date().getFullYear(),
              fneNextSequence: Math.max(1, Number(form.fneNextSequence) || 1),
              pointsPer1000FCFA: Math.max(0, Number(form.pointsPer1000FCFA) || 0),
              fcfaPerPoint: Math.max(0, Number(form.fcfaPerPoint) || 0),
            });
          }}
          className="bg-[#131317] border border-white/8 rounded-2xl p-6 space-y-6 max-w-3xl"
        >
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-[#A6A095] mb-1.5">Raison sociale</label>
              <input
                value={form.businessName}
                onChange={(e) => setForm({ ...form, businessName: e.target.value })}
                required
                className="w-full h-11 px-3 rounded-lg bg-[#0B0B0D] border border-white/12 text-sm text-[#F5F2EB]"
              />
            </div>
            <div>
              <label className="block text-xs text-[#A6A095] mb-1.5">NCC (Numéro de Compte Contribuable)</label>
              <input
                value={form.ncc}
                onChange={(e) => setForm({ ...form, ncc: e.target.value.toUpperCase() })}
                required
                className="w-full h-11 px-3 rounded-lg bg-[#0B0B0D] border border-white/12 text-sm font-mono text-[#F5F2EB]"
              />
            </div>
            <div>
              <label className="block text-xs text-[#A6A095] mb-1.5">RCCM</label>
              <input
                value={form.rccm || ''}
                onChange={(e) => setForm({ ...form, rccm: e.target.value })}
                className="w-full h-11 px-3 rounded-lg bg-[#0B0B0D] border border-white/12 text-sm font-mono text-[#F5F2EB]"
              />
            </div>
            <div>
              <label className="block text-xs text-[#A6A095] mb-1.5">Centre des impôts</label>
              <input
                value={form.taxOffice || ''}
                onChange={(e) => setForm({ ...form, taxOffice: e.target.value })}
                className="w-full h-11 px-3 rounded-lg bg-[#0B0B0D] border border-white/12 text-sm text-[#F5F2EB]"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs text-[#A6A095] mb-1.5">Adresse complète</label>
              <input
                value={form.address || ''}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                className="w-full h-11 px-3 rounded-lg bg-[#0B0B0D] border border-white/12 text-sm text-[#F5F2EB]"
              />
            </div>
            <div>
              <label className="block text-xs text-[#A6A095] mb-1.5">Régime d’imposition</label>
              <select
                value={form.taxRegime}
                onChange={(e) => setForm({ ...form, taxRegime: e.target.value as 'RNI' | 'RSI' | 'RME' })}
                className="w-full h-11 px-3 rounded-lg bg-[#0B0B0D] border border-white/12 text-sm text-[#F5F2EB]"
              >
                <option value="RNI">RNI (Réel Normal — TVA applicable)</option>
                <option value="RSI">RSI (Réel Simplifié — TVA applicable)</option>
                <option value="RME">RME (Micro-Entreprise — exonéré TVA)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-[#A6A095] mb-1.5">Taux TVA (%)</label>
              <input
                type="number"
                min={0}
                max={30}
                value={form.tvaRate}
                onChange={(e) => setForm({ ...form, tvaRate: Number(e.target.value) })}
                className="w-full h-11 px-3 rounded-lg bg-[#0B0B0D] border border-white/12 text-sm font-mono tabular-nums text-[#F5F2EB]"
              />
            </div>
            <div>
              <label className="block text-xs text-[#A6A095] mb-1.5">Points fidélité / 1 000 FCFA</label>
              <input
                type="number"
                min={0}
                value={form.pointsPer1000FCFA}
                onChange={(e) => setForm({ ...form, pointsPer1000FCFA: Number(e.target.value) })}
                className="w-full h-11 px-3 rounded-lg bg-[#0B0B0D] border border-white/12 text-sm font-mono tabular-nums text-[#F5F2EB]"
              />
            </div>
            <div>
              <label className="block text-xs text-[#A6A095] mb-1.5">Valeur d’un point (FCFA)</label>
              <input
                type="number"
                min={0}
                value={form.fcfaPerPoint}
                onChange={(e) => setForm({ ...form, fcfaPerPoint: Number(e.target.value) })}
                className="w-full h-11 px-3 rounded-lg bg-[#0B0B0D] border border-white/12 text-sm font-mono tabular-nums text-[#F5F2EB]"
              />
            </div>
            <div>
              <label className="block text-xs text-[#A6A095] mb-1.5">Année séquence FNE</label>
              <input
                type="number"
                value={form.fneSequenceYear}
                onChange={(e) => setForm({ ...form, fneSequenceYear: Number(e.target.value) })}
                className="w-full h-11 px-3 rounded-lg bg-[#0B0B0D] border border-white/12 text-sm font-mono tabular-nums text-[#F5F2EB]"
              />
            </div>
            <div>
              <label className="block text-xs text-[#A6A095] mb-1.5">Prochain numéro FNE</label>
              <input
                type="number"
                min={1}
                value={form.fneNextSequence}
                onChange={(e) => setForm({ ...form, fneNextSequence: Number(e.target.value) })}
                className="w-full h-11 px-3 rounded-lg bg-[#0B0B0D] border border-white/12 text-sm font-mono tabular-nums text-[#F5F2EB]"
              />
            </div>
          </div>

          <button
            type="submit"
            className="px-6 py-3 rounded-lg bg-[#D4AF6A] text-[#0B0B0D] text-sm font-semibold hover:bg-[#E4C585]"
          >
            Enregistrer les paramètres
          </button>
        </form>
      )}

      {/* Rooms & Tariffs tab */}
      {tab === 'rooms' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={openNewRoom}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#D4AF6A] text-[#0B0B0D] text-xs font-semibold hover:bg-[#E4C585]"
            >
              <Plus className="w-4 h-4" />
              <span>Ajouter une chambre</span>
            </button>
          </div>
          <div className="bg-[#131317] border border-white/8 rounded-2xl overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[780px]">
              <thead>
                <tr className="border-b border-white/8 text-[11px] font-medium text-[#A6A095]">
                  <th className="py-3.5 px-5">N°</th>
                  <th className="py-3.5 px-4">Nom / Catégorie</th>
                  <th className="py-3.5 px-4 text-right">1 h</th>
                  <th className="py-3.5 px-4 text-right">2 h</th>
                  <th className="py-3.5 px-4 text-right">Demi-nuit</th>
                  <th className="py-3.5 px-4 text-right">Nuitée</th>
                  <th className="py-3.5 px-5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/6 text-sm">
                {rooms.map((r) => (
                  <tr key={r.id}>
                    <td className="py-3.5 px-5 font-mono text-[#F5F2EB]">{r.number}</td>
                    <td className="py-3.5 px-4">
                      <p className="text-[#F5F2EB]">{r.name}</p>
                      <p className="text-xs text-[#A6A095]">{r.category} · {r.wing}</p>
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono text-xs tabular-nums text-[#A6A095]">{formatFCFA(r.rate1h)}</td>
                    <td className="py-3.5 px-4 text-right font-mono text-xs tabular-nums text-[#A6A095]">{formatFCFA(r.rate2h)}</td>
                    <td className="py-3.5 px-4 text-right font-mono text-xs tabular-nums text-[#F5F2EB]">{formatFCFA(r.rateHalfNight)}</td>
                    <td className="py-3.5 px-4 text-right font-mono text-xs tabular-nums text-[#E4C585]">{formatFCFA(r.rateFullNight)}</td>
                    <td className="py-3.5 px-5 text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openEditRoom(r)}
                          className="px-3 py-1.5 rounded-md border border-white/12 text-xs text-[#F5F2EB] hover:border-[#D4AF6A]/45"
                        >
                          Modifier
                        </button>
                        {isAdmin && (
                          <button
                            type="button"
                            onClick={() => deleteRoom(r.id)}
                            className="p-1.5 text-[#A6A095] hover:text-[#C85A53]"
                            aria-label="Supprimer la chambre"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Team & Roles tab */}
      {tab === 'team' && (
        <div className="bg-[#131317] border border-white/8 rounded-2xl overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[600px]">
            <thead>
              <tr className="border-b border-white/8 text-[11px] font-medium text-[#A6A095]">
                <th className="py-3.5 px-5">Membre</th>
                <th className="py-3.5 px-4">Rôle</th>
                <th className="py-3.5 px-5">Statut</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/6 text-sm">
              {usersList.map((u) => (
                <tr key={u.uid}>
                  <td className="py-3.5 px-5 text-[#F5F2EB] font-medium">{u.displayName}</td>
                  <td className="py-3.5 px-4">
                    {isAdmin ? (
                      <select
                        value={u.role}
                        onChange={(e) => updateUserRole(u, e.target.value as UserRole, u.active)}
                        className="h-9 px-3 rounded-lg bg-[#0B0B0D] border border-white/12 text-xs text-[#F5F2EB]"
                      >
                        {(Object.keys(ROLE_LABELS) as UserRole[]).map((roleKey) => (
                          <option key={roleKey} value={roleKey}>
                            {ROLE_LABELS[roleKey]}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <span className="text-xs text-[#A6A095]">{ROLE_LABELS[u.role]}</span>
                    )}
                  </td>
                  <td className="py-3.5 px-5 text-xs">
                    {isAdmin ? (
                      <button
                        type="button"
                        onClick={() => updateUserRole(u, u.role, !u.active)}
                        className={u.active ? 'text-[#3FA678]' : 'text-[#C85A53]'}
                      >
                        {u.active ? 'Actif' : 'Suspendu'}
                      </button>
                    ) : (
                      <span className={u.active ? 'text-[#3FA678]' : 'text-[#C85A53]'}>
                        {u.active ? 'Actif' : 'Suspendu'}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Security & Multi-Role PIN tab */}
      {tab === 'security' && (
        <div className="grid lg:grid-cols-12 gap-6 max-w-5xl">
          <form
            onSubmit={handleChangePin}
            className="lg:col-span-7 bg-[#131317] border border-white/8 rounded-2xl p-6 space-y-5"
          >
            <div>
              <h2 className="font-display text-2xl text-[#F5F2EB]">Codes PIN par rôle</h2>
              <p className="text-xs text-[#A6A095] mt-1">
                Chaque rôle dispose d’un code distinct (4 à 8 chiffres), stocké chiffré (SHA-256) sur cet appareil.
              </p>
            </div>

            {/* Role selector cards */}
            <div className="grid sm:grid-cols-3 gap-2.5">
              {PIN_ROLE_ORDER.map((rKey) => {
                const meta = PIN_ROLE_META[rKey];
                const active = selectedPinRole === rKey;
                return (
                  <button
                    key={rKey}
                    type="button"
                    onClick={() => {
                      setSelectedPinRole(rKey);
                      setPinMsg(null);
                    }}
                    className={`p-3 rounded-xl border text-left transition-colors ${
                      active
                        ? 'border-[#D4AF6A] bg-[#D4AF6A]/12 text-[#F5F2EB]'
                        : 'border-white/10 bg-[#0B0B0D]/60 text-[#A6A095] hover:border-white/25 hover:text-[#F5F2EB]'
                    }`}
                  >
                    <p className={`text-xs font-semibold ${active ? 'text-[#E4C585]' : ''}`}>{meta.label}</p>
                    <p className="text-[11px] text-[#A6A095] mt-1 leading-snug line-clamp-2">{meta.description}</p>
                  </button>
                );
              })}
            </div>

            {pinMsg && (
              <div
                className={`p-3 rounded-lg border text-xs ${
                  pinMsg.type === 'success'
                    ? 'border-[#3FA678]/40 bg-[#3FA678]/10 text-[#F5F2EB]'
                    : 'border-[#C85A53]/40 bg-[#C85A53]/10 text-[#F5F2EB]'
                }`}
              >
                {pinMsg.text}
              </div>
            )}

            <div className="space-y-4">
              <div>
                <label className="block text-xs text-[#A6A095] mb-1.5">
                  {selectedPinRole === 'super_admin'
                    ? 'Code PIN Direction actuel'
                    : `Code PIN ${PIN_ROLE_META[selectedPinRole].label} actuel ou PIN Direction`}
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  maxLength={8}
                  value={currentPin}
                  onChange={(e) => setCurrentPin(e.target.value.replace(/\D/g, ''))}
                  required
                  placeholder="•••••"
                  className="w-full h-11 px-3 rounded-lg bg-[#0B0B0D] border border-white/12 text-sm font-mono tracking-widest text-[#F5F2EB]"
                />
              </div>
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs text-[#A6A095] mb-1.5">
                    Nouveau PIN {PIN_ROLE_META[selectedPinRole].label}
                  </label>
                  <input
                    type="password"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    maxLength={8}
                    value={newPin}
                    onChange={(e) => setNewPin(e.target.value.replace(/\D/g, ''))}
                    required
                    placeholder="4 à 8 chiffres"
                    className="w-full h-11 px-3 rounded-lg bg-[#0B0B0D] border border-white/12 text-sm font-mono tracking-widest text-[#F5F2EB]"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#A6A095] mb-1.5">Confirmer le nouveau PIN</label>
                  <input
                    type="password"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    maxLength={8}
                    value={confirmPin}
                    onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, ''))}
                    required
                    placeholder="Répéter le code"
                    className="w-full h-11 px-3 rounded-lg bg-[#0B0B0D] border border-white/12 text-sm font-mono tracking-widest text-[#F5F2EB]"
                  />
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="submit"
                disabled={pinSaving}
                className="px-6 py-2.5 rounded-lg bg-[#D4AF6A] text-[#0B0B0D] text-xs font-semibold hover:bg-[#E4C585] disabled:opacity-50"
              >
                {pinSaving
                  ? 'Mise à jour…'
                  : `Enregistrer le PIN ${PIN_ROLE_META[selectedPinRole].label}`}
              </button>
              <button
                type="button"
                onClick={lockApp}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-white/12 text-xs text-[#F5F2EB] hover:border-[#D4AF6A]/45"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>Verrouiller maintenant</span>
              </button>
            </div>
          </form>

          <div className="lg:col-span-5 space-y-5">
            <div className="bg-[#131317] border border-white/8 rounded-2xl p-6 space-y-4">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h3 className="font-display text-xl text-[#F5F2EB]">Verrouillage au démarrage</h3>
                  <p className="text-xs text-[#A6A095] mt-1 leading-relaxed">
                    Exiger le code PIN à l’ouverture même lorsqu’un compte Google est connecté.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={pinLockEnabled}
                  onClick={() => togglePinLockEnabled(!pinLockEnabled)}
                  className={`relative w-11 h-6 rounded-full transition-colors shrink-0 ${
                    pinLockEnabled ? 'bg-[#D4AF6A]' : 'bg-white/15'
                  }`}
                >
                  <span
                    className={`block w-4 h-4 rounded-full bg-[#0B0B0D] transition-transform ${
                      pinLockEnabled ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>
            </div>

            <div className="bg-[#131317] border border-white/8 rounded-2xl p-6 space-y-4">
              <div className="flex items-center gap-2.5 text-[#D4AF6A]">
                <ShieldCheck className="w-4 h-4" />
                <span className="text-xs font-medium">État de synchronisation</span>
              </div>
              <p className="text-xs text-[#A6A095] leading-relaxed">
                {user
                  ? `Connecté en tant que ${user.email || 'compte Google'}. Vos chambres et factures sont synchronisées avec Cloud Firestore.`
                  : isPinSession
                  ? 'Vous utilisez actuellement le mode Code PIN local. Connectez votre compte Google pour activer la synchronisation temps réel Cloud Firestore multi-appareils.'
                  : 'Non connecté.'}
              </p>
              {!user && (
                <button
                  type="button"
                  onClick={signIn}
                  className="w-full py-2.5 rounded-lg border border-[#D4AF6A]/45 text-xs font-medium text-[#E4C585] hover:bg-[#D4AF6A]/10"
                >
                  Connecter un compte Google
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Audit Log tab */}
      {tab === 'audit' && (
        <div className="bg-[#131317] border border-white/8 rounded-2xl overflow-hidden">
          <div className="divide-y divide-white/6 text-xs">
            {auditLogs.length === 0 ? (
              <p className="p-8 text-center text-[#A6A095]">Aucune entrée dans le journal d’audit.</p>
            ) : (
              auditLogs.map((log) => (
                <div key={log.id} className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <span className="font-medium text-[#F5F2EB]">{log.action.replace(/_/g, ' ')}</span>
                    <span className="text-[#A6A095]"> · {log.target}</span>
                    {log.details && <p className="text-[#A6A095] mt-0.5">{log.details}</p>}
                  </div>
                  <span className="text-[#A6A095] shrink-0">{log.actorName || log.actorUid}</span>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Room edit modal */}
      <Modal
        open={roomModalOpen}
        onClose={() => setRoomModalOpen(false)}
        title={editingRoom ? `Modifier Chambre ${editingRoom.number}` : 'Nouvelle chambre'}
        maxWidth="max-w-lg"
      >
        <form onSubmit={handleSaveRoom} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-[#A6A095] mb-1">Numéro</label>
              <input value={rNumber} onChange={(e) => setRNumber(e.target.value)} required className="w-full h-10 px-3 rounded-lg bg-[#0B0B0D] border border-white/12 text-sm font-mono text-[#F5F2EB]" />
            </div>
            <div>
              <label className="block text-xs text-[#A6A095] mb-1">Catégorie</label>
              <select value={rCategory} onChange={(e) => setRCategory(e.target.value as RoomCategory)} className="w-full h-10 px-3 rounded-lg bg-[#0B0B0D] border border-white/12 text-sm text-[#F5F2EB]">
                <option value="Standard">Standard</option>
                <option value="Supérieure">Supérieure</option>
                <option value="Exécutive">Exécutive</option>
                <option value="Suite Signature">Suite Signature</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs text-[#A6A095] mb-1">Nom de la chambre</label>
            <input value={rName} onChange={(e) => setRName(e.target.value)} required className="w-full h-10 px-3 rounded-lg bg-[#0B0B0D] border border-white/12 text-sm text-[#F5F2EB]" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-[#A6A095] mb-1">Aile</label>
              <input value={rWing} onChange={(e) => setRWing(e.target.value)} required className="w-full h-10 px-3 rounded-lg bg-[#0B0B0D] border border-white/12 text-sm text-[#F5F2EB]" />
            </div>
            <div>
              <label className="block text-xs text-[#A6A095] mb-1">Étage</label>
              <input type="number" min={0} value={rFloor} onChange={(e) => setRFloor(e.target.value)} className="w-full h-10 px-3 rounded-lg bg-[#0B0B0D] border border-white/12 text-sm font-mono text-[#F5F2EB]" />
            </div>
          </div>

          {/* Photo & carousel picker inside room modal */}
          <div className="space-y-3 pt-2 border-t border-white/8">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs text-[#A6A095]">
                {editingRoom
                  ? `Carrousel de la chambre (${getRoomGallery(rooms.find((x) => x.id === editingRoom.id) || editingRoom).length} photos)`
                  : 'Photo principale'}
              </label>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 text-xs text-[#E4C585] hover:text-[#D4AF6A]"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Importer des photos</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                onChange={async (e) => {
                  const created = await uploadCustomImages(e.target.files || [], rCategory);
                  if (created.length > 0) {
                    setRImageUrl(created[0].ref);
                    if (editingRoom) {
                      for (const entry of created) {
                        await addImageToRoomGallery(editingRoom, entry.ref);
                      }
                    }
                  }
                  e.target.value = '';
                }}
              />
            </div>

            {editingRoom && (() => {
              const liveRoom = rooms.find((x) => x.id === editingRoom.id) || editingRoom;
              const currentGallery = getRoomGallery(liveRoom);
              if (currentGallery.length === 0) return null;
              return (
                <div className="flex flex-wrap gap-2">
                  {currentGallery.map((url, idx) => {
                    const isPrimary = rImageUrl === url;
                    return (
                      <div
                        key={url}
                        className={`relative w-16 h-12 rounded-lg overflow-hidden border ${
                          isPrimary ? 'border-[#D4AF6A] ring-1 ring-[#D4AF6A]' : 'border-white/15'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={async () => {
                            setRImageUrl(url);
                            await setPrimaryRoomImage(liveRoom, url);
                          }}
                          title="Définir comme photo principale"
                          className="w-full h-full"
                        >
                          <LuxuryImage src={url} alt={`Photo ${idx + 1}`} className="w-full h-full object-cover" />
                        </button>
                        {currentGallery.length > 1 && (
                          <button
                            type="button"
                            onClick={() => removeImageFromRoomGallery(liveRoom, url)}
                            className="absolute top-0.5 right-0.5 w-4 h-4 rounded-full bg-black/80 text-white flex items-center justify-center hover:bg-[#C85A53]"
                            aria-label="Retirer du carrousel"
                          >
                            <X className="w-2.5 h-2.5" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              );
            })()}

            <div className="grid grid-cols-5 gap-2">
              {[
                ...customImages.map((c) => ({ id: c.id, url: c.ref, label: c.label })),
                ...SUITE_GALLERY.map((g) => ({ id: g.id, url: g.url, label: g.label })),
              ]
                .slice(0, 10)
                .map((thumb) => {
                  const active = rImageUrl === thumb.url;
                  const liveRoom = editingRoom ? rooms.find((x) => x.id === editingRoom.id) || editingRoom : null;
                  const inCarousel = liveRoom ? getRoomGallery(liveRoom).includes(thumb.url) : active;
                  return (
                    <button
                      key={thumb.id}
                      type="button"
                      onClick={async () => {
                        if (liveRoom) {
                          if (!inCarousel) {
                            await addImageToRoomGallery(liveRoom, thumb.url);
                          } else {
                            setRImageUrl(thumb.url);
                          }
                        } else {
                          setRImageUrl(thumb.url);
                        }
                      }}
                      title={thumb.label}
                      className={`relative aspect-[4/3] rounded-lg overflow-hidden border ${
                        active
                          ? 'border-[#D4AF6A] ring-1 ring-[#D4AF6A]'
                          : inCarousel
                          ? 'border-[#3FA678]/80'
                          : 'border-white/10'
                      }`}
                    >
                      <LuxuryImage src={thumb.url} alt={thumb.label} className="w-full h-full object-cover" />
                      {inCarousel && (
                        <span
                          className={`absolute inset-0 bg-[#0B0B0D]/40 flex items-center justify-center ${
                            active ? 'text-[#D4AF6A]' : 'text-[#3FA678]'
                          }`}
                        >
                          <Check className="w-4 h-4" />
                        </span>
                      )}
                    </button>
                  );
                })}
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div><label className="block text-[11px] text-[#A6A095] mb-1">1 h (FCFA)</label><input type="number" value={r1h} onChange={(e) => setR1h(e.target.value)} className="w-full h-10 px-2 rounded-lg bg-[#0B0B0D] border border-white/12 text-xs font-mono text-[#F5F2EB]" /></div>
            <div><label className="block text-[11px] text-[#A6A095] mb-1">2 h (FCFA)</label><input type="number" value={r2h} onChange={(e) => setR2h(e.target.value)} className="w-full h-10 px-2 rounded-lg bg-[#0B0B0D] border border-white/12 text-xs font-mono text-[#F5F2EB]" /></div>
            <div><label className="block text-[11px] text-[#A6A095] mb-1">3 h (FCFA)</label><input type="number" value={r3h} onChange={(e) => setR3h(e.target.value)} className="w-full h-10 px-2 rounded-lg bg-[#0B0B0D] border border-white/12 text-xs font-mono text-[#F5F2EB]" /></div>
            <div><label className="block text-[11px] text-[#A6A095] mb-1">6 h (FCFA)</label><input type="number" value={r6h} onChange={(e) => setR6h(e.target.value)} className="w-full h-10 px-2 rounded-lg bg-[#0B0B0D] border border-white/12 text-xs font-mono text-[#F5F2EB]" /></div>
            <div><label className="block text-[11px] text-[#A6A095] mb-1">Demi-nuit</label><input type="number" value={rHalf} onChange={(e) => setRHalf(e.target.value)} className="w-full h-10 px-2 rounded-lg bg-[#0B0B0D] border border-white/12 text-xs font-mono text-[#F5F2EB]" /></div>
            <div><label className="block text-[11px] text-[#A6A095] mb-1">Nuitée</label><input type="number" value={rFull} onChange={(e) => setRFull(e.target.value)} className="w-full h-10 px-2 rounded-lg bg-[#0B0B0D] border border-white/12 text-xs font-mono text-[#F5F2EB]" /></div>
          </div>
          <button type="submit" className="w-full py-3 rounded-lg bg-[#D4AF6A] text-[#0B0B0D] text-sm font-semibold hover:bg-[#E4C585]">
            Enregistrer la chambre
          </button>
        </form>
      </Modal>
    </div>
  );
}
