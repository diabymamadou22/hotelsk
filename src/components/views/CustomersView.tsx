import React, { useMemo, useState } from 'react';
import { Crown, Plus, Search } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { formatFCFA, safeId } from '../../lib/format';
import { Customer, CustomerTier } from '../../types';
import { EmptyState, Modal, SectionHeader } from '../ui/Shared';

const TIER_ORDER: CustomerTier[] = ['Noir', 'Or', 'Argent', 'Bronze'];

export function CustomersView() {
  const { customers, settings, saveCustomer } = useApp();
  const [search, setSearch] = useState('');
  const [tierFilter, setTierFilter] = useState<'all' | CustomerTier>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Customer | null>(null);

  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [ncc, setNcc] = useState('');
  const [preferences, setPreferences] = useState('');
  const [pointsBalance, setPointsBalance] = useState('0');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return customers.filter((c) => {
      if (tierFilter !== 'all' && c.tier !== tierFilter) return false;
      if (!q) return true;
      return (
        c.fullName.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        (c.ncc || '').toLowerCase().includes(q)
      );
    });
  }, [customers, search, tierFilter]);

  const totalPoints = customers.reduce((acc, c) => acc + c.pointsBalance, 0);

  const openNew = () => {
    setEditing(null);
    setFullName('');
    setPhone('');
    setEmail('');
    setNcc('');
    setPreferences('');
    setPointsBalance('0');
    setModalOpen(true);
  };

  const openEdit = (c: Customer) => {
    setEditing(c);
    setFullName(c.fullName);
    setPhone(c.phone);
    setEmail(c.email || '');
    setNcc(c.ncc || '');
    setPreferences(c.preferences || '');
    setPointsBalance(String(c.pointsBalance));
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await saveCustomer({
      id: editing?.id || safeId('cust'),
      fullName: fullName.trim(),
      phone: phone.trim(),
      ...(email.trim() ? { email: email.trim() } : {}),
      ...(ncc.trim() ? { ncc: ncc.trim().toUpperCase() } : {}),
      ...(preferences.trim() ? { preferences: preferences.trim() } : {}),
      tier: editing?.tier || 'Bronze',
      pointsBalance: Math.max(0, Math.round(Number(pointsBalance) || 0)),
      totalSpentFCFA: editing?.totalSpentFCFA || 0,
      visitsCount: editing?.visitsCount || 0,
      ...(editing?.lastVisitAt ? { lastVisitAt: editing.lastVisitAt } : {}),
    });
    setModalOpen(false);
  };

  const tierTextColor = (t: CustomerTier) => {
    switch (t) {
      case 'Noir':
        return 'text-[#E4C585]';
      case 'Or':
        return 'text-[#D4AF6A]';
      case 'Argent':
        return 'text-[#F5F2EB]';
      case 'Bronze':
        return 'text-[#A6A095]';
    }
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Programme de fidélité"
        subtitle={`${settings.pointsPer1000FCFA} pts gagnés / 1 000 FCFA · 1 pt = ${settings.fcfaPerPoint} FCFA de remise · ${totalPoints.toLocaleString('fr-FR')} pts en circulation`}
        action={
          <button
            type="button"
            onClick={openNew}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#D4AF6A] text-[#0B0B0D] text-xs font-semibold hover:bg-[#E4C585] whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Nouveau client</span>
          </button>
        }
      />

      {/* Tier thresholds strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 bg-[#131317] border border-white/8 rounded-2xl divide-y lg:divide-y-0 lg:divide-x divide-white/8 text-xs">
        {[
          { tier: 'Bronze', threshold: 'Dès la 1re visite' },
          { tier: 'Argent', threshold: 'À partir de 250 000 FCFA' },
          { tier: 'Or', threshold: 'À partir de 650 000 FCFA' },
          { tier: 'Noir', threshold: 'À partir de 1 500 000 FCFA' },
        ].map((item) => (
          <div key={item.tier} className="p-4 sm:p-5">
            <p className="flex items-center gap-1.5 text-sm font-medium text-[#F5F2EB]">
              <Crown className="w-3.5 h-3.5 text-[#D4AF6A]" />
              <span>{item.tier}</span>
            </p>
            <p className="text-[#A6A095] mt-1">{item.threshold}</p>
          </div>
        ))}
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-[#131317] border border-white/8 rounded-xl w-fit">
          <button
            type="button"
            onClick={() => setTierFilter('all')}
            className={`px-3.5 py-2 rounded-lg text-xs font-medium ${
              tierFilter === 'all' ? 'bg-[#D4AF6A] text-[#0B0B0D]' : 'text-[#A6A095] hover:text-[#F5F2EB]'
            }`}
          >
            Tous
          </button>
          {TIER_ORDER.map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTierFilter(t)}
              className={`px-3.5 py-2 rounded-lg text-xs font-medium ${
                tierFilter === t ? 'bg-[#D4AF6A] text-[#0B0B0D]' : 'text-[#A6A095] hover:text-[#F5F2EB]'
              }`}
            >
              {t}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-[#A6A095] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Nom, téléphone ou NCC…"
            className="w-full h-10 pl-9 pr-3 rounded-lg bg-[#131317] border border-white/10 text-xs text-[#F5F2EB]"
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="Aucun client trouvé"
          description="Inscrivez vos clients réguliers pour cumuler automatiquement leurs points et débloquer des remises lors de l’encaissement."
          actionLabel="Ajouter un client"
          onAction={openNew}
        />
      ) : (
        <div className="bg-[#131317] border border-white/8 rounded-2xl overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[720px]">
            <thead>
              <tr className="border-b border-white/8 text-[11px] font-medium text-[#A6A095]">
                <th className="py-3.5 px-5">Client</th>
                <th className="py-3.5 px-4">Niveau</th>
                <th className="py-3.5 px-4 text-right">Points</th>
                <th className="py-3.5 px-4 text-right">Valeur remise</th>
                <th className="py-3.5 px-4 text-right">Cumul dépensé</th>
                <th className="py-3.5 px-4 text-right">Séjours</th>
                <th className="py-3.5 px-5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/6 text-sm">
              {filtered.map((c) => (
                <tr key={c.id} className="hover:bg-white/[0.02]">
                  <td className="py-3.5 px-5">
                    <p className="text-[#F5F2EB] font-medium">{c.fullName}</p>
                    <p className="text-xs text-[#A6A095] font-mono tabular-nums">
                      {c.phone}
                      {c.ncc ? ` · NCC ${c.ncc}` : ''}
                    </p>
                  </td>
                  <td className={`py-3.5 px-4 text-xs font-medium ${tierTextColor(c.tier)}`}>{c.tier}</td>
                  <td className="py-3.5 px-4 text-right font-mono tabular-nums text-[#E4C585]">
                    {c.pointsBalance.toLocaleString('fr-FR')}
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono text-xs tabular-nums text-[#3FA678]">
                    {formatFCFA(c.pointsBalance * settings.fcfaPerPoint)}
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono text-xs tabular-nums text-[#F5F2EB]">
                    {formatFCFA(c.totalSpentFCFA)}
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono text-xs tabular-nums text-[#A6A095]">
                    {c.visitsCount}
                  </td>
                  <td className="py-3.5 px-5 text-right">
                    <button
                      type="button"
                      onClick={() => openEdit(c)}
                      className="px-3 py-1.5 rounded-md border border-white/12 text-xs text-[#F5F2EB] hover:border-[#D4AF6A]/45"
                    >
                      Modifier
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Modifier le profil client' : 'Nouveau client fidélité'}
        maxWidth="max-w-md"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs text-[#A6A095] mb-1.5">Nom complet / Raison sociale</label>
            <input
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              required
              maxLength={140}
              className="w-full h-11 px-3 rounded-lg bg-[#0B0B0D] border border-white/12 text-sm text-[#F5F2EB]"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-[#A6A095] mb-1.5">Téléphone</label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                required
                maxLength={32}
                className="w-full h-11 px-3 rounded-lg bg-[#0B0B0D] border border-white/12 text-sm text-[#F5F2EB]"
              />
            </div>
            <div>
              <label className="block text-xs text-[#A6A095] mb-1.5">NCC B2B (optionnel)</label>
              <input
                type="text"
                value={ncc}
                onChange={(e) => setNcc(e.target.value.toUpperCase())}
                maxLength={16}
                placeholder="1904821M"
                className="w-full h-11 px-3 rounded-lg bg-[#0B0B0D] border border-white/12 text-sm font-mono text-[#F5F2EB]"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-[#A6A095] mb-1.5">E-mail</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                maxLength={180}
                className="w-full h-11 px-3 rounded-lg bg-[#0B0B0D] border border-white/12 text-sm text-[#F5F2EB]"
              />
            </div>
            <div>
              <label className="block text-xs text-[#A6A095] mb-1.5">Solde de points</label>
              <input
                type="number"
                min={0}
                value={pointsBalance}
                onChange={(e) => setPointsBalance(e.target.value)}
                className="w-full h-11 px-3 rounded-lg bg-[#0B0B0D] border border-white/12 text-sm font-mono tabular-nums text-[#F5F2EB]"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs text-[#A6A095] mb-1.5">Préférences</label>
            <textarea
              value={preferences}
              onChange={(e) => setPreferences(e.target.value)}
              rows={2}
              maxLength={400}
              className="w-full p-3 rounded-lg bg-[#0B0B0D] border border-white/12 text-sm text-[#F5F2EB]"
            />
          </div>
          <button
            type="submit"
            className="w-full py-3 rounded-lg bg-[#D4AF6A] text-[#0B0B0D] text-sm font-semibold hover:bg-[#E4C585]"
          >
            Enregistrer
          </button>
        </form>
      </Modal>
    </div>
  );
}
