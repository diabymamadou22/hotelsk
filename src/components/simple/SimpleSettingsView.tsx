import React, { useEffect, useRef, useState } from 'react';
import {
  Bell,
  Check,
  Coffee,
  Download,
  FileText,
  Lock,
  MessageSquare,
  Minus,
  Plus,
  Printer,
  RotateCcw,
  ShieldCheck,
  Trash2,
  Upload,
  Usb,
  UserCheck,
  Users,
  UserX,
  Volume2,
} from 'lucide-react';
import {
  ALARM_SOUNDS,
  playTimeUpAlarm,
  stopContinuousAlarm,
  unlockAudio,
} from '../../lib/alarmSound';
import { HotelMember } from '../../lib/cloudSync';
import { CustomGalleryImage, createCustomImageEntry } from '../../lib/customGallery';
import { formatFCFA, safeId } from '../../lib/format';
import { PinRole, changeRolePin, hashPin, isValidPinFormat, verifyPinWithRole } from '../../lib/pinAuth';
import { BRAND_IMAGES } from '../../lib/seedData';
import {
  DEFAULT_SMS_TEMPLATE,
  SmsGatewayStatus,
  buildSmsReminderMessage,
  fetchSmsGatewayStatus,
  sendSmsViaGateway,
} from '../../lib/smsReminder';
import {
  buildTestReceipt,
  exportReceiptPdf80mm,
  printReceiptViaWebUsb,
} from '../../lib/thermalPrinter';
import {
  DEFAULT_SMS_REMINDER_SETTINGS,
  FneInvoiceType,
  PRODUCT_CATEGORIES,
  PaymentMethodSimple,
  ProductCategory,
  ROLE_PERMISSIONS_MATRIX,
  SimpleRoom,
  SimpleSettings,
  STAFF_SERVICE_LABELS,
  StaffMember,
  StaffRole,
  StaffServiceScope,
  StockProduct,
  formatFneReference,
  formatSequentialReceiptNumber,
  getStaffRoleLabel,
  isFoodProduct,
} from '../../lib/simpleStore';
import { InstallAppSettingsCard } from './InstallAppBanner';

function SwitchToggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative w-11 h-6 rounded-full transition-colors shrink-0 ${
        checked ? 'bg-[#2563EB]' : 'bg-[#D1D5DB]'
      }`}
    >
      <span
        className={`block w-4 h-4 rounded-full bg-white shadow-xs transition-transform ${
          checked ? 'translate-x-6' : 'translate-x-1'
        }`}
      />
    </button>
  );
}

export function SimpleSettingsView({
  settings,
  rooms,
  staff,
  products = [],
  isManager,
  cloudUserEmail,
  cloudSyncing,
  cloudLiveActive,
  cloudHotelId,
  cloudIsOwner,
  cloudIsBootstrapAdmin,
  domainHostname,
  domainBoundHotelId,
  cloudMembers,
  resolveUrl,
  onUpdateSettings,
  onOpenNewRoom,
  onOpenEditRoom,
  onUpdateRoomPrices,
  onDeleteRoom,
  onAddStaff,
  onDeleteStaff,
  onSaveProduct,
  onAdjustProductStock,
  onDeleteProduct,
  onAddCustomImage,
  onLockNow,
  onCloudSignIn,
  onCloudSignOut,
  onCloudPush,
  onCloudPull,
  onBindCurrentDomain,
  onApproveMember,
  onRemoveMember,
  onExportBackup,
  onImportBackup,
  onResetDemo,
  onNotify,
}: {
  settings: SimpleSettings;
  rooms: SimpleRoom[];
  staff: StaffMember[];
  products?: StockProduct[];
  isManager: boolean;
  cloudUserEmail: string | null;
  cloudSyncing: boolean;
  cloudLiveActive: boolean;
  cloudHotelId: string | null;
  cloudIsOwner: boolean;
  cloudIsBootstrapAdmin: boolean;
  domainHostname: string;
  domainBoundHotelId: string | null;
  cloudMembers: HotelMember[];
  resolveUrl: (url?: string) => string | undefined;
  onUpdateSettings: (patch: Partial<SimpleSettings>) => void;
  onOpenNewRoom: () => void;
  onOpenEditRoom: (room: SimpleRoom) => void;
  onUpdateRoomPrices: (
    roomId: string,
    patch: Partial<Pick<SimpleRoom, 'rate1h' | 'rate2h' | 'rate3h' | 'rate6h' | 'rateNight'>>
  ) => void;
  onDeleteRoom: (roomId: string) => void;
  onAddStaff: (member: StaffMember) => void;
  onDeleteStaff: (id: string) => void;
  onSaveProduct?: (product: StockProduct) => void;
  onAdjustProductStock?: (productId: string, delta: number) => void;
  onDeleteProduct?: (productId: string) => void;
  onAddCustomImage: (img: CustomGalleryImage) => void;
  onLockNow: () => void;
  onCloudSignIn: () => void;
  onCloudSignOut: () => void;
  onCloudPush: () => void;
  onCloudPull: () => void;
  onBindCurrentDomain: () => void;
  onApproveMember: (member: HotelMember, role: 'reception' | 'gerant') => void;
  onRemoveMember: (memberUid: string) => void;
  onExportBackup: () => void;
  onImportBackup: (rawJson: string) => boolean;
  onResetDemo: () => void;
  onNotify: (msg: string, tone?: 'ok' | 'err' | 'warn') => void;
}) {
  const [settingsTab, setSettingsTab] = useState<'general' | 'rooms' | 'billing' | 'security'>('general');
  const [pinTargetRole, setPinTargetRole] = useState<Extract<PinRole, 'super_admin' | 'reception'>>('super_admin');
  const [curPin, setCurPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [pinMsg, setPinMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [confirmResetDemo, setConfirmResetDemo] = useState(false);
  const [confirmDeleteRoomId, setConfirmDeleteRoomId] = useState<string | null>(null);

  // Staff member form
  const [staffName, setStaffName] = useState('');
  const [staffRole, setStaffRole] = useState<StaffRole>('reception');
  const [staffPin, setStaffPin] = useState('');
  const [staffServices, setStaffServices] = useState<StaffServiceScope[]>([]);
  const [staffErr, setStaffErr] = useState<string | null>(null);

  // Stock & Minibar product form
  const [prodName, setProdName] = useState('');
  const [prodCat, setProdCat] = useState<ProductCategory>('Boissons');
  const [prodPrice, setProdPrice] = useState('1000');
  const [prodStock, setProdStock] = useState('12');
  const [prodMinAlert, setProdMinAlert] = useState('4');
  const [confirmDeleteProdId, setConfirmDeleteProdId] = useState<string | null>(null);

  const logoFileRef = useRef<HTMLInputElement | null>(null);
  const backupFileRef = useRef<HTMLInputElement | null>(null);

  // SMS reminder gateway status & test form
  const [smsStatus, setSmsStatus] = useState<SmsGatewayStatus | null>(null);
  const [testSmsPhone, setTestSmsPhone] = useState('');
  const [sendingTestSms, setSendingTestSms] = useState(false);
  const [testingUsb, setTestingUsb] = useState(false);

  useEffect(() => {
    if (settingsTab !== 'security') return;
    let active = true;
    fetchSmsGatewayStatus().then((st) => {
      if (active) setSmsStatus(st);
    });
    return () => {
      active = false;
    };
  }, [settingsTab]);

  const smsCfg = settings.smsReminder || DEFAULT_SMS_REMINDER_SETTINGS;
  const updateSmsCfg = (patch: Partial<typeof smsCfg>) => {
    onUpdateSettings({
      smsReminder: { ...smsCfg, ...patch },
    });
  };

  const handlePinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinMsg(null);
    if (!isValidPinFormat(newPin)) {
      setPinMsg({ type: 'err', text: 'Le nouveau PIN doit contenir 4 à 8 chiffres.' });
      return;
    }
    const targetLabel = pinTargetRole === 'super_admin' ? 'Admin' : 'Caissier';
    const res = await changeRolePin(pinTargetRole, curPin, newPin);
    if (!res.ok) {
      setPinMsg({ type: 'err', text: res.error || 'Code d’autorisation incorrect.' });
      return;
    }
    setPinMsg({ type: 'ok', text: `Code PIN ${targetLabel} modifié avec succès.` });
    setCurPin('');
    setNewPin('');
    onNotify(`Code PIN ${targetLabel} mis à jour.`);
  };

  const handleAddStaffSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setStaffErr(null);
    if (!staffName.trim()) return;
    if (!isValidPinFormat(staffPin)) {
      setStaffErr('Le code PIN doit contenir 4 à 8 chiffres.');
      return;
    }
    const matchedDefaultRole = await verifyPinWithRole(staffPin);
    if (matchedDefaultRole) {
      const roleLabel = matchedDefaultRole === 'super_admin' ? 'Admin' : matchedDefaultRole === 'menage' ? 'Ménage' : 'Caissier';
      setStaffErr(`Ce code est déjà le PIN principal ${roleLabel}. Choisissez un autre code.`);
      return;
    }
    const pinHash = await hashPin(staffPin);
    if (staff.some((m) => m.active && m.pinHash === pinHash)) {
      setStaffErr('Ce code PIN est déjà utilisé par un autre membre.');
      return;
    }
    onAddStaff({
      id: safeId('stf'),
      name: staffName.trim(),
      role: staffRole,
      pinHash,
      active: true,
      ...(staffRole === 'reception' && staffServices.length > 0
        ? { allowedServices: staffServices }
        : {}),
    });
    setStaffName('');
    setStaffPin('');
    setStaffServices([]);
    onNotify(`Compte ${getStaffRoleLabel(staffRole)} ajouté.`);
  };

  const handleRequestNotifications = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      onNotify('Notifications navigateur non prises en charge.', 'err');
      return;
    }
    const perm = await Notification.requestPermission();
    if (perm === 'granted') {
      onUpdateSettings({ browserPushEnabled: true });
      onNotify('Notifications activées sur cet appareil.');
    } else {
      onNotify('Autorisation refusée par le navigateur.', 'err');
    }
  };

  if (!isManager) {
    return (
      <div className="max-w-lg bg-white border border-[#E5E7EB] rounded-2xl p-8 space-y-4">
        <h1 className="font-display text-2xl font-semibold text-[#111827]">
          Accès réservé à l’Admin
        </h1>
        <p className="text-sm text-[#6B7280]">
          Votre session est actuellement ouverte en mode <strong>Caissier</strong>. La modification des prix, des chambres, des utilisateurs et des sauvegardes est réservée à l’<strong>Admin</strong>.
        </p>
        <button
          type="button"
          onClick={onLockNow}
          className="h-10 px-4 rounded-xl bg-[#111827] text-white text-xs font-semibold hover:bg-[#1F2937] inline-flex items-center gap-2"
        >
          <Lock className="w-3.5 h-3.5" />
          <span>Changer d’utilisateur / Saisir PIN Admin</span>
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-3 max-w-4xl">
      <div className="space-y-2.5">
        <h1 className="font-display text-xl sm:text-2xl font-semibold text-[#111827] tracking-tight">
          Réglages
        </h1>
        <div
          className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 -mx-3 px-3 sm:mx-0 sm:px-0"
          role="tablist"
          aria-label="Sections des réglages"
        >
          {([
            { id: 'general', label: 'Général' },
            { id: 'rooms', label: 'Chambres & Stock' },
            { id: 'billing', label: 'Tarifs & Reçu' },
            { id: 'security', label: 'Sécurité & Alertes' },
          ] as const).map((t) => {
            const active = settingsTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSettingsTab(t.id)}
                className={`h-10 px-3.5 rounded-xl border text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                  active
                    ? 'bg-[#111827] border-[#111827] text-white'
                    : 'bg-white border-[#E5E7EB] text-[#374151] hover:bg-[#F9FAFB]'
                }`}
              >
                {t.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Install as real mobile / desktop app */}
      {settingsTab === 'general' && <InstallAppSettingsCard />}

      {/* Associated Google accounts (only shown if extra members exist) */}
      {settingsTab === 'general' && cloudIsOwner && cloudMembers.length > 0 && (
        <section className="bg-white border border-[#E5E7EB] rounded-xl p-3 sm:p-4 space-y-2.5">
          <p className="text-xs font-semibold text-[#111827]">
            Appareils / comptes Google associés ({cloudMembers.length})
          </p>
          <div className="divide-y divide-[#F1F5F9]">
            {cloudMembers.map((m) => (
              <div key={m.uid} className="py-2 flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#111827] truncate">{m.displayName}</p>
                  <p className="text-[11px] text-[#6B7280] truncate">{m.email}</p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {m.role === 'pending' ? (
                    <>
                      <button
                        type="button"
                        onClick={() => onApproveMember(m, 'reception')}
                        className="h-8 px-2.5 rounded-lg bg-[#ECFDF5] border border-[#A7F3D0] text-[11px] font-semibold text-[#065F46] hover:bg-[#D1FAE5] inline-flex items-center gap-1"
                      >
                        <UserCheck className="w-3.5 h-3.5" />
                        <span>Autoriser Caissier</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onApproveMember(m, 'gerant')}
                        className="h-8 px-2.5 rounded-lg bg-[#3730A3] text-white text-[11px] font-semibold hover:bg-[#312E81]"
                      >
                        Admin
                      </button>
                    </>
                  ) : (
                    <select
                      value={m.role}
                      onChange={(e) => onApproveMember(m, e.target.value as 'reception' | 'gerant')}
                      aria-label={`Rôle de ${m.displayName}`}
                      className="h-8 px-2 rounded-lg bg-[#F6F7F9] border border-[#E5E7EB] text-[11px] font-medium text-[#111827]"
                    >
                      <option value="reception">Caissier</option>
                      <option value="gerant">Admin</option>
                    </select>
                  )}
                  <button
                    type="button"
                    onClick={() => onRemoveMember(m.uid)}
                    title="Retirer l'accès"
                    aria-label={`Retirer ${m.displayName}`}
                    className="w-8 h-8 rounded-lg flex items-center justify-center text-[#6B7280] hover:text-[#DC2626] hover:bg-[#FEF2F2]"
                  >
                    <UserX className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Rooms management (compact single-row list — edit rates & photo via Modifier modal) */}
      {settingsTab === 'rooms' && (
      <section className="bg-white border border-[#E5E7EB] rounded-xl p-3 sm:p-4 space-y-2.5">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-xl font-semibold text-[#111827]">
              Chambres ({rooms.length})
            </h2>
            <p className="text-xs text-[#6B7280] mt-0.5">
              Ajoutez, modifiez, passez en Hors service ou supprimez vos chambres et tarifs.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenNewRoom}
            className="h-10 px-4 rounded-xl bg-[#111827] text-white text-xs font-semibold hover:bg-[#1F2937] inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Ajouter</span>
          </button>
        </div>

        {rooms.length === 0 ? (
          <div className="py-8 text-center border border-dashed border-[#CBD5E1] rounded-xl">
            <p className="text-sm text-[#6B7280]">Aucune chambre pour l’instant.</p>
            <button
              type="button"
              onClick={onOpenNewRoom}
              className="mt-3 h-9 px-4 rounded-xl bg-[#EFF6FF] border border-[#BFDBFE] text-xs font-semibold text-[#1D4ED8] hover:bg-[#DBEAFE]"
            >
              Ajouter ma première chambre
            </button>
          </div>
        ) : (
          <div className="divide-y divide-[#F1F5F9]">
            {rooms.map((r) => (
              <div key={r.id} className="py-3.5 space-y-2.5">
                <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-12 h-9 rounded-lg overflow-hidden bg-[#EFF1F5] shrink-0">
                      <img
                        src={resolveUrl(r.imageUrl) || BRAND_IMAGES.chambreAmbre}
                        alt={r.name}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#111827] truncate">
                        Ch. {r.number} — {r.name}
                      </p>
                      <p className="text-[11px] text-[#6B7280] tabular-nums">
                        {r.category} · {r.status === 'maintenance' ? 'Hors service' : formatFCFA(r.rate1h) + ' / h'}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0 ml-auto">
                    {confirmDeleteRoomId === r.id ? (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            onDeleteRoom(r.id);
                            setConfirmDeleteRoomId(null);
                          }}
                          className="h-8 px-3 rounded-lg bg-[#DC2626] text-white text-xs font-semibold hover:bg-[#B91C1C]"
                        >
                          Confirmer
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteRoomId(null)}
                          className="h-8 px-2.5 rounded-lg border border-[#E5E7EB] text-xs font-medium text-[#6B7280]"
                        >
                          Annuler
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => onOpenEditRoom(r)}
                          className="h-9 px-3.5 rounded-xl border border-[#E5E7EB] text-xs font-semibold text-[#111827] hover:bg-[#F6F7F9]"
                        >
                          Modifier
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteRoomId(r.id)}
                          aria-label={`Supprimer Chambre ${r.number}`}
                          title="Supprimer la chambre"
                          className="w-9 h-9 rounded-xl flex items-center justify-center text-[#6B7280] hover:text-[#DC2626] hover:bg-[#FEF2F2]"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
      )}

      {/* Stock & Minibar management */}
      {settingsTab === 'rooms' && (
      <section className="bg-white border border-[#E5E7EB] rounded-xl p-3 sm:p-4 space-y-3">
        {(() => {
          const minibarProducts = products.filter((p) => !isFoodProduct(p));
          const lowStockCount = minibarProducts.filter((p) => p.active && p.stockQty <= p.minAlert).length;
          const handleAddProduct = (e: React.FormEvent) => {
            e.preventDefault();
            const cleanName = prodName.trim();
            if (!cleanName || !onSaveProduct) return;
            onSaveProduct({
              id: safeId('prd'),
              name: cleanName.slice(0, 60),
              category: prodCat,
              unitPrice: Math.max(0, Math.round(Number(prodPrice) || 0)),
              stockQty: Math.max(0, Math.floor(Number(prodStock) || 0)),
              minAlert: Math.max(0, Math.floor(Number(prodMinAlert) || 0)),
              active: true,
            });
            setProdName('');
            setProdPrice('1000');
            setProdStock('12');
            setProdMinAlert('4');
          };

          return (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Coffee className="w-4 h-4 text-[#111827]" />
                  <h2 className="font-display text-xl font-semibold text-[#111827]">
                    Stock &amp; Minibar ({minibarProducts.length})
                  </h2>
                  {lowStockCount > 0 && (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#FFFBEB] text-[#B45309] border border-[#FDE68A] tabular-nums">
                      {lowStockCount} alerte{lowStockCount > 1 ? 's' : ''} stock
                    </span>
                  )}
                </div>
              </div>

              {onSaveProduct && (
                <form
                  onSubmit={handleAddProduct}
                  className="grid grid-cols-2 sm:grid-cols-12 gap-2 items-end bg-[#F9FAFB] border border-[#E5E7EB] rounded-xl p-2.5"
                >
                  <label className="col-span-2 sm:col-span-4 block">
                    <span className="block text-[10px] font-medium text-[#4B5563] mb-0.5">
                      Article / boisson
                    </span>
                    <input
                      value={prodName}
                      onChange={(e) => setProdName(e.target.value)}
                      placeholder="Ex. Eau 0,5 L, Coca, Vin…"
                      className="w-full h-8 px-2.5 rounded-lg bg-white border border-[#E5E7EB] text-xs text-[#111827]"
                    />
                  </label>
                  <label className="col-span-1 sm:col-span-2 block">
                    <span className="block text-[10px] font-medium text-[#4B5563] mb-0.5">
                      Catégorie
                    </span>
                    <select
                      value={prodCat}
                      onChange={(e) => setProdCat(e.target.value as ProductCategory)}
                      className="w-full h-8 px-2 rounded-lg bg-white border border-[#E5E7EB] text-xs text-[#111827]"
                    >
                      {PRODUCT_CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="col-span-1 sm:col-span-2 block">
                    <span className="block text-[10px] font-medium text-[#4B5563] mb-0.5">
                      Prix (FCFA)
                    </span>
                    <input
                      type="number"
                      min={0}
                      inputMode="numeric"
                      value={prodPrice}
                      onChange={(e) => setProdPrice(e.target.value)}
                      className="w-full h-8 px-2 rounded-lg bg-white border border-[#E5E7EB] text-xs font-mono tabular-nums text-[#111827]"
                    />
                  </label>
                  <label className="col-span-1 sm:col-span-1 block">
                    <span className="block text-[10px] font-medium text-[#4B5563] mb-0.5">
                      Stock
                    </span>
                    <input
                      type="number"
                      min={0}
                      inputMode="numeric"
                      value={prodStock}
                      onChange={(e) => setProdStock(e.target.value)}
                      className="w-full h-8 px-2 rounded-lg bg-white border border-[#E5E7EB] text-xs font-mono tabular-nums text-[#111827]"
                    />
                  </label>
                  <label className="col-span-1 sm:col-span-1 block">
                    <span className="block text-[10px] font-medium text-[#4B5563] mb-0.5">
                      Alerte
                    </span>
                    <input
                      type="number"
                      min={0}
                      inputMode="numeric"
                      value={prodMinAlert}
                      onChange={(e) => setProdMinAlert(e.target.value)}
                      className="w-full h-8 px-2 rounded-lg bg-white border border-[#E5E7EB] text-xs font-mono tabular-nums text-[#111827]"
                    />
                  </label>
                  <button
                    type="submit"
                    disabled={!prodName.trim()}
                    className="col-span-2 sm:col-span-2 h-8 px-3 rounded-lg bg-[#111827] text-white text-xs font-semibold hover:bg-[#1F2937] disabled:opacity-40 inline-flex items-center justify-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Ajouter</span>
                  </button>
                </form>
              )}

              {minibarProducts.length === 0 ? (
                <p className="text-xs text-[#6B7280] py-2">
                  Aucun article enregistré. Ajoutez vos boissons, snacks ou kits ci-dessus.
                </p>
              ) : (
                <div className="divide-y divide-[#F1F5F9]">
                  {minibarProducts.map((p) => {
                    const out = p.stockQty <= 0;
                    const low = !out && p.stockQty <= p.minAlert;
                    return (
                      <div
                        key={p.id}
                        className="py-2.5 flex flex-wrap items-center justify-between gap-2"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <p className="text-sm font-semibold text-[#111827] truncate">
                              {p.name}
                            </p>
                            <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-[#F1F5F9] text-[#475569]">
                              {p.category}
                            </span>
                            {(out || low) && (
                              <span
                                className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                                  out
                                    ? 'bg-[#FEF2F2] text-[#DC2626]'
                                    : 'bg-[#FFFBEB] text-[#B45309]'
                                }`}
                              >
                                {out ? 'Rupture' : 'Stock bas'}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0 flex-wrap">
                          <label className="flex items-center gap-1 text-[10px] text-[#6B7280]">
                            <span>Prix</span>
                            <input
                              type="number"
                              min={0}
                              inputMode="numeric"
                              value={p.unitPrice}
                              onChange={(e) =>
                                onSaveProduct?.({
                                  ...p,
                                  unitPrice: Math.max(0, Math.round(Number(e.target.value) || 0)),
                                })
                              }
                              className="w-20 h-7 px-2 rounded-lg border border-[#E5E7EB] bg-[#F6F7F9] text-xs font-mono font-semibold text-[#111827] tabular-nums"
                            />
                          </label>

                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              aria-label={`Retirer 1 ${p.name}`}
                              onClick={() => onAdjustProductStock?.(p.id, -1)}
                              className="w-7 h-7 rounded-lg border border-[#E5E7EB] bg-white hover:bg-[#F6F7F9] flex items-center justify-center text-[#111827]"
                            >
                              <Minus className="w-3 h-3" />
                            </button>
                            <input
                              type="number"
                              min={0}
                              inputMode="numeric"
                              aria-label={`Stock ${p.name}`}
                              value={p.stockQty}
                              onChange={(e) =>
                                onSaveProduct?.({
                                  ...p,
                                  stockQty: Math.max(0, Math.floor(Number(e.target.value) || 0)),
                                })
                              }
                              className={`w-12 h-7 text-center rounded-lg border text-xs font-mono font-bold tabular-nums ${
                                out
                                  ? 'border-[#FECACA] bg-[#FEF2F2] text-[#DC2626]'
                                  : low
                                  ? 'border-[#FDE68A] bg-[#FFFBEB] text-[#B45309]'
                                  : 'border-[#E5E7EB] bg-[#F6F7F9] text-[#111827]'
                              }`}
                            />
                            <button
                              type="button"
                              aria-label={`Ajouter 1 ${p.name}`}
                              onClick={() => onAdjustProductStock?.(p.id, 1)}
                              className="w-7 h-7 rounded-lg border border-[#E5E7EB] bg-white hover:bg-[#F6F7F9] flex items-center justify-center text-[#111827]"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                          </div>

                          <label className="hidden sm:flex items-center gap-1 text-[10px] text-[#6B7280]">
                            <span>Alerte</span>
                            <input
                              type="number"
                              min={0}
                              inputMode="numeric"
                              value={p.minAlert}
                              onChange={(e) =>
                                onSaveProduct?.({
                                  ...p,
                                  minAlert: Math.max(0, Math.floor(Number(e.target.value) || 0)),
                                })
                              }
                              className="w-12 h-7 px-1.5 rounded-lg border border-[#E5E7EB] bg-[#F6F7F9] text-xs font-mono tabular-nums text-[#111827]"
                            />
                          </label>

                          {onDeleteProduct &&
                            (confirmDeleteProdId === p.id ? (
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => {
                                    onDeleteProduct(p.id);
                                    setConfirmDeleteProdId(null);
                                  }}
                                  className="h-7 px-2 rounded-lg bg-[#DC2626] text-white text-[10px] font-semibold"
                                >
                                  Oui
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteProdId(null)}
                                  className="h-7 px-2 rounded-lg border border-[#E5E7EB] text-[10px] text-[#6B7280]"
                                >
                                  Non
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                aria-label={`Supprimer ${p.name}`}
                                onClick={() => setConfirmDeleteProdId(p.id)}
                                className="w-7 h-7 rounded-lg flex items-center justify-center text-[#9CA3AF] hover:text-[#DC2626] hover:bg-[#FEF2F2]"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          );
        })()}
      </section>
      )}

      {/* Quick preferences */}
      {settingsTab === 'general' && (
      <section className="bg-white border border-[#E5E7EB] rounded-xl p-3 sm:p-4 space-y-2.5">
        <h2 className="font-display text-xl font-semibold text-[#111827]">
          Préférences rapides au comptoir
        </h2>
        <div className="grid sm:grid-cols-2 gap-4">
          <label className="block">
            <span className="block text-xs font-medium text-[#374151] mb-1">
              Paiement par défaut (démarrage 1 h / 2 h / 3 h)
            </span>
            <select
              value={settings.defaultPaymentMethod}
              onChange={(e) =>
                onUpdateSettings({ defaultPaymentMethod: e.target.value as PaymentMethodSimple })
              }
              className="w-full h-10 px-3 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-sm"
            >
              <option value="Espèces">Espèces</option>
              <option value="Mobile Money">Mobile Money</option>
              <option value="Carte">Carte</option>
            </select>
          </label>
          <label className="block">
            <span className="block text-xs font-medium text-[#374151] mb-1">
              Prochain n° de reçu séquentiel ({formatSequentialReceiptNumber(settings.nextReceiptSeq)})
            </span>
            <input
              type="number"
              min={1}
              value={settings.nextReceiptSeq}
              onChange={(e) =>
                onUpdateSettings({ nextReceiptSeq: Math.max(1, Math.floor(Number(e.target.value) || 1)) })
              }
              className="w-full h-10 px-3 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-sm font-mono tabular-nums"
            />
          </label>
        </div>

        <div className="flex items-center justify-between gap-4 pt-2 border-t border-[#F1F5F9]">
          <div>
            <p className="text-sm font-medium text-[#111827]">Ouvrir le reçu après un clic rapide (1h/2h/3h)</p>
            <p className="text-xs text-[#6B7280]">Pratique si vous imprimez le ticket pour chaque client.</p>
          </div>
          <SwitchToggle
            checked={settings.autoOpenReceiptOnQuickStart}
            onChange={(v) => onUpdateSettings({ autoOpenReceiptOnQuickStart: v })}
            label="Ouvrir le reçu au démarrage rapide"
          />
        </div>

        <div className="flex items-center justify-between gap-4 pt-2 border-t border-[#F1F5F9]">
          <div>
            <p className="text-sm font-medium text-[#111827]">Garder l’écran allumé (Wake Lock)</p>
            <p className="text-xs text-[#6B7280]">Empêche la tablette/téléphone de se mettre en veille et couper l’alarme.</p>
          </div>
          <SwitchToggle
            checked={settings.wakeLockEnabled}
            onChange={(v) => onUpdateSettings({ wakeLockEnabled: v })}
            label="Garder l'écran allumé"
          />
        </div>
      </section>
      )}

      {/* Dynamic pricing & loyalty rules */}
      {settingsTab === 'billing' && (
      <section className="bg-white border border-[#E5E7EB] rounded-xl p-3 sm:p-4 space-y-2.5">
        <div>
          <h2 className="font-display text-xl font-semibold text-[#111827]">
            Tarifs automatiques & fidélité
          </h2>
          <p className="text-xs text-[#6B7280] mt-0.5">
            Ajustez automatiquement les prix selon le week-end, la nuit ou les clients habitués lors d’une nouvelle entrée.
          </p>
        </div>

        {/* Weekend surcharge */}
        <div className="space-y-2.5 pt-2 border-t border-[#F1F5F9]">
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-[#111827]">Majoration week-end (ven. 18h – dim.)</p>
              <p className="text-xs text-[#6B7280]">S’applique automatiquement sur les chambres du week-end.</p>
            </div>
            <SwitchToggle
              checked={settings.pricingRules.weekendEnabled}
              onChange={(v) =>
                onUpdateSettings({
                  pricingRules: { ...settings.pricingRules, weekendEnabled: v },
                })
              }
              label="Activer la majoration week-end"
            />
          </div>
          {settings.pricingRules.weekendEnabled && (
            <label className="inline-flex items-center gap-2 text-xs text-[#374151]">
              <span>Majoration (%) :</span>
              <input
                type="number"
                min={0}
                max={200}
                value={settings.pricingRules.weekendPercent}
                onChange={(e) =>
                  onUpdateSettings({
                    pricingRules: {
                      ...settings.pricingRules,
                      weekendPercent: Math.max(0, Math.min(200, Number(e.target.value) || 0)),
                    },
                  })
                }
                className="w-20 h-9 px-2.5 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] font-mono tabular-nums"
              />
            </label>
          )}
        </div>

        {/* Night surcharge */}
        <div className="space-y-2.5 pt-2 border-t border-[#F1F5F9]">
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-[#111827]">Majoration horaire de nuit</p>
              <p className="text-xs text-[#6B7280]">Appliquée pendant la tranche nocturne définie ci-dessous.</p>
            </div>
            <SwitchToggle
              checked={settings.pricingRules.nightEnabled}
              onChange={(v) =>
                onUpdateSettings({
                  pricingRules: { ...settings.pricingRules, nightEnabled: v },
                })
              }
              label="Activer la majoration de nuit"
            />
          </div>
          {settings.pricingRules.nightEnabled && (
            <div className="flex flex-wrap items-center gap-3 text-xs text-[#374151]">
              <label className="inline-flex items-center gap-1.5">
                <span>De (h)</span>
                <input
                  type="number"
                  min={0}
                  max={23}
                  value={settings.pricingRules.nightStartHour}
                  onChange={(e) =>
                    onUpdateSettings({
                      pricingRules: {
                        ...settings.pricingRules,
                        nightStartHour: Math.max(0, Math.min(23, Math.floor(Number(e.target.value) || 0))),
                      },
                    })
                  }
                  className="w-16 h-9 px-2 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] font-mono tabular-nums"
                />
              </label>
              <label className="inline-flex items-center gap-1.5">
                <span>à (h)</span>
                <input
                  type="number"
                  min={0}
                  max={23}
                  value={settings.pricingRules.nightEndHour}
                  onChange={(e) =>
                    onUpdateSettings({
                      pricingRules: {
                        ...settings.pricingRules,
                        nightEndHour: Math.max(0, Math.min(23, Math.floor(Number(e.target.value) || 0))),
                      },
                    })
                  }
                  className="w-16 h-9 px-2 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] font-mono tabular-nums"
                />
              </label>
              <label className="inline-flex items-center gap-1.5">
                <span>Majoration (%)</span>
                <input
                  type="number"
                  min={0}
                  max={200}
                  value={settings.pricingRules.nightPercent}
                  onChange={(e) =>
                    onUpdateSettings({
                      pricingRules: {
                        ...settings.pricingRules,
                        nightPercent: Math.max(0, Math.min(200, Number(e.target.value) || 0)),
                      },
                    })
                  }
                  className="w-20 h-9 px-2 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] font-mono tabular-nums"
                />
              </label>
            </div>
          )}
        </div>

        {/* Loyalty discount */}
        <div className="space-y-2.5 pt-2 border-t border-[#F1F5F9]">
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-[#111827]">Réduction fidélité habitués & VIP</p>
              <p className="text-xs text-[#6B7280]">Déclenchée automatiquement quand le numéro de téléphone est reconnu.</p>
            </div>
            <SwitchToggle
              checked={settings.pricingRules.loyaltyEnabled}
              onChange={(v) =>
                onUpdateSettings({
                  pricingRules: { ...settings.pricingRules, loyaltyEnabled: v },
                })
              }
              label="Activer la réduction fidélité"
            />
          </div>
          {settings.pricingRules.loyaltyEnabled && (
            <div className="flex flex-wrap items-center gap-3 text-xs text-[#374151]">
              <label className="inline-flex items-center gap-1.5">
                <span>À partir de</span>
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={settings.pricingRules.loyaltyMinVisits}
                  onChange={(e) =>
                    onUpdateSettings({
                      pricingRules: {
                        ...settings.pricingRules,
                        loyaltyMinVisits: Math.max(1, Math.min(100, Math.floor(Number(e.target.value) || 1))),
                      },
                    })
                  }
                  className="w-16 h-9 px-2 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] font-mono tabular-nums"
                />
                <span>passages</span>
              </label>
              <label className="inline-flex items-center gap-1.5">
                <span>Réduction (%)</span>
                <input
                  type="number"
                  min={0}
                  max={80}
                  value={settings.pricingRules.loyaltyPercent}
                  onChange={(e) =>
                    onUpdateSettings({
                      pricingRules: {
                        ...settings.pricingRules,
                        loyaltyPercent: Math.max(0, Math.min(80, Number(e.target.value) || 0)),
                      },
                    })
                  }
                  className="w-20 h-9 px-2 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] font-mono tabular-nums"
                />
              </label>
            </div>
          )}
        </div>
      </section>
      )}

      {/* Housekeeping staff & timer defaults */}
      {settingsTab === 'rooms' && (
      <section className="bg-white border border-[#E5E7EB] rounded-xl p-3 sm:p-4 space-y-2.5">
        <div>
          <h2 className="font-display text-xl font-semibold text-[#111827]">
            Ménage & équipe d’entretien
          </h2>
          <p className="text-xs text-[#6B7280] mt-0.5">
            Définissez les prénoms affichés pour assigner rapidement le nettoyage entre deux clients et le délai cible.
          </p>
        </div>
        <div className="grid sm:grid-cols-3 gap-3">
          <label className="sm:col-span-2 block">
            <span className="block text-xs font-medium text-[#374151] mb-1">
              Femmes de ménage (séparées par des virgules)
            </span>
            <input
              type="text"
              value={(settings.cleaningStaffNames || []).join(', ')}
              onChange={(e) =>
                onUpdateSettings({
                  cleaningStaffNames: e.target.value
                    .split(',')
                    .map((s) => s.trim())
                    .filter(Boolean),
                })
              }
              placeholder="Ex. Fatou, Mariam, Awa"
              className="w-full h-10 px-3 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-sm"
            />
          </label>
          <label className="block">
            <span className="block text-xs font-medium text-[#374151] mb-1">
              Durée cible (min)
            </span>
            <input
              type="number"
              min={5}
              max={180}
              value={settings.defaultCleaningMinutes}
              onChange={(e) =>
                onUpdateSettings({
                  defaultCleaningMinutes: Math.max(
                    5,
                    Math.min(180, Math.floor(Number(e.target.value) || 20))
                  ),
                })
              }
              className="w-full h-10 px-3 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-sm font-mono tabular-nums"
            />
          </label>
        </div>
      </section>
      )}

      {/* Electronic normalized invoicing (FNE) */}
      {settingsTab === 'billing' && (
      <section className="bg-white border border-[#E5E7EB] rounded-xl p-3 sm:p-4 space-y-2.5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-xl font-semibold text-[#111827] inline-flex items-center gap-2">
              <FileText className="w-5 h-5 text-[#2563EB]" />
              <span>Facturation électronique FNE</span>
            </h2>
            <p className="text-xs text-[#6B7280] mt-0.5">
              Facture Normalisée Électronique : référence séquentielle FNE, NCC/RCCM, ventilation HT / TVA / TTC et QR code sur le ticket 80mm.
            </p>
          </div>
          <SwitchToggle
            checked={settings.fne.enabled}
            onChange={(v) =>
              onUpdateSettings({
                fne: { ...settings.fne, enabled: v },
              })
            }
            label="Activer la facturation électronique FNE"
          />
        </div>

        {settings.fne.enabled && (
          <div className="space-y-4 pt-3 border-t border-[#F1F5F9]">
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <label className="block">
                <span className="block text-xs font-medium text-[#374151] mb-1">
                  NCC de l’établissement
                </span>
                <input
                  type="text"
                  value={settings.fne.ncc}
                  onChange={(e) =>
                    onUpdateSettings({ fne: { ...settings.fne, ncc: e.target.value } })
                  }
                  placeholder="Ex. 1234567A"
                  maxLength={32}
                  className="w-full h-10 px-3 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-sm font-mono uppercase"
                />
              </label>
              <label className="block">
                <span className="block text-xs font-medium text-[#374151] mb-1">RCCM</span>
                <input
                  type="text"
                  value={settings.fne.rccm}
                  onChange={(e) =>
                    onUpdateSettings({ fne: { ...settings.fne, rccm: e.target.value } })
                  }
                  placeholder="Ex. CI-ABJ-2026-B-0001"
                  maxLength={48}
                  className="w-full h-10 px-3 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-sm font-mono uppercase"
                />
              </label>
              <label className="block">
                <span className="block text-xs font-medium text-[#374151] mb-1">
                  Régime fiscal
                </span>
                <select
                  value={settings.fne.regimeFiscal}
                  onChange={(e) =>
                    onUpdateSettings({ fne: { ...settings.fne, regimeFiscal: e.target.value } })
                  }
                  className="w-full h-10 px-3 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-sm"
                >
                  <option value="Réel normal">Réel normal</option>
                  <option value="Réel simplifié">Réel simplifié</option>
                  <option value="Microentreprise">Microentreprise</option>
                  <option value="Taxe d’État Entreprenant">Taxe d’État Entreprenant</option>
                </select>
              </label>
              <label className="block">
                <span className="block text-xs font-medium text-[#374151] mb-1">
                  Point de vente
                </span>
                <input
                  type="text"
                  value={settings.fne.pointOfSale}
                  onChange={(e) =>
                    onUpdateSettings({ fne: { ...settings.fne, pointOfSale: e.target.value } })
                  }
                  placeholder="Caisse principale"
                  maxLength={48}
                  className="w-full h-10 px-3 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-sm"
                />
              </label>
              <label className="block">
                <span className="block text-xs font-medium text-[#374151] mb-1">
                  Code établissement (réf. FNE)
                </span>
                <input
                  type="text"
                  value={settings.fne.establishmentCode}
                  onChange={(e) =>
                    onUpdateSettings({
                      fne: {
                        ...settings.fne,
                        establishmentCode: e.target.value.toUpperCase().slice(0, 8),
                      },
                    })
                  }
                  placeholder="ABJ-01"
                  className="w-full h-10 px-3 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-sm font-mono uppercase"
                />
              </label>
              <label className="block">
                <span className="block text-xs font-medium text-[#374151] mb-1">
                  Type de facture par défaut
                </span>
                <select
                  value={settings.fne.defaultInvoiceType}
                  onChange={(e) =>
                    onUpdateSettings({
                      fne: { ...settings.fne, defaultInvoiceType: e.target.value as FneInvoiceType },
                    })
                  }
                  className="w-full h-10 px-3 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-sm"
                >
                  <option value="B2C">B2C — Particulier</option>
                  <option value="B2B">B2B — Entreprise (NCC)</option>
                  <option value="B2G">B2G — État / Administration</option>
                  <option value="B2F">B2F — Client étranger</option>
                </select>
              </label>
              <label className="block">
                <span className="block text-xs font-medium text-[#374151] mb-1">
                  Taux TVA (%)
                </span>
                <input
                  type="number"
                  min={0}
                  max={50}
                  step={0.5}
                  value={settings.fne.taxRatePercent}
                  onChange={(e) =>
                    onUpdateSettings({
                      fne: {
                        ...settings.fne,
                        taxRatePercent: Math.max(0, Math.min(50, Number(e.target.value) || 0)),
                      },
                    })
                  }
                  className="w-full h-10 px-3 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-sm font-mono tabular-nums"
                />
              </label>
              <label className="block sm:col-span-2">
                <span className="block text-xs font-medium text-[#374151] mb-1">
                  Prochaine référence FNE (
                  {formatFneReference(settings.fne.establishmentCode, settings.fne.nextFneSeq)})
                </span>
                <input
                  type="number"
                  min={1}
                  value={settings.fne.nextFneSeq}
                  onChange={(e) =>
                    onUpdateSettings({
                      fne: {
                        ...settings.fne,
                        nextFneSeq: Math.max(1, Math.floor(Number(e.target.value) || 1)),
                      },
                    })
                  }
                  className="w-full sm:w-44 h-10 px-3 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-sm font-mono tabular-nums"
                />
              </label>
            </div>

            <div className="space-y-3 pt-2 border-t border-[#F1F5F9]">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-medium text-[#111827]">
                    Les tarifs chambres sont TTC (TVA incluse)
                  </p>
                  <p className="text-xs text-[#6B7280]">
                    Si désactivé, la TVA s’ajoute automatiquement au-dessus du tarif HT.
                  </p>
                </div>
                <SwitchToggle
                  checked={settings.fne.priceIncludesTax}
                  onChange={(v) =>
                    onUpdateSettings({ fne: { ...settings.fne, priceIncludesTax: v } })
                  }
                  label="Tarifs chambres TTC"
                />
              </div>
              <div className="flex items-center justify-between gap-4 pt-2 border-t border-[#F1F5F9]">
                <div>
                  <p className="text-sm font-medium text-[#111827]">
                    Afficher le QR code FNE sur le ticket 80mm
                  </p>
                  <p className="text-xs text-[#6B7280]">
                    Intègre la référence, le NCC, la date et les montants HT / TVA / TTC dans le QR.
                  </p>
                </div>
                <SwitchToggle
                  checked={settings.fne.showQrOnReceipt}
                  onChange={(v) =>
                    onUpdateSettings({ fne: { ...settings.fne, showQrOnReceipt: v } })
                  }
                  label="QR code FNE sur le ticket"
                />
              </div>
            </div>

            <p className="text-[11px] text-[#4B5563] bg-[#EFF6FF] border border-[#BFDBFE] rounded-xl px-3.5 py-2.5 leading-relaxed">
              Les factures normalisées locales génèrent immédiatement la numérotation FNE, la ventilation HT / TVA / TTC et le QR code de vérification sur vos tickets 80mm sans exposer de clé API dans le navigateur.
            </p>
          </div>
        )}
      </section>
      )}

      {/* Two well-defined roles: Admin & Caissier + optional named accounts */}
      {settingsTab === 'security' && (
      <section className="bg-white border border-[#E5E7EB] rounded-xl p-3 sm:p-4 space-y-4">
        <div>
          <h2 className="font-display text-xl font-semibold text-[#111827] inline-flex items-center gap-2">
            <Users className="w-5 h-5 text-[#2563EB]" />
            <span>Utilisateurs & rôles (Admin / Caissier)</span>
          </h2>
          <p className="text-xs text-[#6B7280] mt-0.5">
            Deux profils clairement séparés : <strong>Admin</strong> (contrôle complet) et <strong>Caissier</strong> (opérations & encaissement sans accès aux tarifs ni réglages).
          </p>
        </div>

        {/* Summary cards for the 2 primary users */}
        <div className="grid sm:grid-cols-2 gap-2.5">
          <div className="rounded-xl border border-[#C7D2FE] bg-[#EEF2FF]/60 p-3 space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-sm font-bold text-[#3730A3]">
                <ShieldCheck className="w-4 h-4" />
                Admin
              </span>
              <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-[#3730A3] text-white">
                Complet
              </span>
            </div>
            <p className="text-xs text-[#4B5563] leading-snug">
              Gère les tarifs, chambres, utilisateurs, codes PIN, suppressions, statistiques, journal et sauvegardes.
            </p>
          </div>
          <div className="rounded-xl border border-[#A7F3D0] bg-[#ECFDF5]/70 p-3 space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-sm font-bold text-[#065F46]">
                <UserCheck className="w-4 h-4" />
                Caissier
              </span>
              <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-[#059669] text-white">
                Caisse
              </span>
            </div>
            <p className="text-xs text-[#4B5563] leading-snug">
              Enregistre entrées/sorties, reçus, réservations et dépenses du jour. Ne modifie ni prix ni réglages et ne supprime rien.
            </p>
          </div>
        </div>

        {/* Role permissions comparison matrix */}
        <div className="border border-[#E5E7EB] rounded-xl overflow-hidden">
          <table className="w-full text-xs">
            <thead className="bg-[#F9FAFB] border-b border-[#E5E7EB] text-[#4B5563]">
              <tr>
                <th className="text-left font-semibold px-3 py-2">Droit / Action</th>
                <th className="text-center font-semibold px-2.5 py-2 text-[#3730A3] w-20">Admin</th>
                <th className="text-center font-semibold px-2.5 py-2 text-[#065F46] w-20">Caissier</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F5F9]">
              {ROLE_PERMISSIONS_MATRIX.map((row) => (
                <tr key={row.label} className="bg-white">
                  <td className="px-3 py-2 text-[#111827]">{row.label}</td>
                  <td className="px-2.5 py-2 text-center">
                    <Check className="w-4 h-4 text-[#059669] inline-block" aria-label="Autorisé" />
                  </td>
                  <td className="px-2.5 py-2 text-center">
                    {row.caissier ? (
                      <Check className="w-4 h-4 text-[#059669] inline-block" aria-label="Autorisé" />
                    ) : (
                      <Lock className="w-3.5 h-3.5 text-[#9CA3AF] inline-block" aria-label="Admin uniquement" />
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Optional named operators */}
        <div className="pt-2 border-t border-[#F1F5F9] space-y-2.5">
          <p className="text-xs font-semibold text-[#111827]">
            Comptes nommés supplémentaires (optionnel)
          </p>
          <form onSubmit={handleAddStaffSubmit} className="grid sm:grid-cols-12 gap-2.5 items-end">
            <label className="sm:col-span-4 block">
              <span className="block text-[11px] font-medium text-[#374151] mb-1">Nom / Prénom</span>
              <input
                value={staffName}
                onChange={(e) => setStaffName(e.target.value)}
                required
                placeholder="Ex. Awa (jour)"
                className="w-full h-10 px-3 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-sm"
              />
            </label>
            <label className="sm:col-span-3 block">
              <span className="block text-[11px] font-medium text-[#374151] mb-1">Rôle</span>
              <select
                value={staffRole === 'gerant' ? 'gerant' : 'reception'}
                onChange={(e) => setStaffRole(e.target.value as StaffRole)}
                className="w-full h-10 px-2.5 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-xs"
              >
                <option value="reception">Caissier</option>
                <option value="gerant">Admin (complet)</option>
              </select>
            </label>
            <label className="sm:col-span-3 block">
              <span className="block text-[11px] font-medium text-[#374151] mb-1">PIN (4-8 chiffres)</span>
              <input
                type="password"
                inputMode="numeric"
                value={staffPin}
                onChange={(e) => setStaffPin(e.target.value.replace(/\D/g, ''))}
                required
                placeholder="Ex. 4567"
                className="w-full h-10 px-3 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-sm font-mono tracking-widest"
              />
            </label>
            <button
              type="submit"
              className="sm:col-span-2 h-10 rounded-xl bg-[#111827] text-white text-xs font-semibold hover:bg-[#1F2937]"
            >
              Ajouter
            </button>
            {staffRole === 'reception' && (
              <div className="sm:col-span-12 space-y-1.5 pt-1">
                <p className="text-[11px] font-medium text-[#374151]">
                  Services autorisés pour ce Caissier (vide = tous les services)
                </p>
                <div className="flex flex-wrap items-center gap-1.5">
                  {(['rooms', 'apartments', 'pool'] as const).map((svc) => {
                    const selected = staffServices.includes(svc);
                    const activeCls =
                      svc === 'rooms'
                        ? 'bg-[#2563EB] border-[#2563EB] text-white'
                        : svc === 'apartments'
                        ? 'bg-[#16A34A] border-[#16A34A] text-white'
                        : 'bg-[#0891B2] border-[#0891B2] text-white';
                    return (
                      <button
                        key={svc}
                        type="button"
                        onClick={() =>
                          setStaffServices((prev) =>
                            prev.includes(svc)
                              ? prev.filter((item) => item !== svc)
                              : [...prev, svc]
                          )
                        }
                        className={`h-9 px-3 rounded-xl border text-xs font-semibold transition-colors tap-press ${
                          selected
                            ? activeCls
                            : 'bg-white border-[#E5E7EB] text-[#4B5563] hover:text-[#111827]'
                        }`}
                      >
                        {STAFF_SERVICE_LABELS[svc]}
                      </button>
                    );
                  })}
                  {staffServices.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setStaffServices([])}
                      className="text-[11px] font-medium text-[#6B7280] hover:text-[#111827] px-2"
                    >
                      Tous les services
                    </button>
                  )}
                </div>
              </div>
            )}
          </form>
          {staffErr && <p className="text-xs text-[#DC2626]">{staffErr}</p>}

          {staff.length > 0 && (
            <div className="divide-y divide-[#F1F5F9] border-t border-[#F1F5F9]">
              {staff.map((m) => (
                <div key={m.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0 flex items-center gap-2 flex-wrap">
                    <span className="font-semibold text-[#111827]">{m.name}</span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        m.role === 'gerant'
                          ? 'bg-[#EEF2FF] text-[#3730A3]'
                          : 'bg-[#ECFDF5] text-[#065F46]'
                      }`}
                    >
                      {getStaffRoleLabel(m.role)}
                    </span>
                    {m.role === 'reception' && m.allowedServices && m.allowedServices.length > 0 && (
                      <span className="text-[11px] text-[#6B7280]">
                        {m.allowedServices.map((s) => STAFF_SERVICE_LABELS[s]).join(' · ')}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => onDeleteStaff(m.id)}
                    className="text-[#DC2626] hover:underline font-medium shrink-0"
                  >
                    Retirer
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
      )}

      {/* Alert & sound settings */}
      {settingsTab === 'security' && (
      <section className="bg-white border border-[#E5E7EB] rounded-xl p-3 sm:p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#F1F5F9]">
          <div>
            <h2 className="font-display text-xl font-semibold text-[#111827]">
              Alarme de fin de temps
            </h2>
            <p className="text-xs text-[#6B7280] mt-0.5">
              Choisissez votre sonnerie, le volume et le mode réveil continu.
            </p>
          </div>
          <div className="flex items-center gap-2 self-start sm:self-auto">
            <button
              type="button"
              onClick={() => {
                unlockAudio();
                playTimeUpAlarm(settings.alarmSound, settings.alarmVolume);
                onNotify('Sonnerie testée.');
              }}
              className="h-9 px-3.5 rounded-xl bg-[#EFF6FF] border border-[#BFDBFE] text-xs font-semibold text-[#1D4ED8] hover:bg-[#DBEAFE] inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Volume2 className="w-3.5 h-3.5" />
              <span>Tester</span>
            </button>
            <button
              type="button"
              onClick={() => {
                stopContinuousAlarm();
                onNotify('Sonnerie arrêtée.');
              }}
              className="h-9 px-3 rounded-xl bg-white border border-[#E5E7EB] text-xs font-medium text-[#4B5563] hover:bg-[#F6F7F9] whitespace-nowrap"
            >
              Stop
            </button>
          </div>
        </div>

        <div className="space-y-2">
          <p className="text-xs font-medium text-[#374151]">Sonnerie</p>
          <div className="grid sm:grid-cols-3 gap-2.5">
            {ALARM_SOUNDS.map((sound) => {
              const active = settings.alarmSound === sound.id;
              return (
                <button
                  key={sound.id}
                  type="button"
                  onClick={() => {
                    unlockAudio();
                    onUpdateSettings({ alarmSound: sound.id });
                    playTimeUpAlarm(sound.id, settings.alarmVolume);
                  }}
                  className={`text-left p-3 rounded-xl border transition-all ${
                    active
                      ? 'bg-[#EFF6FF] border-[#2563EB] ring-1 ring-[#2563EB]/20'
                      : 'bg-[#F9FAFB] border-[#E5E7EB] hover:border-[#CBD5E1]'
                  }`}
                >
                  <p className={`text-sm font-semibold ${active ? 'text-[#1D4ED8]' : 'text-[#111827]'}`}>
                    {sound.label}
                  </p>
                  <p className="text-[11px] text-[#6B7280] mt-0.5 leading-snug">{sound.description}</p>
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex items-center justify-between gap-4 pt-3 border-t border-[#F1F5F9]">
          <div className="min-w-0">
            <p className="text-sm font-medium text-[#111827]">Volume</p>
            <p className="text-xs text-[#6B7280]">Ajustez la puissance de la sonnerie.</p>
          </div>
          <div className="flex items-center gap-3 w-40 sm:w-52 shrink-0">
            <input
              type="range"
              min={20}
              max={100}
              step={5}
              value={settings.alarmVolume}
              onChange={(e) => onUpdateSettings({ alarmVolume: Number(e.target.value) })}
              className="w-full accent-[#2563EB]"
              aria-label="Volume de l'alarme"
            />
            <span className="font-mono text-xs font-semibold text-[#111827] w-9 text-right tabular-nums">
              {settings.alarmVolume}%
            </span>
          </div>
        </div>

        <div className="space-y-4 pt-3 border-t border-[#F1F5F9]">
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-[#111827]">Alerte sonore</p>
              <p className="text-xs text-[#6B7280]">Active la sonnerie dès que le chrono arrive à zéro.</p>
            </div>
            <SwitchToggle
              checked={settings.soundEnabled}
              onChange={(v) => {
                if (!v) stopContinuousAlarm();
                onUpdateSettings({ soundEnabled: v });
              }}
              label="Activer l'alerte sonore"
            />
          </div>
          <div className="flex items-center justify-between gap-4 pt-3 border-t border-[#F1F5F9]">
            <div>
              <p className="text-sm font-medium text-[#111827]">Sonnerie continue jusqu’à fermeture</p>
              <p className="text-xs text-[#6B7280]">Sonne en boucle comme un réveil tant que vous n’agissez pas.</p>
            </div>
            <SwitchToggle
              checked={settings.continuousAlarm}
              onChange={(v) => {
                if (!v) stopContinuousAlarm();
                onUpdateSettings({ continuousAlarm: v });
              }}
              label="Sonnerie continue"
            />
          </div>
          <div className="space-y-2.5 pt-3 border-t border-[#F1F5F9]">
            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-[#111827]">
                  Rappel avant la fin du séjour
                </p>
                <p className="text-xs text-[#6B7280]">
                  Bip discret, notification et bouton WhatsApp prérempli avant l’échéance.
                </p>
              </div>
              <SwitchToggle
                checked={settings.warn5MinBefore}
                onChange={(v) => onUpdateSettings({ warn5MinBefore: v })}
                label="Activer le rappel avant la fin du séjour"
              />
            </div>
            {settings.warn5MinBefore && (
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-xs text-[#6B7280] mr-1">Délai :</span>
                {([5, 10, 15, 20] as const).map((min) => {
                  const active = (settings.preAlertMinutes || 10) === min;
                  return (
                    <button
                      key={min}
                      type="button"
                      onClick={() => onUpdateSettings({ preAlertMinutes: min })}
                      className={`h-8 px-3 rounded-lg text-xs font-semibold border transition-colors ${
                        active
                          ? 'bg-[#111827] border-[#111827] text-white'
                          : 'bg-white border-[#E5E7EB] text-[#374151] hover:bg-[#F6F7F9]'
                      }`}
                    >
                      {min} min avant
                    </button>
                  );
                })}
              </div>
            )}
          </div>
          <div className="flex items-center justify-between gap-4 pt-3 border-t border-[#F1F5F9]">
            <div>
              <p className="text-sm font-medium text-[#111827]">Notifications du navigateur</p>
              <p className="text-xs text-[#6B7280]">Utile si l’onglet est en arrière-plan.</p>
            </div>
            <button
              type="button"
              onClick={handleRequestNotifications}
              className="h-9 px-3.5 rounded-lg border border-[#E5E7EB] text-xs font-medium text-[#111827] hover:bg-[#F6F7F9] inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Bell className="w-3.5 h-3.5" />
              <span>Autoriser</span>
            </button>
          </div>

          {/* Automatic SMS reminder module */}
          <div className="space-y-3 pt-3 border-t border-[#F1F5F9]">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-[#111827] inline-flex items-center gap-1.5">
                  <MessageSquare className="w-4 h-4 text-[#2563EB]" />
                  <span>SMS de rappel automatique avant la fin</span>
                </p>
                <p className="text-xs text-[#6B7280] mt-0.5">
                  Envoie automatiquement un SMS au client avant l’échéance s’il a un numéro renseigné.
                </p>
              </div>
              <SwitchToggle
                checked={smsCfg.enabled}
                onChange={(v) => updateSmsCfg({ enabled: v })}
                label="Activer l’envoi automatique de SMS"
              />
            </div>

            {smsStatus && (
              <p
                className={`text-xs rounded-xl px-3 py-2 border leading-snug ${
                  smsStatus.configured
                    ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]'
                    : 'bg-[#FFFBEB] border-[#FDE68A] text-[#92400E]'
                }`}
              >
                {smsStatus.configured
                  ? `Passerelle SMS active (${smsStatus.provider === 'twilio' ? 'Twilio' : 'Webhook'}). Les rappels automatiques s’envoient dès que le délai est atteint.`
                  : 'Passerelle serveur non configurée : ajoutez TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN et TWILIO_FROM_NUMBER (ou SMS_WEBHOOK_URL) dans les variables d’environnement du serveur. En attendant, un bouton SMS manuel 1-clic reste disponible sur les alertes.'}
              </p>
            )}

            <div className="space-y-2.5">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-xs text-[#6B7280] mr-1">Envoyer :</span>
                {([5, 10, 15, 30] as const).map((min) => {
                  const active = (smsCfg.leadMinutes || 10) === min;
                  return (
                    <button
                      key={min}
                      type="button"
                      onClick={() => updateSmsCfg({ leadMinutes: min })}
                      className={`h-9 px-3 rounded-lg text-xs font-semibold border transition-colors ${
                        active
                          ? 'bg-[#111827] border-[#111827] text-white'
                          : 'bg-white border-[#E5E7EB] text-[#374151] hover:bg-[#F6F7F9]'
                      }`}
                    >
                      {min} min avant
                    </button>
                  );
                })}
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-medium text-[#374151]">
                    Modèle du SMS
                  </label>
                  <button
                    type="button"
                    onClick={() => updateSmsCfg({ template: DEFAULT_SMS_TEMPLATE })}
                    className="text-[11px] font-semibold text-[#2563EB] hover:underline"
                  >
                    Réinitialiser
                  </button>
                </div>
                <textarea
                  rows={3}
                  value={smsCfg.template}
                  onChange={(e) => updateSmsCfg({ template: e.target.value })}
                  maxLength={320}
                  className="w-full p-2.5 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-xs text-[#111827] resize-none"
                />
                <p className="text-[11px] text-[#6B7280] mt-1">
                  Variables : <code>{'{hotel}'}</code>, <code>{'{client}'}</code>,{' '}
                  <code>{'{chambre}'}</code>, <code>{'{minutes}'}</code>,{' '}
                  <code>{'{heure_fin}'}</code>, <code>{'{lien}'}</code>
                </p>
              </div>

              <div className="rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] p-2.5 text-[11px] text-[#374151]">
                <span className="font-semibold text-[#111827]">Aperçu : </span>
                {buildSmsReminderMessage({
                  template: smsCfg.template,
                  hotelName: settings.hotelName,
                  stay: { roomNumber: '101', guestName: 'Kouassi' },
                  minutesLeft: smsCfg.leadMinutes || 10,
                  endTimeLabel: '16:30',
                })}
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <input
                  type="tel"
                  inputMode="tel"
                  value={testSmsPhone}
                  onChange={(e) => setTestSmsPhone(e.target.value)}
                  placeholder="N° test (ex. +2250700000000)"
                  className="flex-1 min-w-[180px] h-10 px-3 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-xs font-mono"
                />
                <button
                  type="button"
                  disabled={sendingTestSms || !testSmsPhone.trim()}
                  onClick={async () => {
                    setSendingTestSms(true);
                    const msg = buildSmsReminderMessage({
                      template: smsCfg.template,
                      hotelName: settings.hotelName,
                      stay: { roomNumber: '101', guestName: 'Test' },
                      minutesLeft: smsCfg.leadMinutes || 10,
                      endTimeLabel: new Date(Date.now() + 10 * 60000).toLocaleTimeString('fr-FR', {
                        hour: '2-digit',
                        minute: '2-digit',
                      }),
                    });
                    const res = await sendSmsViaGateway({
                      to: testSmsPhone,
                      message: msg,
                      isTest: true,
                    });
                    setSendingTestSms(false);
                    if (res.ok) {
                      onNotify('SMS de test envoyé avec succès.');
                    } else {
                      onNotify(res.message, 'warn');
                    }
                  }}
                  className="h-10 px-3.5 rounded-xl bg-[#111827] text-white text-xs font-semibold hover:bg-[#1F2937] disabled:opacity-50 whitespace-nowrap"
                >
                  {sendingTestSms ? 'Envoi…' : 'Envoyer un test'}
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>
      )}

      {/* Establishment info */}
      {settingsTab === 'general' && (
      <section className="bg-white border border-[#E5E7EB] rounded-xl p-3.5 space-y-2.5">
          <h2 className="font-display text-xl font-semibold text-[#111827]">Établissement</h2>
          <div>
            <label className="block text-xs font-medium text-[#374151] mb-1">Nom</label>
            <input
              type="text"
              value={settings.hotelName}
              onChange={(e) => onUpdateSettings({ hotelName: e.target.value })}
              maxLength={40}
              className="w-full h-10 px-3.5 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#374151] mb-1">
              Téléphone / WhatsApp
            </label>
            <input
              type="tel"
              value={settings.hotelPhone}
              onChange={(e) => onUpdateSettings({ hotelPhone: e.target.value })}
              placeholder="Ex. 225 07 00 00 00 00"
              maxLength={30}
              className="w-full h-10 px-3.5 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-sm font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#374151] mb-1">Adresse</label>
            <input
              type="text"
              value={settings.hotelAddress}
              onChange={(e) => onUpdateSettings({ hotelAddress: e.target.value })}
              placeholder="Ex. Quartier, Rue…"
              maxLength={80}
              className="w-full h-10 px-3.5 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-sm"
            />
          </div>
          <div className="flex items-center justify-between gap-4 pt-2 border-t border-[#F1F5F9]">
            <div>
              <p className="text-sm font-medium text-[#111827]">Demander le code PIN</p>
              <p className="text-xs text-[#6B7280]">Verrouille l’application au démarrage.</p>
            </div>
            <SwitchToggle
              checked={settings.pinEnabled}
              onChange={(v) => onUpdateSettings({ pinEnabled: v })}
              label="Activer le verrouillage par code PIN"
            />
          </div>
          {settings.pinEnabled && (
            <button
              type="button"
              onClick={onLockNow}
              className="h-10 px-4 rounded-xl border border-[#E5E7EB] text-xs font-medium text-[#111827] hover:bg-[#F6F7F9] inline-flex items-center gap-2"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>Verrouiller maintenant</span>
            </button>
          )}
      </section>
      )}

      {/* Admin & Caissier default PIN editor */}
      {settingsTab === 'security' && (
      <form onSubmit={handlePinSubmit} className="bg-white border border-[#E5E7EB] rounded-xl p-3.5 space-y-2.5">
          <div>
            <h2 className="font-display text-xl font-semibold text-[#111827]">
              Modifier les codes PIN (Admin & Caissier)
            </h2>
            <p className="text-xs text-[#6B7280] mt-0.5">
              Choisissez le compte à modifier. Vous pouvez autoriser avec le PIN Admin.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#EAECEF]">
            {([
              { id: 'super_admin' as const, label: 'PIN Admin', activeCls: 'bg-[#3730A3] text-white' },
              { id: 'reception' as const, label: 'PIN Caissier', activeCls: 'bg-[#059669] text-white' },
            ]).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setPinTargetRole(item.id);
                  setPinMsg(null);
                }}
                className={`h-9 rounded-lg text-xs font-semibold transition-all ${
                  pinTargetRole === item.id
                    ? item.activeCls
                    : 'text-[#4B5563] hover:text-[#111827]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
          {pinMsg && (
            <p
              className={`text-xs px-3 py-2 rounded-lg border ${
                pinMsg.type === 'ok'
                  ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]'
                  : 'bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]'
              }`}
            >
              {pinMsg.text}
            </p>
          )}
          <div>
            <label className="block text-xs font-medium text-[#374151] mb-1">
              PIN actuel ou PIN Admin
            </label>
            <input
              type="password"
              inputMode="numeric"
              value={curPin}
              onChange={(e) => setCurPin(e.target.value.replace(/\D/g, ''))}
              required
              placeholder="•••••"
              className="w-full h-10 px-3 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-sm font-mono tracking-widest"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#374151] mb-1">
              Nouveau PIN {pinTargetRole === 'super_admin' ? 'Admin' : 'Caissier'} (4 à 8 chiffres)
            </label>
            <input
              type="password"
              inputMode="numeric"
              value={newPin}
              onChange={(e) => setNewPin(e.target.value.replace(/\D/g, ''))}
              required
              placeholder="Nouveau PIN"
              className="w-full h-10 px-3 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-sm font-mono tracking-widest"
            />
          </div>
          <button
            type="submit"
            className="w-full h-10 rounded-xl bg-[#111827] text-white text-xs font-semibold hover:bg-[#1F2937]"
          >
            Enregistrer le PIN {pinTargetRole === 'super_admin' ? 'Admin' : 'Caissier'}
          </button>
        </form>
      )}

      {/* Receipt 80mm customization */}
      {settingsTab === 'billing' && (
      <section className="bg-white border border-[#E5E7EB] rounded-xl p-3 sm:p-4 space-y-2.5">
        <h2 className="font-display text-xl font-semibold text-[#111827]">Reçu client (80mm)</h2>
        <div className="flex flex-wrap items-center gap-4 pt-1">
          <div className="w-20 h-14 rounded-xl border border-dashed border-[#CBD5E1] bg-[#F9FAFB] flex items-center justify-center overflow-hidden shrink-0">
            {settings.receiptLogoUrl ? (
              <img
                src={resolveUrl(settings.receiptLogoUrl) || settings.receiptLogoUrl}
                alt="Logo"
                referrerPolicy="no-referrer"
                className="w-full h-full object-contain p-1"
              />
            ) : (
              <span className="text-[10px] text-[#9CA3AF]">Aucun logo</span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => logoFileRef.current?.click()}
              className="h-9 px-3.5 rounded-xl border border-[#E5E7EB] bg-white hover:bg-[#F6F7F9] text-xs font-medium text-[#111827] inline-flex items-center gap-1.5"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Charger un logo</span>
            </button>
            {settings.receiptLogoUrl && (
              <button
                type="button"
                onClick={() => {
                  onUpdateSettings({ receiptLogoUrl: '' });
                  onNotify('Logo retiré du reçu.');
                }}
                className="h-9 px-3 rounded-xl text-xs font-medium text-[#DC2626] hover:bg-[#FEF2F2]"
              >
                Retirer
              </button>
            )}
            <input
              ref={logoFileRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                const entry = await createCustomImageEntry(f, undefined, 'Logo');
                onAddCustomImage(entry);
                onUpdateSettings({ receiptLogoUrl: entry.ref });
                onNotify('Logo ajouté au reçu.');
                e.target.value = '';
              }}
            />
          </div>
        </div>
        <div className="grid sm:grid-cols-2 gap-3 pt-2 border-t border-[#F1F5F9]">
          <input
            type="text"
            value={settings.wifiName}
            onChange={(e) => onUpdateSettings({ wifiName: e.target.value })}
            placeholder="Nom du réseau Wi-Fi"
            className="w-full h-10 px-3 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-sm"
          />
          <input
            type="text"
            value={settings.wifiPassword}
            onChange={(e) => onUpdateSettings({ wifiPassword: e.target.value })}
            placeholder="Mot de passe Wi-Fi"
            className="w-full h-10 px-3 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-sm font-mono"
          />
        </div>
        <textarea
          rows={2}
          value={settings.receiptFooterNote}
          onChange={(e) => onUpdateSettings({ receiptFooterNote: e.target.value })}
          placeholder="Message en bas du reçu"
          className="w-full p-3 rounded-xl bg-[#F6F7F9] border border-[#E5E7EB] text-sm resize-none"
        />
        <div className="pt-3 border-t border-[#F1F5F9] space-y-2.5">
          <div>
            <p className="text-sm font-semibold text-[#111827] inline-flex items-center gap-1.5">
              <Printer className="w-4 h-4 text-[#2563EB]" />
              <span>Imprimante thermique Xprinter K200 (80 mm)</span>
            </p>
            <p className="text-xs text-[#6B7280] mt-0.5 leading-relaxed">
              Si la Xprinter n’apparaît pas après installation du pilote Windows, vérifiez le port USB actif (<strong>USB001 / USB002</strong>) dans <strong>Panneau de configuration → Imprimantes</strong>, ouvrez l’app dans Chrome/Edge, ou utilisez le ticket <strong>PDF 80 mm</strong> / <strong>USB direct</strong> ci-dessous.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={testingUsb}
              onClick={async () => {
                setTestingUsb(true);
                const res = await printReceiptViaWebUsb(buildTestReceipt(settings), settings);
                setTestingUsb(false);
                if (res.ok) {
                  onNotify(`Ticket de test envoyé vers ${res.printerName}.`);
                } else {
                  onNotify(res.message, 'warn');
                }
              }}
              className="h-10 px-3.5 rounded-xl bg-[#111827] text-white text-xs font-semibold hover:bg-[#1F2937] inline-flex items-center gap-1.5 disabled:opacity-60 whitespace-nowrap"
            >
              <Usb className="w-3.5 h-3.5" />
              <span>{testingUsb ? 'Connexion…' : 'Tester USB Xprinter'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                try {
                  exportReceiptPdf80mm(buildTestReceipt(settings), settings);
                  onNotify('PDF 80 mm de test téléchargé.');
                } catch {
                  onNotify('Impossible de générer le PDF de test.', 'err');
                }
              }}
              className="h-10 px-3.5 rounded-xl bg-white border border-[#E5E7EB] text-[#111827] text-xs font-semibold hover:bg-[#F6F7F9] inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Test PDF 80 mm</span>
            </button>
          </div>
        </div>
      </section>
      )}

      {/* Local backup & reset demo */}
      {settingsTab === 'security' && (
      <section className="bg-white border border-[#E5E7EB] rounded-xl p-3 sm:p-4 space-y-2.5">
        <h2 className="font-display text-xl font-semibold text-[#111827]">
          Sauvegarde locale & remise à zéro
        </h2>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onExportBackup}
            className="h-9 px-3.5 rounded-xl border border-[#E5E7EB] bg-white hover:bg-[#F6F7F9] text-xs font-semibold text-[#111827] inline-flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Exporter sauvegarde (.json)</span>
          </button>
          <button
            type="button"
            onClick={() => backupFileRef.current?.click()}
            className="h-9 px-3.5 rounded-xl border border-[#E5E7EB] bg-white hover:bg-[#F6F7F9] text-xs font-semibold text-[#111827] inline-flex items-center gap-1.5"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Importer sauvegarde</span>
          </button>
          <input
            ref={backupFileRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              const text = await file.text();
              const ok = onImportBackup(text);
              onNotify(
                ok ? 'Sauvegarde restaurée avec succès.' : 'Fichier de sauvegarde invalide.',
                ok ? 'ok' : 'err'
              );
              e.target.value = '';
            }}
          />
          <div className="ml-auto flex items-center gap-2">
            {confirmResetDemo ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    onResetDemo();
                    setConfirmResetDemo(false);
                  }}
                  className="h-9 px-3.5 rounded-xl bg-[#DC2626] text-white text-xs font-semibold"
                >
                  Oui, tout vider
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmResetDemo(false)}
                  className="h-9 px-3 rounded-xl border border-[#E5E7EB] bg-white text-xs text-[#6B7280]"
                >
                  Annuler
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmResetDemo(true)}
                className="h-9 px-3.5 rounded-xl border border-[#FECACA] bg-[#FEF2F2] hover:bg-[#FEE2E2] text-xs font-semibold text-[#DC2626] inline-flex items-center gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Effacer la démo</span>
              </button>
            )}
          </div>
        </div>
      </section>
      )}
    </div>
  );
}
