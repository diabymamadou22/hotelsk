import React, { useState } from 'react';
import {
  BarChart3,
  BedDouble,
  Bell,
  Boxes,
  CalendarClock,
  Crown,
  FileText,
  LayoutDashboard,
  Lock,
  LogOut,
  Menu,
  Plus,
  Settings,
  Smartphone,
  Wallet,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { AppRoute, ROLE_LABELS } from '../types';
import { PWAInstallButton } from './ui/Shared';

interface NavItem {
  id: AppRoute;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  group: 'operations' | 'finance' | 'gestion';
  managerOnly?: boolean;
  receptionOnly?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Tableau de bord', icon: LayoutDashboard, group: 'operations' },
  { id: 'rooms', label: 'Chambres', icon: BedDouble, group: 'operations' },
  { id: 'reservations', label: 'Réservations', icon: CalendarClock, group: 'operations', receptionOnly: true },
  { id: 'cashier', label: 'Caisse rapide', icon: Wallet, group: 'operations', receptionOnly: true },
  { id: 'invoices', label: 'Factures FNE', icon: FileText, group: 'finance', receptionOnly: true },
  { id: 'reports', label: 'Rapports', icon: BarChart3, group: 'finance', receptionOnly: true },
  { id: 'customers', label: 'Fidélité', icon: Crown, group: 'gestion', receptionOnly: true },
  { id: 'inventory', label: 'Stocks', icon: Boxes, group: 'gestion' },
  { id: 'notifications', label: 'Notifications', icon: Bell, group: 'gestion' },
  { id: 'staff_mobile', label: 'Personnel', icon: Smartphone, group: 'gestion' },
  { id: 'admin', label: 'Administration', icon: Settings, group: 'gestion', managerOnly: true },
];

const GROUP_LABELS = {
  operations: 'Opérations',
  finance: 'Finance & Fiscalité',
  gestion: 'Exploitation',
};

export function AppShell({ children }: { children: React.ReactNode }) {
  const {
    route,
    setRoute,
    profile,
    user,
    isPinSession,
    isManager,
    lockApp,
    logout,
    isOnline,
    hasPendingWrites,
    setQuickReserveOpen,
    setPreselectedRoomId,
    notifications,
    staffTasks,
  } = useApp();
  const [drawerOpen, setDrawerOpen] = useState(false);

  const isHousekeepingOnly = profile?.role === 'menage';
  const visibleItems = NAV_ITEMS.filter((item) => {
    if (item.managerOnly && !isManager) return false;
    if (item.receptionOnly && isHousekeepingOnly) return false;
    return true;
  });

  const unreadNotifs = notifications.filter((n) => n.status !== 'lue').length;
  const openTasks = staffTasks.filter((t) => t.status !== 'terminee').length;

  const activeItem = NAV_ITEMS.find((i) => i.id === route) || NAV_ITEMS[0];

  const handleNav = (id: AppRoute) => {
    setRoute(id);
    setDrawerOpen(false);
  };

  const renderSyncLabel = () => {
    if (isPinSession && !user) {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs text-[#D4AF6A] whitespace-nowrap shrink-0">
          <Lock className="w-3.5 h-3.5" />
          <span>Mode PIN local</span>
        </span>
      );
    }
    if (!isOnline) {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs text-[#D99B43] whitespace-nowrap shrink-0">
          <WifiOff className="w-3.5 h-3.5" />
          <span>Hors-ligne{hasPendingWrites ? ' · en attente' : ''}</span>
        </span>
      );
    }
    if (hasPendingWrites) {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs text-[#D99B43] whitespace-nowrap shrink-0">
          <Wifi className="w-3.5 h-3.5" />
          <span>Synchronisation…</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 text-xs text-[#3FA678] whitespace-nowrap shrink-0">
        <Wifi className="w-3.5 h-3.5" />
        <span>Synchronisé</span>
      </span>
    );
  };

  const renderSidebarContent = () => (
    <div className="flex flex-col h-full">
      {/* Brand mark */}
      <div className="px-6 py-6 flex items-center justify-between border-b border-white/8">
        <button
          type="button"
          onClick={() => handleNav('dashboard')}
          className="flex items-center gap-3 text-left"
        >
          <svg className="w-7 h-7 shrink-0" viewBox="0 0 64 64" fill="none" aria-hidden="true">
            <rect x="4" y="4" width="56" height="56" rx="14" stroke="#D4AF6A" strokeOpacity="0.4" strokeWidth="2" />
            <path d="M32 14L44 32L32 50L20 32L32 14Z" stroke="#D4AF6A" strokeWidth="2.5" strokeLinejoin="round" />
            <circle cx="32" cy="32" r="3.5" fill="#D4AF6A" />
          </svg>
          <span className="font-display text-2xl tracking-wide text-[#F5F2EB] whitespace-nowrap">L’Écrin</span>
        </button>
        <button
          type="button"
          onClick={() => setDrawerOpen(false)}
          className="lg:hidden p-2 text-[#A6A095] hover:text-[#F5F2EB]"
          aria-label="Fermer le menu"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Navigation groups */}
      <nav className="flex-1 overflow-y-auto px-3 py-5 space-y-6" aria-label="Navigation principale">
        {(['operations', 'finance', 'gestion'] as const).map((group) => {
          const items = visibleItems.filter((i) => i.group === group);
          if (items.length === 0) return null;
          return (
            <div key={group}>
              <p className="px-3 mb-2 text-[11px] font-medium tracking-wider text-[#A6A095]/65">
                {GROUP_LABELS[group]}
              </p>
              <div className="space-y-0.5">
                {items.map((item) => {
                  const Icon = item.icon;
                  const active = route === item.id;
                  const count =
                    item.id === 'notifications' && unreadNotifs > 0
                      ? unreadNotifs
                      : item.id === 'staff_mobile' && openTasks > 0
                      ? openTasks
                      : 0;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleNav(item.id)}
                      className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg text-sm transition-colors whitespace-nowrap min-h-[40px] ${
                        active
                          ? 'bg-[#D4AF6A]/12 text-[#E4C585] font-medium'
                          : 'text-[#A6A095] hover:text-[#F5F2EB] hover:bg-white/4'
                      }`}
                    >
                      <span className="flex items-center gap-3 min-w-0">
                        <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#D4AF6A]' : ''}`} />
                        <span className="truncate">{item.label}</span>
                      </span>
                      {count > 0 && (
                        <span className="font-mono text-[11px] tabular-nums text-[#D4AF6A]">{count}</span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </nav>

      {/* Bottom install & profile */}
      <div className="p-4 border-t border-white/8 space-y-3">
        <PWAInstallButton />
        <div className="flex items-center justify-between gap-3 pt-1">
          <div className="min-w-0">
            <p className="text-sm font-medium text-[#F5F2EB] truncate">{profile?.displayName || 'Personnel'}</p>
            <p className="text-xs text-[#A6A095] truncate">
              {profile?.role ? ROLE_LABELS[profile.role] : 'Utilisateur'}
            </p>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={lockApp}
              className="min-w-[36px] min-h-[36px] rounded-lg flex items-center justify-center text-[#A6A095] hover:text-[#D4AF6A] hover:bg-white/6 transition-colors"
              title="Verrouiller (Code PIN)"
              aria-label="Verrouiller avec code PIN"
            >
              <Lock className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={logout}
              className="min-w-[36px] min-h-[36px] rounded-lg flex items-center justify-center text-[#A6A095] hover:text-[#F5F2EB] hover:bg-white/6 transition-colors"
              title="Déconnexion"
              aria-label="Déconnexion"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  // Mobile bottom tabs (compact ≤ 60px for 15% sticky cap)
  const mobileTabs: { id: AppRoute; label: string; icon: React.ComponentType<{ className?: string }> }[] =
    isHousekeepingOnly
      ? [
          { id: 'staff_mobile', label: 'Tâches', icon: Smartphone },
          { id: 'rooms', label: 'Chambres', icon: BedDouble },
          { id: 'inventory', label: 'Stocks', icon: Boxes },
          { id: 'notifications', label: 'Alertes', icon: Bell },
        ]
      : [
          { id: 'dashboard', label: 'Accueil', icon: LayoutDashboard },
          { id: 'rooms', label: 'Chambres', icon: BedDouble },
          { id: 'cashier', label: 'Caisse', icon: Wallet },
          { id: 'staff_mobile', label: 'Personnel', icon: Smartphone },
        ];

  return (
    <div className="min-h-screen bg-[#0B0B0D] text-[#F5F2EB] flex">
      {/* Desktop sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-[248px] lg:fixed lg:inset-y-0 lg:left-0 bg-[#131317] border-r border-white/8 z-30 no-print">
        {renderSidebarContent()}
      </aside>

      {/* Mobile slide drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex no-print">
          <div className="fixed inset-0 bg-black/70" onClick={() => setDrawerOpen(false)} />
          <aside className="relative w-72 max-w-[82vw] bg-[#131317] border-r border-white/10 h-full z-10">
            {renderSidebarContent()}
          </aside>
        </div>
      )}

      {/* Main content area */}
      <div className="flex-1 lg:pl-[248px] flex flex-col min-w-0">
        {/* Top bar */}
        <header className="sticky top-0 z-20 h-14 sm:h-16 bg-[#0B0B0D]/90 backdrop-blur-md border-b border-white/8 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="lg:hidden min-w-[40px] min-h-[40px] -ml-2 flex items-center justify-center text-[#F5F2EB]"
              aria-label="Ouvrir le menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-xs sm:text-sm min-w-0">
              <span className="hidden sm:inline text-[#A6A095]">L’Écrin</span>
              <span className="hidden sm:inline text-[#A6A095]/50">/</span>
              <span className="text-[#F5F2EB] font-medium truncate">{activeItem.label}</span>
            </div>
          </div>

          <div className="flex items-center gap-4 shrink-0">
            <div className="hidden sm:flex">{renderSyncLabel()}</div>
            {!isHousekeepingOnly && (
              <button
                type="button"
                onClick={() => {
                  setPreselectedRoomId(null);
                  setQuickReserveOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 sm:px-4 py-2 rounded-lg bg-[#D4AF6A] text-[#0B0B0D] text-xs font-semibold hover:bg-[#E4C585] transition-colors whitespace-nowrap shrink-0 min-h-[38px]"
              >
                <Plus className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Nouvelle entrée</span>
                <span className="sm:hidden">Entrée</span>
              </button>
            )}
          </div>
        </header>

        {/* Subtle offline banner when disconnected */}
        {!isOnline && (
          <div className="bg-[#D99B43]/12 border-b border-[#D99B43]/30 px-4 sm:px-8 py-2 text-xs text-[#F5F2EB] flex items-center justify-between gap-3 no-print">
            <span>
              Mode hors-ligne actif — Vos opérations sont conservées localement et seront synchronisées automatiquement dès le retour du réseau.
            </span>
          </div>
        )}

        {/* Active viewport */}
        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 pb-24 lg:pb-10 max-w-[1440px] w-full mx-auto min-w-0">
          {children}
        </main>
      </div>

      {/* Mobile bottom tab bar */}
      <nav
        className="fixed bottom-0 inset-x-0 z-30 lg:hidden bg-[#131317]/95 backdrop-blur-md border-t border-white/10 grid grid-cols-4 h-16 pb-safe no-print"
        aria-label="Navigation mobile"
      >
        {mobileTabs.map((tab) => {
          const Icon = tab.icon;
          const active = route === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => handleNav(tab.id)}
              className={`flex flex-col items-center justify-center gap-1 min-h-[44px] transition-colors ${
                active ? 'text-[#D4AF6A]' : 'text-[#A6A095]'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="text-[10px] font-medium whitespace-nowrap">{tab.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
