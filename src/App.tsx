import React from 'react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ShellLayout } from './components/ShellLayout';
import { ShopProvider, useShop } from './context/ShopContext';
import { AssistantPage } from './pages/AssistantPage';
import { AuditTrailPage } from './pages/AuditTrailPage';
import { BackupSyncPage } from './pages/BackupSyncPage';
import { BillingPage } from './pages/BillingPage';
import { CustomersUdhaarLedgerPage } from './pages/CustomersUdhaarLedgerPage';
import { DashboardPage } from './pages/DashboardPage';
import { EmployeesAnalyticsPage } from './pages/EmployeesAnalyticsPage';
import { InventoryWholesaleDemandPage } from './pages/InventoryWholesaleDemandPage';
import { StorefrontSummarySettingsPage } from './pages/StorefrontSummarySettingsPage';
import { WelcomeSetupPage } from './pages/WelcomeSetupPage';

const PageRouter: React.FC = () => {
  const { activePage, loading } = useShop();

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="text-center space-y-2">
          <div className="font-display text-xl font-extrabold text-slate-900">BOL-BAHI</div>
          <div className="text-xs text-slate-500">Opening local ledger…</div>
        </div>
      </div>
    );
  }

  switch (activePage) {
    case 'welcome':
    case 'setup':
      return <WelcomeSetupPage />;
    case 'dashboard':
      return <DashboardPage />;
    case 'assistant':
      return <AssistantPage />;
    case 'billing':
      return <BillingPage />;
    case 'customers':
    case 'udhaar':
    case 'ledger':
      return <CustomersUdhaarLedgerPage />;
    case 'inventory':
    case 'wholesale':
    case 'demand':
      return <InventoryWholesaleDemandPage />;
    case 'employees':
    case 'analytics':
      return <EmployeesAnalyticsPage />;
    case 'audit':
      return <AuditTrailPage />;
    case 'backup':
      return <BackupSyncPage />;
    case 'storefront':
    case 'summary':
    case 'settings':
      return <StorefrontSummarySettingsPage />;
    default:
      return <DashboardPage />;
  }
};

export default function App() {
  return (
    <ErrorBoundary>
      <ShopProvider>
        <ShellLayout>
          <PageRouter />
        </ShellLayout>
      </ShopProvider>
    </ErrorBoundary>
  );
}
