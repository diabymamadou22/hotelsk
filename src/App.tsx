/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { AppProvider, useApp } from './context/AppContext';
import { AuthGate } from './components/AuthGate';
import { AppShell } from './components/AppShell';
import { QuickReservationModal } from './components/QuickReservationModal';
import { ErrorBoundary, ToastStack } from './components/ui/Shared';
import { DashboardView } from './components/views/DashboardView';
import { RoomsView } from './components/views/RoomsView';
import { ReservationsView } from './components/views/ReservationsView';
import { CashierView } from './components/views/CashierView';
import { InvoicesView } from './components/views/InvoicesView';
import { ReportsView } from './components/views/ReportsView';
import { CustomersView } from './components/views/CustomersView';
import { InventoryView } from './components/views/InventoryView';
import { NotificationsView } from './components/views/NotificationsView';
import { StaffMobileView } from './components/views/StaffMobileView';
import { AdminView } from './components/views/AdminView';

function AppRouter() {
  const { authReady, isAuthenticated, isLocked, route, isManager, profile } = useApp();

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#0B0B0D] text-[#F5F2EB] flex flex-col items-center justify-center gap-4">
        <span className="font-display text-4xl tracking-wide text-[#F5F2EB]">L’Écrin</span>
        <p className="text-xs text-[#A6A095]">Préparation de votre espace…</p>
      </div>
    );
  }

  if (!isAuthenticated || isLocked) {
    return <AuthGate />;
  }

  const isHousekeeping = profile?.role === 'menage';

  const renderView = () => {
    switch (route) {
      case 'dashboard':
        return <DashboardView />;
      case 'rooms':
        return <RoomsView />;
      case 'reservations':
        return isHousekeeping ? <StaffMobileView /> : <ReservationsView />;
      case 'cashier':
        return isHousekeeping ? <StaffMobileView /> : <CashierView />;
      case 'invoices':
        return isHousekeeping ? <StaffMobileView /> : <InvoicesView />;
      case 'reports':
        return isHousekeeping ? <StaffMobileView /> : <ReportsView />;
      case 'customers':
        return isHousekeeping ? <StaffMobileView /> : <CustomersView />;
      case 'inventory':
        return <InventoryView />;
      case 'notifications':
        return <NotificationsView />;
      case 'staff_mobile':
        return <StaffMobileView />;
      case 'admin':
        return isManager ? <AdminView /> : <DashboardView />;
      default:
        return <DashboardView />;
    }
  };

  return (
    <AppShell>
      {renderView()}
      <QuickReservationModal />
      <ToastStack />
    </AppShell>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppProvider>
        <AppRouter />
      </AppProvider>
    </ErrorBoundary>
  );
}
