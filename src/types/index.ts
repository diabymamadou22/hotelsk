export type UserRole = 'super_admin' | 'gerant' | 'reception' | 'menage';

export type RoomCategory = 'Standard' | 'Supérieure' | 'Exécutive' | 'Suite Signature';

export type RoomStatus =
  | 'libre'
  | 'occupee'
  | 'a_nettoyer'
  | 'en_nettoyage'
  | 'maintenance'
  | 'reservee';

export type PackageType = '1h' | '2h' | '3h' | '6h' | 'demi_nuit' | 'nuitee';

export type ReservationStatus = 'reservee' | 'en_cours' | 'terminee' | 'annulee';

export type PaymentStatus = 'en_attente' | 'partiel' | 'paye';

export type PaymentMethod = 'orange_money' | 'wave' | 'mtn_momo' | 'especes' | 'mixte';

export type InvoiceType = 'vente' | 'avoir';

export type CustomerTier = 'Bronze' | 'Argent' | 'Or' | 'Noir';

export type StockCategory = 'Boissons' | 'Champagnes' | 'Snacks' | 'Lingerie' | 'Hygiène' | 'Entretien';

export type StockMovementType = 'entree' | 'sortie' | 'transfert' | 'vente_minibar';

export type StaffTaskType = 'menage_express' | 'remise_etat' | 'maintenance' | 'reassort_minibar';

export type TaskPriority = 'normale' | 'haute' | 'urgente';

export type TaskStatus = 'a_faire' | 'en_cours' | 'terminee';

export type NotificationChannel = 'push_client' | 'alerte_interne' | 'modele_sms';

export type NotificationTrigger =
  | 'check_in'
  | 'rappel_15min'
  | 'check_out'
  | 'fidelite'
  | 'alerte_stock'
  | 'manuel';

export type AppRoute =
  | 'dashboard'
  | 'rooms'
  | 'reservations'
  | 'cashier'
  | 'invoices'
  | 'reports'
  | 'customers'
  | 'inventory'
  | 'notifications'
  | 'staff_mobile'
  | 'admin';

export interface UserProfile {
  uid: string;
  displayName: string;
  role: UserRole;
  active: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Room {
  id: string;
  number: string;
  name: string;
  wing: string;
  floor: number;
  category: RoomCategory;
  status: RoomStatus;
  rate1h: number;
  rate2h: number;
  rate3h: number;
  rate6h: number;
  rateHalfNight: number;
  rateFullNight: number;
  imageUrl?: string;
  amenities?: string[];
  currentReservationId?: string;
  lastCleanedAt?: string;
  notes?: string;
  updatedAt?: unknown;
}

export interface Reservation {
  id: string;
  roomId: string;
  roomNumber: string;
  customerId?: string;
  customerName: string;
  customerPhone?: string;
  packageType: PackageType;
  checkInTime: string;
  expectedCheckOutTime: string;
  actualCheckOutTime?: string;
  status: ReservationStatus;
  roomAmount: number;
  minibarTotal: number;
  discountAmount: number;
  pointsRedeemed?: number;
  totalAmount: number;
  paymentStatus: PaymentStatus;
  invoiceId?: string;
  notes?: string;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Payment {
  id: string;
  reservationId?: string;
  invoiceId?: string;
  sessionId?: string;
  method: PaymentMethod;
  amount: number;
  cashReceived?: number;
  changeGiven?: number;
  operatorReference?: string;
  cashierName?: string;
  paidAt: string;
  createdBy: string;
  createdAt?: unknown;
}

export interface CashSession {
  id: string;
  openedBy: string;
  openedByName: string;
  openedAt: string;
  closedAt?: string;
  openingFloat: number;
  expectedCash?: number;
  countedCash?: number;
  mobileMoneyTotal?: number;
  status: 'ouverte' | 'cloturee';
  notes?: string;
  updatedAt?: unknown;
}

export interface InvoiceLine {
  id: string;
  description: string;
  quantity: number;
  unitPriceHT: number;
  taxRate: number;
  totalHT: number;
  totalTTC: number;
}

export interface Invoice {
  id: string;
  fneNumber: string;
  invoiceType: InvoiceType;
  originalInvoiceId?: string;
  reservationId?: string;
  customerName: string;
  customerPhone?: string;
  customerNcc?: string;
  customerType: 'B2C' | 'B2B';
  taxRate: number;
  amountHT: number;
  amountTVA: number;
  discountAmount?: number;
  amountTTC: number;
  paymentMethod?: string;
  certificationStatus: 'preparee_localement' | 'certifiee_dgi';
  qrPayload: string;
  issuedAt: string;
  createdBy: string;
  createdAt?: unknown;
}

export interface Customer {
  id: string;
  fullName: string;
  phone: string;
  email?: string;
  ncc?: string;
  tier: CustomerTier;
  pointsBalance: number;
  totalSpentFCFA: number;
  visitsCount: number;
  lastVisitAt?: string;
  preferences?: string;
  updatedAt?: unknown;
}

export interface Warehouse {
  id: string;
  name: string;
  code: string;
  location?: string;
  managerName?: string;
  updatedAt?: unknown;
}

export interface StockItem {
  id: string;
  sku: string;
  name: string;
  category: StockCategory;
  unit: string;
  warehouseId: string;
  quantity: number;
  minThreshold: number;
  costPrice: number;
  salePrice: number;
  updatedAt?: unknown;
}

export interface StockMovement {
  id: string;
  itemId: string;
  itemName: string;
  type: StockMovementType;
  fromWarehouseId?: string;
  toWarehouseId?: string;
  quantity: number;
  reason?: string;
  createdBy: string;
  createdAt?: unknown;
}

export interface StaffTask {
  id: string;
  roomId: string;
  roomNumber: string;
  taskType: StaffTaskType;
  priority: TaskPriority;
  status: TaskStatus;
  assignedToName?: string;
  notes?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AppNotification {
  id: string;
  channel: NotificationChannel;
  trigger: NotificationTrigger;
  recipientName?: string;
  recipientPhone?: string;
  title: string;
  body: string;
  status: 'envoyee' | 'programmee' | 'lue';
  createdAt?: unknown;
}

export interface EstablishmentSettings {
  businessName: string;
  address?: string;
  phone?: string;
  email?: string;
  ncc: string;
  rccm?: string;
  taxRegime: 'RNI' | 'RSI' | 'RME';
  taxOffice?: string;
  tvaRate: number;
  fneSequenceYear: number;
  fneNextSequence: number;
  pointsPer1000FCFA: number;
  fcfaPerPoint: number;
  autoPushCheckIn?: boolean;
  autoPushReminder?: boolean;
  autoPushCheckOut?: boolean;
  updatedAt?: unknown;
}

export interface AuditLog {
  id: string;
  action: string;
  target: string;
  details?: string;
  actorUid: string;
  actorName?: string;
  createdAt?: unknown;
}

export interface ToastMessage {
  id: string;
  title: string;
  description?: string;
  tone: 'gold' | 'success' | 'warning' | 'error';
}

export const ROOM_STATUS_LABELS: Record<RoomStatus, string> = {
  libre: 'Libre',
  occupee: 'Occupée',
  a_nettoyer: 'À nettoyer',
  en_nettoyage: 'Nettoyage en cours',
  maintenance: 'Maintenance',
  reservee: 'Réservée',
};

export const PACKAGE_LABELS: Record<PackageType, string> = {
  '1h': 'Passage 1 heure',
  '2h': 'Passage 2 heures',
  '3h': 'Passage 3 heures',
  '6h': 'Escapade 6 heures',
  demi_nuit: 'Demi-nuit',
  nuitee: 'Nuitée complète',
};

export const PACKAGE_HOURS: Record<PackageType, number> = {
  '1h': 1,
  '2h': 2,
  '3h': 3,
  '6h': 6,
  demi_nuit: 8,
  nuitee: 12,
};

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  orange_money: 'Orange Money',
  wave: 'Wave',
  mtn_momo: 'MTN MoMo',
  especes: 'Espèces',
  mixte: 'Paiement mixte',
};

export const ROLE_LABELS: Record<UserRole, string> = {
  super_admin: 'Super Admin',
  gerant: 'Gérant',
  reception: 'Réceptionniste',
  menage: 'Personnel d’étage',
};

export const TASK_TYPE_LABELS: Record<StaffTaskType, string> = {
  menage_express: 'Ménage express',
  remise_etat: 'Remise en état',
  maintenance: 'Maintenance',
  reassort_minibar: 'Réassort minibar',
};

export const TASK_STATUS_LABELS: Record<TaskStatus, string> = {
  a_faire: 'À faire',
  en_cours: 'En cours',
  terminee: 'Terminée',
};
