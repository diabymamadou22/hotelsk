import React, { useEffect, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { formatFCFA, safeId } from '../../lib/format';
import { BRAND_IMAGES } from '../../lib/seedData';
import { ROLE_LABELS, Room, RoomCategory, UserRole } from '../../types';
import { Modal, SectionHeader } from '../ui/Shared';

type AdminTab = 'fiscal' | 'rooms' | 'team' | 'audit';

export function AdminView() {
  const {
    settings,
    rooms,
    usersList,
    auditLogs,
    isAdmin,
    updateSettings,
    saveRoom,
    deleteRoom,
    updateUserRole,
    initializeDemoData,
  } = useApp();

  const [tab, setTab] = useState<AdminTab>('fiscal');
  const [form, setForm] = useState(settings);

  useEffect(() => {
    setForm(settings);
  }, [settings]);

  // Room editor modal
  const [roomModalOpen, setRoomModalOpen] = useState(false);
  const [editingRoom, setEditingRoom] = useState<Room | null>(null);
  const [rNumber, setRNumber] = useState('');
  const [rName, setRName] = useState('');
  const [rWing, setRWing] = useState('Aile Prestige');
  const [rFloor, setRFloor] = useState('1');
  const [rCategory, setRCategory] = useState<RoomCategory>('Supérieure');
  const [r1h, setR1h] = useState('10000');
  const [r2h, setR2h] = useState('15000');
  const [r3h, setR3h] = useState('20000');
  const [r6h, setR6h] = useState('32000');
  const [rHalf, setRHalf] = useState('38000');
  const [rFull, setRFull] = useState('52000');

  const openNewRoom = () => {
    setEditingRoom(null);
    setRNumber('');
    setRName('');
    setRWing('Aile Jardin');
    setRFloor('1');
    setRCategory('Supérieure');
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
      imageUrl:
        editingRoom?.imageUrl ||
        (rCategory === 'Suite Signature' ? BRAND_IMAGES.suiteRoyale : BRAND_IMAGES.executive),
    });
    setRoomModalOpen(false);
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Administration"
        subtitle="Paramètres fiscaux FNE, tarification par chambre, gestion des rôles et journal d’audit"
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
