import { AlarmSoundType } from './alarmSound';
import { safeId } from './format';
import { BRAND_IMAGES } from './seedData';

export type SimpleRoomStatus = 'libre' | 'occupee' | 'a_nettoyer' | 'maintenance';
export type StaffRole = 'gerant' | 'reception' | 'menage';

export type SimpleUnitType = 'chambre' | 'appartement';

export interface SimpleRoom {
  id: string;
  number: string;
  name: string;
  unitType?: SimpleUnitType;
  category: 'Standard' | 'Supérieure' | 'Exécutive' | 'Suite';
  imageUrl: string;
  rate1h: number;
  rate2h: number;
  rate3h: number;
  rate6h: number;
  rateNight: number;
  /** Optional 12-hour apartment rate (defaults to rateNight if unset). */
  rate12h?: number;
  /** Optional 24-hour / 1-day apartment rate. */
  rate1d?: number;
  status: SimpleRoomStatus;
  notes?: string;
  /** Assigned housekeeper name during 'a_nettoyer' status. */
  cleaningAssignedTo?: string;
  /** ISO timestamp when cleaning timer started. */
  cleaningStartedAt?: string;
  /** Target cleaning duration in minutes (default from settings). */
  cleaningTargetMinutes?: number;
}

export type PaymentMethodSimple = 'Espèces' | 'Mobile Money' | 'Carte';
export type MobileMoneyOperator = 'Wave' | 'Orange Money' | 'MTN MoMo' | 'Moov Money' | 'Autre';
export const MOBILE_MONEY_OPERATORS: MobileMoneyOperator[] = [
  'Wave',
  'Orange Money',
  'MTN MoMo',
  'Moov Money',
  'Autre',
];
export type FneInvoiceType = 'B2C' | 'B2B' | 'B2G' | 'B2F';

export type ProductCategory =
  | 'Plats'
  | 'Grillades'
  | 'Accompagnements'
  | 'Boissons'
  | 'Desserts'
  | 'Alcools'
  | 'Snacks'
  | 'Hygiène'
  | 'Autres';
export const PRODUCT_CATEGORIES: ProductCategory[] = [
  'Boissons',
  'Alcools',
  'Snacks',
  'Hygiène',
  'Autres',
];
export const FOOD_CATEGORIES: ProductCategory[] = [
  'Plats',
  'Grillades',
  'Accompagnements',
  'Boissons',
  'Desserts',
  'Autres',
];

export interface StockProduct {
  id: string;
  name: string;
  category: ProductCategory;
  unitPrice: number;
  stockQty: number;
  minAlert: number;
  active: boolean;
  /** Optional photo reference (custom gallery ref `custom:<id>` or URL). */
  imageUrl?: string;
  /** Distinguishes restaurant food menu items from room minibar stock. */
  kind?: 'minibar' | 'nourriture';
  /** When false (default for cooked dishes), item can be sold without decrementing stock. */
  trackStock?: boolean;
}

export function isFoodProduct(product: StockProduct): boolean {
  if (product.kind === 'nourriture') return true;
  return (
    product.category === 'Plats' ||
    product.category === 'Grillades' ||
    product.category === 'Accompagnements' ||
    product.category === 'Desserts'
  );
}

export function formatEntryUnitLabel(roomNumber: string, roomName?: string): string {
  if (roomNumber === 'REST') return roomName || 'Restaurant';
  if (roomNumber === 'PISC') return roomName || 'Piscine';
  if (roomNumber === 'ESP') return roomName || 'Espace';
  if (roomNumber === 'EVT') return roomName || 'Événement';
  return `Ch. ${roomNumber}`;
}

export interface StayConsumption {
  id: string;
  productId: string;
  name: string;
  unitPrice: number;
  qty: number;
  addedAt: string;
  addedBy?: string;
}

export const DEFAULT_PRODUCTS: StockProduct[] = [
  { id: 'prd-eau-05', name: 'Eau minérale 0,5 L', category: 'Boissons', unitPrice: 500, stockQty: 24, minAlert: 6, active: true },
  { id: 'prd-eau-15', name: 'Eau minérale 1,5 L', category: 'Boissons', unitPrice: 1000, stockQty: 12, minAlert: 4, active: true },
  { id: 'prd-soda', name: 'Soda / Jus (canette)', category: 'Boissons', unitPrice: 1000, stockQty: 18, minAlert: 5, active: true },
  { id: 'prd-biere', name: 'Bière locale', category: 'Alcools', unitPrice: 1500, stockQty: 16, minAlert: 4, active: true },
  { id: 'prd-vin', name: 'Vin / Champagne (btle)', category: 'Alcools', unitPrice: 15000, stockQty: 4, minAlert: 2, active: true },
  { id: 'prd-chips', name: 'Chips / Arachides', category: 'Snacks', unitPrice: 1000, stockQty: 15, minAlert: 4, active: true },
  { id: 'prd-hygiene', name: 'Kit hygiène / Préservatifs', category: 'Hygiène', unitPrice: 1000, stockQty: 20, minAlert: 5, active: true },
];

export function sumConsumptions(list?: StayConsumption[]): number {
  if (!Array.isArray(list) || list.length === 0) return 0;
  return list.reduce((sum, item) => sum + Math.max(0, Number(item.unitPrice) || 0) * Math.max(0, Number(item.qty) || 0), 0);
}

export function formatConsumptionsSummary(list?: StayConsumption[]): string {
  if (!Array.isArray(list) || list.length === 0) return '';
  return list
    .map((item) => `${item.qty}× ${item.name}`)
    .join(' · ')
    .slice(0, 280);
}

export interface ActiveStay {
  id: string;
  receiptNumber?: string;
  roomId: string;
  roomNumber: string;
  roomName: string;
  guestName: string;
  guestPhone?: string;
  durationMinutes: number;
  durationLabel: string;
  startedAt: string;
  endsAt: string;
  amount: number;
  depositAmount?: number;
  paymentMethod?: PaymentMethodSimple;
  /** Optional sub-method (e.g. Wave, Orange Money, MTN MoMo, Moov Money). */
  paymentDetail?: string;
  /** Optional transaction reference (e.g. Wave / Orange Money receipt ID). */
  paymentRef?: string;
  /** Optional normalized electronic invoice reference (FNE). */
  fneReference?: string;
  fneInvoiceType?: FneInvoiceType;
  clientNcc?: string;
  notes?: string;
  cashierName?: string;
  /** Minibar drinks & extras attached to this stay and billed inside amount. */
  consumptions?: StayConsumption[];
  /** True once user acknowledged/snoozed the expiration alert modal. */
  alertDismissed: boolean;
  /** True after the 5-minute gentle reminder was already played. */
  preAlertPlayed: boolean;
  /** Timestamp until which the alert is snoozed (e.g. +5 min reminder). */
  snoozedUntil?: number;
  /** Timestamp of the last time the alarm rang (used for repeat reminders). */
  lastAlarmAt?: number;
  extensionsCount?: number;
  /** Unguessable token encoded in the receipt QR code so the guest can track remaining time. */
  guestToken?: string;
  /** Latest self-service extension requested by the guest via receipt QR code. */
  lastGuestExtensionAt?: string;
  lastGuestExtensionLabel?: string;
  lastGuestExtensionAmount?: number;
  /** Automatic pre-expiry SMS reminder tracking. */
  smsReminderSentAt?: string;
  smsReminderStatus?: 'sent' | 'failed';
  smsReminderError?: string;
}

export interface StayHistoryItem {
  id: string;
  receiptNumber?: string;
  roomNumber: string;
  roomName: string;
  guestName: string;
  guestPhone?: string;
  durationLabel: string;
  startedAt: string;
  endedAt: string;
  amount: number;
  depositAmount?: number;
  paymentMethod?: PaymentMethodSimple;
  paymentDetail?: string;
  paymentRef?: string;
  fneReference?: string;
  fneInvoiceType?: FneInvoiceType;
  clientNcc?: string;
  notes?: string;
  cashierName?: string;
  /** Itemized minibar drinks & extras billed during this stay. */
  consumptions?: StayConsumption[];
  extensions: number;
}

export type SimpleReservationStatus = 'en_attente' | 'prete' | 'arrivee' | 'annulee';

export interface SimpleReservation {
  id: string;
  roomId?: string;
  roomNumber?: string;
  roomName?: string;
  guestName: string;
  guestPhone: string;
  arrivalAt: string; // ISO string
  durationMinutes: number;
  durationLabel: string;
  amount: number;
  depositAmount?: number;
  notes?: string;
  status: SimpleReservationStatus;
  source?: 'local' | 'public';
  createdAt: string;
}

export type ExpenseCategory =
  | 'Ménage'
  | 'Lessive'
  | 'Eau / Électricité'
  | 'Réparations'
  | 'Fournitures'
  | 'Autre';

export const EXPENSE_CATEGORIES: ExpenseCategory[] = [
  'Ménage',
  'Lessive',
  'Eau / Électricité',
  'Réparations',
  'Fournitures',
  'Autre',
];

export interface ExpenseItem {
  id: string;
  label: string;
  category: ExpenseCategory;
  amount: number;
  paymentMethod: PaymentMethodSimple;
  cashierName?: string;
  createdAt: string;
}

export interface CashShift {
  id: string;
  openedBy: string;
  openedAt: string;
  closedAt?: string;
  openingFloat: number;
  expectedCash: number;
  countedCash?: number;
  difference?: number;
  cashSalesTotal: number;
  mobileMoneyTotal: number;
  cardTotal: number;
  expensesCashTotal: number;
  /** Optional Mobile Money operator breakdown saved at shift close. */
  mobileBreakdown?: Record<string, number>;
  notes?: string;
  status: 'ouverte' | 'cloturee';
}

export interface ClientProfile {
  id: string;
  phone: string;
  name: string;
  notes?: string;
  vip?: boolean;
  flagged?: boolean;
  updatedAt: string;
}

export type StaffServiceScope = 'rooms' | 'apartments' | 'pool';

export const STAFF_SERVICE_LABELS: Record<StaffServiceScope, string> = {
  rooms: 'Chambres',
  apartments: 'Appartements',
  pool: 'Piscine & Espace',
};

export interface StaffMember {
  id: string;
  name: string;
  role: StaffRole;
  pinHash: string;
  active: boolean;
  /** Optional restriction: if non-empty, non-admin staff only see these services. */
  allowedServices?: StaffServiceScope[];
}

export function getStaffRoleLabel(role: StaffRole): string {
  if (role === 'gerant') return 'Admin';
  if (role === 'reception') return 'Caissier';
  return 'Ménage';
}

export const ROLE_PERMISSIONS_MATRIX: {
  label: string;
  admin: boolean;
  caissier: boolean;
}[] = [
  { label: 'Chambres, Appartements & Piscine', admin: true, caissier: true },
  { label: 'Entrées, sorties, prolongations & reçus', admin: true, caissier: true },
  { label: 'Réservations & caisse du jour', admin: true, caissier: true },
  { label: 'Ajouter une dépense / export PDF & CSV', admin: true, caissier: true },
  { label: 'Consulter l’historique & réimprimer', admin: true, caissier: true },
  { label: 'Modifier les tarifs & chambres', admin: true, caissier: false },
  { label: 'Supprimer dépenses / lignes / historique', admin: true, caissier: false },
  { label: 'Statistiques & Journal d’activité', admin: true, caissier: false },
  { label: 'Réglages, équipe, codes PIN & sauvegarde', admin: true, caissier: false },
];

export type AuditLogCategory =
  | 'sejour'
  | 'chambre'
  | 'menage'
  | 'caisse'
  | 'depense'
  | 'historique'
  | 'reglages';

export interface AuditLogItem {
  id: string;
  createdAt: string;
  actorName: string;
  actorRole: StaffRole;
  category: AuditLogCategory;
  action: string;
  target?: string;
  details?: string;
}

export interface PricingRules {
  weekendEnabled: boolean;
  weekendPercent: number;
  nightEnabled: boolean;
  nightStartHour: number;
  nightEndHour: number;
  nightPercent: number;
  loyaltyEnabled: boolean;
  loyaltyMinVisits: number;
  loyaltyPercent: number;
}

export const DEFAULT_PRICING_RULES: PricingRules = {
  weekendEnabled: false,
  weekendPercent: 15,
  nightEnabled: false,
  nightStartHour: 22,
  nightEndHour: 6,
  nightPercent: 10,
  loyaltyEnabled: true,
  loyaltyMinVisits: 3,
  loyaltyPercent: 10,
};

export interface FneSettings {
  enabled: boolean;
  ncc: string;
  rccm: string;
  regimeFiscal: string;
  pointOfSale: string;
  establishmentCode: string;
  taxRatePercent: number;
  priceIncludesTax: boolean;
  defaultInvoiceType: FneInvoiceType;
  showQrOnReceipt: boolean;
  nextFneSeq: number;
}

export const DEFAULT_FNE_SETTINGS: FneSettings = {
  enabled: false,
  ncc: '',
  rccm: '',
  regimeFiscal: 'Réel simplifié',
  pointOfSale: 'Caisse principale',
  establishmentCode: 'ABJ-01',
  taxRatePercent: 18,
  priceIncludesTax: true,
  defaultInvoiceType: 'B2C',
  showQrOnReceipt: true,
  nextFneSeq: 1,
};

export interface SmsReminderSettings {
  enabled: boolean;
  leadMinutes: number;
  template: string;
}

export const DEFAULT_SMS_REMINDER_SETTINGS: SmsReminderSettings = {
  enabled: false,
  leadMinutes: 10,
  template:
    '{hotel} : Bonjour {client}, il reste {minutes} min pour la Ch. {chambre} (fin à {heure_fin}). Merci de prévenir la réception pour prolonger.',
};

export interface PoolSpaceSettings {
  poolPerPerson: number;
  spaceEntryPerPerson: number;
  weddingPrice: number;
  birthdayPrice: number;
  otherEventPrice: number;
}

export const DEFAULT_POOL_SPACE_SETTINGS: PoolSpaceSettings = {
  poolPerPerson: 5000,
  spaceEntryPerPerson: 2000,
  weddingPrice: 500000,
  birthdayPrice: 150000,
  otherEventPrice: 100000,
};

export interface SimpleSettings {
  hotelName: string;
  hotelPhone: string;
  hotelAddress: string;
  receiptLogoUrl: string;
  wifiName: string;
  wifiPassword: string;
  receiptFooterNote: string;
  soundEnabled: boolean;
  alarmSound: AlarmSoundType;
  alarmVolume: number;
  continuousAlarm: boolean;
  browserPushEnabled: boolean;
  warn5MinBefore: boolean;
  /** Lead time in minutes for pre-expiry reminder & WhatsApp prompt (default 10). */
  preAlertMinutes?: number;
  /** Automatic pre-expiry SMS reminder configuration. */
  smsReminder?: SmsReminderSettings;
  /** Editable prices for Pool & Event Space module. */
  poolSpace?: PoolSpaceSettings;
  pinEnabled: boolean;
  repeatMinutes: number;
  /** Sequential receipt counter (e.g. 1 -> REC-0001). */
  nextReceiptSeq: number;
  /** Default payment method for 1-tap room starts. */
  defaultPaymentMethod: PaymentMethodSimple;
  /** Open printable receipt automatically on 1-tap start. */
  autoOpenReceiptOnQuickStart: boolean;
  /** Keep screen awake on reception device when supported. */
  wakeLockEnabled: boolean;
  /** Default list of housekeepers for room cleaning assignment. */
  cleaningStaffNames: string[];
  /** Default target duration for cleaning timer in minutes. */
  defaultCleaningMinutes: number;
  /** Dynamic weekend / night / loyalty pricing rules. */
  pricingRules: PricingRules;
  /** Electronic normalized invoice (FNE) configuration. */
  fne: FneSettings;
  /** Connected Firestore hotel/owner UID when cloud sync is active. */
  cloudHotelId?: string;
  /** Last successful cloud sync ISO timestamp. */
  cloudLastSyncAt?: string;
}

export interface SimpleState {
  rooms: SimpleRoom[];
  stays: ActiveStay[];
  reservations: SimpleReservation[];
  history: StayHistoryItem[];
  expenses: ExpenseItem[];
  cashShifts: CashShift[];
  clients: ClientProfile[];
  staff: StaffMember[];
  products: StockProduct[];
  auditLog: AuditLogItem[];
  settings: SimpleSettings;
}

const STORAGE_KEY = 'lecrin_simple_board_v1';

export const DEFAULT_SIMPLE_SETTINGS: SimpleSettings = {
  hotelName: 'HOTEL ESCAL',
  hotelPhone: '',
  hotelAddress: '',
  receiptLogoUrl: '',
  wifiName: '',
  wifiPassword: '',
  receiptFooterNote: 'Merci pour votre confiance.\nConservez ce reçu jusqu’à votre sortie.',
  soundEnabled: true,
  alarmSound: 'alarm',
  alarmVolume: 85,
  continuousAlarm: true,
  browserPushEnabled: true,
  warn5MinBefore: true,
  preAlertMinutes: 10,
  smsReminder: DEFAULT_SMS_REMINDER_SETTINGS,
  poolSpace: DEFAULT_POOL_SPACE_SETTINGS,
  pinEnabled: true,
  repeatMinutes: 2,
  nextReceiptSeq: 1,
  defaultPaymentMethod: 'Espèces',
  autoOpenReceiptOnQuickStart: false,
  wakeLockEnabled: true,
  cleaningStaffNames: ['Fatou', 'Mariam', 'Awa'],
  defaultCleaningMinutes: 20,
  pricingRules: DEFAULT_PRICING_RULES,
  fne: DEFAULT_FNE_SETTINGS,
};

export interface DurationPreset {
  id: string;
  label: string;
  minutes: number;
  rateKey:
    | keyof Pick<SimpleRoom, 'rate1h' | 'rate2h' | 'rate3h' | 'rate6h' | 'rateNight' | 'rate12h' | 'rate1d'>
    | null;
}

export const DURATION_PRESETS: DurationPreset[] = [
  { id: '1h', label: '1 h', minutes: 60, rateKey: 'rate1h' },
  { id: '2h', label: '2 h', minutes: 120, rateKey: 'rate2h' },
  { id: '3h', label: '3 h', minutes: 180, rateKey: 'rate3h' },
  { id: '6h', label: '6 h', minutes: 360, rateKey: 'rate6h' },
  { id: 'nuit', label: 'Nuitée', minutes: 720, rateKey: 'rateNight' },
];

export const APARTMENT_DURATION_PRESETS: DurationPreset[] = [
  { id: '2h', label: '2 h', minutes: 120, rateKey: 'rate2h' },
  { id: '12h', label: '12 h', minutes: 720, rateKey: 'rate12h' },
  { id: '1j', label: '1 jour', minutes: 1440, rateKey: 'rate1d' },
];

export function buildStarterRooms(): SimpleRoom[] {
  return [
    {
      id: 'rm-101',
      number: '101',
      name: 'Chambre Ébène',
      category: 'Standard',
      imageUrl: BRAND_IMAGES.chambreEbene,
      rate1h: 8000,
      rate2h: 12000,
      rate3h: 16000,
      rate6h: 25000,
      rateNight: 42000,
      status: 'libre',
    },
    {
      id: 'rm-102',
      number: '102',
      name: 'Chambre Ambre',
      category: 'Supérieure',
      imageUrl: BRAND_IMAGES.chambreAmbre,
      rate1h: 10000,
      rate2h: 15000,
      rate3h: 20000,
      rate6h: 32000,
      rateNight: 52000,
      status: 'occupee',
    },
    {
      id: 'rm-103',
      number: '103',
      name: 'Chambre Velours',
      category: 'Supérieure',
      imageUrl: BRAND_IMAGES.spaMarbre,
      rate1h: 10000,
      rate2h: 15000,
      rate3h: 20000,
      rate6h: 32000,
      rateNight: 52000,
      status: 'a_nettoyer',
    },
    {
      id: 'rm-104',
      number: '104',
      name: 'Salon Terrasse',
      category: 'Exécutive',
      imageUrl: BRAND_IMAGES.salonTerrasse,
      rate1h: 14000,
      rate2h: 22000,
      rate3h: 28000,
      rate6h: 45000,
      rateNight: 75000,
      status: 'libre',
    },
    {
      id: 'rm-201',
      number: '201',
      name: 'Suite Obsidienne',
      category: 'Suite',
      imageUrl: BRAND_IMAGES.suiteObsidienne,
      rate1h: 20000,
      rate2h: 32000,
      rate3h: 42000,
      rate6h: 65000,
      rateNight: 115000,
      status: 'occupee',
    },
    {
      id: 'rm-202',
      number: '202',
      name: 'Suite Champagne',
      category: 'Suite',
      imageUrl: BRAND_IMAGES.suiteChampagne,
      rate1h: 20000,
      rate2h: 32000,
      rate3h: 42000,
      rate6h: 65000,
      rateNight: 115000,
      status: 'libre',
    },
    {
      id: 'rm-203',
      number: '203',
      name: 'Chambre Exécutive',
      category: 'Exécutive',
      imageUrl: BRAND_IMAGES.executive,
      rate1h: 14000,
      rate2h: 22000,
      rate3h: 28000,
      rate6h: 45000,
      rateNight: 75000,
      status: 'libre',
    },
    {
      id: 'rm-204',
      number: '204',
      name: 'Suite Royale',
      category: 'Suite',
      imageUrl: BRAND_IMAGES.suiteRoyale,
      rate1h: 18000,
      rate2h: 28000,
      rate3h: 38000,
      rate6h: 58000,
      rateNight: 98000,
      status: 'libre',
    },
  ];
}

export function buildInitialSimpleState(): SimpleState {
  const now = Date.now();
  const rooms = buildStarterRooms();
  const stays: ActiveStay[] = [
    {
      id: safeId('stay'),
      receiptNumber: 'REC-0003',
      roomId: 'rm-102',
      roomNumber: '102',
      roomName: 'Chambre Ambre',
      guestName: 'Client de passage',
      durationMinutes: 120,
      durationLabel: '2 h',
      startedAt: new Date(now - 117 * 60 * 1000).toISOString(),
      endsAt: new Date(now + 3 * 60 * 1000).toISOString(),
      amount: 15000,
      depositAmount: 15000,
      paymentMethod: 'Espèces',
      cashierName: 'Gérant',
      alertDismissed: false,
      preAlertPlayed: true,
    },
    {
      id: safeId('stay'),
      receiptNumber: 'REC-0004',
      roomId: 'rm-201',
      roomNumber: '201',
      roomName: 'Suite Obsidienne',
      guestName: 'Kouassi Yao',
      guestPhone: '0748129034',
      durationMinutes: 120,
      durationLabel: '2 h',
      startedAt: new Date(now - 38 * 60 * 1000).toISOString(),
      endsAt: new Date(now + 82 * 60 * 1000).toISOString(),
      amount: 32000,
      depositAmount: 20000,
      paymentMethod: 'Mobile Money',
      cashierName: 'Gérant',
      alertDismissed: false,
      preAlertPlayed: false,
    },
  ];

  const history: StayHistoryItem[] = [
    {
      id: 'hist-1',
      receiptNumber: 'REC-0001',
      roomNumber: '103',
      roomName: 'Chambre Velours',
      guestName: 'Client de passage',
      durationLabel: '2 h',
      startedAt: new Date(now - 4 * 3600 * 1000).toISOString(),
      endedAt: new Date(now - 2 * 3600 * 1000).toISOString(),
      amount: 15000,
      depositAmount: 15000,
      paymentMethod: 'Espèces',
      cashierName: 'Gérant',
      extensions: 0,
    },
    {
      id: 'hist-2',
      receiptNumber: 'REC-0002',
      roomNumber: '202',
      roomName: 'Suite Champagne',
      guestName: 'Aïcha Touré',
      guestPhone: '0707554433',
      durationLabel: '3 h',
      startedAt: new Date(now - 6 * 3600 * 1000).toISOString(),
      endedAt: new Date(now - 3 * 3600 * 1000).toISOString(),
      amount: 42000,
      depositAmount: 42000,
      paymentMethod: 'Mobile Money',
      cashierName: 'Gérant',
      extensions: 0,
    },
  ];

  const reservations: SimpleReservation[] = [
    {
      id: safeId('res'),
      roomId: 'rm-104',
      roomNumber: '104',
      roomName: 'Salon Terrasse',
      guestName: 'Moussa Diallo',
      guestPhone: '2250701020304',
      arrivalAt: new Date(now + 75 * 60 * 1000).toISOString(),
      durationMinutes: 120,
      durationLabel: '2 h',
      amount: 22000,
      depositAmount: 0,
      notes: 'Allumer la clim avant son arrivée',
      status: 'en_attente',
      source: 'local',
      createdAt: new Date(now - 20 * 60 * 1000).toISOString(),
    },
  ];

  return {
    rooms,
    stays,
    reservations,
    history,
    expenses: [],
    cashShifts: [],
    clients: [],
    staff: [],
    products: DEFAULT_PRODUCTS.map((p) => ({ ...p })),
    auditLog: [],
    settings: { ...DEFAULT_SIMPLE_SETTINGS, nextReceiptSeq: 5 },
  };
}

function hydrateSimpleState(parsed: Partial<SimpleState>): SimpleState {
  const rawPricing = parsed.settings?.pricingRules;
  const pricingRules: PricingRules = {
    ...DEFAULT_PRICING_RULES,
    ...(rawPricing || {}),
    weekendEnabled: Boolean(rawPricing?.weekendEnabled),
    weekendPercent: Math.max(0, Math.min(200, Number(rawPricing?.weekendPercent ?? DEFAULT_PRICING_RULES.weekendPercent))),
    nightEnabled: Boolean(rawPricing?.nightEnabled),
    nightStartHour: Math.max(0, Math.min(23, Math.floor(Number(rawPricing?.nightStartHour ?? DEFAULT_PRICING_RULES.nightStartHour)))),
    nightEndHour: Math.max(0, Math.min(23, Math.floor(Number(rawPricing?.nightEndHour ?? DEFAULT_PRICING_RULES.nightEndHour)))),
    nightPercent: Math.max(0, Math.min(200, Number(rawPricing?.nightPercent ?? DEFAULT_PRICING_RULES.nightPercent))),
    loyaltyEnabled:
      typeof rawPricing?.loyaltyEnabled === 'boolean'
        ? rawPricing.loyaltyEnabled
        : DEFAULT_PRICING_RULES.loyaltyEnabled,
    loyaltyMinVisits: Math.max(1, Math.min(100, Math.floor(Number(rawPricing?.loyaltyMinVisits ?? DEFAULT_PRICING_RULES.loyaltyMinVisits)))),
    loyaltyPercent: Math.max(0, Math.min(80, Number(rawPricing?.loyaltyPercent ?? DEFAULT_PRICING_RULES.loyaltyPercent))),
  };

  const settings: SimpleSettings = {
    ...DEFAULT_SIMPLE_SETTINGS,
    ...(parsed.settings || {}),
    hotelName:
      !parsed.settings?.hotelName ||
      parsed.settings.hotelName === "L'Écrin" ||
      parsed.settings.hotelName === 'L’Écrin'
        ? DEFAULT_SIMPLE_SETTINGS.hotelName
        : parsed.settings.hotelName,
    hotelPhone: parsed.settings?.hotelPhone ?? '',
    hotelAddress: parsed.settings?.hotelAddress ?? '',
    receiptLogoUrl: parsed.settings?.receiptLogoUrl ?? '',
    wifiName: parsed.settings?.wifiName ?? '',
    wifiPassword: parsed.settings?.wifiPassword ?? '',
    receiptFooterNote:
      parsed.settings?.receiptFooterNote ?? DEFAULT_SIMPLE_SETTINGS.receiptFooterNote,
    preAlertMinutes:
      typeof parsed.settings?.preAlertMinutes === 'number' && parsed.settings.preAlertMinutes >= 1
        ? Math.min(60, Math.round(parsed.settings.preAlertMinutes))
        : 10,
    nextReceiptSeq:
      typeof parsed.settings?.nextReceiptSeq === 'number' && parsed.settings.nextReceiptSeq >= 1
        ? Math.floor(parsed.settings.nextReceiptSeq)
        : 1,
    defaultPaymentMethod:
      parsed.settings?.defaultPaymentMethod || DEFAULT_SIMPLE_SETTINGS.defaultPaymentMethod,
    autoOpenReceiptOnQuickStart: Boolean(parsed.settings?.autoOpenReceiptOnQuickStart),
    wakeLockEnabled:
      typeof parsed.settings?.wakeLockEnabled === 'boolean'
        ? parsed.settings.wakeLockEnabled
        : DEFAULT_SIMPLE_SETTINGS.wakeLockEnabled,
    cleaningStaffNames:
      Array.isArray(parsed.settings?.cleaningStaffNames)
        ? parsed.settings.cleaningStaffNames.filter((s) => typeof s === 'string' && s.trim().length > 0)
        : DEFAULT_SIMPLE_SETTINGS.cleaningStaffNames,
    defaultCleaningMinutes:
      typeof parsed.settings?.defaultCleaningMinutes === 'number' &&
      parsed.settings.defaultCleaningMinutes >= 5
        ? Math.min(180, Math.floor(parsed.settings.defaultCleaningMinutes))
        : DEFAULT_SIMPLE_SETTINGS.defaultCleaningMinutes,
    pricingRules,
    poolSpace: {
      poolPerPerson: Math.max(
        0,
        Number(parsed.settings?.poolSpace?.poolPerPerson ?? DEFAULT_POOL_SPACE_SETTINGS.poolPerPerson) || 0
      ),
      spaceEntryPerPerson: Math.max(
        0,
        Number(
          parsed.settings?.poolSpace?.spaceEntryPerPerson ??
            DEFAULT_POOL_SPACE_SETTINGS.spaceEntryPerPerson
        ) || 0
      ),
      weddingPrice: Math.max(
        0,
        Number(parsed.settings?.poolSpace?.weddingPrice ?? DEFAULT_POOL_SPACE_SETTINGS.weddingPrice) || 0
      ),
      birthdayPrice: Math.max(
        0,
        Number(parsed.settings?.poolSpace?.birthdayPrice ?? DEFAULT_POOL_SPACE_SETTINGS.birthdayPrice) || 0
      ),
      otherEventPrice: Math.max(
        0,
        Number(parsed.settings?.poolSpace?.otherEventPrice ?? DEFAULT_POOL_SPACE_SETTINGS.otherEventPrice) || 0
      ),
    },
    fne: {
      ...DEFAULT_FNE_SETTINGS,
      ...(parsed.settings?.fne || {}),
      enabled: Boolean(parsed.settings?.fne?.enabled),
      ncc: parsed.settings?.fne?.ncc ?? '',
      rccm: parsed.settings?.fne?.rccm ?? '',
      regimeFiscal: parsed.settings?.fne?.regimeFiscal ?? DEFAULT_FNE_SETTINGS.regimeFiscal,
      pointOfSale: parsed.settings?.fne?.pointOfSale ?? DEFAULT_FNE_SETTINGS.pointOfSale,
      establishmentCode:
        parsed.settings?.fne?.establishmentCode ?? DEFAULT_FNE_SETTINGS.establishmentCode,
      taxRatePercent: Math.max(
        0,
        Math.min(50, Number(parsed.settings?.fne?.taxRatePercent ?? DEFAULT_FNE_SETTINGS.taxRatePercent))
      ),
      priceIncludesTax:
        typeof parsed.settings?.fne?.priceIncludesTax === 'boolean'
          ? parsed.settings.fne.priceIncludesTax
          : DEFAULT_FNE_SETTINGS.priceIncludesTax,
      defaultInvoiceType: ['B2C', 'B2B', 'B2G', 'B2F'].includes(
        String(parsed.settings?.fne?.defaultInvoiceType)
      )
        ? (parsed.settings!.fne!.defaultInvoiceType as FneInvoiceType)
        : DEFAULT_FNE_SETTINGS.defaultInvoiceType,
      showQrOnReceipt:
        typeof parsed.settings?.fne?.showQrOnReceipt === 'boolean'
          ? parsed.settings.fne.showQrOnReceipt
          : DEFAULT_FNE_SETTINGS.showQrOnReceipt,
      nextFneSeq:
        typeof parsed.settings?.fne?.nextFneSeq === 'number' &&
        parsed.settings.fne.nextFneSeq >= 1
          ? Math.floor(parsed.settings.fne.nextFneSeq)
          : 1,
    },
  };

  return {
    rooms: Array.isArray(parsed.rooms) ? parsed.rooms : [],
    stays: Array.isArray(parsed.stays) ? parsed.stays : [],
    reservations: Array.isArray(parsed.reservations) ? parsed.reservations : [],
    history: Array.isArray(parsed.history) ? parsed.history : [],
    expenses: Array.isArray(parsed.expenses) ? parsed.expenses : [],
    cashShifts: Array.isArray(parsed.cashShifts) ? parsed.cashShifts : [],
    clients: Array.isArray(parsed.clients) ? parsed.clients : [],
    staff: Array.isArray(parsed.staff) ? parsed.staff : [],
    products: Array.isArray(parsed.products)
      ? parsed.products
      : DEFAULT_PRODUCTS.map((p) => ({ ...p })),
    auditLog: Array.isArray(parsed.auditLog) ? parsed.auditLog : [],
    settings,
  };
}

export function loadSimpleState(): SimpleState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<SimpleState>;
      if (Array.isArray(parsed.rooms)) {
        return hydrateSimpleState(parsed);
      }
    }
  } catch {
    // Fallback to initial starter state
  }
  const initial = buildInitialSimpleState();
  saveSimpleState(initial);
  return initial;
}

export function saveSimpleState(state: SimpleState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}

export function formatTimerHMS(diffMs: number): string {
  const absSec = Math.floor(Math.abs(diffMs) / 1000);
  const h = Math.floor(absSec / 3600);
  const m = Math.floor((absSec % 3600) / 60);
  const s = absSec % 60;
  const pad = (v: number) => String(v).padStart(2, '0');
  if (h > 0) return `${pad(h)}:${pad(m)}:${pad(s)}`;
  return `${pad(m)}:${pad(s)}`;
}

export function formatDurationFrench(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (m === 0) return `${h} h`;
  return `${h} h ${m} min`;
}

export function isSameLocalDay(isoDate: string, refNowMs: number): boolean {
  const d = new Date(isoDate);
  const ref = new Date(refNowMs);
  return (
    d.getFullYear() === ref.getFullYear() &&
    d.getMonth() === ref.getMonth() &&
    d.getDate() === ref.getDate()
  );
}

export function normalizePhoneKey(phone: string): string {
  return phone.replace(/\D/g, '');
}

/** Strips spaces/punctuation to produce a safe tel: link. */
export function buildTelHref(phone: string): string {
  const cleaned = phone.replace(/[^\d+]/g, '');
  return `tel:${cleaned}`;
}

/** Produces a safe WhatsApp link with a pre-filled reminder message. */
export function buildWhatsAppHref(phone: string, message: string): string {
  const digits = phone.replace(/\D/g, '');
  const encoded = encodeURIComponent(message);
  return `https://wa.me/${digits}?text=${encoded}`;
}

/** Calculates price for any custom duration based on the room's hourly rate & presets. */
export function calculateRoomPrice(room: SimpleRoom | undefined, durationMinutes: number): number {
  if (!room || durationMinutes <= 0) return 0;
  if (room.unitType === 'appartement') {
    const r2h = Math.max(0, Number(room.rate2h) || 0);
    const r12h = Math.max(0, Number(room.rate12h) || Number(room.rateNight) || 0);
    const r1d = Math.max(0, Number(room.rate1d) || (r12h > 0 ? Math.round(r12h * 1.6) : 0));
    if (durationMinutes === 120) return r2h;
    if (durationMinutes === 720) return r12h;
    if (durationMinutes === 1440) return r1d;
    if (durationMinutes < 720 && r2h > 0) {
      return Math.max(0, Math.round(((r2h / 120) * durationMinutes) / 100) * 100);
    }
    if (r1d > 0) {
      return Math.max(0, Math.round(((r1d / 1440) * durationMinutes) / 100) * 100);
    }
    return r12h;
  }
  if (durationMinutes === 60) return room.rate1h;
  if (durationMinutes === 120 && room.rate2h > 0) return room.rate2h;
  if (durationMinutes === 180 && room.rate3h > 0) return room.rate3h;
  if (durationMinutes === 360 && room.rate6h > 0) return room.rate6h;
  if (durationMinutes === 720 && room.rateNight > 0) return room.rateNight;
  const raw = (room.rate1h / 60) * durationMinutes;
  return Math.max(0, Math.round(raw / 100) * 100);
}

/** Applies configured weekend surcharge, night surcharge, and loyalty discount rules. */
export function computeAdjustedRoomPrice(params: {
  basePrice: number;
  atDate?: Date;
  clientVisits?: number;
  clientVip?: boolean;
  rules?: PricingRules;
}): {
  basePrice: number;
  finalPrice: number;
  appliedRules: string[];
} {
  const base = Math.max(0, Math.round(params.basePrice || 0));
  const rules = params.rules;
  if (!rules || base <= 0) {
    return { basePrice: base, finalPrice: base, appliedRules: [] };
  }

  const now = params.atDate || new Date();
  const day = now.getDay(); // 0=Sun, 5=Fri, 6=Sat
  const hour = now.getHours();
  let multiplier = 1;
  const appliedRules: string[] = [];

  // Weekend: Friday >= 18h, Saturday all day, Sunday all day
  const isWeekend = day === 6 || day === 0 || (day === 5 && hour >= 18);
  if (rules.weekendEnabled && rules.weekendPercent > 0 && isWeekend) {
    multiplier += rules.weekendPercent / 100;
    appliedRules.push(`+${rules.weekendPercent}% week-end`);
  }

  // Night window (supports wrap-around e.g. 22h -> 06h)
  const startH = rules.nightStartHour;
  const endH = rules.nightEndHour;
  const isNight =
    startH > endH ? hour >= startH || hour < endH : hour >= startH && hour < endH;
  if (rules.nightEnabled && rules.nightPercent > 0 && isNight) {
    multiplier += rules.nightPercent / 100;
    appliedRules.push(`+${rules.nightPercent}% nuit`);
  }

  // Loyalty discount for VIP or returning guests meeting threshold
  const visits = params.clientVisits || 0;
  const qualifiesLoyalty = Boolean(params.clientVip) || visits >= rules.loyaltyMinVisits;
  if (rules.loyaltyEnabled && rules.loyaltyPercent > 0 && qualifiesLoyalty) {
    multiplier *= 1 - rules.loyaltyPercent / 100;
    appliedRules.push(`-${rules.loyaltyPercent}% fidélité`);
  }

  if (appliedRules.length === 0) {
    return { basePrice: base, finalPrice: base, appliedRules: [] };
  }

  const finalPrice = Math.max(0, Math.round((base * multiplier) / 100) * 100);
  return { basePrice: base, finalPrice, appliedRules };
}

/** Computes HT / TVA / TTC breakdown for normalized FNE receipts. */
export function computeFneTaxBreakdown(
  amount: number,
  taxRatePercent: number,
  priceIncludesTax: boolean
): {
  ht: number;
  tva: number;
  ttc: number;
  taxRatePercent: number;
} {
  const safeAmount = Math.max(0, Math.round(amount || 0));
  const rate = Math.max(0, Math.min(50, Number(taxRatePercent) || 0));
  if (rate <= 0) {
    return { ht: safeAmount, tva: 0, ttc: safeAmount, taxRatePercent: 0 };
  }
  if (priceIncludesTax) {
    const ht = Math.round(safeAmount / (1 + rate / 100));
    const tva = Math.max(0, safeAmount - ht);
    return { ht, tva, ttc: safeAmount, taxRatePercent: rate };
  }
  const tva = Math.round((safeAmount * rate) / 100);
  return { ht: safeAmount, tva, ttc: safeAmount + tva, taxRatePercent: rate };
}

/** Generates a normalized sequential FNE invoice reference. */
export function formatFneReference(
  establishmentCode: string,
  seq: number,
  dateIso?: string
): string {
  const code = (establishmentCode || 'EST').replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 6) || 'EST';
  const year = (dateIso ? new Date(dateIso) : new Date()).getFullYear();
  const safeSeq = Math.max(1, Math.floor(seq || 1));
  return `FNE-${code}-${year}-${String(safeSeq).padStart(5, '0')}`;
}

/** Formats payment method with optional Mobile Money operator detail. */
export function formatPaymentLabel(
  method?: PaymentMethodSimple,
  detail?: string
): string {
  const base = method || 'Espèces';
  if (detail && detail.trim()) return `${base} (${detail.trim()})`;
  return base;
}

/** Creates a structured sensitive-action audit entry. */
export function createAuditEntry(params: {
  actorName: string;
  actorRole: StaffRole;
  category: AuditLogCategory;
  action: string;
  target?: string;
  details?: string;
}): AuditLogItem {
  return {
    id: safeId('aud'),
    createdAt: new Date().toISOString(),
    actorName: params.actorName || 'Gérant',
    actorRole: params.actorRole,
    category: params.category,
    action: params.action,
    ...(params.target ? { target: params.target } : {}),
    ...(params.details ? { details: params.details } : {}),
  };
}

/** Formats sequential human-readable receipt number (e.g. REC-0001). */
export function formatSequentialReceiptNumber(seq: number): string {
  const safeSeq = Math.max(1, Math.floor(seq || 1));
  return `REC-${String(safeSeq).padStart(4, '0')}`;
}

/** Short fallback receipt reference. */
export function generateReceiptNumber(seq?: number): string {
  if (typeof seq === 'number' && seq >= 1) {
    return formatSequentialReceiptNumber(seq);
  }
  const now = new Date();
  const dd = String(now.getDate()).padStart(2, '0');
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const rand = String(Math.floor(1000 + Math.random() * 9000));
  return `REC-${mm}${dd}-${rand}`;
}

/** Computes deposit paid vs remaining due for any stay or reservation. */
export function getBalanceBreakdown(amount: number, depositAmount?: number): {
  paid: number;
  remaining: number;
} {
  const total = Math.max(0, Math.round(amount || 0));
  const rawDeposit = typeof depositAmount === 'number' ? Math.max(0, Math.round(depositAmount)) : total;
  const paid = Math.min(total, rawDeposit);
  return { paid, remaining: Math.max(0, total - paid) };
}

/** Detects overlapping reservation or active stay on the same room. */
export function findReservationConflict(params: {
  roomId?: string;
  arrivalAtIso: string;
  durationMinutes: number;
  excludeReservationId?: string;
  reservations: SimpleReservation[];
  stays: ActiveStay[];
}): string | null {
  const { roomId, arrivalAtIso, durationMinutes, excludeReservationId, reservations, stays } = params;
  if (!roomId) return null;
  const startMs = new Date(arrivalAtIso).getTime();
  if (isNaN(startMs)) return null;
  const endMs = startMs + Math.max(15, durationMinutes) * 60 * 1000;

  // Check active stay overlap
  const stay = stays.find((s) => s.roomId === roomId);
  if (stay) {
    const sStart = new Date(stay.startedAt).getTime();
    const sEnd = new Date(stay.endsAt).getTime();
    if (startMs < sEnd && endMs > sStart) {
      return `Chambre occupée jusqu’à ${new Date(stay.endsAt).toLocaleTimeString('fr-FR', {
        hour: '2-digit',
        minute: '2-digit',
      })} (${stay.guestName}).`;
    }
  }

  // Check other pending/ready reservations overlap
  for (const r of reservations) {
    if (r.id === excludeReservationId) continue;
    if (r.roomId !== roomId) continue;
    if (r.status === 'arrivee' || r.status === 'annulee') continue;
    const rStart = new Date(r.arrivalAt).getTime();
    const rEnd = rStart + Math.max(15, r.durationMinutes) * 60 * 1000;
    if (startMs < rEnd && endMs > rStart) {
      return `Conflit avec la réservation de ${r.guestName} (${new Date(r.arrivalAt).toLocaleTimeString('fr-FR', {
        hour: '2-digit',
        minute: '2-digit',
      })} – ${new Date(rEnd).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}).`;
    }
  }
  return null;
}

/** Builds a ready-to-share message clients can use to contact the hotel and book a room. */
export function buildClientBookingText(settings: SimpleSettings, rooms: SimpleRoom[]): string {
  const header = `Réservation — ${settings.hotelName}`;
  const contact = settings.hotelPhone ? `Tél / WhatsApp : ${settings.hotelPhone}` : '';
  const addr = settings.hotelAddress ? `Adresse : ${settings.hotelAddress}` : '';
  const sampleRates = rooms
    .slice(0, 6)
    .map((r) => `• Ch. ${r.number} (${r.name}) : ${r.rate1h.toLocaleString('fr-FR')} FCFA / h`)
    .join('\n');
  return [
    header,
    contact,
    addr,
    '',
    'Tarifs par heure :',
    sampleRates,
    '',
    'Pour réserver avant votre arrivée, envoyez :',
    '1. Nom',
    '2. Chambre souhaitée',
    '3. Heure d’arrivée & durée',
  ]
    .filter((line, idx, arr) => !(line === '' && arr[idx - 1] === ''))
    .join('\n');
}

/** Validates and parses a previously exported JSON backup of SimpleState (supports empty room lists too). */
export function parseBackupJson(raw: string): SimpleState | null {
  try {
    const parsed = JSON.parse(raw) as Partial<SimpleState>;
    if (!Array.isArray(parsed.rooms)) return null;
    return hydrateSimpleState(parsed);
  } catch {
    return null;
  }
}

export interface AggregatedClient {
  phoneKey: string;
  phone: string;
  name: string;
  visits: number;
  totalSpent: number;
  lastVisitAt: string;
  notes?: string;
  vip?: boolean;
  flagged?: boolean;
}

/** Merges saved client notes/flags with real visit counts from history, stays, and reservations. */
export function buildClientDirectory(state: SimpleState): AggregatedClient[] {
  const map = new Map<string, AggregatedClient>();

  const ensure = (phone: string, fallbackName: string, dateIso: string): AggregatedClient | null => {
    const key = normalizePhoneKey(phone);
    if (key.length < 6) return null;
    const existing = map.get(key);
    if (existing) {
      if (new Date(dateIso).getTime() > new Date(existing.lastVisitAt).getTime()) {
        existing.lastVisitAt = dateIso;
        if (fallbackName && fallbackName !== 'Client de passage' && fallbackName !== 'Client') {
          existing.name = fallbackName;
        }
      }
      return existing;
    }
    const created: AggregatedClient = {
      phoneKey: key,
      phone: phone.trim(),
      name: fallbackName || 'Client',
      visits: 0,
      totalSpent: 0,
      lastVisitAt: dateIso,
    };
    map.set(key, created);
    return created;
  };

  for (const h of state.history) {
    if (!h.guestPhone) continue;
    const c = ensure(h.guestPhone, h.guestName, h.endedAt);
    if (c) {
      c.visits += 1;
      c.totalSpent += h.amount;
    }
  }
  for (const s of state.stays) {
    if (!s.guestPhone) continue;
    const c = ensure(s.guestPhone, s.guestName, s.startedAt);
    if (c) {
      c.visits += 1;
      c.totalSpent += s.amount;
    }
  }
  for (const r of state.reservations) {
    if (!r.guestPhone) continue;
    ensure(r.guestPhone, r.guestName, r.createdAt);
  }
  for (const profile of state.clients) {
    const key = normalizePhoneKey(profile.phone);
    if (key.length < 6) continue;
    const existing = map.get(key);
    if (existing) {
      existing.name = profile.name || existing.name;
      existing.notes = profile.notes;
      existing.vip = profile.vip;
      existing.flagged = profile.flagged;
      if (new Date(profile.updatedAt).getTime() > new Date(existing.lastVisitAt).getTime()) {
        existing.lastVisitAt = profile.updatedAt;
      }
    } else {
      map.set(key, {
        phoneKey: key,
        phone: profile.phone,
        name: profile.name,
        visits: 0,
        totalSpent: 0,
        lastVisitAt: profile.updatedAt,
        notes: profile.notes,
        vip: profile.vip,
        flagged: profile.flagged,
      });
    }
  }

  return Array.from(map.values()).sort(
    (a, b) => new Date(b.lastVisitAt).getTime() - new Date(a.lastVisitAt).getTime()
  );
}

/** Generates a URL-safe unguessable token for a guest stay tracking QR code. */
export function generateGuestToken(): string {
  const alphabet = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  const bytes = new Uint8Array(20);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let out = 'pk_';
  for (let i = 0; i < bytes.length; i += 1) {
    out += alphabet[bytes[i] % alphabet.length];
  }
  return out;
}

/** Pre-filled polite French WhatsApp reminder message with optional live QR tracking link. */
export function buildReminderWhatsAppMessage(params: {
  hotelName: string;
  stay: ActiveStay;
  minutesLeft: number;
  endTimeLabel: string;
  guestPassUrl?: string;
}): string {
  const hasRealName =
    params.stay.guestName && params.stay.guestName !== 'Client de passage';
  const greeting = hasRealName ? `Bonjour ${params.stay.guestName},` : 'Bonjour,';
  const base =
    params.minutesLeft <= 0
      ? `${greeting} votre séjour en Chambre ${params.stay.roomNumber} à ${params.hotelName} est arrivé à échéance à ${params.endTimeLabel}.`
      : `${greeting} rappel amical : il reste environ ${params.minutesLeft} min avant la fin de votre séjour en Chambre ${params.stay.roomNumber} à ${params.hotelName} (fin à ${params.endTimeLabel}).`;
  const cta = params.guestPassUrl
    ? `\n\nPour suivre le temps exact ou demander une prolongation :\n${params.guestPassUrl}`
    : '\n\nMerci de prévenir la réception si vous souhaitez prolonger.';
  return `${base}${cta}`;
}
