import React, { useMemo, useState } from 'react';
import { Download, History, Search } from 'lucide-react';
import { useShop } from '../context/ShopContext';
import { formatDateTime } from '../lib/businessEngine';
import type { AuditTrailCategory } from '../types';

type CategoryFilter = 'all' | AuditTrailCategory;

const CATEGORY_LABELS: Record<AuditTrailCategory, string> = {
  financial: 'Financial Record',
  bill_edit: 'Bill Edit',
  stock_adjustment: 'Stock Adjustment',
};

export const AuditTrailPage: React.FC = () => {
  const { snapshot, showToast } = useShop();
  const [category, setCategory] = useState<CategoryFilter>('all');
  const [employeeFilter, setEmployeeFilter] = useState<string>('all');
  const [search, setSearch] = useState('');

  const entries = useMemo(() => {
    const list = snapshot?.auditTrail || [];
    const q = search.trim().toLowerCase();
    return list.filter((entry) => {
      if (category !== 'all' && entry.category !== category) return false;
      if (employeeFilter !== 'all' && entry.employeeId !== employeeFilter) return false;
      if (!q) return true;
      return (
        entry.action.toLowerCase().includes(q) ||
        entry.entityLabel.toLowerCase().includes(q) ||
        entry.employeeName.toLowerCase().includes(q) ||
        entry.employeeId.toLowerCase().includes(q) ||
        entry.previousValue.toLowerCase().includes(q) ||
        entry.newValue.toLowerCase().includes(q) ||
        (entry.reason || '').toLowerCase().includes(q)
      );
    });
  }, [snapshot?.auditTrail, category, employeeFilter, search]);

  if (!snapshot) return null;

  const allEntries = snapshot.auditTrail || [];
  const financialCount = allEntries.filter((e) => e.category === 'financial').length;
  const billEditCount = allEntries.filter((e) => e.category === 'bill_edit').length;
  const stockCount = allEntries.filter((e) => e.category === 'stock_adjustment').length;

  const exportCsv = () => {
    const escape = (val: string) => `"${String(val || '').replace(/"/g, '""')}"`;
    const headers = [
      'Timestamp',
      'Employee ID',
      'Employee Name',
      'Category',
      'Action',
      'Entity',
      'Previous Value',
      'New Value',
      'Reason',
    ];
    const rows = entries.map((e) =>
      [
        e.timestamp,
        e.employeeId,
        e.employeeName,
        CATEGORY_LABELS[e.category],
        e.action,
        e.entityLabel,
        e.previousValue,
        e.newValue,
        e.reason || '',
      ]
        .map(escape)
        .join(',')
    );
    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `bol-bahi-audit-trail-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast(`Exported ${entries.length} audit trail entries to CSV.`);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">Audit Trail</h1>
          <p className="text-sm text-slate-500">
            Immutable record of every financial change, bill edit, and stock adjustment with staff attribution.
          </p>
        </div>
        <button
          type="button"
          onClick={exportCsv}
          disabled={entries.length === 0}
          className="h-11 px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-sm font-semibold text-slate-800 inline-flex items-center gap-2 whitespace-nowrap shrink-0 disabled:opacity-40"
        >
          <Download className="w-4 h-4" />
          <span>Export Audit CSV</span>
        </button>
      </div>

      {/* Summary Counters */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <div className="text-xs text-slate-500">Total Audit Entries</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
            {allEntries.length}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <div className="text-xs text-slate-500">Financial Changes</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-emerald-700 mt-1">
            {financialCount}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <div className="text-xs text-slate-500">Bill Edits</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-amber-700 mt-1">
            {billEditCount}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <div className="text-xs text-slate-500">Stock Adjustments</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
            {stockCount}
          </div>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { id: 'all', label: 'All Actions' },
                { id: 'financial', label: 'Financial Records' },
                { id: 'bill_edit', label: 'Bill Edits' },
                { id: 'stock_adjustment', label: 'Stock Adjustments' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setCategory(tab.id)}
                className={`h-10 px-3.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  category === tab.id
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <select
            value={employeeFilter}
            onChange={(e) => setEmployeeFilter(e.target.value)}
            className="h-10 px-3 rounded-xl border border-slate-300 bg-white text-xs font-medium text-slate-700"
            aria-label="Filter by employee"
          >
            <option value="all">All Staff Profiles</option>
            {snapshot.employees.map((emp) => (
              <option key={emp.id} value={emp.id}>
                {emp.name} ({emp.id})
              </option>
            ))}
          </select>
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by bill number, product, customer, employee ID, or previous/new value…"
            className="w-full h-11 pl-10 pr-4 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-slate-900"
          />
        </div>
      </div>

      {/* Audit Entries List */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        {entries.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <History className="w-8 h-8 text-slate-300 mx-auto" />
            <div className="text-sm font-semibold text-slate-700">No audit entries match this filter</div>
            <div className="text-xs text-slate-500">
              Every confirmed bill, bill edit, udhaar repayment, expense, and stock change is logged here automatically.
            </div>
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {entries.map((entry) => (
              <div key={entry.id} className="p-4 sm:p-5 space-y-3 hover:bg-slate-50/70 transition-colors">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="text-sm font-bold text-slate-900">
                      {entry.action} · {entry.entityLabel}
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      {CATEGORY_LABELS[entry.category]} · Staff: {entry.employeeName}{' '}
                      <span className="font-mono text-slate-400">({entry.employeeId})</span>
                      {entry.reason ? ` · Note: ${entry.reason}` : ''}
                    </div>
                  </div>
                  <div className="text-xs font-mono tabular-nums text-slate-500 whitespace-nowrap">
                    {formatDateTime(entry.timestamp)}
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                    <div className="text-[11px] font-semibold text-slate-500 mb-1">
                      Previous Value
                    </div>
                    <div className="font-mono text-slate-700 break-words">{entry.previousValue}</div>
                  </div>
                  <div className="p-3 rounded-xl bg-emerald-50/60 border border-emerald-200">
                    <div className="text-[11px] font-semibold text-emerald-800 mb-1">
                      New Value
                    </div>
                    <div className="font-mono text-slate-900 break-words">{entry.newValue}</div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
