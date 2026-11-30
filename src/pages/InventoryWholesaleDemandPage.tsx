import React, { useState } from 'react';
import {
  AlertTriangle,
  Camera,
  Check,
  MessageCircle,
  Package,
  Plus,
  RefreshCw,
  Search,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react';
import { useShop } from '../context/ShopContext';
import {
  analyzeInventoryAlerts,
  detectWholesalePriceChanges,
  formatDateTime,
  formatINR,
} from '../lib/businessEngine';
import { buildDemandListText, getWhatsAppShareUrl } from '../lib/shareUtils';
import type { Product } from '../types';

export const InventoryWholesaleDemandPage: React.FC = () => {
  const {
    snapshot,
    activePage,
    setActivePage,
    saveProduct,
    adjustStock,
    recordWholesalePurchase,
    refreshDemandList,
    toggleDemandCheck,
    addCustomDemandItem,
    showToast,
  } = useShop();

  const [search, setSearch] = useState('');
  const [invFilter, setInvFilter] = useState<'all' | 'low' | 'expiring' | 'batches'>('all');

  // Product modal
  const [prodModalOpen, setProdModalOpen] = useState(false);
  const [editingProd, setEditingProd] = useState<Product | null>(null);
  const [pName, setPName] = useState('');
  const [pAliases, setPAliases] = useState('');
  const [pUnit, setPUnit] = useState('Pc');
  const [pPurchase, setPPurchase] = useState('0');
  const [pSelling, setPSelling] = useState('0');
  const [pStock, setPStock] = useState('0');
  const [pThresh, setPThresh] = useState('5');
  const [pSupplier, setPSupplier] = useState('');

  // Stock adjust modal
  const [adjustTarget, setAdjustTarget] = useState<Product | null>(null);
  const [adjustDelta, setAdjustDelta] = useState('-1');
  const [adjustType, setAdjustType] = useState<'adjustment' | 'wastage'>('wastage');
  const [adjustNote, setAdjustNote] = useState('');

  // Wholesale bill composer & Gemini scanner
  const [wbOpen, setWbOpen] = useState(false);
  const [wbSupplier, setWbSupplier] = useState('');
  const [wbInvoice, setWbInvoice] = useState('');
  const [wbDate, setWbDate] = useState(new Date().toISOString().slice(0, 10));
  const [wbRawText, setWbRawText] = useState('');
  const [scanningBill, setScanningBill] = useState(false);
  const [wbItems, setWbItems] = useState<
    Array<{
      productId?: string;
      productName: string;
      quantity: number;
      unit: string;
      purchasePrice: number;
      batchNo: string;
      expiryDate: string;
    }>
  >([]);

  // Custom demand item
  const [demName, setDemName] = useState('');
  const [demQty, setDemQty] = useState('5');
  const [demUnit, setDemUnit] = useState('Pc');
  const [demSupplier, setDemSupplier] = useState('');

  if (!snapshot) return null;

  const alerts = analyzeInventoryAlerts(snapshot.products, snapshot.batches, snapshot.bills);
  const priceAlerts = detectWholesalePriceChanges(snapshot.wholesaleBills);

  const filteredProducts = snapshot.products.filter((p) => {
    const q = search.trim().toLowerCase();
    const matches =
      !q ||
      p.name.toLowerCase().includes(q) ||
      p.aliases.some((a) => a.toLowerCase().includes(q)) ||
      p.supplierName.toLowerCase().includes(q);
    if (!matches) return false;
    if (invFilter === 'low') return p.stockQty <= p.lowStockThreshold;
    return true;
  });

  const openProdForm = (prod?: Product) => {
    setEditingProd(prod || null);
    setPName(prod?.name || '');
    setPAliases(prod?.aliases.join(', ') || '');
    setPUnit(prod?.unit || 'Pc');
    setPPurchase(String(prod?.purchasePrice ?? ''));
    setPSelling(String(prod?.sellingPrice ?? ''));
    setPStock(String(prod?.stockQty ?? '0'));
    setPThresh(String(prod?.lowStockThreshold ?? '5'));
    setPSupplier(prod?.supplierName || '');
    setProdModalOpen(true);
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    await saveProduct({
      id: editingProd?.id,
      name: pName.trim(),
      aliases: pAliases
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      sku: editingProd?.sku || `SKU-${Date.now().toString().slice(-4)}`,
      category: editingProd?.category || 'General',
      unit: pUnit.trim() || 'Pc',
      purchasePrice: Math.max(0, Number(pPurchase) || 0),
      sellingPrice: Math.max(0, Number(pSelling) || 0),
      stockQty: Math.max(0, Number(pStock) || 0),
      lowStockThreshold: Math.max(0, Number(pThresh) || 5),
      supplierName: pSupplier.trim(),
      storefrontVisible: editingProd?.storefrontVisible ?? true,
    });
    setProdModalOpen(false);
  };

  const handleScanBill = async (file?: File) => {
    setScanningBill(true);
    try {
      let imageBase64 = '';
      let mimeType = 'image/jpeg';
      if (file) {
        mimeType = file.type || 'image/jpeg';
        imageBase64 = await new Promise<string>((resolve) => {
          const reader = new FileReader();
          reader.onloadend = () => resolve(String(reader.result || '').split(',')[1] || '');
          reader.readAsDataURL(file);
        });
      }
      const res = await fetch('/api/ai/scan-wholesale-bill', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64,
          mimeType,
          rawText: wbRawText,
          catalogSummary: snapshot.products.map((p) => ({
            id: p.id,
            name: p.name,
            unit: p.unit,
            purchasePrice: p.purchasePrice,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || 'Could not extract wholesale bill.');
        return;
      }
      if (data.supplierName) setWbSupplier(data.supplierName);
      if (data.invoiceNo) setWbInvoice(data.invoiceNo);
      if (data.billDate) setWbDate(data.billDate);
      if (Array.isArray(data.items)) {
        setWbItems(
          data.items.map((i: Record<string, unknown>) => ({
            productId: String(i.matchedProductId || ''),
            productName: String(i.productName || ''),
            quantity: Number(i.quantity) || 1,
            unit: String(i.unit || 'Pc'),
            purchasePrice: Number(i.purchasePrice) || 0,
            batchNo: String(i.batchNo || ''),
            expiryDate: String(i.expiryDate || ''),
          }))
        );
        showToast(`Extracted ${data.items.length} line item(s) for your review.`);
      }
    } catch {
      showToast('Wholesale scan failed. Check connection or enter items manually.');
    } finally {
      setScanningBill(false);
    }
  };

  const handleSaveWholesale = async (e: React.FormEvent) => {
    e.preventDefault();
    if (wbItems.length === 0) {
      showToast('Add at least one wholesale item.');
      return;
    }
    await recordWholesalePurchase({
      supplierName: wbSupplier,
      invoiceNo: wbInvoice,
      billDate: wbDate,
      items: wbItems,
    });
    setWbOpen(false);
    setWbItems([]);
    setWbRawText('');
  };

  return (
    <div className="space-y-6">
      {/* Header + Tabs */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">
            {activePage === 'wholesale'
              ? 'Wholesale Intelligence'
              : activePage === 'demand'
              ? 'Automated Demand List'
              : 'Inventory & Batch Expiry'}
          </h1>
          <p className="text-sm text-slate-500">
            {snapshot.products.length} products · {alerts.lowStock.length} low stock ·{' '}
            {alerts.expiredBatches.length + alerts.expiringSoonBatches.length} expiry alerts
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-xl">
            {(
              [
                { id: 'inventory', label: 'Inventory' },
                { id: 'wholesale', label: 'Wholesale' },
                { id: 'demand', label: 'Demand List' },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                onClick={() => setActivePage(t.id)}
                className={`px-3.5 py-2 rounded-lg text-xs font-semibold min-h-[36px] whitespace-nowrap ${
                  activePage === t.id
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {activePage === 'inventory' && (
            <button
              onClick={() => openProdForm()}
              className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs sm:text-sm font-semibold min-h-[40px] inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>Add Product</span>
            </button>
          )}
          {activePage === 'wholesale' && (
            <button
              onClick={() => {
                setWbItems([
                  {
                    productId: snapshot.products[0]?.id || '',
                    productName: snapshot.products[0]?.name || '',
                    quantity: 10,
                    unit: snapshot.products[0]?.unit || 'Pc',
                    purchasePrice: snapshot.products[0]?.purchasePrice || 0,
                    batchNo: '',
                    expiryDate: '',
                  },
                ]);
                setWbOpen(true);
              }}
              className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs sm:text-sm font-semibold min-h-[40px] inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>Record / Scan Bill</span>
            </button>
          )}
        </div>
      </div>

      {/* INVENTORY PAGE */}
      {activePage === 'inventory' && (
        <div className="space-y-5">
          {/* Alert Highlights */}
          {(alerts.expiredBatches.length > 0 || alerts.fastMovingProducts.length > 0) && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {alerts.expiredBatches.length > 0 && (
                <div className="p-4 rounded-2xl bg-red-50 border border-red-200 space-y-1">
                  <div className="text-xs font-bold text-red-800 inline-flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4" />
                    <span>Expired Batches ({alerts.expiredBatches.length})</span>
                  </div>
                  <div className="text-sm text-red-900">
                    {alerts.expiredBatches
                      .map((b) => `${b.productName} (Batch ${b.batchNo} · Exp ${b.expiryDate})`)
                      .join(', ')}
                  </div>
                </div>
              )}
              {alerts.fastMovingProducts.length > 0 && (
                <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 space-y-1">
                  <div className="text-xs font-bold text-amber-800 inline-flex items-center gap-1.5">
                    <TrendingUp className="w-4 h-4" />
                    <span>Selling Fast (Last 3 Days)</span>
                  </div>
                  <div className="text-sm text-amber-900">
                    {alerts.fastMovingProducts
                      .slice(0, 3)
                      .map((f) => `${f.product.name} (${f.recentUnits} ${f.product.unit})`)
                      .join(' · ')}
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search products, Hindi aliases (tel, cheeni), or supplier…"
                className="w-full h-11 pl-10 pr-4 rounded-xl border border-slate-300 bg-white text-sm"
              />
            </div>
            <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-xl self-start">
              {(
                [
                  { id: 'all', label: 'All Items' },
                  { id: 'low', label: `Low Stock (${alerts.lowStock.length})` },
                  { id: 'expiring', label: 'Expiry Alerts' },
                  { id: 'batches', label: 'All Batches' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  onClick={() => setInvFilter(f.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium min-h-[36px] whitespace-nowrap ${
                    invFilter === f.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {invFilter === 'expiring' || invFilter === 'batches' ? (
            <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500 text-left">
                  <tr>
                    <th className="py-3 px-4 font-semibold">Product</th>
                    <th className="py-3 px-4 font-semibold">Batch No</th>
                    <th className="py-3 px-4 font-semibold">Expiry Date</th>
                    <th className="py-3 px-4 font-semibold">Supplier</th>
                    <th className="py-3 px-4 font-semibold text-right">Qty</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(invFilter === 'expiring'
                    ? [...alerts.expiredBatches, ...alerts.expiringSoonBatches]
                    : snapshot.batches
                  ).map((b) => {
                    const expired = b.expiryDate && new Date(b.expiryDate) <= new Date();
                    return (
                      <tr key={b.id}>
                        <td className="py-3 px-4 font-semibold text-slate-900">{b.productName}</td>
                        <td className="py-3 px-4 font-mono text-xs text-slate-600">{b.batchNo}</td>
                        <td
                          className={`py-3 px-4 font-mono text-xs tabular-nums font-semibold ${
                            expired ? 'text-red-600' : 'text-amber-700'
                          }`}
                        >
                          {b.expiryDate || 'No expiry'}
                          {expired ? ' (Expired)' : ''}
                        </td>
                        <td className="py-3 px-4 text-slate-600">{b.supplierName}</td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums">{b.quantity}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500 text-left">
                    <tr>
                      <th className="py-3 px-4 font-semibold">Product</th>
                      <th className="py-3 px-4 font-semibold text-right">Buy Price</th>
                      <th className="py-3 px-4 font-semibold text-right">Sell Price</th>
                      <th className="py-3 px-4 font-semibold text-right">Stock</th>
                      <th className="py-3 px-4 font-semibold">Supplier</th>
                      <th className="py-3 px-4 font-semibold text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredProducts.map((p) => {
                      const isLow = p.stockQty <= p.lowStockThreshold;
                      return (
                        <tr key={p.id} className="hover:bg-slate-50">
                          <td className="py-3 px-4">
                            <div className="font-semibold text-slate-900">{p.name}</div>
                            <div className="text-xs text-slate-500">
                              {p.category} · Aliases: {p.aliases.slice(0, 3).join(', ') || '—'}
                            </div>
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600">
                            {formatINR(p.purchasePrice)}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                            {formatINR(p.sellingPrice)}
                          </td>
                          <td
                            className={`py-3 px-4 text-right font-mono tabular-nums font-bold ${
                              isLow ? 'text-red-600' : 'text-emerald-700'
                            }`}
                          >
                            {p.stockQty} {p.unit}
                            {isLow ? ' (Low)' : ''}
                          </td>
                          <td className="py-3 px-4 text-xs text-slate-600">{p.supplierName || '—'}</td>
                          <td className="py-3 px-4 text-right whitespace-nowrap space-x-2">
                            <button
                              onClick={() => {
                                setAdjustTarget(p);
                                setAdjustDelta('-1');
                                setAdjustType('wastage');
                                setAdjustNote('Damaged / Expired');
                              }}
                              className="text-xs font-medium text-amber-700 hover:underline"
                            >
                              Adjust
                            </button>
                            <button
                              onClick={() => openProdForm(p)}
                              className="text-xs font-medium text-slate-700 hover:underline"
                            >
                              Edit
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* WHOLESALE PAGE */}
      {activePage === 'wholesale' && (
        <div className="space-y-6">
          {priceAlerts.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
              <h2 className="font-display text-base font-bold text-slate-900">
                Detected Wholesale Price Changes
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {priceAlerts.map((pa, i) => (
                  <div
                    key={i}
                    className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-start gap-2.5">
                      {pa.deltaPct > 0 ? (
                        <TrendingUp className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                      ) : (
                        <TrendingDown className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      )}
                      <div>
                        <div className="text-sm font-semibold text-slate-900">{pa.productName}</div>
                        <div className="text-xs text-slate-500">
                          {pa.supplierName} · {pa.billDate}
                        </div>
                      </div>
                    </div>
                    <div className="text-right font-mono tabular-nums">
                      <div
                        className={`text-sm font-bold ${
                          pa.deltaPct > 0 ? 'text-red-600' : 'text-emerald-700'
                        }`}
                      >
                        {pa.deltaPct > 0 ? `+${pa.deltaPct}%` : `${pa.deltaPct}%`}
                      </div>
                      <div className="text-xs text-slate-500">
                        {formatINR(pa.prevPrice)} → {formatINR(pa.newPrice)}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
            <h2 className="font-display text-base font-bold text-slate-900">Recorded Wholesale Bills</h2>
            {snapshot.wholesaleBills.length === 0 ? (
              <div className="py-10 text-center text-sm text-slate-500">
                No wholesale bills recorded yet. Scan or record your first supplier bill.
              </div>
            ) : (
              <div className="space-y-3">
                {snapshot.wholesaleBills.map((wb) => (
                  <div key={wb.id} className="p-4 rounded-2xl border border-slate-200 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-sm font-bold text-slate-900">{wb.supplierName}</div>
                        <div className="text-xs text-slate-500 font-mono tabular-nums">
                          Invoice {wb.invoiceNo} · {wb.billDate} · {wb.items.length} items
                        </div>
                      </div>
                      <div className="text-base font-bold font-mono tabular-nums text-slate-900">
                        {formatINR(wb.totalAmount)}
                      </div>
                    </div>
                    <div className="divide-y divide-slate-100 text-xs">
                      {wb.items.map((item, idx) => (
                        <div key={idx} className="py-1.5 flex items-center justify-between gap-2">
                          <span className="text-slate-700 font-medium">
                            {item.productName} × {item.quantity} {item.unit}
                          </span>
                          <span className="font-mono tabular-nums text-slate-600">
                            {formatINR(item.purchasePrice)}/{item.unit}
                            {item.priceDeltaPct !== 0 && (
                              <span
                                className={
                                  item.priceDeltaPct > 0 ? ' text-red-600 ml-2' : ' text-emerald-700 ml-2'
                                }
                              >
                                ({item.priceDeltaPct > 0 ? '+' : ''}
                                {item.priceDeltaPct}%)
                              </span>
                            )}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* DEMAND LIST PAGE */}
      {activePage === 'demand' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              onClick={() => void refreshDemandList()}
              className="h-11 px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-sm font-medium inline-flex items-center gap-2"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Recalculate From Stock & Sales</span>
            </button>
            <a
              href={getWhatsAppShareUrl(buildDemandListText(snapshot.demandList, snapshot.shopProfile))}
              target="_blank"
              rel="noopener noreferrer"
              className="h-11 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold inline-flex items-center gap-2"
            >
              <MessageCircle className="w-4 h-4" />
              <span>Share Shopping Plan on WhatsApp</span>
            </a>
          </div>

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!demName.trim()) return;
              await addCustomDemandItem(demName, Number(demQty) || 1, demUnit, demSupplier);
              setDemName('');
            }}
            className="bg-white border border-slate-200 rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-12 gap-2.5"
          >
            <input
              type="text"
              value={demName}
              onChange={(e) => setDemName(e.target.value)}
              placeholder="Add item to demand list (e.g. Mustard Oil 1L)"
              className="sm:col-span-5 h-10 px-3 rounded-xl border border-slate-300 text-sm"
            />
            <input
              type="number"
              min={1}
              value={demQty}
              onChange={(e) => setDemQty(e.target.value)}
              className="sm:col-span-2 h-10 px-3 rounded-xl border border-slate-300 text-sm font-mono"
            />
            <input
              type="text"
              value={demUnit}
              onChange={(e) => setDemUnit(e.target.value)}
              placeholder="Unit"
              className="sm:col-span-2 h-10 px-3 rounded-xl border border-slate-300 text-sm"
            />
            <button
              type="submit"
              className="sm:col-span-3 h-10 rounded-xl bg-slate-900 text-white text-sm font-semibold"
            >
              Add Item
            </button>
          </form>

          <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
            {snapshot.demandList.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-500">
                No low-stock or high-velocity items right now.
              </div>
            ) : (
              snapshot.demandList.map((d) => (
                <label
                  key={d.id}
                  className="p-4 flex items-center justify-between gap-4 cursor-pointer hover:bg-slate-50"
                >
                  <div className="flex items-start gap-3">
                    <input
                      type="checkbox"
                      checked={d.checked}
                      onChange={() => void toggleDemandCheck(d.id)}
                      className="mt-1 h-4 w-4 accent-slate-900"
                    />
                    <div className={d.checked ? 'line-through text-slate-400' : ''}>
                      <div className="text-sm font-semibold text-slate-900">
                        {d.productName} — {d.suggestedQty} {d.unit}
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        Priority: {d.priority} · {d.supplierName} · {d.reason}
                      </div>
                    </div>
                  </div>
                  <div className="text-right font-mono text-sm font-semibold tabular-nums text-slate-900 shrink-0">
                    {d.estimatedCost > 0 ? formatINR(d.estimatedCost) : '—'}
                  </div>
                </label>
              ))
            )}
          </div>
        </div>
      )}

      {/* Product Modal */}
      {prodModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveProduct}
            className="w-full max-w-md bg-white rounded-3xl border border-slate-200 p-6 space-y-3.5"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-slate-900">
                {editingProd ? 'Edit Product' : 'Add Product'}
              </h3>
              <button type="button" onClick={() => setProdModalOpen(false)}>
                <X className="w-4 h-4 text-slate-500" />
              </button>
            </div>
            <input
              type="text"
              required
              value={pName}
              onChange={(e) => setPName(e.target.value)}
              placeholder="Product Name"
              className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm"
            />
            <input
              type="text"
              value={pAliases}
              onChange={(e) => setPAliases(e.target.value)}
              placeholder="Voice aliases (comma separated: tel, oil)"
              className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm"
            />
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="text-[11px] text-slate-500">Unit</label>
                <input
                  type="text"
                  value={pUnit}
                  onChange={(e) => setPUnit(e.target.value)}
                  className="w-full h-10 px-2.5 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="text-[11px] text-slate-500">Buy ₹</label>
                <input
                  type="number"
                  step="any"
                  value={pPurchase}
                  onChange={(e) => setPPurchase(e.target.value)}
                  className="w-full h-10 px-2.5 rounded-xl border border-slate-300 text-sm font-mono"
                />
              </div>
              <div>
                <label className="text-[11px] text-slate-500">Sell ₹</label>
                <input
                  type="number"
                  step="any"
                  value={pSelling}
                  onChange={(e) => setPSelling(e.target.value)}
                  className="w-full h-10 px-2.5 rounded-xl border border-slate-300 text-sm font-mono"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[11px] text-slate-500">Current Stock</label>
                <input
                  type="number"
                  step="any"
                  value={pStock}
                  onChange={(e) => setPStock(e.target.value)}
                  className="w-full h-10 px-2.5 rounded-xl border border-slate-300 text-sm font-mono"
                />
              </div>
              <div>
                <label className="text-[11px] text-slate-500">Low Alert At</label>
                <input
                  type="number"
                  step="any"
                  value={pThresh}
                  onChange={(e) => setPThresh(e.target.value)}
                  className="w-full h-10 px-2.5 rounded-xl border border-slate-300 text-sm font-mono"
                />
              </div>
            </div>
            <input
              type="text"
              value={pSupplier}
              onChange={(e) => setPSupplier(e.target.value)}
              placeholder="Primary Supplier Name"
              className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm"
            />
            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => setProdModalOpen(false)}
                className="flex-1 h-11 rounded-xl border border-slate-300 text-sm font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="flex-1 h-11 rounded-xl bg-slate-900 text-white text-sm font-semibold"
              >
                Save Product
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Stock Adjustment / Wastage Modal */}
      {adjustTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await adjustStock(adjustTarget.id, Number(adjustDelta) || 0, adjustType, adjustNote);
              setAdjustTarget(null);
            }}
            className="w-full max-w-sm bg-white rounded-3xl border border-slate-200 p-6 space-y-4"
          >
            <h3 className="font-display text-lg font-bold text-slate-900">
              Stock Adjustment · {adjustTarget.name}
            </h3>
            <select
              value={adjustType}
              onChange={(e) => setAdjustType(e.target.value as 'adjustment' | 'wastage')}
              className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm bg-white"
            >
              <option value="wastage">Wastage / Expired Removal</option>
              <option value="adjustment">Manual Stock Count Correction</option>
            </select>
            <div>
              <label className="text-xs text-slate-600">Quantity Change (negative to deduct)</label>
              <input
                type="number"
                step="any"
                value={adjustDelta}
                onChange={(e) => setAdjustDelta(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm font-mono mt-1"
              />
            </div>
            <input
              type="text"
              value={adjustNote}
              onChange={(e) => setAdjustNote(e.target.value)}
              placeholder="Reason"
              className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm"
              required
            />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setAdjustTarget(null)}
                className="flex-1 h-10 rounded-xl border border-slate-300 text-sm"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="flex-1 h-10 rounded-xl bg-slate-900 text-white text-sm font-semibold"
              >
                Save Stock
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Wholesale Bill Scan & Entry Modal */}
      {wbOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleSaveWholesale}
            className="w-full max-w-2xl bg-white rounded-3xl border border-slate-200 p-6 space-y-4 my-8"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-slate-900">
                Record or AI-Scan Wholesale Bill
              </h3>
              <button type="button" onClick={() => setWbOpen(false)}>
                <X className="w-4 h-4 text-slate-500" />
              </button>
            </div>

            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
              <div className="text-xs font-semibold text-slate-700">
                AI Bill Extraction (Upload Photo or Paste Bill Text)
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white border border-slate-300 text-xs font-semibold text-slate-700 cursor-pointer hover:bg-slate-100">
                  <Camera className="w-4 h-4" />
                  <span>{scanningBill ? 'Extracting…' : 'Upload Bill Image'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleScanBill(f);
                    }}
                  />
                </label>
                <button
                  type="button"
                  disabled={scanningBill || !wbRawText.trim()}
                  onClick={() => void handleScanBill()}
                  className="px-4 py-2 rounded-xl bg-amber-600 text-white text-xs font-semibold disabled:opacity-40"
                >
                  Extract From Text
                </button>
              </div>
              <textarea
                rows={2}
                value={wbRawText}
                onChange={(e) => setWbRawText(e.target.value)}
                placeholder="Or paste supplier bill text: e.g. Mahalaxmi Traders, 12 Ltr Fortune Oil @132, 20 kg Sugar @40"
                className="w-full p-2.5 rounded-xl border border-slate-300 text-xs bg-white"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <input
                type="text"
                required
                value={wbSupplier}
                onChange={(e) => setWbSupplier(e.target.value)}
                placeholder="Supplier Name"
                className="h-10 px-3 rounded-xl border border-slate-300 text-sm"
              />
              <input
                type="text"
                value={wbInvoice}
                onChange={(e) => setWbInvoice(e.target.value)}
                placeholder="Invoice No"
                className="h-10 px-3 rounded-xl border border-slate-300 text-sm font-mono"
              />
              <input
                type="date"
                value={wbDate}
                onChange={(e) => setWbDate(e.target.value)}
                className="h-10 px-3 rounded-xl border border-slate-300 text-sm font-mono"
              />
            </div>

            <div className="space-y-2 max-h-56 overflow-y-auto">
              {wbItems.map((it, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                  <input
                    type="text"
                    value={it.productName}
                    onChange={(e) =>
                      setWbItems((prev) =>
                        prev.map((row, i) => (i === idx ? { ...row, productName: e.target.value } : row))
                      )
                    }
                    placeholder="Product"
                    className="col-span-4 h-9 px-2.5 rounded-lg border border-slate-300 text-xs"
                  />
                  <input
                    type="number"
                    min={1}
                    value={it.quantity}
                    onChange={(e) =>
                      setWbItems((prev) =>
                        prev.map((row, i) =>
                          i === idx ? { ...row, quantity: Number(e.target.value) || 0 } : row
                        )
                      )
                    }
                    placeholder="Qty"
                    className="col-span-2 h-9 px-2 rounded-lg border border-slate-300 text-xs font-mono"
                  />
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={it.purchasePrice}
                    onChange={(e) =>
                      setWbItems((prev) =>
                        prev.map((row, i) =>
                          i === idx ? { ...row, purchasePrice: Number(e.target.value) || 0 } : row
                        )
                      )
                    }
                    placeholder="Rate ₹"
                    className="col-span-3 h-9 px-2 rounded-lg border border-slate-300 text-xs font-mono"
                  />
                  <input
                    type="date"
                    value={it.expiryDate}
                    onChange={(e) =>
                      setWbItems((prev) =>
                        prev.map((row, i) => (i === idx ? { ...row, expiryDate: e.target.value } : row))
                      )
                    }
                    className="col-span-3 h-9 px-2 rounded-lg border border-slate-300 text-xs font-mono"
                  />
                </div>
              ))}
              <button
                type="button"
                onClick={() =>
                  setWbItems((prev) => [
                    ...prev,
                    {
                      productName: '',
                      quantity: 1,
                      unit: 'Pc',
                      purchasePrice: 0,
                      batchNo: '',
                      expiryDate: '',
                    },
                  ])
                }
                className="text-xs font-semibold text-amber-700 inline-flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Line Item</span>
              </button>
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setWbOpen(false)}
                className="flex-1 h-11 rounded-xl border border-slate-300 text-sm font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="flex-1 h-11 rounded-xl bg-emerald-600 text-white text-sm font-semibold inline-flex items-center justify-center gap-2"
              >
                <Check className="w-4 h-4" />
                <span>Confirm Wholesale Purchase</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
