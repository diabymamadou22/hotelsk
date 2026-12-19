import { doc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import { computeTaxBreakdown, formatFNENumber } from './format';

import type {
  AppNotification,
  AuditLog,
  CashSession,
  Customer,
  Invoice,
  InvoiceLine,
  Payment,
  Reservation,
  Room,
  StaffTask,
  StockItem,
  Warehouse,
} from '../types';

export const BRAND_IMAGES = {
  suiteRoyale: '/src/assets/images/suite_royale_nocturne_1797711515020.jpg',
  executive: '/src/assets/images/chambre_executive_nuit_1797711515786.jpg',
  minibar: '/src/assets/images/lounge_minibar_obsidian_1797711518280.jpg',
  lobby: '/src/assets/images/lobby_reception_ecrin_1797711518627.jpg',
  suiteObsidienne: '/src/assets/images/suite_obsidienne_jacuzzi_1797719433456.jpg',
  suiteChampagne: '/src/assets/images/suite_champagne_panoramique_1797719434188.jpg',
  chambreAmbre: '/src/assets/images/chambre_ambre_velours_1797719434356.jpg',
  chambreEbene: '/src/assets/images/chambre_ebene_moderne_1797719433697.jpg',
  salonTerrasse: '/src/assets/images/salon_executif_terrasse_1797719432709.jpg',
  spaMarbre: '/src/assets/images/salle_bain_marbre_nuit_1797719433145.jpg',
};

export interface GalleryPreset {
  id: string;
  label: string;
  category: 'Suite Signature' | 'Exécutive' | 'Supérieure' | 'Standard' | 'Espaces';
  url: string;
  description: string;
}

export const SUITE_GALLERY: GalleryPreset[] = [
  {
    id: 'gal-obsidienne',
    label: 'Suite Obsidienne & Jacuzzi',
    category: 'Suite Signature',
    url: BRAND_IMAGES.suiteObsidienne,
    description: 'Baignoire balnéo en marbre noir, éclairage laiton et ambiance champagne.',
  },
  {
    id: 'gal-champagne',
    label: 'Suite Champagne Panoramique',
    category: 'Suite Signature',
    url: BRAND_IMAGES.suiteChampagne,
    description: 'Vue nocturne sur la ville, linge satin ivoire et boiseries en noyer.',
  },
  {
    id: 'gal-ambre',
    label: 'Chambre Ambre & Velours',
    category: 'Supérieure',
    url: BRAND_IMAGES.chambreAmbre,
    description: 'Tête de lit cannelée rétroéclairée et fauteuil en velours anthracite.',
  },
  {
    id: 'gal-ebene',
    label: 'Chambre Ébène Moderne',
    category: 'Standard',
    url: BRAND_IMAGES.chambreEbene,
    description: 'Mur d’ardoise texturé, appliques halo chaudes et lignes épurées.',
  },
  {
    id: 'gal-terrasse',
    label: 'Salon Exécutif & Terrasse',
    category: 'Exécutive',
    url: BRAND_IMAGES.salonTerrasse,
    description: 'Salon privé en cuir noir ouvert sur une terrasse éclairée aux bougies.',
  },
  {
    id: 'gal-spa',
    label: 'Salle de bain Spa Marbre',
    category: 'Espaces',
    url: BRAND_IMAGES.spaMarbre,
    description: 'Marbre veiné or, douche pluie et miroir circulaire rétroéclairé.',
  },
  {
    id: 'gal-royale',
    label: 'Suite Royale Nocturne',
    category: 'Suite Signature',
    url: BRAND_IMAGES.suiteRoyale,
    description: 'Atmosphère feutrée et volumes généreux pour séjours d’exception.',
  },
  {
    id: 'gal-exec-nuit',
    label: 'Chambre Exécutive Nuit',
    category: 'Exécutive',
    url: BRAND_IMAGES.executive,
    description: 'Éclairage tamisé et confort pensé pour les passages discrets.',
  },
  {
    id: 'gal-minibar',
    label: 'Lounge & Bar Privé',
    category: 'Espaces',
    url: BRAND_IMAGES.minibar,
    description: 'Comptoir minibar sombre et sélection de cuvées & spiritueux.',
  },
  {
    id: 'gal-lobby',
    label: 'Réception L’Écrin',
    category: 'Espaces',
    url: BRAND_IMAGES.lobby,
    description: 'Accueil nocturne discret aux finitions laiton et pierre sombre.',
  },
];

export const DEFAULT_SETTINGS = {
  businessName: "L'Écrin Résidence & Suites",
  address: 'Cocody Deux-Plateaux, Boulevard Latrille, Abidjan',
  phone: '+225 07 00 45 80 10',
  email: 'direction@lecrin-abidjan.ci',
  ncc: '2408915K',
  rccm: 'CI-ABJ-03-2024-B12-00419',
  taxRegime: 'RNI' as const,
  taxOffice: 'CDI Cocody',
  tvaRate: 18,
  fneSequenceYear: new Date().getFullYear(),
  fneNextSequence: 4,
  pointsPer1000FCFA: 10,
  fcfaPerPoint: 50,
  autoPushCheckIn: true,
  autoPushReminder: true,
  autoPushCheckOut: true,
};

export function buildStarterLocalData(actorUid = 'pin-admin', actorName = 'Direction (PIN)') {
  const now = new Date();
  const hoursFromNow = (h: number) => new Date(now.getTime() + h * 3600 * 1000).toISOString();
  const minutesFromNow = (m: number) => new Date(now.getTime() + m * 60 * 1000).toISOString();
  const year = now.getFullYear();

  const rooms: Room[] = [
    {
      id: 'ch-101',
      number: '101',
      name: 'Chambre Ébène',
      wing: 'Aile Jardin',
      floor: 1,
      category: 'Standard',
      status: 'libre',
      rate1h: 8000,
      rate2h: 12000,
      rate3h: 16000,
      rate6h: 25000,
      rateHalfNight: 30000,
      rateFullNight: 42000,
      imageUrl: BRAND_IMAGES.chambreEbene,
      amenities: ['Lit Queen', 'Douche pluie', 'Wi-Fi fibre', 'Climatisation'],
      lastCleanedAt: hoursFromNow(-1.5),
    },
    {
      id: 'ch-102',
      number: '102',
      name: 'Chambre Ambre',
      wing: 'Aile Jardin',
      floor: 1,
      category: 'Supérieure',
      status: 'occupee',
      rate1h: 10000,
      rate2h: 15000,
      rate3h: 20000,
      rate6h: 32000,
      rateHalfNight: 38000,
      rateFullNight: 52000,
      imageUrl: BRAND_IMAGES.chambreAmbre,
      amenities: ['Lit King', 'Minibar', 'Éclairage tamisé', 'Smart TV'],
      currentReservationId: 'res-demo-102',
      lastCleanedAt: hoursFromNow(-3),
    },
    {
      id: 'ch-103',
      number: '103',
      name: 'Chambre Velours',
      wing: 'Aile Jardin',
      floor: 1,
      category: 'Supérieure',
      status: 'a_nettoyer',
      rate1h: 10000,
      rate2h: 15000,
      rate3h: 20000,
      rate6h: 32000,
      rateHalfNight: 38000,
      rateFullNight: 52000,
      imageUrl: BRAND_IMAGES.spaMarbre,
      amenities: ['Lit King', 'Douche italienne', 'Minibar', 'Wi-Fi fibre'],
      lastCleanedAt: hoursFromNow(-5),
    },
    {
      id: 'ch-104',
      number: '104',
      name: 'Salon Exécutif 104',
      wing: 'Aile Jardin',
      floor: 1,
      category: 'Exécutive',
      status: 'libre',
      rate1h: 14000,
      rate2h: 22000,
      rate3h: 28000,
      rate6h: 45000,
      rateHalfNight: 55000,
      rateFullNight: 75000,
      imageUrl: BRAND_IMAGES.salonTerrasse,
      amenities: ['Lit King', 'Bar privé', 'Baignoire', 'Terrasse'],
      lastCleanedAt: hoursFromNow(-0.5),
    },
    {
      id: 'ch-201',
      number: '201',
      name: 'Suite Obsidienne',
      wing: 'Aile Prestige',
      floor: 2,
      category: 'Suite Signature',
      status: 'occupee',
      rate1h: 20000,
      rate2h: 32000,
      rate3h: 42000,
      rate6h: 65000,
      rateHalfNight: 80000,
      rateFullNight: 115000,
      imageUrl: BRAND_IMAGES.suiteObsidienne,
      amenities: ['Suite 58m²', 'Jacuzzi', 'Bar champagne', 'Entrée discrète'],
      currentReservationId: 'res-demo-201',
      lastCleanedAt: hoursFromNow(-2.5),
    },
    {
      id: 'ch-202',
      number: '202',
      name: 'Suite Champagne',
      wing: 'Aile Prestige',
      floor: 2,
      category: 'Suite Signature',
      status: 'reservee',
      rate1h: 20000,
      rate2h: 32000,
      rate3h: 42000,
      rate6h: 65000,
      rateHalfNight: 80000,
      rateFullNight: 115000,
      imageUrl: BRAND_IMAGES.suiteChampagne,
      amenities: ['Suite 60m²', 'Vue nocturne', 'Salon privé', 'Service étage'],
      currentReservationId: 'res-demo-202',
      lastCleanedAt: hoursFromNow(-1),
    },
    {
      id: 'ch-203',
      number: '203',
      name: 'Chambre Exécutive Ivoire',
      wing: 'Aile Prestige',
      floor: 2,
      category: 'Exécutive',
      status: 'libre',
      rate1h: 14000,
      rate2h: 22000,
      rate3h: 28000,
      rate6h: 45000,
      rateHalfNight: 55000,
      rateFullNight: 75000,
      imageUrl: BRAND_IMAGES.executive,
      amenities: ['Lit King', 'Bureau', 'Minibar garni', 'Sonorisation'],
      lastCleanedAt: hoursFromNow(-2),
    },
    {
      id: 'ch-204',
      number: '204',
      name: 'Suite Royale 204',
      wing: 'Aile Prestige',
      floor: 2,
      category: 'Suite Signature',
      status: 'maintenance',
      rate1h: 18000,
      rate2h: 28000,
      rate3h: 38000,
      rate6h: 58000,
      rateHalfNight: 72000,
      rateFullNight: 98000,
      imageUrl: BRAND_IMAGES.suiteRoyale,
      amenities: ['Lit King', 'Douche pluie', 'Climatisation', 'Bar privé'],
      notes: 'Révision climatisation en cours',
      lastCleanedAt: hoursFromNow(-24),
    },
  ];

  const customers: Customer[] = [
    {
      id: 'cust-01',
      fullName: 'Kouassi Yao Franck',
      phone: '0748129034',
      email: 'franck.yao@exemple.ci',
      tier: 'Or',
      pointsBalance: 840,
      totalSpentFCFA: 785000,
      visitsCount: 16,
      lastVisitAt: hoursFromNow(-2),
      preferences: 'Suite étage calme, champagne brut bien frais',
    },
    {
      id: 'cust-02',
      fullName: 'Aïcha Touré',
      phone: '0567231189',
      email: 'aicha.toure@exemple.ci',
      ncc: '1904821M',
      tier: 'Noir',
      pointsBalance: 2450,
      totalSpentFCFA: 1840000,
      visitsCount: 29,
      lastVisitAt: hoursFromNow(-18),
      preferences: 'Facturation B2B FNE systématique',
    },
    {
      id: 'cust-03',
      fullName: 'Serge Brou Konan',
      phone: '0140982231',
      tier: 'Argent',
      pointsBalance: 320,
      totalSpentFCFA: 310000,
      visitsCount: 7,
      lastVisitAt: hoursFromNow(-30),
    },
    {
      id: 'cust-04',
      fullName: 'Mariam Diallo',
      phone: '0789112204',
      tier: 'Bronze',
      pointsBalance: 95,
      totalSpentFCFA: 115000,
      visitsCount: 3,
      lastVisitAt: hoursFromNow(-72),
    },
  ];

  const reservations: Reservation[] = [
    {
      id: 'res-demo-102',
      roomId: 'ch-102',
      roomNumber: '102',
      customerId: 'cust-03',
      customerName: 'Serge Brou Konan',
      customerPhone: '0140982231',
      packageType: '2h',
      checkInTime: minutesFromNow(-108),
      expectedCheckOutTime: minutesFromNow(12),
      status: 'en_cours',
      roomAmount: 15000,
      minibarTotal: 5000,
      discountAmount: 0,
      totalAmount: 20000,
      paymentStatus: 'en_attente',
      notes: 'Rappel automatique 15 min programmé',
      createdBy: actorUid,
    },
    {
      id: 'res-demo-201',
      roomId: 'ch-201',
      roomNumber: '201',
      customerId: 'cust-01',
      customerName: 'Kouassi Yao Franck',
      customerPhone: '0748129034',
      packageType: '3h',
      checkInTime: minutesFromNow(-65),
      expectedCheckOutTime: minutesFromNow(115),
      status: 'en_cours',
      roomAmount: 42000,
      minibarTotal: 35000,
      discountAmount: 0,
      totalAmount: 77000,
      paymentStatus: 'partiel',
      notes: 'Acompte Wave reçu 40 000 FCFA',
      createdBy: actorUid,
    },
    {
      id: 'res-demo-202',
      roomId: 'ch-202',
      roomNumber: '202',
      customerId: 'cust-02',
      customerName: 'Aïcha Touré',
      customerPhone: '0567231189',
      packageType: 'nuitee',
      checkInTime: hoursFromNow(1.5),
      expectedCheckOutTime: hoursFromNow(13.5),
      status: 'reservee',
      roomAmount: 115000,
      minibarTotal: 0,
      discountAmount: 0,
      totalAmount: 115000,
      paymentStatus: 'en_attente',
      notes: 'Demande facture B2B FNE à l’arrivée',
      createdBy: actorUid,
    },
  ];

  const cashSessions: CashSession[] = [
    {
      id: 'cs-today',
      openedBy: actorUid,
      openedByName: actorName,
      openedAt: hoursFromNow(-6),
      openingFloat: 50000,
      status: 'ouverte',
      notes: 'Caisse principale réception',
    },
  ];

  const sampleInvoices = [
    {
      id: 'inv-demo-1',
      seq: 1,
      customerName: 'Aïcha Touré',
      customerPhone: '0567231189',
      customerNcc: '1904821M',
      customerType: 'B2B' as const,
      amountTTC: 115000,
      method: 'wave' as const,
      ref: 'WV-2026-90841A',
      paidAt: hoursFromNow(-5),
      lineDesc: 'Nuitée complète — Suite Champagne (202)',
    },
    {
      id: 'inv-demo-2',
      seq: 2,
      customerName: 'Client de passage',
      customerPhone: '0701122334',
      customerType: 'B2C' as const,
      amountTTC: 22000,
      method: 'orange_money' as const,
      ref: 'OM-CI-4421980',
      paidAt: hoursFromNow(-3.5),
      lineDesc: 'Passage 2 heures — Salon Exécutif (104)',
    },
    {
      id: 'inv-demo-3',
      seq: 3,
      customerName: 'Mariam Diallo',
      customerPhone: '0789112204',
      customerType: 'B2C' as const,
      amountTTC: 15000,
      method: 'especes' as const,
      ref: '',
      paidAt: hoursFromNow(-2),
      lineDesc: 'Passage 2 heures — Chambre Velours (103)',
    },
  ];

  const invoices: Invoice[] = sampleInvoices.map((s) => {
    const fneNumber = formatFNENumber(year, s.seq);
    const tax = computeTaxBreakdown(s.amountTTC, 18, 'RNI');
    return {
      id: s.id,
      fneNumber,
      invoiceType: 'vente',
      customerName: s.customerName,
      customerPhone: s.customerPhone,
      ...(s.customerNcc ? { customerNcc: s.customerNcc } : {}),
      customerType: s.customerType,
      taxRate: 18,
      amountHT: tax.amountHT,
      amountTVA: tax.amountTVA,
      discountAmount: 0,
      amountTTC: tax.amountTTC,
      paymentMethod: s.method,
      certificationStatus: 'preparee_localement',
      qrPayload: `FNE|${fneNumber}|NCC:${DEFAULT_SETTINGS.ncc}|TTC:${tax.amountTTC}|TVA:${tax.amountTVA}|${s.paidAt}`,
      issuedAt: s.paidAt,
      createdBy: actorUid,
    };
  });

  const invoiceLines: Record<string, InvoiceLine[]> = {};
  for (const s of sampleInvoices) {
    const tax = computeTaxBreakdown(s.amountTTC, 18, 'RNI');
    invoiceLines[s.id] = [
      {
        id: 'line-1',
        description: s.lineDesc,
        quantity: 1,
        unitPriceHT: tax.amountHT,
        taxRate: 18,
        totalHT: tax.amountHT,
        totalTTC: tax.amountTTC,
      },
    ];
  }

  const payments: Payment[] = sampleInvoices.map((s) => ({
    id: `pay-demo-${s.seq}`,
    invoiceId: s.id,
    sessionId: 'cs-today',
    method: s.method,
    amount: s.amountTTC,
    ...(s.ref ? { operatorReference: s.ref } : {}),
    cashierName: actorName,
    paidAt: s.paidAt,
    createdBy: actorUid,
  }));

  const warehouses: Warehouse[] = [
    { id: 'wh-central', name: 'Entrepôt Central', code: 'CEN', location: 'Sous-sol Bâtiment A', managerName: 'Ibrahim Koné' },
    { id: 'wh-bar', name: 'Bar & Minibar', code: 'BAR', location: 'Réception & Étages', managerName: 'Clarisse N’Guessan' },
    { id: 'wh-linge', name: 'Lingerie & Entretien', code: 'LIN', location: '1er étage — Annexe', managerName: 'Awa Coulibaly' },
  ];

  const stockItems: StockItem[] = [
    { id: 'stk-champ', sku: 'CH-MOET-75', name: 'Champagne Brut Impérial 75cl', category: 'Champagnes', unit: 'bouteille', warehouseId: 'wh-bar', quantity: 6, minThreshold: 8, costPrice: 28000, salePrice: 45000 },
    { id: 'stk-eau', sku: 'BO-AWA-50', name: 'Eau minérale Awa 50cl', category: 'Boissons', unit: 'bouteille', warehouseId: 'wh-bar', quantity: 48, minThreshold: 20, costPrice: 300, salePrice: 1000 },
    { id: 'stk-soda', sku: 'BO-RED-25', name: 'Boisson énergisante 25cl', category: 'Boissons', unit: 'canette', warehouseId: 'wh-central', quantity: 72, minThreshold: 24, costPrice: 800, salePrice: 2500 },
    { id: 'stk-vin', sku: 'CH-ROUGE-75', name: 'Vin rouge Bordeaux Sélection', category: 'Champagnes', unit: 'bouteille', warehouseId: 'wh-central', quantity: 18, minThreshold: 6, costPrice: 11000, salePrice: 22000 },
    { id: 'stk-draps', sku: 'LN-SATIN-K', name: 'Parure draps satin King', category: 'Lingerie', unit: 'parure', warehouseId: 'wh-linge', quantity: 14, minThreshold: 10, costPrice: 22000, salePrice: 0 },
    { id: 'stk-serv', sku: 'LN-SERV-B', name: 'Set serviettes éponge 550g', category: 'Lingerie', unit: 'set', warehouseId: 'wh-linge', quantity: 9, minThreshold: 12, costPrice: 8500, salePrice: 0 },
    { id: 'stk-kit', sku: 'HY-KIT-LUX', name: 'Trousse d’accueil & hygiène', category: 'Hygiène', unit: 'kit', warehouseId: 'wh-central', quantity: 95, minThreshold: 30, costPrice: 900, salePrice: 0 },
    { id: 'stk-snack', sku: 'SN-NOIX-100', name: 'Amandes & noix grillées 100g', category: 'Snacks', unit: 'sachet', warehouseId: 'wh-bar', quantity: 19, minThreshold: 10, costPrice: 1200, salePrice: 3000 },
  ];

  const staffTasks: StaffTask[] = [
    {
      id: 'task-103',
      roomId: 'ch-103',
      roomNumber: '103',
      taskType: 'menage_express',
      priority: 'haute',
      status: 'a_faire',
      assignedToName: 'Awa Coulibaly',
      notes: 'Sortie client effectuée, priorité prochain passage',
    },
    {
      id: 'task-204',
      roomId: 'ch-204',
      roomNumber: '204',
      taskType: 'maintenance',
      priority: 'urgente',
      status: 'en_cours',
      assignedToName: 'Moussa Traoré',
      notes: 'Contrôle filtre et télécommande climatisation',
    },
    {
      id: 'task-202',
      roomId: 'ch-202',
      roomNumber: '202',
      taskType: 'reassort_minibar',
      priority: 'normale',
      status: 'a_faire',
      assignedToName: 'Clarisse N’Guessan',
      notes: 'Préparer bouteille champagne + 2 verres en cristal',
    },
  ];

  const notifications: AppNotification[] = [
    {
      id: 'notif-1',
      channel: 'push_client',
      trigger: 'rappel_15min',
      recipientName: 'Serge Brou Konan',
      recipientPhone: '0140982231',
      title: 'Fin de passage dans 15 min — Chambre 102',
      body: 'Votre séjour à L’Écrin arrive bientôt à échéance. Contactez la réception pour prolonger d’une heure en toute simplicité.',
      status: 'programmee',
    },
    {
      id: 'notif-2',
      channel: 'alerte_interne',
      trigger: 'alerte_stock',
      recipientName: 'Direction & Bar',
      title: 'Seuil critique atteint — Champagne Brut Impérial',
      body: 'Il reste 6 bouteilles au Bar & Minibar (seuil minimal : 8). Pensez au transfert depuis l’Entrepôt Central.',
      status: 'envoyee',
    },
    {
      id: 'notif-3',
      channel: 'push_client',
      trigger: 'fidelite',
      recipientName: 'Aïcha Touré',
      recipientPhone: '0567231189',
      title: 'Points fidélité crédités — Statut Noir',
      body: 'Merci pour votre visite à L’Écrin. Votre facture FNE est prête et 1 150 points ont été ajoutés à votre espace.',
      status: 'envoyee',
    },
  ];

  const auditLogs: AuditLog[] = [
    {
      id: 'log-init',
      action: 'initialisation_donnees',
      target: "L'Écrin Résidence & Suites",
      details: 'Création des 8 chambres, galerie nocturne Imagen, entrepôts et factures FNE.',
      actorUid,
      actorName,
    },
  ];

  return {
    settings: { ...DEFAULT_SETTINGS },
    rooms,
    customers,
    reservations,
    cashSessions,
    invoices,
    invoiceLines,
    payments,
    warehouses,
    stockItems,
    staffTasks,
    notifications,
    auditLogs,
  };
}

/**
 * Explicit admin-triggered initialization of starter establishment data.
 * Uses bounded batched writes and never runs automatically on mount.
 */
export async function seedStarterEstablishment(actorUid: string, actorName: string): Promise<void> {
  const starter = buildStarterLocalData(actorUid, actorName);
  const batch = writeBatch(db);

  batch.set(doc(db, 'settings', 'main'), {
    ...starter.settings,
    updatedAt: serverTimestamp(),
  });

  for (const room of starter.rooms) {
    batch.set(doc(db, 'rooms', room.id), { ...room, updatedAt: serverTimestamp() });
  }
  for (const cust of starter.customers) {
    batch.set(doc(db, 'customers', cust.id), { ...cust, updatedAt: serverTimestamp() });
  }
  for (const r of starter.reservations) {
    batch.set(doc(db, 'reservations', r.id), { ...r, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
  }
  for (const cs of starter.cashSessions) {
    batch.set(doc(db, 'cashSessions', cs.id), { ...cs, updatedAt: serverTimestamp() });
  }
  for (const inv of starter.invoices) {
    const lines = starter.invoiceLines[inv.id] || [];
    batch.set(doc(db, 'invoices', inv.id), { ...inv, createdAt: serverTimestamp() });
    for (const l of lines) {
      batch.set(doc(db, 'invoices', inv.id, 'lines', l.id), l);
    }
  }
  for (const pay of starter.payments) {
    batch.set(doc(db, 'payments', pay.id), { ...pay, createdAt: serverTimestamp() });
  }
  for (const w of starter.warehouses) {
    batch.set(doc(db, 'warehouses', w.id), { ...w, updatedAt: serverTimestamp() });
  }
  for (const s of starter.stockItems) {
    batch.set(doc(db, 'stockItems', s.id), { ...s, updatedAt: serverTimestamp() });
  }
  for (const t of starter.staffTasks) {
    batch.set(doc(db, 'staffTasks', t.id), { ...t, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
  }
  for (const n of starter.notifications) {
    batch.set(doc(db, 'notifications', n.id), { ...n, createdAt: serverTimestamp() });
  }
  for (const l of starter.auditLogs) {
    batch.set(doc(db, 'auditLogs', l.id), { ...l, createdAt: serverTimestamp() });
  }

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'seedStarterEstablishment');
  }
}
