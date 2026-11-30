import React from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Mic,
  Package,
  Receipt,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { useShop } from '../context/ShopContext';
import {
  analyzeInventoryAlerts,
  computeAnalytics,
  detectWholesalePriceChanges,
  formatDateTime,
  formatINR,
} from '../lib/businessEngine';

export const DashboardPage: React.FC = () => {
  const { snapshot, setActivePage, activeEmployee } = useShop();
  if (!snapshot) return null;

  const analytics = computeAnalytics(snapshot);
  const alerts = analyzeInventoryAlerts(snapshot.products, snapshot.batches, snapshot.bills);
  const wholesaleAlerts = detectWholesalePriceChanges(snapshot.wholesaleBills);
  const pendingAudioCount = snapshot.audioSessions.reduce(
    (sum, s) => sum + s.candidateEntries.filter((c) => c.status === 'pending').length,
    0
  );

  return (
    <div className="space-y-6">
      {/* Primary Voice Hero Banner */}
      <section className="bg-slate-900 text-white rounded-3xl p-6 sm:p-7 flex flex-col md:flex-row md:items-center md:justify-between gap-6">
        <div className="space-y-2 max-w-xl">
          <div className="text-xs font-medium text-amber-300">
            {snapshot.shopProfile.shopName} · Counter: {activeEmployee?.name || 'Owner'}
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold leading-snug">
            Speak to record a sale, udhaar, or stock update
          </h1>
          <p className="text-sm text-slate-300">
            Tap the mic or say “Bol Bahi” in Hindi, Marathi, English, or Hinglish. Nothing saves without your confirmation.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            onClick={() => setActivePage('assistant')}
            className="inline-flex items-center gap-2.5 px-6 py-3.5 rounded-2xl bg-amber-600 hover:bg-amber-500 text-white text-sm font-semibold transition-colors min-h-[48px] whitespace-nowrap"
          >
            <Mic className="w-5 h-5" />
            <span>Open Bol Bahi AI</span>
          </button>
          <button
            onClick={() => setActivePage('billing')}
            className="inline-flex items-center gap-2 px-5 py-3.5 rounded-2xl bg-slate-800 hover:bg-slate-700 text-slate-100 text-sm font-medium transition-colors min-h-[48px] whitespace-nowrap"
          >
            <Receipt className="w-4 h-4" />
            <span>Quick Bill</span>
          </button>
        </div>
      </section>

      {/* 4-Column Deterministic KPI Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-1.5">
          <div className="text-xs font-medium text-slate-500">Today's Sales</div>
          <div className="text-2xl font-bold text-slate-900 font-mono tabular-nums">
            {formatINR(analytics.todaySales)}
          </div>
          <div className="text-xs text-slate-500 tabular-nums">
            Cash {formatINR(analytics.todayCash)} · UPI {formatINR(analytics.todayUpi)}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-1.5">
          <div className="text-xs font-medium text-slate-500">Total Udhaar Due</div>
          <div className="text-2xl font-bold text-amber-700 font-mono tabular-nums">
            {formatINR(analytics.totalUdhaarOutstanding)}
          </div>
          <div className="text-xs text-slate-500">
            {snapshot.customers.filter((c) => c.outstandingBalance > 0).length} active accounts
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-1.5">
          <div className="text-xs font-medium text-slate-500">Today's Expenses</div>
          <div className="text-2xl font-bold text-slate-900 font-mono tabular-nums">
            {formatINR(analytics.todayExpenses)}
          </div>
          <div className="text-xs text-slate-500 tabular-nums">
            7-day total {formatINR(analytics.weekExpenses)}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-1.5">
          <div className="text-xs font-medium text-slate-500">Inventory & Expiry Alerts</div>
          <div className="text-2xl font-bold text-slate-900 font-mono tabular-nums">
            {alerts.lowStock.length + alerts.expiredBatches.length + alerts.expiringSoonBatches.length}
          </div>
          <div className="text-xs text-slate-500">
            {alerts.lowStock.length} low stock · {alerts.expiredBatches.length + alerts.expiringSoonBatches.length} expiry
          </div>
        </div>
      </section>

      {/* Main Split: Operational Alerts + Recent Confirmed Bills */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Actionable Intelligence */}
        <div className="lg:col-span-5 space-y-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-bold text-slate-900">
                Attention Needed Today
              </h2>
              <button
                onClick={() => setActivePage('analytics')}
                className="text-xs font-semibold text-slate-600 hover:text-slate-900 inline-flex items-center gap-1"
              >
                <span>Analytics</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="divide-y divide-slate-100">
              {pendingAudioCount > 0 && (
                <button
                  onClick={() => setActivePage('summary')}
                  className="w-full py-3 flex items-start justify-between gap-3 text-left hover:bg-slate-50 rounded-xl px-2 transition-colors"
                >
                  <div>
                    <div className="text-sm font-semibold text-slate-900">
                      {pendingAudioCount} audio entries waiting for review
                    </div>
                    <div className="text-xs text-slate-500">
                      Review, edit, or discard before saving to ledger
                    </div>
                  </div>
                  <ArrowRight className="w-4 h-4 text-slate-400 shrink-0 mt-1" />
                </button>
              )}

              {alerts.expiredBatches.length > 0 && (
                <button
                  onClick={() => setActivePage('inventory')}
                  className="w-full py-3 flex items-start justify-between gap-3 text-left hover:bg-slate-50 rounded-xl px-2 transition-colors"
                >
                  <div className="flex items-start gap-2.5">
                    <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                    <div>
                      <div className="text-sm font-semibold text-red-700">
                        {alerts.expiredBatches[0].productName} batch expired
                      </div>
                      <div className="text-xs text-slate-500">
                        Batch {alerts.expiredBatches[0].batchNo} · Remove or log wastage
                      </div>
                    </div>
                  </div>
                  <ArrowRight className="w-4 h-4 text-slate-400 shrink-0 mt-1" />
                </button>
              )}

              {wholesaleAlerts.slice(0, 1).map((wa, i) => (
                <button
                  key={i}
                  onClick={() => setActivePage('wholesale')}
                  className="w-full py-3 flex items-start justify-between gap-3 text-left hover:bg-slate-50 rounded-xl px-2 transition-colors"
                >
                  <div className="flex items-start gap-2.5">
                    <TrendingUp className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <div>
                      <div className="text-sm font-semibold text-slate-900">
                        {wa.productName} purchase price {wa.deltaPct > 0 ? 'increased' : 'dropped'} {Math.abs(wa.deltaPct)}%
                      </div>
                      <div className="text-xs text-slate-500 tabular-nums">
                        {formatINR(wa.prevPrice)} → {formatINR(wa.newPrice)} · {wa.supplierName}
                      </div>
                    </div>
                  </div>
                  <ArrowRight className="w-4 h-4 text-slate-400 shrink-0 mt-1" />
                </button>
              ))}

              {alerts.lowStock.slice(0, 2).map((p) => (
                <button
                  key={p.id}
                  onClick={() => setActivePage('demand')}
                  className="w-full py-3 flex items-start justify-between gap-3 text-left hover:bg-slate-50 rounded-xl px-2 transition-colors"
                >
                  <div className="flex items-start gap-2.5">
                    <Package className="w-4 h-4 text-slate-700 shrink-0 mt-0.5" />
                    <div>
                      <div className="text-sm font-semibold text-slate-900">
                        Low stock: {p.name}
                      </div>
                      <div className="text-xs text-slate-500 tabular-nums">
                        Only {p.stockQty} {p.unit} left (threshold {p.lowStockThreshold})
                      </div>
                    </div>
                  </div>
                  <ArrowRight className="w-4 h-4 text-slate-400 shrink-0 mt-1" />
                </button>
              ))}

              {alerts.lowStock.length === 0 &&
                alerts.expiredBatches.length === 0 &&
                pendingAudioCount === 0 && (
                  <div className="py-6 text-center text-sm text-slate-500">
                    All stock, expiry, and review queues look healthy today.
                  </div>
                )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <button
              onClick={() => setActivePage('udhaar')}
              className="p-4 rounded-2xl bg-white border border-slate-200 hover:bg-slate-100 text-left transition-colors"
            >
              <Wallet className="w-5 h-5 text-amber-600 mb-2" />
              <div className="text-sm font-semibold text-slate-900">Record Repayment</div>
              <div className="text-xs text-slate-500 mt-0.5">Collect udhaar cash/UPI</div>
            </button>
            <button
              onClick={() => setActivePage('wholesale')}
              className="p-4 rounded-2xl bg-white border border-slate-200 hover:bg-slate-100 text-left transition-colors"
            >
              <TrendingUp className="w-5 h-5 text-emerald-600 mb-2" />
              <div className="text-sm font-semibold text-slate-900">Scan Wholesale Bill</div>
              <div className="text-xs text-slate-500 mt-0.5">Compare supplier rates</div>
            </button>
          </div>
        </div>

        {/* Right: Recent Confirmed Bills Table */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-bold text-slate-900">Recent Bills</h2>
            <button
              onClick={() => setActivePage('billing')}
              className="text-xs font-semibold text-slate-600 hover:text-slate-900 inline-flex items-center gap-1"
            >
              <span>All Bills</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {snapshot.bills.length === 0 ? (
            <div className="py-12 text-center space-y-3">
              <p className="text-sm text-slate-500">No bills recorded yet.</p>
              <button
                onClick={() => setActivePage('assistant')}
                className="px-4 py-2 rounded-xl bg-slate-900 text-white text-sm font-medium"
              >
                Create First Bill by Voice
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {snapshot.bills.slice(0, 6).map((bill) => (
                <button
                  key={bill.id}
                  onClick={() => setActivePage('billing')}
                  className="w-full py-3 px-2 flex items-center justify-between gap-4 hover:bg-slate-50 rounded-xl text-left transition-colors"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-900 truncate">
                      {bill.customerName}
                    </div>
                    <div className="text-xs text-slate-500 tabular-nums mt-0.5">
                      {bill.billNumber} · {formatDateTime(bill.createdAt)} · {bill.items.length} items · {bill.createdByStaffName}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-sm font-bold text-slate-900 font-mono tabular-nums">
                      {formatINR(bill.grandTotal)}
                    </div>
                    <div
                      className={`text-xs font-medium ${
                        bill.creditAmount > 0 ? 'text-amber-700' : 'text-emerald-700'
                      }`}
                    >
                      {bill.creditAmount > 0
                        ? `Udhaar ${formatINR(bill.creditAmount)}`
                        : `Paid · ${bill.paymentMethod.toUpperCase()}`}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
