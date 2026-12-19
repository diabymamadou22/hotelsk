import { useMemo } from 'react';
import { Download, Printer } from 'lucide-react';
import {
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
} from 'recharts';
import { useApp } from '../../context/AppContext';
import { exportToCsv, formatDateTime, formatFCFA } from '../../lib/format';
import { PAYMENT_METHOD_LABELS, PaymentMethod } from '../../types';
import { SectionHeader } from '../ui/Shared';

const PIE_COLORS = ['#D4AF6A', '#3FA678', '#E4C585', '#A6A095'];

export function ReportsView() {
  const { payments, invoices, cashSessions, settings } = useApp();

  const summary = useMemo(() => {
    const grossSales = invoices
      .filter((i) => i.invoiceType === 'vente')
      .reduce((acc, i) => acc + i.amountTTC, 0);
    const creditNotes = invoices
      .filter((i) => i.invoiceType === 'avoir')
      .reduce((acc, i) => acc + i.amountTTC, 0);
    const netHT = invoices.reduce((acc, i) => acc + (i.invoiceType === 'avoir' ? -i.amountHT : i.amountHT), 0);
    const netTVA = invoices.reduce((acc, i) => acc + (i.invoiceType === 'avoir' ? -i.amountTVA : i.amountTVA), 0);
    const netTTC = grossSales - creditNotes;

    const methods: PaymentMethod[] = ['orange_money', 'wave', 'mtn_momo', 'especes'];
    const byMethod = methods.map((m) => {
      const subset = payments.filter((p) => p.method === m);
      return {
        method: m,
        name: PAYMENT_METHOD_LABELS[m],
        count: subset.length,
        total: subset.reduce((acc, p) => acc + p.amount, 0),
      };
    });

    return { grossSales, creditNotes, netHT, netTVA, netTTC, byMethod };
  }, [payments, invoices]);

  const handleExport = () => {
    exportToCsv(
      `rapport-financier-${new Date().toISOString().slice(0, 10)}.csv`,
      ['Date', 'Moyen', 'Référence', 'Caissier', 'Montant TTC (FCFA)'],
      payments.map((p) => [
        formatDateTime(p.paidAt),
        PAYMENT_METHOD_LABELS[p.method],
        p.operatorReference || '',
        p.cashierName || '',
        p.amount,
      ])
    );
  };

  return (
    <div className="space-y-8">
      <SectionHeader
        title="Rapport financier détaillé"
        subtitle={`Synthèse comptable & fiscale FCFA · Régime ${settings.taxRegime} (TVA ${settings.taxRegime === 'RME' ? 0 : settings.tvaRate} %)`}
        action={
          <div className="flex items-center gap-2 no-print">
            <button
              type="button"
              onClick={handleExport}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-white/12 text-xs text-[#F5F2EB] hover:border-[#D4AF6A]/45 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#D4AF6A] text-[#0B0B0D] text-xs font-semibold hover:bg-[#E4C585] whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Imprimer</span>
            </button>
          </div>
        }
      />

      {/* Tax & revenue summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 bg-[#131317] border border-white/8 rounded-2xl divide-y lg:divide-y-0 lg:divide-x divide-white/8">
        <div className="p-5 sm:p-6">
          <p className="text-xs text-[#A6A095]">Chiffre d’affaires HT net</p>
          <p className="font-mono text-2xl tabular-nums text-[#F5F2EB] mt-1.5">{formatFCFA(summary.netHT)}</p>
        </div>
        <div className="p-5 sm:p-6">
          <p className="text-xs text-[#A6A095]">TVA collectée nette</p>
          <p className="font-mono text-2xl tabular-nums text-[#F5F2EB] mt-1.5">{formatFCFA(summary.netTVA)}</p>
        </div>
        <div className="p-5 sm:p-6">
          <p className="text-xs text-[#A6A095]">Avoirs déduits</p>
          <p className="font-mono text-2xl tabular-nums text-[#C85A53] mt-1.5">
            {summary.creditNotes > 0 ? `−${formatFCFA(summary.creditNotes)}` : '0 FCFA'}
          </p>
        </div>
        <div className="p-5 sm:p-6">
          <p className="text-xs text-[#A6A095]">Net facturé TTC</p>
          <p className="font-mono text-2xl tabular-nums text-[#E4C585] mt-1.5">{formatFCFA(summary.netTTC)}</p>
        </div>
      </div>

      {/* Payment distribution */}
      <div className="grid lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 bg-[#131317] border border-white/8 rounded-2xl overflow-x-auto">
          <div className="px-6 py-5 border-b border-white/8">
            <h2 className="font-display text-2xl text-[#F5F2EB]">Ventilation des encaissements</h2>
          </div>
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-white/8 text-[11px] font-medium text-[#A6A095]">
                <th className="py-3 px-6">Moyen de paiement</th>
                <th className="py-3 px-4 text-right">Transactions</th>
                <th className="py-3 px-6 text-right">Montant TTC</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/6 text-sm">
              {summary.byMethod.map((row) => (
                <tr key={row.method}>
                  <td className="py-3.5 px-6 text-[#F5F2EB]">{row.name}</td>
                  <td className="py-3.5 px-4 text-right font-mono tabular-nums text-[#A6A095]">{row.count}</td>
                  <td className="py-3.5 px-6 text-right font-mono tabular-nums text-[#E4C585]">
                    {formatFCFA(row.total)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="lg:col-span-5 bg-[#131317] border border-white/8 rounded-2xl p-6 flex flex-col">
          <h2 className="font-display text-2xl text-[#F5F2EB] mb-4">Répartition visuelle</h2>
          <div className="h-[220px] w-full flex-1">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={summary.byMethod.filter((b) => b.total > 0)}
                  dataKey="total"
                  nameKey="name"
                  innerRadius={56}
                  outerRadius={84}
                  paddingAngle={2}
                >
                  {summary.byMethod
                    .filter((b) => b.total > 0)
                    .map((_, idx) => (
                      <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                    ))}
                </Pie>
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#1A1A20',
                    border: '1px solid rgba(212,175,106,0.28)',
                    borderRadius: '10px',
                    color: '#F5F2EB',
                    fontSize: '12px',
                  }}
                  formatter={(v) => [formatFCFA(Number(v) || 0), 'Total']}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Cash Sessions history */}
      <div className="bg-[#131317] border border-white/8 rounded-2xl overflow-x-auto">
        <div className="px-6 py-5 border-b border-white/8">
          <h2 className="font-display text-2xl text-[#F5F2EB]">Historique des sessions de caisse</h2>
        </div>
        <table className="w-full text-left border-collapse min-w-[680px]">
          <thead>
            <tr className="border-b border-white/8 text-[11px] font-medium text-[#A6A095]">
              <th className="py-3 px-6">Ouverture</th>
              <th className="py-3 px-4">Responsable</th>
              <th className="py-3 px-4 text-right">Fond initial</th>
              <th className="py-3 px-4 text-right">Espèces comptées</th>
              <th className="py-3 px-6">Statut</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/6 text-sm">
            {cashSessions.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-8 text-center text-xs text-[#A6A095]">
                  Aucune session de caisse enregistrée.
                </td>
              </tr>
            ) : (
              cashSessions.map((cs) => (
                <tr key={cs.id}>
                  <td className="py-3.5 px-6 text-xs text-[#A6A095] tabular-nums">{formatDateTime(cs.openedAt)}</td>
                  <td className="py-3.5 px-4 text-[#F5F2EB]">{cs.openedByName}</td>
                  <td className="py-3.5 px-4 text-right font-mono tabular-nums text-[#A6A095]">
                    {formatFCFA(cs.openingFloat)}
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono tabular-nums text-[#F5F2EB]">
                    {cs.countedCash !== undefined ? formatFCFA(cs.countedCash) : '—'}
                  </td>
                  <td className={`py-3.5 px-6 text-xs ${cs.status === 'ouverte' ? 'text-[#3FA678]' : 'text-[#A6A095]'}`}>
                    {cs.status === 'ouverte' ? 'Ouverte' : 'Clôturée'}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
