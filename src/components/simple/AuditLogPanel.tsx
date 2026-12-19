import { useMemo, useState } from 'react';
import { Search, ShieldCheck, Trash2 } from 'lucide-react';
import { formatDateTime } from '../../lib/format';
import { AuditLogCategory, AuditLogItem } from '../../lib/simpleStore';

const CATEGORY_LABELS: Record<'all' | AuditLogCategory, string> = {
  all: 'Tout',
  sejour: 'Séjours',
  chambre: 'Chambres',
  menage: 'Ménage',
  caisse: 'Caisse',
  depense: 'Dépenses',
  historique: 'Historique',
  reglages: 'Réglages',
};

const CATEGORY_TONES: Record<AuditLogCategory, string> = {
  sejour: 'bg-[#EFF6FF] text-[#1D4ED8] border-[#BFDBFE]',
  chambre: 'bg-[#F8FAFC] text-[#334155] border-[#CBD5E1]',
  menage: 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]',
  caisse: 'bg-[#ECFDF5] text-[#047857] border-[#A7F3D0]',
  depense: 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]',
  historique: 'bg-[#FEF2F2] text-[#991B1B] border-[#FECACA]',
  reglages: 'bg-[#F3F4F6] text-[#374151] border-[#D1D5DB]',
};

export function AuditLogPanel({
  entries,
  isManager,
  onClear,
}: {
  entries: AuditLogItem[];
  isManager: boolean;
  onClear: () => void;
}) {
  const [category, setCategory] = useState<'all' | AuditLogCategory>('all');
  const [search, setSearch] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return entries.filter((item) => {
      if (category !== 'all' && item.category !== category) return false;
      if (!q) return true;
      return (
        item.action.toLowerCase().includes(q) ||
        item.actorName.toLowerCase().includes(q) ||
        (item.target || '').toLowerCase().includes(q) ||
        (item.details || '').toLowerCase().includes(q)
      );
    });
  }, [entries, category, search]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs text-[#6B7280]">
          <ShieldCheck className="w-4 h-4 text-[#059669]" />
          <span>
            Trace automatique des annulations, modifications de prix, suppressions, ménages et clôtures de caisse.
          </span>
        </div>
        {isManager && entries.length > 0 && (
          confirmClear ? (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  onClear();
                  setConfirmClear(false);
                }}
                className="h-8 px-3 rounded-lg bg-[#DC2626] text-white text-xs font-semibold hover:bg-[#B91C1C]"
              >
                Confirmer
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="h-8 px-2.5 rounded-lg border border-[#E5E7EB] bg-white text-xs font-medium text-[#4B5563]"
              >
                Annuler
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              className="h-8 px-3 rounded-lg border border-[#E5E7EB] bg-white text-xs font-medium text-[#DC2626] hover:bg-[#FEF2F2] inline-flex items-center gap-1.5"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Vider le journal</span>
            </button>
          )
        )}
      </div>

      {/* Filter & search bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex items-center gap-1 overflow-x-auto max-w-full pb-0.5">
          {(Object.keys(CATEGORY_LABELS) as Array<'all' | AuditLogCategory>).map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`h-8 px-2.5 rounded-lg text-xs font-medium whitespace-nowrap border transition-colors ${
                category === cat
                  ? 'bg-[#111827] border-[#111827] text-white'
                  : 'bg-white border-[#E5E7EB] text-[#4B5563] hover:text-[#111827]'
              }`}
            >
              {CATEGORY_LABELS[cat]}
            </button>
          ))}
        </div>
        <div className="relative sm:w-64">
          <Search className="w-3.5 h-3.5 text-[#9CA3AF] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Rechercher opérateur, chambre..."
            className="w-full h-9 pl-8 pr-3 rounded-xl bg-white border border-[#E5E7EB] text-xs focus:border-[#2563EB] focus:outline-none"
          />
        </div>
      </div>

      {/* Entries list */}
      <div className="bg-white border border-[#E5E7EB] rounded-2xl divide-y divide-[#F1F5F9] overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-8 text-center text-xs text-[#6B7280]">
            Aucune action sensible enregistrée pour ce filtre.
          </div>
        ) : (
          filtered.map((item) => (
            <div
              key={item.id}
              className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
            >
              <div className="space-y-0.5 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`px-2 py-0.5 rounded-md border text-[10px] font-semibold whitespace-nowrap ${
                      CATEGORY_TONES[item.category]
                    }`}
                  >
                    {CATEGORY_LABELS[item.category]}
                  </span>
                  <span className="font-semibold text-[#111827]">{item.action}</span>
                  {item.target && (
                    <span className="text-[#4B5563] font-medium">· {item.target}</span>
                  )}
                </div>
                {item.details && (
                  <p className="text-[#6B7280] leading-relaxed">{item.details}</p>
                )}
              </div>
              <div className="text-left sm:text-right shrink-0 text-[11px] text-[#6B7280] tabular-nums">
                <p className="font-medium text-[#374151]">
                  {item.actorName}{' '}
                  <span className="font-normal text-[#9CA3AF]">
                    ({item.actorRole === 'gerant' ? 'Gérant' : 'Réception'})
                  </span>
                </p>
                <p>{formatDateTime(item.createdAt)}</p>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
