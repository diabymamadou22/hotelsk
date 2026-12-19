import React, { useMemo, useState } from 'react';
import { AlertTriangle, ArrowLeftRight, Plus } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { formatFCFA, safeId } from '../../lib/format';
import { StockCategory, StockItem, StockMovementType } from '../../types';
import { EmptyState, Modal, SectionHeader } from '../ui/Shared';

const CATEGORIES: StockCategory[] = ['Boissons', 'Champagnes', 'Snacks', 'Lingerie', 'Hygiène', 'Entretien'];

export function InventoryView() {
  const {
    warehouses,
    stockItems,
    stockMovements,
    isManager,
    transferOrMoveStock,
    saveStockItem,
    saveWarehouse,
  } = useApp();

  const [whFilter, setWhFilter] = useState<string>('all');
  const [moveModalItem, setMoveModalItem] = useState<StockItem | null>(null);
  const [moveType, setMoveType] = useState<StockMovementType>('transfert');
  const [moveQty, setMoveQty] = useState('1');
  const [toWarehouseId, setToWarehouseId] = useState('');
  const [moveReason, setMoveReason] = useState('');

  const [newItemOpen, setNewItemOpen] = useState(false);
  const [itemSku, setItemSku] = useState('');
  const [itemName, setItemName] = useState('');
  const [itemCat, setItemCat] = useState<StockCategory>('Boissons');
  const [itemUnit, setItemUnit] = useState('bouteille');
  const [itemWh, setItemWh] = useState('');
  const [itemQty, setItemQty] = useState('10');
  const [itemMin, setItemMin] = useState('5');
  const [itemCost, setItemCost] = useState('1000');
  const [itemSale, setItemSale] = useState('2500');

  const [newWhOpen, setNewWhOpen] = useState(false);
  const [whName, setWhName] = useState('');
  const [whCode, setWhCode] = useState('');
  const [whLoc, setWhLoc] = useState('');

  const filtered = useMemo(
    () => (whFilter === 'all' ? stockItems : stockItems.filter((i) => i.warehouseId === whFilter)),
    [stockItems, whFilter]
  );

  const totalValuation = useMemo(
    () => filtered.reduce((acc, i) => acc + i.quantity * i.costPrice, 0),
    [filtered]
  );
  const lowCount = useMemo(
    () => filtered.filter((i) => i.quantity <= i.minThreshold).length,
    [filtered]
  );

  const whNameOf = (id: string) => warehouses.find((w) => w.id === id)?.name || id;

  const openMove = (item: StockItem) => {
    setMoveModalItem(item);
    setMoveType(warehouses.length > 1 ? 'transfert' : 'entree');
    setMoveQty('1');
    const other = warehouses.find((w) => w.id !== item.warehouseId);
    setToWarehouseId(other?.id || '');
    setMoveReason('');
  };

  const handleMoveSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!moveModalItem) return;
    await transferOrMoveStock({
      item: moveModalItem,
      type: moveType,
      quantity: Math.max(1, Number(moveQty) || 1),
      toWarehouseId: moveType === 'transfert' ? toWarehouseId : undefined,
      reason: moveReason.trim() || undefined,
    });
    setMoveModalItem(null);
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Stocks multi-entrepôts"
        subtitle={`${warehouses.length} entrepôt(s) · Valorisation au coût : ${formatFCFA(totalValuation)} · ${lowCount} alerte(s) rupture`}
        action={
          isManager && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setNewWhOpen(true)}
                className="px-3.5 py-2 rounded-lg border border-white/12 text-xs text-[#F5F2EB] hover:border-[#D4AF6A]/45 whitespace-nowrap"
              >
                + Entrepôt
              </button>
              <button
                type="button"
                onClick={() => {
                  setItemWh(warehouses[0]?.id || '');
                  setNewItemOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#D4AF6A] text-[#0B0B0D] text-xs font-semibold hover:bg-[#E4C585] whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Article</span>
              </button>
            </div>
          )
        }
      />

      {/* Warehouse filter tabs */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-[#131317] border border-white/8 rounded-xl w-fit">
        <button
          type="button"
          onClick={() => setWhFilter('all')}
          className={`px-3.5 py-2 rounded-lg text-xs font-medium whitespace-nowrap ${
            whFilter === 'all' ? 'bg-[#D4AF6A] text-[#0B0B0D]' : 'text-[#A6A095] hover:text-[#F5F2EB]'
          }`}
        >
          Tous les entrepôts
        </button>
        {warehouses.map((w) => (
          <button
            key={w.id}
            type="button"
            onClick={() => setWhFilter(w.id)}
            className={`px-3.5 py-2 rounded-lg text-xs font-medium whitespace-nowrap ${
              whFilter === w.id ? 'bg-[#D4AF6A] text-[#0B0B0D]' : 'text-[#A6A095] hover:text-[#F5F2EB]'
            }`}
          >
            {w.name}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="Aucun article dans cet entrepôt"
          description="Ajoutez des boissons, champagnes, parures de linge ou transférez du stock depuis un autre dépôt."
        />
      ) : (
        <div className="bg-[#131317] border border-white/8 rounded-2xl overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[780px]">
            <thead>
              <tr className="border-b border-white/8 text-[11px] font-medium text-[#A6A095]">
                <th className="py-3.5 px-5">Article</th>
                <th className="py-3.5 px-4">Entrepôt</th>
                <th className="py-3.5 px-4">Catégorie</th>
                <th className="py-3.5 px-4 text-right">Quantité</th>
                <th className="py-3.5 px-4 text-right">Prix vente</th>
                <th className="py-3.5 px-4 text-right">Valeur stock</th>
                <th className="py-3.5 px-5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/6 text-sm">
              {filtered.map((item) => {
                const isLow = item.quantity <= item.minThreshold;
                return (
                  <tr key={item.id} className="hover:bg-white/[0.02]">
                    <td className="py-3.5 px-5">
                      <p className="text-[#F5F2EB] font-medium flex items-center gap-2">
                        {isLow && <AlertTriangle className="w-3.5 h-3.5 text-[#D99B43] shrink-0" />}
                        <span>{item.name}</span>
                      </p>
                      <p className="text-xs text-[#A6A095] font-mono">{item.sku}</p>
                    </td>
                    <td className="py-3.5 px-4 text-xs text-[#A6A095]">{whNameOf(item.warehouseId)}</td>
                    <td className="py-3.5 px-4 text-xs text-[#A6A095]">{item.category}</td>
                    <td className={`py-3.5 px-4 text-right font-mono tabular-nums ${isLow ? 'text-[#D99B43]' : 'text-[#F5F2EB]'}`}>
                      {item.quantity} {item.unit}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono text-xs tabular-nums text-[#A6A095]">
                      {item.salePrice > 0 ? formatFCFA(item.salePrice) : 'Interne'}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono text-xs tabular-nums text-[#E4C585]">
                      {formatFCFA(item.quantity * item.costPrice)}
                    </td>
                    <td className="py-3.5 px-5 text-right">
                      <button
                        type="button"
                        onClick={() => openMove(item)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-white/12 text-xs text-[#F5F2EB] hover:border-[#D4AF6A]/45"
                      >
                        <ArrowLeftRight className="w-3 h-3" />
                        <span>Mouvement</span>
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Recent movements log */}
      {stockMovements.length > 0 && (
        <div className="bg-[#131317] border border-white/8 rounded-2xl overflow-hidden">
          <div className="px-6 py-4 border-b border-white/8">
            <h2 className="font-display text-2xl text-[#F5F2EB]">Derniers mouvements</h2>
          </div>
          <div className="divide-y divide-white/6 text-xs">
            {stockMovements.slice(0, 8).map((m) => (
              <div key={m.id} className="px-6 py-3 flex items-center justify-between gap-4">
                <div>
                  <span className="text-[#F5F2EB] font-medium">{m.itemName}</span>
                  <span className="text-[#A6A095]">
                    {' '}
                    · {m.type.replace('_', ' ')} {m.reason ? `— ${m.reason}` : ''}
                  </span>
                </div>
                <span className="font-mono tabular-nums text-[#E4C585] shrink-0">
                  {m.type === 'entree' ? '+' : '−'}
                  {m.quantity}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Movement / transfer modal */}
      <Modal
        open={!!moveModalItem}
        onClose={() => setMoveModalItem(null)}
        title={moveModalItem ? moveModalItem.name : ''}
        subtitle={
          moveModalItem
            ? `Disponible à ${whNameOf(moveModalItem.warehouseId)} : ${moveModalItem.quantity} ${moveModalItem.unit}`
            : ''
        }
        maxWidth="max-w-md"
      >
        {moveModalItem && (
          <form onSubmit={handleMoveSubmit} className="space-y-4">
            <div className="grid grid-cols-3 gap-1 p-1 bg-[#0B0B0D] rounded-lg border border-white/8">
              {(['transfert', 'entree', 'sortie'] as StockMovementType[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setMoveType(t)}
                  className={`py-2 text-xs rounded-md capitalize ${
                    moveType === t ? 'bg-[#D4AF6A] text-[#0B0B0D] font-semibold' : 'text-[#A6A095]'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
            {moveType === 'transfert' && (
              <div>
                <label className="block text-xs text-[#A6A095] mb-1.5">Entrepôt de destination</label>
                <select
                  value={toWarehouseId}
                  onChange={(e) => setToWarehouseId(e.target.value)}
                  required
                  className="w-full h-11 px-3 rounded-lg bg-[#0B0B0D] border border-white/12 text-sm text-[#F5F2EB]"
                >
                  {warehouses
                    .filter((w) => w.id !== moveModalItem.warehouseId)
                    .map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name}
                      </option>
                    ))}
                </select>
              </div>
            )}
            <div>
              <label className="block text-xs text-[#A6A095] mb-1.5">Quantité ({moveModalItem.unit})</label>
              <input
                type="number"
                min={1}
                value={moveQty}
                onChange={(e) => setMoveQty(e.target.value)}
                required
                className="w-full h-11 px-3 rounded-lg bg-[#0B0B0D] border border-white/12 text-sm font-mono tabular-nums text-[#F5F2EB]"
              />
            </div>
            <div>
              <label className="block text-xs text-[#A6A095] mb-1.5">Motif / référence</label>
              <input
                type="text"
                value={moveReason}
                onChange={(e) => setMoveReason(e.target.value)}
                placeholder="Ex : Réassort week-end"
                className="w-full h-11 px-3 rounded-lg bg-[#0B0B0D] border border-white/12 text-sm text-[#F5F2EB]"
              />
            </div>
            <button
              type="submit"
              className="w-full py-3 rounded-lg bg-[#D4AF6A] text-[#0B0B0D] text-sm font-semibold hover:bg-[#E4C585]"
            >
              Valider le mouvement
            </button>
          </form>
        )}
      </Modal>

      {/* New Stock Item modal */}
      <Modal open={newItemOpen} onClose={() => setNewItemOpen(false)} title="Nouvel article en stock" maxWidth="max-w-md">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await saveStockItem({
              id: safeId('stk'),
              sku: itemSku.trim().toUpperCase(),
              name: itemName.trim(),
              category: itemCat,
              unit: itemUnit.trim() || 'unité',
              warehouseId: itemWh || warehouses[0]?.id || 'wh-central',
              quantity: Math.max(0, Number(itemQty) || 0),
              minThreshold: Math.max(0, Number(itemMin) || 0),
              costPrice: Math.max(0, Number(itemCost) || 0),
              salePrice: Math.max(0, Number(itemSale) || 0),
            });
            setNewItemOpen(false);
          }}
          className="space-y-4"
        >
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-[#A6A095] mb-1">Référence SKU</label>
              <input
                value={itemSku}
                onChange={(e) => setItemSku(e.target.value)}
                required
                placeholder="BO-JUS-1L"
                className="w-full h-10 px-3 rounded-lg bg-[#0B0B0D] border border-white/12 text-sm font-mono text-[#F5F2EB]"
              />
            </div>
            <div>
              <label className="block text-xs text-[#A6A095] mb-1">Catégorie</label>
              <select
                value={itemCat}
                onChange={(e) => setItemCat(e.target.value as StockCategory)}
                className="w-full h-10 px-3 rounded-lg bg-[#0B0B0D] border border-white/12 text-sm text-[#F5F2EB]"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs text-[#A6A095] mb-1">Désignation</label>
            <input
              value={itemName}
              onChange={(e) => setItemName(e.target.value)}
              required
              className="w-full h-10 px-3 rounded-lg bg-[#0B0B0D] border border-white/12 text-sm text-[#F5F2EB]"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-[#A6A095] mb-1">Entrepôt</label>
              <select
                value={itemWh}
                onChange={(e) => setItemWh(e.target.value)}
                className="w-full h-10 px-3 rounded-lg bg-[#0B0B0D] border border-white/12 text-sm text-[#F5F2EB]"
              >
                {warehouses.map((w) => (
                  <option key={w.id} value={w.id}>{w.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs text-[#A6A095] mb-1">Unité</label>
              <input
                value={itemUnit}
                onChange={(e) => setItemUnit(e.target.value)}
                className="w-full h-10 px-3 rounded-lg bg-[#0B0B0D] border border-white/12 text-sm text-[#F5F2EB]"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-[#A6A095] mb-1">Quantité initiale</label>
              <input type="number" min={0} value={itemQty} onChange={(e) => setItemQty(e.target.value)} className="w-full h-10 px-3 rounded-lg bg-[#0B0B0D] border border-white/12 text-sm font-mono text-[#F5F2EB]" />
            </div>
            <div>
              <label className="block text-xs text-[#A6A095] mb-1">Seuil alerte</label>
              <input type="number" min={0} value={itemMin} onChange={(e) => setItemMin(e.target.value)} className="w-full h-10 px-3 rounded-lg bg-[#0B0B0D] border border-white/12 text-sm font-mono text-[#F5F2EB]" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-[#A6A095] mb-1">Coût unitaire (FCFA)</label>
              <input type="number" min={0} value={itemCost} onChange={(e) => setItemCost(e.target.value)} className="w-full h-10 px-3 rounded-lg bg-[#0B0B0D] border border-white/12 text-sm font-mono text-[#F5F2EB]" />
            </div>
            <div>
              <label className="block text-xs text-[#A6A095] mb-1">Prix vente (0 = interne)</label>
              <input type="number" min={0} value={itemSale} onChange={(e) => setItemSale(e.target.value)} className="w-full h-10 px-3 rounded-lg bg-[#0B0B0D] border border-white/12 text-sm font-mono text-[#F5F2EB]" />
            </div>
          </div>
          <button type="submit" className="w-full py-3 rounded-lg bg-[#D4AF6A] text-[#0B0B0D] text-sm font-semibold hover:bg-[#E4C585]">
            Enregistrer l’article
          </button>
        </form>
      </Modal>

      {/* New Warehouse modal */}
      <Modal open={newWhOpen} onClose={() => setNewWhOpen(false)} title="Nouvel entrepôt" maxWidth="max-w-sm">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await saveWarehouse({
              id: safeId('wh'),
              name: whName.trim(),
              code: whCode.trim().toUpperCase(),
              location: whLoc.trim() || undefined,
            });
            setWhName('');
            setWhCode('');
            setWhLoc('');
            setNewWhOpen(false);
          }}
          className="space-y-4"
        >
          <div>
            <label className="block text-xs text-[#A6A095] mb-1">Nom</label>
            <input value={whName} onChange={(e) => setWhName(e.target.value)} required className="w-full h-10 px-3 rounded-lg bg-[#0B0B0D] border border-white/12 text-sm text-[#F5F2EB]" />
          </div>
          <div>
            <label className="block text-xs text-[#A6A095] mb-1">Code court</label>
            <input value={whCode} onChange={(e) => setWhCode(e.target.value)} required maxLength={10} placeholder="DEP2" className="w-full h-10 px-3 rounded-lg bg-[#0B0B0D] border border-white/12 text-sm font-mono text-[#F5F2EB]" />
          </div>
          <div>
            <label className="block text-xs text-[#A6A095] mb-1">Emplacement</label>
            <input value={whLoc} onChange={(e) => setWhLoc(e.target.value)} className="w-full h-10 px-3 rounded-lg bg-[#0B0B0D] border border-white/12 text-sm text-[#F5F2EB]" />
          </div>
          <button type="submit" className="w-full py-3 rounded-lg bg-[#D4AF6A] text-[#0B0B0D] text-sm font-semibold hover:bg-[#E4C585]">
            Créer l’entrepôt
          </button>
        </form>
      </Modal>
    </div>
  );
}
