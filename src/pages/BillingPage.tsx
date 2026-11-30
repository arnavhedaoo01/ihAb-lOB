import React, { useState } from 'react';
import {
  Check,
  Download,
  Edit3,
  MessageCircle,
  Plus,
  Printer,
  QrCode,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useShop } from '../context/ShopContext';
import {
  computeBillTotals,
  formatDateTime,
  formatINR,
} from '../lib/businessEngine';
import {
  buildWhatsAppBillText,
  downloadBillAsImage,
  downloadJsonFile,
  generateQrDataUrl,
  getWhatsAppShareUrl,
} from '../lib/shareUtils';
import type { Bill, BillItem, PaymentMethod } from '../types';

export const BillingPage: React.FC = () => {
  const { snapshot, confirmNewBill, editExistingBill, importBillFromTransfer, activeEmployee, showToast } =
    useShop();
  const [search, setSearch] = useState('');
  const [selectedBill, setSelectedBill] = useState<Bill | null>(null);
  const [composerOpen, setComposerOpen] = useState(false);
  const [editingBillId, setEditingBillId] = useState<string | null>(null);

  // Composer / Editor state
  const [customerName, setCustomerName] = useState('Walk-in Customer');
  const [customerPhone, setCustomerPhone] = useState('');
  const [items, setItems] = useState<BillItem[]>([]);
  const [discount, setDiscount] = useState(0);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [cashPaid, setCashPaid] = useState(0);
  const [upiPaid, setUpiPaid] = useState(0);
  const [editReason, setEditReason] = useState('');

  // QR / Transfer state
  const [qrModalData, setQrModalData] = useState<{ bill: Bill; qrUrl: string } | null>(null);
  const [importText, setImportText] = useState('');
  const [importModalOpen, setImportModalOpen] = useState(false);

  if (!snapshot) return null;

  const filteredBills = snapshot.bills.filter((b) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      b.billNumber.toLowerCase().includes(q) ||
      b.customerName.toLowerCase().includes(q) ||
      b.items.some((i) => i.productName.toLowerCase().includes(q))
    );
  });

  const openNewComposer = () => {
    setEditingBillId(null);
    setCustomerName('Walk-in Customer');
    setCustomerPhone('');
    const firstProd = snapshot.products[0];
    setItems(
      firstProd
        ? [
            {
              productId: firstProd.id,
              productName: firstProd.name,
              quantity: 1,
              unit: firstProd.unit,
              unitPrice: firstProd.sellingPrice,
              total: firstProd.sellingPrice,
            },
          ]
        : []
    );
    setDiscount(0);
    setPaymentMethod('cash');
    setCashPaid(firstProd?.sellingPrice || 0);
    setUpiPaid(0);
    setEditReason('');
    setComposerOpen(true);
  };

  const openEditComposer = (bill: Bill) => {
    if (activeEmployee && !activeEmployee.permissions.canEditBills) {
      showToast('Your staff profile does not have permission to edit confirmed bills.');
      return;
    }
    setEditingBillId(bill.id);
    setCustomerName(bill.customerName);
    setCustomerPhone(bill.customerPhone);
    setItems(bill.items.map((i) => ({ ...i })));
    setDiscount(bill.discount);
    setPaymentMethod(bill.paymentMethod);
    setCashPaid(bill.cashPaid);
    setUpiPaid(bill.upiPaid);
    setEditReason('Updated item quantities / payment');
    setComposerOpen(true);
  };

  const totals = computeBillTotals(items, discount, cashPaid + upiPaid, paymentMethod, cashPaid, upiPaid);

  const handleSaveBill = async (e: React.FormEvent) => {
    e.preventDefault();
    if (items.length === 0) {
      showToast('Add at least one product.');
      return;
    }
    const payload = {
      customerName,
      customerPhone,
      items,
      discount,
      paidAmount: totals.paidAmount,
      cashPaid: totals.cashPaid,
      upiPaid: totals.upiPaid,
      paymentMethod,
    };

    if (editingBillId) {
      const updated = await editExistingBill(editingBillId, payload, editReason);
      setSelectedBill(updated);
    } else {
      const created = await confirmNewBill(payload);
      setSelectedBill(created);
    }
    setComposerOpen(false);
  };

  const handleOpenQr = async (bill: Bill) => {
    const qrUrl = await generateQrDataUrl(JSON.stringify(bill));
    setQrModalData({ bill, qrUrl });
  };

  const handleImportBill = async () => {
    try {
      const parsed = JSON.parse(importText.trim()) as Bill;
      if (!parsed.billNumber || !Array.isArray(parsed.items)) {
        showToast('Invalid bill JSON payload.');
        return;
      }
      await importBillFromTransfer(parsed);
      setImportModalOpen(false);
      setImportText('');
    } catch {
      showToast('Could not parse bill transfer data.');
    }
  };

  const activeBill = selectedBill || filteredBills[0] || null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 no-print">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">Smart Billing</h1>
          <p className="text-sm text-slate-500">
            Create, edit with audit logs, download PNG/PDF, transfer via QR, or share on WhatsApp.
          </p>
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            onClick={() => setImportModalOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-sm font-medium text-slate-700 min-h-[44px] whitespace-nowrap"
          >
            <Upload className="w-4 h-4" />
            <span>Import Bill</span>
          </button>
          <button
            onClick={openNewComposer}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold min-h-[44px] whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>New Bill</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Bill Directory */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-4 space-y-4 no-print">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search bill no, customer, or product…"
              className="w-full h-11 pl-10 pr-4 rounded-xl border border-slate-300 text-sm"
            />
          </div>

          <div className="divide-y divide-slate-100 max-h-[540px] overflow-y-auto">
            {filteredBills.length === 0 ? (
              <div className="py-10 text-center text-sm text-slate-500">No matching bills found.</div>
            ) : (
              filteredBills.map((b) => {
                const isSelected = activeBill?.id === b.id;
                return (
                  <button
                    key={b.id}
                    onClick={() => setSelectedBill(b)}
                    className={`w-full py-3 px-3 rounded-xl text-left flex items-center justify-between gap-3 transition-colors ${
                      isSelected ? 'bg-slate-900 text-white' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-semibold truncate">{b.customerName}</div>
                      <div
                        className={`text-xs tabular-nums mt-0.5 ${
                          isSelected ? 'text-slate-300' : 'text-slate-500'
                        }`}
                      >
                        {b.billNumber} · {formatDateTime(b.createdAt)}
                        {b.status === 'edited' ? ' · Edited' : ''}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-sm font-bold font-mono tabular-nums">
                        {formatINR(b.grandTotal)}
                      </div>
                      <div
                        className={`text-xs ${
                          isSelected
                            ? 'text-amber-300'
                            : b.creditAmount > 0
                            ? 'text-amber-700'
                            : 'text-emerald-700'
                        }`}
                      >
                        {b.creditAmount > 0 ? `Due ${formatINR(b.creditAmount)}` : b.paymentMethod.toUpperCase()}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right: Invoice Detail & Share */}
        <div className="lg:col-span-7">
          {activeBill ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4">
                <div>
                  <div className="text-xs font-mono text-slate-500 tabular-nums">
                    {activeBill.billNumber} · {formatDateTime(activeBill.createdAt)}
                  </div>
                  <h2 className="font-display text-xl font-bold text-slate-900 mt-1">
                    {activeBill.customerName}
                  </h2>
                  <div className="text-xs text-slate-500 mt-0.5">
                    Billed by {activeBill.createdByStaffName}
                    {activeBill.customerPhone ? ` · ${activeBill.customerPhone}` : ''}
                  </div>
                </div>

                <div className="flex flex-wrap gap-2 no-print">
                  <button
                    onClick={() => openEditComposer(activeBill)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-100 min-h-[40px]"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>Edit Bill</span>
                  </button>
                  <button
                    onClick={() => void downloadBillAsImage(activeBill, snapshot.shopProfile)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-100 min-h-[40px]"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>PNG</span>
                  </button>
                  <button
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-100 min-h-[40px]"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>Print / PDF</span>
                  </button>
                  <button
                    onClick={() => void handleOpenQr(activeBill)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-100 min-h-[40px]"
                  >
                    <QrCode className="w-3.5 h-3.5" />
                    <span>Transfer QR</span>
                  </button>
                </div>
              </div>

              {/* Line Items Table */}
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs text-slate-500 text-left">
                      <th className="pb-2 font-semibold">Item</th>
                      <th className="pb-2 font-semibold text-right">Qty</th>
                      <th className="pb-2 font-semibold text-right">Rate</th>
                      <th className="pb-2 font-semibold text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {activeBill.items.map((item, idx) => (
                      <tr key={idx}>
                        <td className="py-2.5 font-medium text-slate-900">{item.productName}</td>
                        <td className="py-2.5 text-right text-slate-600 font-mono tabular-nums">
                          {item.quantity} {item.unit}
                        </td>
                        <td className="py-2.5 text-right text-slate-600 font-mono tabular-nums">
                          {formatINR(item.unitPrice)}
                        </td>
                        <td className="py-2.5 text-right font-semibold text-slate-900 font-mono tabular-nums">
                          {formatINR(item.total)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Totals Breakdown */}
              <div className="bg-slate-50 rounded-2xl p-4 space-y-2 text-sm tabular-nums">
                <div className="flex justify-between text-slate-600">
                  <span>Subtotal</span>
                  <span className="font-mono">{formatINR(activeBill.subtotal)}</span>
                </div>
                {activeBill.discount > 0 && (
                  <div className="flex justify-between text-emerald-700">
                    <span>Discount</span>
                    <span className="font-mono">-{formatINR(activeBill.discount)}</span>
                  </div>
                )}
                <div className="flex justify-between text-base font-bold text-slate-900 pt-2 border-t border-slate-200">
                  <span>Grand Total</span>
                  <span className="font-mono">{formatINR(activeBill.grandTotal)}</span>
                </div>
                <div className="flex justify-between text-emerald-700 text-xs font-medium">
                  <span>Paid ({activeBill.paymentMethod.toUpperCase()})</span>
                  <span className="font-mono">{formatINR(activeBill.paidAmount)}</span>
                </div>
                {activeBill.creditAmount > 0 && (
                  <div className="flex justify-between text-amber-700 text-xs font-semibold">
                    <span>Udhaar Balance Added</span>
                    <span className="font-mono">{formatINR(activeBill.creditAmount)}</span>
                  </div>
                )}
              </div>

              {/* Audit Edit History */}
              {activeBill.editHistory.length > 0 && (
                <div className="border-t border-slate-200 pt-4 space-y-2">
                  <div className="text-xs font-semibold text-slate-500">Edit Audit History</div>
                  {activeBill.editHistory.map((h, i) => (
                    <div key={i} className="text-xs text-slate-600 flex justify-between gap-2">
                      <span>
                        {h.editedBy}: {h.summary}
                      </span>
                      <span className="font-mono tabular-nums">
                        {formatINR(h.prevTotal)} → {formatINR(h.newTotal)}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {/* WhatsApp Share CTA */}
              <div className="flex flex-wrap gap-3 pt-1 no-print">
                <a
                  href={getWhatsAppShareUrl(
                    buildWhatsAppBillText(activeBill, snapshot.shopProfile),
                    activeBill.customerPhone
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 min-w-[200px] h-11 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold flex items-center justify-center gap-2"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>Send Bill on WhatsApp</span>
                </a>
                <button
                  onClick={() => downloadJsonFile(`${activeBill.billNumber}.json`, activeBill)}
                  className="h-11 px-4 rounded-xl border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-100"
                >
                  Export File
                </button>
              </div>
            </div>
          ) : (
            <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center text-sm text-slate-500">
              Select a bill or create a new one to view invoice details.
            </div>
          )}
        </div>
      </div>

      {/* Create / Edit Bill Modal */}
      {composerOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleSaveBill}
            className="w-full max-w-2xl bg-white rounded-3xl border border-slate-200 p-6 space-y-5 my-8"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-slate-900">
                {editingBillId ? 'Edit Bill (Recalculates Stock & Ledger)' : 'Create New Bill'}
              </h2>
              <button
                type="button"
                onClick={() => setComposerOpen(false)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium text-slate-600">Customer Name</label>
                <input
                  type="text"
                  list="customer-suggestions"
                  value={customerName}
                  onChange={(e) => {
                    const val = e.target.value;
                    setCustomerName(val);
                    const match = snapshot.customers.find(
                      (c) => c.name.toLowerCase() === val.toLowerCase()
                    );
                    if (match) setCustomerPhone(match.phone);
                  }}
                  className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm mt-1"
                  required
                />
                <datalist id="customer-suggestions">
                  <option value="Walk-in Customer" />
                  {snapshot.customers.map((c) => (
                    <option key={c.id} value={c.name} />
                  ))}
                </datalist>
              </div>
              <div>
                <label className="text-xs font-medium text-slate-600">WhatsApp Phone (Optional)</label>
                <input
                  type="tel"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm font-mono mt-1"
                />
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-700">Line Items</label>
                <button
                  type="button"
                  onClick={() => {
                    const p = snapshot.products[0];
                    setItems((prev) => [
                      ...prev,
                      {
                        productId: p?.id || '',
                        productName: p?.name || '',
                        quantity: 1,
                        unit: p?.unit || 'Pc',
                        unitPrice: p?.sellingPrice || 0,
                        total: p?.sellingPrice || 0,
                      },
                    ]);
                  }}
                  className="text-xs font-semibold text-amber-700 hover:text-amber-800 inline-flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Row</span>
                </button>
              </div>

              <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                {items.map((item, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                    <select
                      value={item.productId}
                      onChange={(e) => {
                        const prod = snapshot.products.find((p) => p.id === e.target.value);
                        if (!prod) return;
                        setItems((prev) =>
                          prev.map((it, i) =>
                            i === idx
                              ? {
                                  ...it,
                                  productId: prod.id,
                                  productName: prod.name,
                                  unit: prod.unit,
                                  unitPrice: prod.sellingPrice,
                                  total: it.quantity * prod.sellingPrice,
                                }
                              : it
                          )
                        );
                      }}
                      className="col-span-5 h-10 px-2.5 rounded-xl border border-slate-300 text-sm bg-white"
                    >
                      {snapshot.products.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} (₹{p.sellingPrice})
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      min={0.1}
                      step="any"
                      value={item.quantity}
                      onChange={(e) => {
                        const q = Math.max(0, Number(e.target.value) || 0);
                        setItems((prev) =>
                          prev.map((it, i) => (i === idx ? { ...it, quantity: q, total: q * it.unitPrice } : it))
                        );
                      }}
                      className="col-span-3 h-10 px-2.5 rounded-xl border border-slate-300 text-sm font-mono tabular-nums"
                    />
                    <input
                      type="number"
                      min={0}
                      step="any"
                      value={item.unitPrice}
                      onChange={(e) => {
                        const pr = Math.max(0, Number(e.target.value) || 0);
                        setItems((prev) =>
                          prev.map((it, i) => (i === idx ? { ...it, unitPrice: pr, total: it.quantity * pr } : it))
                        );
                      }}
                      className="col-span-3 h-10 px-2.5 rounded-xl border border-slate-300 text-sm font-mono tabular-nums"
                    />
                    <button
                      type="button"
                      onClick={() => setItems((prev) => prev.filter((_, i) => i !== idx))}
                      className="col-span-1 h-10 flex items-center justify-center text-slate-400 hover:text-red-600"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="text-xs font-medium text-slate-600">Payment</label>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                  className="w-full h-10 px-2.5 rounded-xl border border-slate-300 text-sm bg-white mt-1"
                >
                  <option value="cash">Full Cash</option>
                  <option value="upi">Full UPI</option>
                  <option value="split">Split / Partial</option>
                  <option value="credit">Full Udhaar</option>
                </select>
              </div>
              <div>
                <label className="text-xs font-medium text-slate-600">Discount ₹</label>
                <input
                  type="number"
                  min={0}
                  value={discount}
                  onChange={(e) => setDiscount(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full h-10 px-2.5 rounded-xl border border-slate-300 text-sm font-mono mt-1"
                />
              </div>
              {paymentMethod === 'split' && (
                <>
                  <div>
                    <label className="text-xs font-medium text-slate-600">Cash ₹</label>
                    <input
                      type="number"
                      min={0}
                      value={cashPaid}
                      onChange={(e) => setCashPaid(Math.max(0, Number(e.target.value) || 0))}
                      className="w-full h-10 px-2.5 rounded-xl border border-slate-300 text-sm font-mono mt-1"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-medium text-slate-600">UPI ₹</label>
                    <input
                      type="number"
                      min={0}
                      value={upiPaid}
                      onChange={(e) => setUpiPaid(Math.max(0, Number(e.target.value) || 0))}
                      className="w-full h-10 px-2.5 rounded-xl border border-slate-300 text-sm font-mono mt-1"
                    />
                  </div>
                </>
              )}
            </div>

            {editingBillId && (
              <div>
                <label className="text-xs font-medium text-slate-600">Edit Reason (Audit Trail)</label>
                <input
                  type="text"
                  value={editReason}
                  onChange={(e) => setEditReason(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm mt-1"
                  required
                />
              </div>
            )}

            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 flex items-center justify-between text-sm tabular-nums">
              <div>
                <div className="text-xs text-slate-500">Grand Total</div>
                <div className="text-xl font-bold font-mono text-slate-900">
                  {formatINR(totals.grandTotal)}
                </div>
              </div>
              <div className="text-right">
                <div className="text-emerald-700 font-medium">Paid: {formatINR(totals.paidAmount)}</div>
                <div className="text-amber-700 font-semibold">Udhaar: {formatINR(totals.creditAmount)}</div>
              </div>
            </div>

            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => setComposerOpen(false)}
                className="flex-1 h-11 rounded-xl border border-slate-300 text-sm font-medium text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="flex-1 h-11 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-2"
              >
                <Check className="w-4 h-4" />
                <span>{editingBillId ? 'Confirm Bill Edit' : 'Confirm & Save Bill'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* QR Transfer Modal */}
      {qrModalData && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-white rounded-3xl border border-slate-200 p-6 text-center space-y-4">
            <h3 className="font-display text-lg font-bold text-slate-900">
              Transfer {qrModalData.bill.billNumber}
            </h3>
            <p className="text-xs text-slate-500">
              Scan this QR or copy the bill transfer file to move this bill to another device.
            </p>
            <img
              src={qrModalData.qrUrl}
              alt="Bill QR Code"
              referrerPolicy="no-referrer"
              className="mx-auto w-52 h-52 rounded-xl border border-slate-200"
            />
            <div className="flex gap-2">
              <button
                onClick={() => {
                  void navigator.clipboard.writeText(JSON.stringify(qrModalData.bill));
                  showToast('Copied bill payload to clipboard.');
                }}
                className="flex-1 h-11 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700"
              >
                Copy Payload
              </button>
              <button
                onClick={() => setQrModalData(null)}
                className="flex-1 h-11 rounded-xl bg-slate-900 text-white text-xs font-semibold"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Import Bill Modal */}
      {importModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white rounded-3xl border border-slate-200 p-6 space-y-4">
            <h3 className="font-display text-lg font-bold text-slate-900">Import Transferred Bill</h3>
            <p className="text-xs text-slate-500">
              Paste a transferred bill JSON payload or upload a `.json` bill file. Duplicate bill numbers are automatically blocked.
            </p>
            <textarea
              rows={5}
              value={importText}
              onChange={(e) => setImportText(e.target.value)}
              placeholder='{"billNumber":"BB-1010", ...}'
              className="w-full p-3 rounded-xl border border-slate-300 text-xs font-mono"
            />
            <input
              type="file"
              accept=".json,application/json"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                const reader = new FileReader();
                reader.onload = () => setImportText(String(reader.result || ''));
                reader.readAsText(file);
              }}
              className="text-xs text-slate-600"
            />
            <div className="flex gap-2">
              <button
                onClick={() => setImportModalOpen(false)}
                className="flex-1 h-11 rounded-xl border border-slate-300 text-sm font-medium text-slate-700"
              >
                Cancel
              </button>
              <button
                onClick={() => void handleImportBill()}
                className="flex-1 h-11 rounded-xl bg-slate-900 text-white text-sm font-semibold"
              >
                Import Bill
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
