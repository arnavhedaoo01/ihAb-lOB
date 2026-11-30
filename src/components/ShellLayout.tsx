import React, { useState } from 'react';
import {
  BarChart3,
  BookOpen,
  ClipboardList,
  FileText,
  HardDriveDownload,
  History,
  Home,
  LayoutGrid,
  Mic,
  Package,
  Receipt,
  Settings,
  Store,
  Truck,
  UserCheck,
  Users,
  Wallet,
  WifiOff,
  X,
} from 'lucide-react';
import { useShop } from '../context/ShopContext';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import type { PageId } from '../types';
import { PWAInstallButton } from './PWAInstallButton';

interface NavItem {
  id: PageId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  group: 'core' | 'operations' | 'insights';
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: Home, group: 'core' },
  { id: 'assistant', label: 'Bol Bahi AI', icon: Mic, group: 'core' },
  { id: 'billing', label: 'Billing', icon: Receipt, group: 'core' },
  { id: 'udhaar', label: 'Digital Udhaar', icon: Wallet, group: 'core' },
  { id: 'customers', label: 'Customers', icon: Users, group: 'core' },
  { id: 'ledger', label: 'Ledger', icon: BookOpen, group: 'core' },
  { id: 'inventory', label: 'Inventory', icon: Package, group: 'operations' },
  { id: 'wholesale', label: 'Wholesale', icon: Truck, group: 'operations' },
  { id: 'demand', label: 'Demand List', icon: ClipboardList, group: 'operations' },
  { id: 'employees', label: 'Employees', icon: UserCheck, group: 'operations' },
  { id: 'audit', label: 'Audit Trail', icon: History, group: 'operations' },
  { id: 'analytics', label: 'Analytics', icon: BarChart3, group: 'insights' },
  { id: 'summary', label: 'Daily Summary', icon: FileText, group: 'insights' },
  { id: 'storefront', label: 'Storefront', icon: Store, group: 'insights' },
  { id: 'backup', label: 'Backup & Sync', icon: HardDriveDownload, group: 'insights' },
  { id: 'settings', label: 'Settings', icon: Settings, group: 'insights' },
];

export const ShellLayout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    snapshot,
    activePage,
    setActivePage,
    activeEmployee,
    switchEmployee,
    toast,
  } = useShop();
  const isOnline = useOnlineStatus();
  const [moreOpen, setMoreOpen] = useState(false);
  const [pinModalOpen, setPinModalOpen] = useState(false);
  const [selectedEmpId, setSelectedEmpId] = useState('');
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState('');

  if (activePage === 'welcome' || activePage === 'setup' || !snapshot) {
    return (
      <>
        {children}
        {toast && (
          <div className="fixed bottom-5 right-5 z-50 max-w-sm bg-slate-900 text-white px-4 py-3 rounded-xl text-sm font-medium shadow-lg">
            {toast}
          </div>
        )}
      </>
    );
  }

  const currentNav = NAV_ITEMS.find((n) => n.id === activePage);

  const openSwitchPin = () => {
    setSelectedEmpId(activeEmployee?.id || snapshot.employees[0]?.id || '');
    setPinInput('');
    setPinError('');
    setPinModalOpen(true);
  };

  const handlePinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await switchEmployee(selectedEmpId, pinInput);
    if (!ok) {
      setPinError('Incorrect PIN. Demo PINs: Owner 1234, Manager 2222, Cashier 3333.');
      return;
    }
    setPinModalOpen(false);
  };

  const navigate = (page: PageId) => {
    setActivePage(page);
    setMoreOpen(false);
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col lg:flex-row">
      {/* Desktop Persistent Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-white border-r border-slate-200 z-30 no-print">
        <div className="h-16 px-6 flex items-center justify-between border-b border-slate-200">
          <button
            onClick={() => navigate('dashboard')}
            className="font-display text-lg font-extrabold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            BOL-BAHI
          </button>
          <span className="text-xs text-slate-500 font-medium whitespace-nowrap">
            {isOnline ? 'Local + AI' : 'Offline'}
          </span>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
          {(['core', 'operations', 'insights'] as const).map((group) => (
            <div key={group} className="space-y-1">
              <div className="px-3 pb-1 text-xs font-semibold text-slate-400 capitalize">
                {group === 'core' ? 'Counter & Ledger' : group === 'operations' ? 'Stock & Staff' : 'Reports & Shop'}
              </div>
              {NAV_ITEMS.filter((item) => item.group === group).map((item) => {
                const Icon = item.icon;
                const isActive = activePage === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => navigate(item.id)}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors whitespace-nowrap ${
                      isActive
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="p-4 border-t border-slate-200 space-y-2">
          <button
            onClick={openSwitchPin}
            className="w-full text-left px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 transition-colors"
          >
            <div className="text-xs text-slate-500">Active Counter Staff</div>
            <div className="text-sm font-semibold text-slate-900 truncate">
              {activeEmployee?.name || 'Owner'} · {activeEmployee?.role || 'owner'}
            </div>
          </button>
          <PWAInstallButton compact />
          <div className="pt-1 text-center">
            <a
              href="https://autistic-1.ai.studio"
              target="_blank"
              rel="noopener noreferrer"
              className="text-[11px] font-medium text-slate-500 hover:text-slate-900 underline underline-offset-2 transition-colors"
            >
              Created with autistic.1
            </a>
          </div>
        </div>
      </aside>

      {/* Main Content Wrapper */}
      <div className="flex-1 lg:pl-64 flex flex-col min-h-screen">
        {/* Top Bar Contract (3-Zone on Desktop, Compact 52px on Mobile) */}
        <header className="sticky top-0 z-20 h-14 lg:h-16 bg-white/95 backdrop-blur-md border-b border-slate-200 px-4 lg:px-8 flex items-center justify-between gap-8 no-print">
          {/* Zone 1: Single-line Brand / Shop Name */}
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => navigate('dashboard')}
              className="lg:hidden font-display text-base font-extrabold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
            >
              BOL-BAHI
            </button>
            <span className="hidden lg:inline text-sm font-semibold text-slate-900 truncate">
              {snapshot.shopProfile.shopName}
              {currentNav ? ` / ${currentNav.label}` : ''}
            </span>
          </div>

          {/* Zone 2: Concise single-line Desktop nav links */}
          <nav className="hidden xl:flex items-center gap-6 text-sm font-medium text-slate-600">
            <button
              onClick={() => navigate('dashboard')}
              className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 ${
                activePage === 'dashboard' ? 'text-slate-900 font-semibold' : ''
              }`}
            >
              Dashboard
            </button>
            <button
              onClick={() => navigate('billing')}
              className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 ${
                activePage === 'billing' ? 'text-slate-900 font-semibold' : ''
              }`}
            >
              Billing
            </button>
            <button
              onClick={() => navigate('udhaar')}
              className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 ${
                activePage === 'udhaar' ? 'text-slate-900 font-semibold' : ''
              }`}
            >
              Udhaar
            </button>
            <button
              onClick={() => navigate('inventory')}
              className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 ${
                activePage === 'inventory' ? 'text-slate-900 font-semibold' : ''
              }`}
            >
              Inventory
            </button>
          </nav>

          {/* Zone 3: 1 Primary Action */}
          <div className="flex items-center gap-2 shrink-0">
            {!isOnline && (
              <span className="hidden sm:inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 mr-2 whitespace-nowrap">
                <WifiOff className="w-3.5 h-3.5" />
                Offline
              </span>
            )}
            <button
              onClick={() => navigate('assistant')}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
            >
              <Mic className="w-4 h-4" />
              <span>Ask Bol Bahi</span>
            </button>
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 pb-24 lg:pb-10">
          {!isOnline && (
            <div className="mb-4 px-4 py-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs sm:text-sm flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <WifiOff className="w-4 h-4 shrink-0" />
                <span>Offline Mode — All shop data is saved locally on your device.</span>
              </div>
            </div>
          )}
          {children}
          <footer className="mt-8 pt-4 border-t border-slate-200/80 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 no-print">
            <span>BOL-BAHI · Local-first shop ledger</span>
            <a
              href="https://autistic-1.ai.studio"
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-slate-600 hover:text-slate-900 underline underline-offset-4 transition-colors"
            >
              Created with autistic.1
            </a>
          </footer>
        </main>
      </div>

      {/* Mobile Fixed Bottom Tab Bar (Thumb Zone: 56px-64px height, stays within 15% cap with top bar) */}
      <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-30 h-16 bg-white/95 backdrop-blur-md border-t border-slate-200 grid grid-cols-5 items-center px-1 no-print">
        {[
          { id: 'dashboard' as PageId, label: 'Home', icon: Home },
          { id: 'billing' as PageId, label: 'Bills', icon: Receipt },
          { id: 'assistant' as PageId, label: 'Bol Bahi', icon: Mic, primary: true },
          { id: 'udhaar' as PageId, label: 'Udhaar', icon: Wallet },
        ].map((tab) => {
          const Icon = tab.icon;
          const isActive = activePage === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => navigate(tab.id)}
              className={`flex flex-col items-center justify-center min-h-[44px] rounded-xl transition-colors ${
                tab.primary
                  ? isActive
                    ? 'text-amber-700 font-semibold'
                    : 'text-amber-600 font-semibold'
                  : isActive
                  ? 'text-slate-900 font-semibold'
                  : 'text-slate-500'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="text-[11px] mt-0.5 whitespace-nowrap">{tab.label}</span>
            </button>
          );
        })}

        <button
          onClick={() => setMoreOpen(true)}
          className={`flex flex-col items-center justify-center min-h-[44px] rounded-xl ${
            moreOpen ? 'text-slate-900 font-semibold' : 'text-slate-500'
          }`}
        >
          <LayoutGrid className="w-5 h-5" />
          <span className="text-[11px] mt-0.5 whitespace-nowrap">Menu</span>
        </button>
      </nav>

      {/* Mobile Full Module Sheet */}
      {moreOpen && (
        <div className="lg:hidden fixed inset-0 z-50 bg-black/45 backdrop-blur-sm flex items-end">
          <div className="w-full bg-white rounded-t-3xl max-h-[85vh] overflow-y-auto p-5 space-y-5">
            <div className="w-10 h-1.5 bg-slate-300 rounded-full mx-auto" />
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-slate-900">{snapshot.shopProfile.shopName}</h2>
                <p className="text-xs text-slate-500">
                  Counter: {activeEmployee?.name} · {activeEmployee?.role}
                </p>
              </div>
              <button
                onClick={() => setMoreOpen(false)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-slate-100 text-slate-700"
                aria-label="Close menu"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activePage === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => navigate(item.id)}
                    className={`flex flex-col items-center justify-center p-3 rounded-2xl border text-center min-h-[76px] transition-colors ${
                      active
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    <Icon className="w-5 h-5 mb-1.5" />
                    <span className="text-xs font-medium leading-tight">{item.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-200">
              <button
                onClick={() => {
                  setMoreOpen(false);
                  openSwitchPin();
                }}
                className="flex-1 py-2.5 px-4 rounded-xl bg-slate-100 text-slate-900 text-sm font-medium min-h-[44px]"
              >
                Switch Staff PIN
              </button>
              <PWAInstallButton compact />
            </div>
          </div>
        </div>
      )}

      {/* Employee PIN Switch Modal */}
      {pinModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handlePinSubmit}
            className="w-full max-w-sm bg-white rounded-2xl border border-slate-200 p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900">Switch Counter Staff</h3>
              <button
                type="button"
                onClick={() => setPinModalOpen(false)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-600">Select Staff Profile</label>
              <select
                value={selectedEmpId}
                onChange={(e) => setSelectedEmpId(e.target.value)}
                className="w-full h-11 px-3 rounded-xl border border-slate-300 bg-white text-sm text-slate-900"
              >
                {snapshot.employees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.name} ({emp.role})
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-600">4-Digit PIN</label>
              <input
                type="password"
                inputMode="numeric"
                maxLength={6}
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value)}
                placeholder="Enter PIN (demo: 1234)"
                className="w-full h-11 px-3 rounded-xl border border-slate-300 text-sm font-mono tabular-nums"
                required
              />
            </div>

            {pinError && <p className="text-xs text-red-600">{pinError}</p>}

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPinModalOpen(false)}
                className="flex-1 h-11 rounded-xl border border-slate-300 text-sm font-medium text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="flex-1 h-11 rounded-xl bg-slate-900 text-white text-sm font-semibold"
              >
                Unlock Profile
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Toast Notification */}
      {toast && (
        <div className="fixed bottom-20 lg:bottom-6 right-4 lg:right-6 z-50 max-w-sm bg-slate-900 text-white px-4 py-3 rounded-xl text-sm font-medium shadow-lg no-print">
          {toast}
        </div>
      )}
    </div>
  );
};
