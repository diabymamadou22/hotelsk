import React, { useMemo, useRef, useState } from 'react';
import {
  Banknote,
  Camera,
  Check,
  CreditCard,
  Minus,
  Pencil,
  Plus,
  Printer,
  ShoppingBag,
  Smartphone,
  Trash2,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { CustomGalleryImage, createCustomImageEntry } from '../../lib/customGallery';
import { formatFCFA, formatTimeShort, safeId } from '../../lib/format';
import {
  FOOD_CATEGORIES,
  MOBILE_MONEY_OPERATORS,
  PaymentMethodSimple,
  ProductCategory,
  StayConsumption,
  StayHistoryItem,
  StockProduct,
  formatPaymentLabel,
  getBalanceBreakdown,
  isFoodProduct,
  isSameLocalDay,
} from '../../lib/simpleStore';
import { MoneyInput } from './MoneyInput';
import { ReceiptData } from './SimpleReceiptModal';

export const FOOD_ROOM_CODE = 'REST' as const;

const PAYMENT_OPTIONS: {
  value: PaymentMethodSimple;
  shortLabel: string;
  icon: typeof Banknote;
}[] = [
  { value: 'Espèces', shortLabel: 'Espèces', icon: Banknote },
  { value: 'Mobile Money', shortLabel: 'Mobile', icon: Smartphone },
  { value: 'Carte', shortLabel: 'Carte', icon: CreditCard },
];

export function FoodSalesView({
  products,
  history,
  defaultPaymentMethod,
  nowMs,
  isManager,
  resolveUrl,
  onSaveProduct,
  onDeleteProduct,
  onAddCustomImage,
  onRecordFoodSale,
  onDeleteHistoryItem,
  onOpenReceipt,
  onNotify,
}: {
  products: StockProduct[];
  history: StayHistoryItem[];
  defaultPaymentMethod: PaymentMethodSimple;
  nowMs: number;
  isManager: boolean;
  resolveUrl: (url?: string) => string | undefined;
  onSaveProduct: (product: StockProduct) => void;
  onDeleteProduct: (productId: string) => void;
  onAddCustomImage: (img: CustomGalleryImage) => void;
  onRecordFoodSale: (params: {
    guestName: string;
    guestPhone?: string;
    items: StayConsumption[];
    amount: number;
    paymentMethod: PaymentMethodSimple;
    paymentDetail?: string;
    paymentRef?: string;
    openReceiptAfter: boolean;
  }) => void;
  onDeleteHistoryItem: (id: string) => void;
  onOpenReceipt: (receipt: ReceiptData) => void;
  onNotify: (msg: string, tone?: 'ok' | 'err' | 'warn') => void;
}) {
  const [selectedCategory, setSelectedCategory] = useState<'all' | ProductCategory>('all');
  const [showMinibarDrinks, setShowMinibarDrinks] = useState(false);

  // Cart state: map productId -> qty
  const [cart, setCart] = useState<Record<string, number>>({});
  const [guestLabel, setGuestLabel] = useState('');
  const [guestPhone, setGuestPhone] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethodSimple>(defaultPaymentMethod);
  const [paymentOperator, setPaymentOperator] = useState('Wave');
  const [paymentRef, setPaymentRef] = useState('');
  const [openReceiptAfter, setOpenReceiptAfter] = useState(true);
  const [cartOpenMobile, setCartOpenMobile] = useState(false);

  // Dish editor modal
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<StockProduct | null>(null);
  const [dishName, setDishName] = useState('');
  const [dishCategory, setDishCategory] = useState<ProductCategory>('Plats');
  const [dishPrice, setDishPrice] = useState('');
  const [dishImageUrl, setDishImageUrl] = useState('');
  const [dishTrackStock, setDishTrackStock] = useState(false);
  const [dishStockQty, setDishStockQty] = useState('20');
  const [dishMinAlert, setDishMinAlert] = useState('5');
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [editorError, setEditorError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const menuProducts = useMemo(() => {
    const base = products.filter((p) => {
      if (!p.active && !isManager) return false;
      if (isFoodProduct(p)) return true;
      return showMinibarDrinks && p.category === 'Boissons';
    });
    if (selectedCategory === 'all') return base;
    return base.filter((p) => p.category === selectedCategory);
  }, [products, isManager, showMinibarDrinks, selectedCategory]);

  const allFoodCount = useMemo(() => products.filter(isFoodProduct).length, [products]);

  const productById = useMemo(() => {
    const map = new Map<string, StockProduct>();
    for (const p of products) map.set(p.id, p);
    return map;
  }, [products]);

  const cartLines = useMemo(() => {
    const lines: { product: StockProduct; qty: number; subtotal: number }[] = [];
    for (const [id, qty] of Object.entries(cart)) {
      if (qty <= 0) continue;
      const product = productById.get(id);
      if (!product) continue;
      lines.push({ product, qty, subtotal: product.unitPrice * qty });
    }
    return lines;
  }, [cart, productById]);

  const cartQty = useMemo(() => cartLines.reduce((acc, l) => acc + l.qty, 0), [cartLines]);
  const cartTotal = useMemo(() => cartLines.reduce((acc, l) => acc + l.subtotal, 0), [cartLines]);

  const journal = useMemo(
    () =>
      history
        .filter((h) => h.roomNumber === FOOD_ROOM_CODE)
        .sort((a, b) => new Date(b.endedAt).getTime() - new Date(a.endedAt).getTime()),
    [history]
  );

  const kpis = useMemo(() => {
    let todayTotal = 0;
    let todayOrders = 0;
    for (const h of journal) {
      if (isSameLocalDay(h.endedAt, nowMs)) {
        todayTotal += getBalanceBreakdown(h.amount, h.depositAmount).paid;
        todayOrders += 1;
      }
    }
    return { todayTotal, todayOrders };
  }, [journal, nowMs]);

  const openNewDish = () => {
    setEditingProduct(null);
    setDishName('');
    setDishCategory('Plats');
    setDishPrice('');
    setDishImageUrl('');
    setDishTrackStock(false);
    setDishStockQty('20');
    setDishMinAlert('5');
    setEditorError(null);
    setEditorOpen(true);
  };

  const openEditDish = (product: StockProduct) => {
    setEditingProduct(product);
    setDishName(product.name);
    setDishCategory(product.category);
    setDishPrice(String(product.unitPrice));
    setDishImageUrl(product.imageUrl || '');
    setDishTrackStock(Boolean(product.trackStock));
    setDishStockQty(String(product.stockQty));
    setDishMinAlert(String(product.minAlert));
    setEditorError(null);
    setEditorOpen(true);
  };

  const handlePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setEditorError('Veuillez choisir un fichier image (JPG, PNG, WebP).');
      return;
    }
    try {
      setUploadingPhoto(true);
      setEditorError(null);
      const entry = await createCustomImageEntry(
        file,
        dishName.trim() || 'Plat restaurant',
        'Nourriture'
      );
      onAddCustomImage(entry);
      setDishImageUrl(entry.ref);
    } catch {
      setEditorError("Impossible d'importer cette image.");
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleSaveDishSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const name = dishName.trim();
    const price = Math.max(0, Math.round(Number(dishPrice) || 0));
    if (!name) {
      setEditorError('Donnez un nom au plat.');
      return;
    }
    if (price <= 0) {
      setEditorError('Indiquez un prix valide.');
      return;
    }
    const next: StockProduct = {
      id: editingProduct?.id || safeId('food'),
      name,
      category: dishCategory,
      unitPrice: price,
      stockQty: dishTrackStock ? Math.max(0, Math.round(Number(dishStockQty) || 0)) : 999,
      minAlert: dishTrackStock ? Math.max(0, Math.round(Number(dishMinAlert) || 0)) : 0,
      active: editingProduct?.active ?? true,
      kind: 'nourriture',
      trackStock: dishTrackStock,
      ...(dishImageUrl ? { imageUrl: dishImageUrl } : {}),
    };
    onSaveProduct(next);
    setEditorOpen(false);
    onNotify(editingProduct ? `${name} mis à jour.` : `${name} ajouté au menu.`);
  };

  const updateCartQty = (product: StockProduct, delta: number) => {
    setCart((prev) => {
      const current = prev[product.id] || 0;
      const next = current + delta;
      if (next <= 0) {
        const copy = { ...prev };
        delete copy[product.id];
        return copy;
      }
      if (product.trackStock && next > product.stockQty) {
        onNotify(`Stock insuffisant pour ${product.name} (${product.stockQty} dispo).`, 'warn');
        return prev;
      }
      return { ...prev, [product.id]: next };
    });
  };

  const handleCheckout = (e: React.FormEvent) => {
    e.preventDefault();
    if (cartLines.length === 0) return;
    const nowIso = new Date().toISOString();
    const items: StayConsumption[] = cartLines.map((line) => ({
      id: safeId('con'),
      productId: line.product.id,
      name: line.product.name,
      unitPrice: line.product.unitPrice,
      qty: line.qty,
      addedAt: nowIso,
    }));
    onRecordFoodSale({
      guestName: guestLabel.trim() || 'Client restaurant',
      guestPhone: guestPhone.trim() || undefined,
      items,
      amount: cartTotal,
      paymentMethod,
      paymentDetail: paymentMethod === 'Mobile Money' ? paymentOperator : undefined,
      paymentRef: paymentMethod === 'Mobile Money' ? paymentRef.trim() || undefined : undefined,
      openReceiptAfter,
    });
    setCart({});
    setGuestLabel('');
    setGuestPhone('');
    setPaymentRef('');
    setCartOpenMobile(false);
  };

  const renderCartPanel = () => (
    <form onSubmit={handleCheckout} className="space-y-3">
      <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#E5E7EB]">
        <div className="flex items-center gap-2">
          <ShoppingBag className="w-4 h-4 text-[#EA580C]" />
          <h2 className="text-sm font-semibold text-[#111827]">
            Commande en cours ({cartQty})
          </h2>
        </div>
        {cartQty > 0 && (
          <button
            type="button"
            onClick={() => setCart({})}
            className="text-[11px] font-semibold text-[#6B7280] hover:text-[#DC2626]"
          >
            Vider
          </button>
        )}
      </div>

      {cartLines.length === 0 ? (
        <div className="py-8 text-center text-xs text-[#6B7280]">
          Touchez un plat pour l’ajouter à la commande.
        </div>
      ) : (
        <div className="divide-y divide-[#F1F5F9] max-h-60 overflow-y-auto pr-0.5">
          {cartLines.map(({ product, qty, subtotal }) => (
            <div key={product.id} className="py-2 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[#111827] truncate">{product.name}</p>
                <p className="text-[11px] text-[#6B7280] font-mono tabular-nums">
                  {formatFCFA(product.unitPrice)} × {qty}
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <div className="inline-flex items-center rounded-lg border border-[#E5E7EB] bg-[#F9FAFB]">
                  <button
                    type="button"
                    onClick={() => updateCartQty(product, -1)}
                    aria-label="Retirer un"
                    className="w-9 h-9 sm:w-7 sm:h-7 inline-flex items-center justify-center text-[#374151] hover:bg-[#E5E7EB] rounded-l-lg tap-press"
                  >
                    <Minus className="w-3.5 h-3.5 sm:w-3 sm:h-3" />
                  </button>
                  <span className="w-7 sm:w-6 text-center text-xs font-bold tabular-nums">{qty}</span>
                  <button
                    type="button"
                    onClick={() => updateCartQty(product, 1)}
                    aria-label="Ajouter un"
                    className="w-9 h-9 sm:w-7 sm:h-7 inline-flex items-center justify-center text-[#374151] hover:bg-[#E5E7EB] rounded-r-lg tap-press"
                  >
                    <Plus className="w-3.5 h-3.5 sm:w-3 sm:h-3" />
                  </button>
                </div>
                <span className="font-mono text-xs font-bold text-[#111827] tabular-nums min-w-[68px] text-right">
                  {formatFCFA(subtotal)}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Total */}
      <div className="flex items-baseline justify-between gap-2 pt-2 border-t border-[#E5E7EB]">
        <span className="text-xs font-semibold text-[#4B5563]">Total à payer</span>
        <span className="font-mono text-xl font-bold text-[#111827] tabular-nums">
          {formatFCFA(cartTotal)}
        </span>
      </div>

      {/* Optional client / table */}
      <div className="grid grid-cols-2 gap-2">
        <input
          value={guestLabel}
          onChange={(e) => setGuestLabel(e.target.value)}
          placeholder="Client / Table / Ch."
          className="h-10 px-3 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-xs"
        />
        <input
          value={guestPhone}
          onChange={(e) => setGuestPhone(e.target.value)}
          placeholder="Tél. (optionnel)"
          className="h-10 px-3 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-xs"
        />
      </div>

      {/* 1-tap Payment buttons */}
      <div className="grid grid-cols-3 gap-1.5">
        {PAYMENT_OPTIONS.map((opt) => {
          const Icon = opt.icon;
          const active = paymentMethod === opt.value;
          return (
            <button
              key={opt.value}
              type="button"
              onClick={() => setPaymentMethod(opt.value)}
              className={`h-10 px-2 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1 transition-colors ${
                active
                  ? 'bg-[#111827] border-[#111827] text-white'
                  : 'bg-white border-[#E5E7EB] text-[#374151] hover:bg-[#F9FAFB]'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{opt.shortLabel}</span>
            </button>
          );
        })}
      </div>

      {paymentMethod === 'Mobile Money' && (
        <div className="grid grid-cols-2 gap-2">
          <select
            value={paymentOperator}
            onChange={(e) => setPaymentOperator(e.target.value)}
            className="h-9 px-2.5 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-xs"
          >
            {MOBILE_MONEY_OPERATORS.map((op) => (
              <option key={op} value={op}>
                {op}
              </option>
            ))}
          </select>
          <input
            value={paymentRef}
            onChange={(e) => setPaymentRef(e.target.value)}
            placeholder="Réf. (optionnel)"
            className="h-9 px-2.5 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-xs"
          />
        </div>
      )}

      <label className="flex items-center gap-2 text-xs text-[#4B5563] cursor-pointer select-none">
        <input
          type="checkbox"
          checked={openReceiptAfter}
          onChange={(e) => setOpenReceiptAfter(e.target.checked)}
          className="w-4 h-4 rounded accent-[#EA580C]"
        />
        <span>Afficher le ticket / reçu après encaissement</span>
      </label>

      <button
        type="submit"
        disabled={cartLines.length === 0 || cartTotal <= 0}
        className="w-full h-11 rounded-xl bg-[#EA580C] text-white text-xs sm:text-sm font-bold hover:bg-[#C2410C] disabled:opacity-40 inline-flex items-center justify-center gap-2 transition-colors"
      >
        <Check className="w-4 h-4" />
        <span>
          {cartTotal > 0 ? `Encaisser · ${formatFCFA(cartTotal)}` : 'Encaisser & Reçu'}
        </span>
      </button>
    </form>
  );

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-semibold text-[#111827] tracking-tight leading-none flex items-center gap-2">
            <UtensilsCrossed className="w-5 h-5 text-[#EA580C] shrink-0" />
            <span>Restaurant &amp; Nourriture</span>
          </h1>
          <p className="text-xs text-[#6B7280] mt-1 tabular-nums">
            {kpis.todayOrders} vente{kpis.todayOrders > 1 ? 's' : ''} aujourd’hui ·{' '}
            <span className="font-semibold text-[#111827]">{formatFCFA(kpis.todayTotal)}</span>
          </p>
        </div>
        <div className="flex items-center gap-2">
          {cartQty > 0 && (
            <button
              type="button"
              onClick={() => setCartOpenMobile(true)}
              className="lg:hidden h-10 px-3 rounded-xl bg-[#EA580C] text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <ShoppingBag className="w-4 h-4" />
              <span>{cartQty}</span>
              <span className="font-mono tabular-nums">· {formatFCFA(cartTotal)}</span>
            </button>
          )}
          <button
            type="button"
            onClick={openNewDish}
            className="h-10 px-3.5 rounded-xl bg-[#111827] text-white text-xs font-semibold hover:bg-[#1F2937] inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Nouveau plat</span>
          </button>
        </div>
      </div>

      {/* Category filters */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 -mx-3 px-3 sm:mx-0 sm:px-0">
        <button
          type="button"
          onClick={() => setSelectedCategory('all')}
          className={`h-9 px-3 rounded-xl text-xs font-semibold border whitespace-nowrap shrink-0 transition-colors ${
            selectedCategory === 'all'
              ? 'bg-[#111827] border-[#111827] text-white'
              : 'bg-white border-[#E5E7EB] text-[#374151] hover:bg-[#F9FAFB]'
          }`}
        >
          Tout ({allFoodCount})
        </button>
        {FOOD_CATEGORIES.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setSelectedCategory(cat)}
            className={`h-9 px-3 rounded-xl text-xs font-semibold border whitespace-nowrap shrink-0 transition-colors ${
              selectedCategory === cat
                ? 'bg-[#EA580C] border-[#EA580C] text-white'
                : 'bg-white border-[#E5E7EB] text-[#374151] hover:bg-[#F9FAFB]'
            }`}
          >
            {cat}
          </button>
        ))}
        <button
          type="button"
          onClick={() => setShowMinibarDrinks((prev) => !prev)}
          className={`h-9 px-3 rounded-xl text-xs font-semibold border whitespace-nowrap shrink-0 transition-colors ${
            showMinibarDrinks
              ? 'bg-[#EFF6FF] border-[#BFDBFE] text-[#1D4ED8]'
              : 'bg-white border-dashed border-[#D1D5DB] text-[#6B7280] hover:text-[#111827]'
          }`}
        >
          {showMinibarDrinks ? 'Boissons minibar ✓' : '+ Boissons minibar'}
        </button>
      </div>

      {/* Main 2-column layout: Menu grid + Cart */}
      <div className="grid lg:grid-cols-12 gap-4 items-start">
        {/* Menu Catalog */}
        <div className="lg:col-span-8 space-y-4">
          {menuProducts.length === 0 ? (
            <div className="bg-white border border-[#E5E7EB] rounded-2xl p-10 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-[#FFF7ED] text-[#EA580C] mx-auto flex items-center justify-center">
                <UtensilsCrossed className="w-6 h-6" />
              </div>
              <p className="font-display text-lg font-semibold text-[#111827]">
                {allFoodCount === 0
                  ? 'Ajoutez vos plats avec prix et photos'
                  : 'Aucun plat dans cette catégorie'}
              </p>
              <p className="text-xs text-[#6B7280] max-w-sm mx-auto">
                Chaque plat que vous ajoutez apparaît ici avec sa photo pour encaisser rapidement et imprimer le reçu client.
              </p>
              <button
                type="button"
                onClick={openNewDish}
                className="h-10 px-4 rounded-xl bg-[#EA580C] text-white text-xs font-bold hover:bg-[#C2410C] inline-flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4" />
                <span>Ajouter mon premier plat</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-3">
              {menuProducts.map((product) => {
                const imgSrc = product.imageUrl ? resolveUrl(product.imageUrl) : '';
                const inCart = cart[product.id] || 0;
                const outOfStock = Boolean(product.trackStock && product.stockQty <= 0);
                return (
                  <article
                    key={product.id}
                    className={`bg-white border rounded-2xl overflow-hidden flex flex-col transition-all ${
                      inCart > 0 ? 'border-[#EA580C] ring-1 ring-[#EA580C]/25' : 'border-[#E5E7EB]'
                    }`}
                  >
                    <div className="relative aspect-[4/3] bg-[#F3F4F6] overflow-hidden">
                      {imgSrc ? (
                        <img
                          src={imgSrc}
                          alt={product.name}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-[#FFF7ED] to-[#FFEDD5] text-[#EA580C]">
                          <UtensilsCrossed className="w-9 h-9 opacity-70" />
                        </div>
                      )}
                      {inCart > 0 && (
                        <span className="absolute top-2 left-2 min-w-[26px] h-[26px] px-1.5 rounded-full bg-[#EA580C] text-white text-xs font-bold inline-flex items-center justify-center shadow-sm tabular-nums">
                          {inCart}
                        </span>
                      )}
                      {isManager && (
                        <button
                          type="button"
                          onClick={() => openEditDish(product)}
                          title="Modifier le plat"
                          aria-label={`Modifier ${product.name}`}
                          className="absolute top-2 right-2 w-8 h-8 rounded-full bg-white/95 border border-[#E5E7EB] text-[#374151] hover:text-[#111827] inline-flex items-center justify-center shadow-xs"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                    <div className="p-2.5 sm:p-3 flex flex-col flex-1 gap-2">
                      <div className="min-w-0">
                        <p className="text-[10px] font-semibold uppercase tracking-wider text-[#6B7280] truncate">
                          {product.category}
                        </p>
                        <h3 className="text-xs sm:text-sm font-semibold text-[#111827] line-clamp-2 leading-snug mt-0.5">
                          {product.name}
                        </h3>
                      </div>
                      <div className="mt-auto space-y-2">
                        <div className="flex items-baseline justify-between gap-1">
                          <span className="font-mono text-sm font-bold text-[#111827] tabular-nums">
                            {formatFCFA(product.unitPrice)}
                          </span>
                          {product.trackStock && (
                            <span
                              className={`text-[10px] font-semibold tabular-nums ${
                                outOfStock
                                  ? 'text-[#DC2626]'
                                  : product.stockQty <= product.minAlert
                                  ? 'text-[#D97706]'
                                  : 'text-[#6B7280]'
                              }`}
                            >
                              {outOfStock ? 'Rupture' : `Stock ${product.stockQty}`}
                            </span>
                          )}
                        </div>
                        {inCart > 0 ? (
                          <div className="grid grid-cols-3 items-center h-9 rounded-xl bg-[#FFF7ED] border border-[#FDBA74] overflow-hidden">
                            <button
                              type="button"
                              onClick={() => updateCartQty(product, -1)}
                              aria-label="Retirer"
                              className="h-full flex items-center justify-center text-[#C2410C] hover:bg-[#FFEDD5]"
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </button>
                            <span className="text-center text-xs font-bold text-[#9A3412] tabular-nums">
                              {inCart}
                            </span>
                            <button
                              type="button"
                              onClick={() => updateCartQty(product, 1)}
                              aria-label="Ajouter"
                              className="h-full flex items-center justify-center text-[#C2410C] hover:bg-[#FFEDD5]"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={outOfStock}
                            onClick={() => updateCartQty(product, 1)}
                            className="w-full h-9 rounded-xl bg-[#111827] text-white text-xs font-semibold hover:bg-[#1F2937] disabled:bg-[#E5E7EB] disabled:text-[#9CA3AF] inline-flex items-center justify-center gap-1"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>{outOfStock ? 'Épuisé' : 'Ajouter'}</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {/* Sales journal */}
          <section className="bg-white border border-[#E5E7EB] rounded-2xl overflow-hidden">
            <div className="px-4 py-3 border-b border-[#E5E7EB] flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-[#111827]">
                Ventes nourriture récentes ({journal.length})
              </h2>
            </div>
            {journal.length === 0 ? (
              <p className="p-6 text-center text-xs text-[#6B7280]">
                Aucune vente restaurant enregistrée pour le moment.
              </p>
            ) : (
              <div className="divide-y divide-[#F1F5F9] max-h-80 overflow-y-auto">
                {journal.slice(0, 40).map((h) => {
                  const summary = (h.consumptions || [])
                    .map((c) => `${c.qty}× ${c.name}`)
                    .join(', ');
                  return (
                    <div
                      key={h.id}
                      className="px-4 py-3 flex items-center justify-between gap-3 text-xs hover:bg-[#F9FAFB]"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-[#111827] truncate">
                          {h.guestName} · <span className="text-[#6B7280] font-normal">{h.durationLabel}</span>
                        </p>
                        {summary && (
                          <p className="text-[11px] text-[#4B5563] truncate">{summary}</p>
                        )}
                        <p className="text-[11px] text-[#6B7280] tabular-nums">
                          {formatTimeShort(h.endedAt)} ·{' '}
                          {formatPaymentLabel(h.paymentMethod, h.paymentDetail)}
                          {h.paymentRef ? ` · Réf ${h.paymentRef}` : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="font-mono font-bold text-[#111827] tabular-nums">
                          {formatFCFA(h.amount)}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            onOpenReceipt({
                              receiptNumber: h.receiptNumber || h.id.slice(-6).toUpperCase(),
                              roomNumber: h.roomNumber,
                              roomName: h.roomName,
                              guestName: h.guestName,
                              guestPhone: h.guestPhone,
                              durationLabel: h.durationLabel,
                              startedAt: h.startedAt,
                              endedAt: h.endedAt,
                              amount: h.amount,
                              depositAmount: h.depositAmount,
                              paymentMethod: h.paymentMethod,
                              paymentDetail: h.paymentDetail,
                              paymentRef: h.paymentRef,
                              cashierName: h.cashierName,
                              statusLabel: 'Terminé',
                              extras: h.consumptions,
                            })
                          }
                          title="Voir / imprimer le reçu"
                          aria-label="Voir le reçu"
                          className="w-8 h-8 rounded-lg border border-[#E5E7EB] bg-white hover:bg-[#F3F4F6] inline-flex items-center justify-center text-[#374151]"
                        >
                          <Printer className="w-3.5 h-3.5" />
                        </button>
                        {isManager && (
                          <button
                            type="button"
                            onClick={() => onDeleteHistoryItem(h.id)}
                            title="Supprimer cette vente"
                            aria-label="Supprimer cette vente"
                            className="w-8 h-8 rounded-lg text-[#9CA3AF] hover:text-[#DC2626] hover:bg-[#FEF2F2] inline-flex items-center justify-center"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        {/* Desktop sticky Cart */}
        <aside className="hidden lg:block lg:col-span-4 bg-white border border-[#E5E7EB] rounded-2xl p-4 sticky top-2">
          {renderCartPanel()}
        </aside>
      </div>

      {/* Thumb-zone sticky cart bar on mobile when items are selected */}
      {cartQty > 0 && !cartOpenMobile && (
        <div className="sticky bottom-2 z-20 lg:hidden pt-1 pointer-events-none">
          <button
            type="button"
            onClick={() => setCartOpenMobile(true)}
            className="pointer-events-auto w-full h-12 px-4 rounded-2xl bg-[#EA580C] text-white shadow-lg shadow-[#EA580C]/25 flex items-center justify-between gap-3 text-sm font-bold tap-press"
          >
            <span className="inline-flex items-center gap-2">
              <ShoppingBag className="w-4 h-4" />
              <span>Voir la commande ({cartQty})</span>
            </span>
            <span className="font-mono tabular-nums">{formatFCFA(cartTotal)}</span>
          </button>
        </div>
      )}

      {/* Mobile Cart Drawer */}
      {cartOpenMobile && (
        <div
          className="fixed inset-0 z-50 bg-black/45 backdrop-blur-xs flex items-end lg:hidden backdrop-enter"
          onClick={() => setCartOpenMobile(false)}
        >
          <div
            className="w-full bg-white rounded-t-3xl px-4 pt-2 pb-safe-modal max-h-[88dvh] overflow-y-auto app-scroll sheet-enter"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1 rounded-full bg-[#D1D5DB] mx-auto mb-2" aria-hidden="true" />
            <div className="flex justify-end mb-1">
              <button
                type="button"
                onClick={() => setCartOpenMobile(false)}
                aria-label="Fermer le panier"
                className="w-9 h-9 rounded-full bg-[#F3F4F6] inline-flex items-center justify-center text-[#374151]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {renderCartPanel()}
          </div>
        </div>
      )}

      {/* Add / Edit Dish Modal (bottom sheet on iPhone) */}
      {editorOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/45 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 backdrop-enter"
          onClick={() => setEditorOpen(false)}
        >
          <form
            onSubmit={handleSaveDishSubmit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white rounded-t-3xl sm:rounded-2xl shadow-xl border border-[#E5E7EB] overflow-hidden max-h-[92dvh] flex flex-col pb-safe-modal sm:pb-0 sheet-enter"
          >
            <div className="w-10 h-1 rounded-full bg-[#D1D5DB] mx-auto mt-2.5 shrink-0 sm:hidden" aria-hidden="true" />
            <div className="px-4 py-3 border-b border-[#E5E7EB] flex items-center justify-between shrink-0">
              <h2 className="font-display text-lg font-semibold text-[#111827]">
                {editingProduct ? 'Modifier le plat' : 'Nouveau plat / nourriture'}
              </h2>
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                aria-label="Fermer"
                className="w-8 h-8 rounded-lg hover:bg-[#F3F4F6] inline-flex items-center justify-center text-[#6B7280]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-3 overflow-y-auto">
              {/* Photo picker */}
              <div className="space-y-2">
                <span className="text-xs font-semibold text-[#374151]">Photo du plat</span>
                <div className="flex items-center gap-3">
                  <div className="w-24 h-20 rounded-xl bg-[#FFF7ED] border border-[#E5E7EB] overflow-hidden shrink-0 flex items-center justify-center text-[#EA580C]">
                    {dishImageUrl ? (
                      <img
                        src={resolveUrl(dishImageUrl)}
                        alt="Aperçu du plat"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <UtensilsCrossed className="w-7 h-7 opacity-60" />
                    )}
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*"
                      onChange={handlePhotoChange}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={uploadingPhoto}
                      onClick={() => fileInputRef.current?.click()}
                      className="h-9 px-3 rounded-xl bg-[#EFF6FF] border border-[#BFDBFE] text-[#1D4ED8] text-xs font-semibold hover:bg-[#DBEAFE] inline-flex items-center gap-1.5 disabled:opacity-50"
                    >
                      <Camera className="w-3.5 h-3.5" />
                      <span>
                        {uploadingPhoto ? 'Import…' : dishImageUrl ? 'Changer la photo' : 'Ma photo'}
                      </span>
                    </button>
                    {dishImageUrl && (
                      <button
                        type="button"
                        onClick={() => setDishImageUrl('')}
                        className="text-[11px] font-medium text-[#6B7280] hover:text-[#DC2626] text-left"
                      >
                        Retirer la photo
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <label className="block space-y-1">
                <span className="text-xs font-semibold text-[#374151]">Nom du plat *</span>
                <input
                  required
                  value={dishName}
                  onChange={(e) => setDishName(e.target.value)}
                  placeholder="Ex. Poulet braisé, Attiéké poisson…"
                  className="w-full h-10 px-3 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-sm"
                />
              </label>

              <div className="grid grid-cols-2 gap-2.5">
                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-[#374151]">Catégorie</span>
                  <select
                    value={dishCategory}
                    onChange={(e) => setDishCategory(e.target.value as ProductCategory)}
                    className="w-full h-10 px-2.5 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-xs font-medium"
                  >
                    {FOOD_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-[#374151]">Prix (FCFA) *</span>
                  <MoneyInput
                    required
                    value={dishPrice}
                    onValueChange={setDishPrice}
                    placeholder="Ex. 3 500"
                    className="w-full h-10 px-3 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-sm font-mono font-semibold tabular-nums"
                  />
                </label>
              </div>

              <label className="flex items-center gap-2 text-xs text-[#374151] pt-1 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={dishTrackStock}
                  onChange={(e) => setDishTrackStock(e.target.checked)}
                  className="w-4 h-4 rounded accent-[#111827]"
                />
                <span>Suivre le stock (décompte automatique à chaque vente)</span>
              </label>

              {dishTrackStock && (
                <div className="grid grid-cols-2 gap-2.5">
                  <label className="block space-y-1">
                    <span className="text-[11px] font-medium text-[#6B7280]">Quantité en stock</span>
                    <input
                      type="number"
                      min={0}
                      value={dishStockQty}
                      onChange={(e) => setDishStockQty(e.target.value)}
                      className="w-full h-9 px-3 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-xs font-mono tabular-nums"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[11px] font-medium text-[#6B7280]">Alerte stock bas</span>
                    <input
                      type="number"
                      min={0}
                      value={dishMinAlert}
                      onChange={(e) => setDishMinAlert(e.target.value)}
                      className="w-full h-9 px-3 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-xs font-mono tabular-nums"
                    />
                  </label>
                </div>
              )}

              {editorError && (
                <p className="text-xs font-semibold text-[#DC2626] bg-[#FEF2F2] border border-[#FECACA] rounded-xl px-3 py-2">
                  {editorError}
                </p>
              )}
            </div>

            <div className="px-4 py-3 border-t border-[#E5E7EB] bg-[#F9FAFB] flex items-center justify-between gap-2">
              {editingProduct && isManager ? (
                <button
                  type="button"
                  onClick={() => {
                    const deletedId = editingProduct.id;
                    setCart((prev) => {
                      if (!(deletedId in prev)) return prev;
                      const copy = { ...prev };
                      delete copy[deletedId];
                      return copy;
                    });
                    onDeleteProduct(deletedId);
                    setEditorOpen(false);
                  }}
                  className="h-10 px-3 rounded-xl text-xs font-semibold text-[#DC2626] hover:bg-[#FEF2F2] inline-flex items-center gap-1"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Supprimer</span>
                </button>
              ) : (
                <span />
              )}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setEditorOpen(false)}
                  className="h-10 px-3.5 rounded-xl border border-[#E5E7EB] bg-white text-xs font-semibold text-[#374151] hover:bg-[#F3F4F6]"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="h-10 px-4 rounded-xl bg-[#111827] text-white text-xs font-semibold hover:bg-[#1F2937]"
                >
                  Enregistrer
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
