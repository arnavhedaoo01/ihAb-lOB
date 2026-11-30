import React, { useState } from 'react';
import {
  MessageSquare,
  Plus,
  Send,
  Shield,
  TrendingUp,
  UserCheck,
  X,
} from 'lucide-react';
import { useShop } from '../context/ShopContext';
import {
  analyzeInventoryAlerts,
  computeAnalytics,
  detectWholesalePriceChanges,
  formatDateTime,
  formatINR,
} from '../lib/businessEngine';
import type { Employee, EmployeePermissions } from '../types';

export const EmployeesAnalyticsPage: React.FC = () => {
  const {
    snapshot,
    activePage,
    setActivePage,
    activeEmployee,
    addEmployeeProfile,
    updateEmployeePermissions,
  } = useShop();

  const [period, setPeriod] = useState<'daily' | 'weekly' | 'monthly'>('weekly');
  const [qaInput, setQaInput] = useState('');
  const [qaAnswer, setQaAnswer] = useState('');
  const [aiSuggestions, setAiSuggestions] = useState<
    Array<{ title: string; reason: string; actionLabel?: string }>
  >([]);
  const [loadingAi, setLoadingAi] = useState(false);

  // New employee modal
  const [empModalOpen, setEmpModalOpen] = useState(false);
  const [empName, setEmpName] = useState('');
  const [empRole, setEmpRole] = useState<Employee['role']>('cashier');
  const [empPin, setEmpPin] = useState('');

  if (!snapshot) return null;

  const analytics = computeAnalytics(snapshot);
  const alerts = analyzeInventoryAlerts(snapshot.products, snapshot.batches, snapshot.bills);
  const wholesaleAlerts = detectWholesalePriceChanges(snapshot.wholesaleBills);

  const maxChartVal = Math.max(
    100,
    ...analytics.dailySeries.map((d) => Math.max(d.sales, d.expenses))
  );

  const askBusinessAi = async (question: string) => {
    setLoadingAi(true);
    try {
      const metricsSnapshot = {
        todaySales: analytics.todaySales,
        weekSales: analytics.weekSales,
        monthSales: analytics.monthSales,
        todayExpenses: analytics.todayExpenses,
        weekExpenses: analytics.weekExpenses,
        totalUdhaarOutstanding: analytics.totalUdhaarOutstanding,
        topProducts: analytics.topProducts,
        lowStockCount: alerts.lowStock.length,
        wholesalePriceAlerts: wholesaleAlerts,
      };

      if (navigator.onLine) {
        const res = await fetch('/api/ai/business-insights', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            question,
            metricsSnapshot,
            language: snapshot.shopProfile.language,
          }),
        });
        if (res.ok) {
          const data = await res.json();
          setQaAnswer(data.answer || '');
          if (Array.isArray(data.suggestions)) setAiSuggestions(data.suggestions);
          return;
        }
      }

      // Deterministic offline fallback
      setQaAnswer(
        `This week's sales are ${formatINR(analytics.weekSales)} against ${formatINR(
          analytics.weekExpenses
        )} in expenses. Top product: ${analytics.topProducts[0]?.name || 'N/A'}.`
      );
    } finally {
      setLoadingAi(false);
    }
  };

  // Employees View
  if (activePage === 'employees') {
    const canViewStaff = !activeEmployee || activeEmployee.role === 'owner' || activeEmployee.permissions.canManageStaff;
    return (
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-bold text-slate-900">Employees & Activity</h1>
            <p className="text-sm text-slate-500">
              Manage staff PINs, selective permissions, and staff-attributed counter records.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setActivePage('analytics')}
              className="px-4 py-2 rounded-xl border border-slate-300 bg-white text-xs sm:text-sm font-medium min-h-[40px]"
            >
              View Analytics
            </button>
            {canViewStaff && (
              <button
                onClick={() => setEmpModalOpen(true)}
                className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs sm:text-sm font-semibold min-h-[40px] inline-flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4" />
                <span>Add Staff</span>
              </button>
            )}
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-slate-100 border border-slate-200 text-xs text-slate-700 flex items-start gap-2.5">
          <Shield className="w-4 h-4 text-slate-700 shrink-0 mt-0.5" />
          <span>
            Voice entries are attributed to the currently unlocked staff profile ({activeEmployee?.name}). When multi-speaker uncertainty is detected, BOL-BAHI asks for explicit confirmation rather than guessing.
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {snapshot.employees.map((emp) => {
            const empBills = snapshot.bills.filter((b) => b.createdByStaffId === emp.id);
            const empSales = empBills.reduce((s, b) => s + b.grandTotal, 0);
            return (
              <div key={emp.id} className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
                <div className="flex items-start justify-between">
                  <div>
                    <div className="text-base font-bold text-slate-900">{emp.name}</div>
                    <div className="text-xs text-slate-500 capitalize">
                      Role: {emp.role} · {empBills.length} bills ({formatINR(empSales)})
                    </div>
                  </div>
                  <UserCheck className="w-5 h-5 text-slate-400" />
                </div>

                <div className="space-y-2 border-t border-slate-100 pt-3">
                  {(
                    [
                      ['canEditBills', 'Edit Confirmed Bills'],
                      ['canViewAnalytics', 'View Profit & Analytics'],
                      ['canManageInventory', 'Adjust Inventory'],
                      ['canManageWholesale', 'Record Wholesale Bills'],
                      ['canGiveUdhaar', 'Create Udhaar Bills'],
                    ] as Array<[keyof EmployeePermissions, string]>
                  ).map(([key, label]) => (
                    <label key={key} className="flex items-center justify-between text-xs text-slate-700">
                      <span>{label}</span>
                      <input
                        type="checkbox"
                        disabled={!canViewStaff || emp.role === 'owner'}
                        checked={emp.permissions[key]}
                        onChange={(e) =>
                          void updateEmployeePermissions(emp.id, {
                            ...emp.permissions,
                            [key]: e.target.checked,
                          })
                        }
                        className="h-4 w-4 accent-slate-900"
                      />
                    </label>
                  ))}
                </div>
              </div>
            );
          })}
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
          <h2 className="font-display text-base font-bold text-slate-900">Timestamped Activity Log</h2>
          <div className="divide-y divide-slate-100 max-h-80 overflow-y-auto">
            {snapshot.activityLogs.length === 0 ? (
              <div className="py-8 text-center text-sm text-slate-500">No activity logs yet.</div>
            ) : (
              snapshot.activityLogs.map((log) => (
                <div key={log.id} className="py-2.5 flex items-center justify-between gap-4 text-sm">
                  <div>
                    <span className="font-semibold text-slate-900">{log.staffName}</span>{' '}
                    <span className="text-slate-600">— {log.action}: {log.details}</span>
                  </div>
                  <span className="text-xs font-mono text-slate-400 tabular-nums shrink-0">
                    {formatDateTime(log.timestamp)}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>

        {empModalOpen && (
          <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await addEmployeeProfile(empName, empRole, empPin || '4444', {
                  canEditBills: empRole !== 'cashier',
                  canViewAnalytics: empRole !== 'cashier',
                  canManageInventory: empRole !== 'cashier',
                  canManageWholesale: empRole === 'owner' || empRole === 'manager',
                  canGiveUdhaar: true,
                  canManageStaff: empRole === 'owner',
                });
                setEmpModalOpen(false);
                setEmpName('');
                setEmpPin('');
              }}
              className="w-full max-w-sm bg-white rounded-3xl border border-slate-200 p-6 space-y-4"
            >
              <div className="flex items-center justify-between">
                <h3 className="font-display text-lg font-bold text-slate-900">Add Staff Profile</h3>
                <button type="button" onClick={() => setEmpModalOpen(false)}>
                  <X className="w-4 h-4 text-slate-500" />
                </button>
              </div>
              <input
                type="text"
                required
                value={empName}
                onChange={(e) => setEmpName(e.target.value)}
                placeholder="Employee Name"
                className="w-full h-11 px-3 rounded-xl border border-slate-300 text-sm"
              />
              <select
                value={empRole}
                onChange={(e) => setEmpRole(e.target.value as Employee['role'])}
                className="w-full h-11 px-3 rounded-xl border border-slate-300 text-sm bg-white"
              >
                <option value="cashier">Cashier</option>
                <option value="manager">Manager</option>
              </select>
              <input
                type="password"
                inputMode="numeric"
                required
                maxLength={6}
                value={empPin}
                onChange={(e) => setEmpPin(e.target.value)}
                placeholder="4-Digit PIN (e.g. 4444)"
                className="w-full h-11 px-3 rounded-xl border border-slate-300 text-sm font-mono"
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setEmpModalOpen(false)}
                  className="flex-1 h-11 rounded-xl border border-slate-300 text-sm"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex-1 h-11 rounded-xl bg-slate-900 text-white text-sm font-semibold"
                >
                  Create Staff
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    );
  }

  // ANALYTICS PAGE
  if (activeEmployee && !activeEmployee.permissions.canViewAnalytics) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-3">
        <Shield className="w-8 h-8 text-slate-400 mx-auto" />
        <h2 className="font-display text-lg font-bold text-slate-900">Owner / Manager Access Only</h2>
        <p className="text-sm text-slate-500">
          Switch to an Owner or Manager PIN to view business analytics and profit reports.
        </p>
      </div>
    );
  }

  const periodSales =
    period === 'daily'
      ? analytics.todaySales
      : period === 'weekly'
      ? analytics.weekSales
      : analytics.monthSales;

  const defaultReasons: Array<{ title: string; reason: string }> = [
    ...(alerts.lowStock.length > 0
      ? [
          {
            title: `Reorder ${alerts.lowStock[0].name}`,
            reason: `Stock is ${alerts.lowStock[0].stockQty} ${alerts.lowStock[0].unit}, below threshold of ${alerts.lowStock[0].lowStockThreshold}.`,
          },
        ]
      : []),
    ...(wholesaleAlerts.length > 0
      ? [
          {
            title: `Review margin on ${wholesaleAlerts[0].productName}`,
            reason: `Wholesale cost changed by ${wholesaleAlerts[0].deltaPct}% (${formatINR(
              wholesaleAlerts[0].prevPrice
            )} to ${formatINR(wholesaleAlerts[0].newPrice)}) from ${wholesaleAlerts[0].supplierName}.`,
          },
        ]
      : []),
    ...(analytics.topProducts.length > 0
      ? [
          {
            title: `Keep ${analytics.topProducts[0].name} stocked ahead of weekend`,
            reason: `Top revenue driver (${formatINR(analytics.topProducts[0].revenue)} across ${analytics.topProducts[0].qty} units sold).`,
          },
        ]
      : []),
  ];

  const displayedSuggestions = aiSuggestions.length > 0 ? aiSuggestions : defaultReasons;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">Business Analytics</h1>
          <p className="text-sm text-slate-500">
            Deterministic performance metrics with explainable AI insights grounded in your shop records.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-xl self-start">
          {(['daily', 'weekly', 'monthly'] as const).map((p) => (
            <button
              key={p}
              onClick={() => setPeriod(p)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold capitalize min-h-[36px] ${
                period === p ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              {p}
            </button>
          ))}
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-1">
          <div className="text-xs text-slate-500 capitalize">{period} Sales</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900">
            {formatINR(periodSales)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-1">
          <div className="text-xs text-slate-500">7-Day Expenses</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900">
            {formatINR(analytics.weekExpenses)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-1">
          <div className="text-xs text-slate-500">Pending Udhaar</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-amber-700">
            {formatINR(analytics.totalUdhaarOutstanding)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-1">
          <div className="text-xs text-slate-500">Slow-Moving SKUs</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900">
            {analytics.slowProducts.length}
          </div>
        </div>
      </div>

      {/* 7-Day Sales vs Expenses SVG Chart + Top Products */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-bold text-slate-900">
              7-Day Sales vs Expenses
            </h2>
            <div className="text-xs text-slate-500">Sales (Dark) · Expenses (Amber)</div>
          </div>

          <div className="h-56 flex items-end justify-between gap-2 pt-4">
            {analytics.dailySeries.map((day, idx) => {
              const salesH = Math.max(4, Math.round((day.sales / maxChartVal) * 160));
              const expH = Math.max(2, Math.round((day.expenses / maxChartVal) * 160));
              return (
                <div key={idx} className="flex-1 flex flex-col items-center gap-2">
                  <div className="w-full flex items-end justify-center gap-1 h-44">
                    <div
                      style={{ height: `${salesH}px` }}
                      className="w-4 sm:w-6 bg-slate-900 rounded-t-md"
                      title={`Sales: ${formatINR(day.sales)}`}
                    />
                    <div
                      style={{ height: `${expH}px` }}
                      className="w-3 sm:w-4 bg-amber-500 rounded-t-md"
                      title={`Expenses: ${formatINR(day.expenses)}`}
                    />
                  </div>
                  <div className="text-[11px] font-medium text-slate-600">{day.label}</div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
          <h2 className="font-display text-base font-bold text-slate-900">Top-Selling Products</h2>
          <div className="divide-y divide-slate-100">
            {analytics.topProducts.length === 0 ? (
              <div className="py-8 text-center text-sm text-slate-500">No sales recorded yet.</div>
            ) : (
              analytics.topProducts.map((tp, idx) => (
                <div key={idx} className="py-2.5 flex items-center justify-between text-sm">
                  <div>
                    <div className="font-semibold text-slate-900">{tp.name}</div>
                    <div className="text-xs text-slate-500 tabular-nums">{tp.qty} units sold</div>
                  </div>
                  <div className="font-mono font-bold tabular-nums text-slate-900">
                    {formatINR(tp.revenue)}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Explainable AI Suggestions & Natural-Language Q&A */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
          <div className="flex items-center gap-2">
            <TrendingUp className="w-5 h-5 text-amber-600" />
            <h2 className="font-display text-base font-bold text-slate-900">
              Explainable Business Suggestions
            </h2>
          </div>
          <div className="space-y-3">
            {displayedSuggestions.map((s, idx) => (
              <div key={idx} className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                <div className="text-sm font-semibold text-slate-900">{s.title}</div>
                <div className="text-xs text-slate-600">Reason: {s.reason}</div>
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
          <div className="flex items-center gap-2">
            <MessageSquare className="w-5 h-5 text-slate-900" />
            <h2 className="font-display text-base font-bold text-slate-900">
              Ask About Your Business Performance
            </h2>
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void askBusinessAi(qaInput);
            }}
            className="flex gap-2"
          >
            <input
              type="text"
              value={qaInput}
              onChange={(e) => setQaInput(e.target.value)}
              placeholder="e.g. Which items should I restock before Sunday?"
              className="flex-1 h-11 px-3.5 rounded-xl border border-slate-300 text-sm"
            />
            <button
              type="submit"
              disabled={loadingAi}
              className="h-11 px-4 rounded-xl bg-slate-900 text-white text-sm font-semibold inline-flex items-center gap-1.5"
            >
              <Send className="w-4 h-4" />
              <span>{loadingAi ? '…' : 'Ask'}</span>
            </button>
          </form>
          {qaAnswer && (
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-800 leading-relaxed">
              {qaAnswer}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
