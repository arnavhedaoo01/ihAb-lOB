import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Download,
  MessageCircle,
  Plus,
  Search,
  Wallet,
  X,
} from 'lucide-react';
import { useShop } from '../context/ShopContext';
import {
  evaluateCustomerRisk,
  formatDateTime,
  formatINR,
} from '../lib/businessEngine';
import {
  buildCustomerStatementText,
  getWhatsAppShareUrl,
} from '../lib/shareUtils';
import type { Customer } from '../types';

export const CustomersUdhaarLedgerPage: React.FC = () => {
  const {
    snapshot,
    activePage,
    setActivePage,
    pageFilterQuery,
    setPageFilterQuery,
    addCustomer,
    recordRepayment,
  } = useShop();

  const [search, setSearch] = useState('');
  const [riskFilter, setRiskFilter] = useState<'all' | 'overdue' | 'settled'>('all');
  const [ledgerTypeFilter, setLedgerTypeFilter] = useState<'all' | 'credit_given' | 'repayment'>('all');
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);

  const [addOpen, setAddOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newAddress, setNewAddress] = useState('');
  const [newNotes, setNewNotes] = useState('');

  const [repayTarget, setRepayTarget] = useState<Customer | null>(null);
  const [repayAmount, setRepayAmount] = useState('');
  const [repayMethod, setRepayMethod] = useState<'cash' | 'upi'>('upi');
  const [repayNote, setRepayNote] = useState('');

  useEffect(() => {
    if (pageFilterQuery) {
      setSearch(pageFilterQuery);
      setPageFilterQuery('');
    }
  }, [pageFilterQuery, setPageFilterQuery]);

  if (!snapshot) return null;

  const totalOutstanding = snapshot.customers.reduce((s, c) => s + c.outstandingBalance, 0);

  const filteredCustomers = snapshot.customers.filter((c) => {
    const q = search.trim().toLowerCase();
    const matchesQuery =
      !q ||
      c.name.toLowerCase().includes(q) ||
      c.phone.toLowerCase().includes(q);
    if (!matchesQuery) return false;
    if (riskFilter === 'overdue') return c.outstandingBalance > 0;
    if (riskFilter === 'settled') return c.outstandingBalance <= 0;
    return true;
  });

  const filteredLedger = snapshot.ledgerEntries.filter((entry) => {
    const q = search.trim().toLowerCase();
    const matchesQ =
      !q ||
      entry.customerName.toLowerCase().includes(q) ||
      entry.note.toLowerCase().includes(q);
    if (!matchesQ) return false;
    if (ledgerTypeFilter !== 'all' && entry.type !== ledgerTypeFilter) return false;
    return true;
  });

  const handleAddCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    const created = await addCustomer(newName, newPhone, newAddress, newNotes);
    setSelectedCustomer(created);
    setAddOpen(false);
    setNewName('');
    setNewPhone('');
    setNewAddress('');
    setNewNotes('');
  };

  const handleRepaySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!repayTarget) return;
    await recordRepayment(
      repayTarget.id,
      Number(repayAmount) || 0,
      repayMethod,
      repayNote
    );
    setRepayTarget(null);
    setRepayAmount('');
    setRepayNote('');
  };

  const exportLedgerCsv = () => {
    const rows = [
      ['Date', 'Customer', 'Type', 'Amount', 'Method', 'Staff', 'Note'].join(','),
      ...filteredLedger.map((e) =>
        [
          e.createdAt,
          `"${e.customerName}"`,
          e.type,
          e.amount,
          e.paymentMethod,
          `"${e.createdByStaffName}"`,
          `"${e.note.replace(/"/g, '""')}"`,
        ].join(',')
      ),
    ];
    const blob = new Blob([rows.join('\n')], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `bol-bahi-ledger-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const activeCustomer = selectedCustomer
    ? snapshot.customers.find((c) => c.id === selectedCustomer.id) || selectedCustomer
    : filteredCustomers[0] || null;

  return (
    <div className="space-y-6">
      {/* Header + Segmented Route Switcher */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">
            {activePage === 'customers'
              ? 'Customers'
              : activePage === 'ledger'
              ? 'Transaction Ledger'
              : 'Digital Udhaar'}
          </h1>
          <p className="text-sm text-slate-500">
            Total Outstanding Udhaar:{' '}
            <span className="font-mono font-bold text-amber-700 tabular-nums">
              {formatINR(totalOutstanding)}
            </span>{' '}
            · Private payment-history risk indicators
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-xl">
            {(
              [
                { id: 'udhaar', label: 'Udhaar' },
                { id: 'customers', label: 'Customers' },
                { id: 'ledger', label: 'Ledger' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActivePage(tab.id)}
                className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap min-h-[36px] ${
                  activePage === tab.id
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
          <button
            onClick={() => setAddOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 text-white text-xs sm:text-sm font-semibold min-h-[40px] whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Add Customer</span>
          </button>
        </div>
      </div>

      {/* Search + Filter Bar */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search customer name, phone, or note…"
            className="w-full h-11 pl-10 pr-4 rounded-xl border border-slate-300 bg-white text-sm"
          />
        </div>
        {activePage === 'ledger' ? (
          <div className="flex items-center gap-2">
            <select
              value={ledgerTypeFilter}
              onChange={(e) => setLedgerTypeFilter(e.target.value as 'all' | 'credit_given' | 'repayment')}
              className="h-11 px-3 rounded-xl border border-slate-300 bg-white text-sm"
            >
              <option value="all">All Entries</option>
              <option value="credit_given">Credit Given</option>
              <option value="repayment">Repayments</option>
            </select>
            <button
              onClick={exportLedgerCsv}
              className="h-11 px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-sm font-medium inline-flex items-center gap-2 whitespace-nowrap"
            >
              <Download className="w-4 h-4" />
              <span>Export CSV</span>
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-xl self-start">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'overdue', label: 'With Udhaar' },
                { id: 'settled', label: 'Settled' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                onClick={() => setRiskFilter(f.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium min-h-[36px] whitespace-nowrap ${
                  riskFilter === f.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Ledger View */}
      {activePage === 'ledger' ? (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          {filteredLedger.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              No ledger transactions match your filter.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500 text-left">
                  <tr>
                    <th className="py-3 px-4 font-semibold">Date & Time</th>
                    <th className="py-3 px-4 font-semibold">Customer</th>
                    <th className="py-3 px-4 font-semibold">Entry Type</th>
                    <th className="py-3 px-4 font-semibold">Note</th>
                    <th className="py-3 px-4 font-semibold">Staff</th>
                    <th className="py-3 px-4 font-semibold text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredLedger.map((entry) => (
                    <tr key={entry.id} className="hover:bg-slate-50">
                      <td className="py-3 px-4 text-xs text-slate-500 font-mono tabular-nums whitespace-nowrap">
                        {formatDateTime(entry.createdAt)}
                      </td>
                      <td className="py-3 px-4 font-semibold text-slate-900">{entry.customerName}</td>
                      <td className="py-3 px-4 text-xs font-medium">
                        <span
                          className={
                            entry.type === 'repayment' ? 'text-emerald-700' : 'text-amber-700'
                          }
                        >
                          {entry.type === 'repayment'
                            ? `Repayment · ${entry.paymentMethod.toUpperCase()}`
                            : entry.type === 'credit_given'
                            ? 'Udhaar Given'
                            : 'Adjustment'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-slate-600">{entry.note}</td>
                      <td className="py-3 px-4 text-xs text-slate-500">{entry.createdByStaffName}</td>
                      <td
                        className={`py-3 px-4 text-right font-mono font-bold tabular-nums ${
                          entry.type === 'repayment' ? 'text-emerald-700' : 'text-slate-900'
                        }`}
                      >
                        {entry.type === 'repayment' ? '-' : '+'}
                        {formatINR(entry.amount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        /* Customers & Digital Udhaar Split View */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-6 bg-white border border-slate-200 rounded-2xl p-3 space-y-1 max-h-[600px] overflow-y-auto">
            {filteredCustomers.length === 0 ? (
              <div className="py-12 text-center text-sm text-slate-500">No customers found.</div>
            ) : (
              filteredCustomers.map((c) => {
                const risk = evaluateCustomerRisk(c, snapshot.ledgerEntries);
                const selected = activeCustomer?.id === c.id;
                return (
                  <button
                    key={c.id}
                    onClick={() => setSelectedCustomer(c)}
                    className={`w-full p-3.5 rounded-xl text-left flex items-center justify-between gap-3 transition-colors ${
                      selected ? 'bg-slate-900 text-white' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-semibold truncate">{c.name}</div>
                      <div
                        className={`text-xs mt-0.5 tabular-nums ${
                          selected ? 'text-slate-300' : 'text-slate-500'
                        }`}
                      >
                        {c.phone || 'No phone'} · {risk.level} · {risk.repaymentRatioPct}% repaid
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div
                        className={`text-sm font-bold font-mono tabular-nums ${
                          selected
                            ? 'text-amber-300'
                            : c.outstandingBalance > 0
                            ? 'text-amber-700'
                            : 'text-emerald-700'
                        }`}
                      >
                        {formatINR(c.outstandingBalance)}
                      </div>
                      <div className={`text-[11px] ${selected ? 'text-slate-400' : 'text-slate-400'}`}>
                        {c.outstandingBalance > 0 ? 'Balance due' : 'Settled'}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>

          <div className="lg:col-span-6">
            {activeCustomer ? (
              (() => {
                const risk = evaluateCustomerRisk(activeCustomer, snapshot.ledgerEntries);
                const entries = snapshot.ledgerEntries.filter(
                  (e) => e.customerId === activeCustomer.id
                );
                const statementText = buildCustomerStatementText(
                  activeCustomer,
                  entries,
                  snapshot.shopProfile
                );
                return (
                  <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
                    <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
                      <div>
                        <h2 className="font-display text-xl font-bold text-slate-900">
                          {activeCustomer.name}
                        </h2>
                        <div className="text-xs text-slate-500 mt-1">
                          {activeCustomer.phone || 'Phone not added'}
                          {activeCustomer.address ? ` · ${activeCustomer.address}` : ''}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-xs text-slate-500">Outstanding Balance</div>
                        <div className="text-2xl font-bold font-mono tabular-nums text-amber-700">
                          {formatINR(activeCustomer.outstandingBalance)}
                        </div>
                      </div>
                    </div>

                    {/* Private Explainable Risk Indicator */}
                    <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
                      <div className="flex items-center justify-between text-xs font-semibold">
                        <span className="inline-flex items-center gap-1.5 text-slate-700">
                          {risk.level === 'High Overdue' && (
                            <AlertTriangle className="w-4 h-4 text-red-600" />
                          )}
                          <span>Private Payment Risk: {risk.level}</span>
                        </span>
                        <span className="text-slate-500 tabular-nums">
                          Repayment Rate: {risk.repaymentRatioPct}%
                        </span>
                      </div>
                      <ul className="text-xs text-slate-600 space-y-1 list-disc list-inside">
                        {risk.reasons.map((r, idx) => (
                          <li key={idx}>{r}</li>
                        ))}
                      </ul>
                    </div>

                    {/* Actions */}
                    <div className="flex flex-wrap gap-2.5">
                      <button
                        onClick={() => {
                          setRepayTarget(activeCustomer);
                          setRepayAmount(String(activeCustomer.outstandingBalance || ''));
                        }}
                        className="flex-1 min-w-[160px] h-11 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold inline-flex items-center justify-center gap-2"
                      >
                        <Wallet className="w-4 h-4" />
                        <span>Record Repayment</span>
                      </button>
                      <a
                        href={getWhatsAppShareUrl(statementText, activeCustomer.phone)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex-1 min-w-[160px] h-11 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-2"
                      >
                        <MessageCircle className="w-4 h-4" />
                        <span>Share Statement</span>
                      </a>
                    </div>

                    {/* Customer Transaction History */}
                    <div className="space-y-2">
                      <div className="text-xs font-semibold text-slate-500">Customer Ledger</div>
                      {entries.length === 0 ? (
                        <div className="py-6 text-center text-xs text-slate-500">
                          No credit or repayment entries recorded yet.
                        </div>
                      ) : (
                        <div className="divide-y divide-slate-100 max-h-64 overflow-y-auto">
                          {entries.map((e) => (
                            <div key={e.id} className="py-2.5 flex items-center justify-between text-sm">
                              <div>
                                <div className="font-medium text-slate-900">{e.note}</div>
                                <div className="text-xs text-slate-500 tabular-nums">
                                  {formatDateTime(e.createdAt)} · {e.createdByStaffName}
                                </div>
                              </div>
                              <div
                                className={`font-mono font-bold tabular-nums ${
                                  e.type === 'repayment' ? 'text-emerald-700' : 'text-amber-700'
                                }`}
                              >
                                {e.type === 'repayment' ? '-' : '+'}
                                {formatINR(e.amount)}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })()
            ) : (
              <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center text-sm text-slate-500">
                Select a customer to inspect their udhaar balance and ledger.
              </div>
            )}
          </div>
        </div>
      )}

      {/* Add Customer Modal */}
      {addOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleAddCustomer}
            className="w-full max-w-md bg-white rounded-3xl border border-slate-200 p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-slate-900">Add Customer</h3>
              <button
                type="button"
                onClick={() => setAddOpen(false)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              type="text"
              required
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Customer Full Name"
              className="w-full h-11 px-3 rounded-xl border border-slate-300 text-sm"
            />
            <input
              type="tel"
              value={newPhone}
              onChange={(e) => setNewPhone(e.target.value)}
              placeholder="Phone / WhatsApp Number (optional)"
              className="w-full h-11 px-3 rounded-xl border border-slate-300 text-sm font-mono"
            />
            <input
              type="text"
              value={newAddress}
              onChange={(e) => setNewAddress(e.target.value)}
              placeholder="Address / Locality"
              className="w-full h-11 px-3 rounded-xl border border-slate-300 text-sm"
            />
            <input
              type="text"
              value={newNotes}
              onChange={(e) => setNewNotes(e.target.value)}
              placeholder="Notes"
              className="w-full h-11 px-3 rounded-xl border border-slate-300 text-sm"
            />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setAddOpen(false)}
                className="flex-1 h-11 rounded-xl border border-slate-300 text-sm font-medium text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="flex-1 h-11 rounded-xl bg-slate-900 text-white text-sm font-semibold"
              >
                Save Customer
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Record Repayment Modal */}
      {repayTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleRepaySubmit}
            className="w-full max-w-sm bg-white rounded-3xl border border-slate-200 p-6 space-y-4"
          >
            <h3 className="font-display text-lg font-bold text-slate-900">
              Repayment · {repayTarget.name}
            </h3>
            <div className="text-xs text-slate-500 tabular-nums">
              Current Balance: {formatINR(repayTarget.outstandingBalance)}
            </div>
            <input
              type="number"
              required
              min={1}
              step="any"
              value={repayAmount}
              onChange={(e) => setRepayAmount(e.target.value)}
              placeholder="Amount Received ₹"
              className="w-full h-11 px-3 rounded-xl border border-slate-300 text-sm font-mono tabular-nums"
            />
            <select
              value={repayMethod}
              onChange={(e) => setRepayMethod(e.target.value as 'cash' | 'upi')}
              className="w-full h-11 px-3 rounded-xl border border-slate-300 text-sm bg-white"
            >
              <option value="upi">UPI / GPay / PhonePe</option>
              <option value="cash">Cash</option>
            </select>
            <input
              type="text"
              value={repayNote}
              onChange={(e) => setRepayNote(e.target.value)}
              placeholder="Optional note (e.g. partial settlement)"
              className="w-full h-11 px-3 rounded-xl border border-slate-300 text-sm"
            />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setRepayTarget(null)}
                className="flex-1 h-11 rounded-xl border border-slate-300 text-sm font-medium text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="flex-1 h-11 rounded-xl bg-emerald-600 text-white text-sm font-semibold inline-flex items-center justify-center gap-1.5"
              >
                <Check className="w-4 h-4" />
                <span>Save Repayment</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
