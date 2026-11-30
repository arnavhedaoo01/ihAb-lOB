import type {
  Bill,
  BillItem,
  Customer,
  DemandItem,
  Expense,
  InventoryBatch,
  LedgerEntry,
  PaymentMethod,
  Product,
  ShopSnapshot,
  VoiceActionProposal,
  WholesaleBill,
} from '../types';

export function formatINR(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: safe % 1 === 0 ? 0 : 2,
  }).format(safe);
}

export function formatShortDate(iso: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
}

export function formatDateTime(iso: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function isSameDay(iso: string, refDate = new Date()): boolean {
  const d = new Date(iso);
  return (
    d.getFullYear() === refDate.getFullYear() &&
    d.getMonth() === refDate.getMonth() &&
    d.getDate() === refDate.getDate()
  );
}

export function computeBillTotals(
  items: BillItem[],
  discountInput: number,
  paidInput: number,
  paymentMethod: PaymentMethod,
  cashInput?: number,
  upiInput?: number
) {
  const cleanItems = items.map((item) => {
    const qty = Math.max(0, Number(item.quantity) || 0);
    const price = Math.max(0, Number(item.unitPrice) || 0);
    return {
      ...item,
      quantity: qty,
      unitPrice: price,
      total: Math.round(qty * price * 100) / 100,
    };
  });

  const subtotal = Math.round(cleanItems.reduce((sum, i) => sum + i.total, 0) * 100) / 100;
  const discount = Math.min(subtotal, Math.max(0, Number(discountInput) || 0));
  const grandTotal = Math.round((subtotal - discount) * 100) / 100;

  let cashPaid = 0;
  let upiPaid = 0;
  let paidAmount = 0;

  if (paymentMethod === 'cash') {
    paidAmount = grandTotal;
    cashPaid = grandTotal;
  } else if (paymentMethod === 'upi') {
    paidAmount = grandTotal;
    upiPaid = grandTotal;
  } else if (paymentMethod === 'credit') {
    paidAmount = 0;
  } else {
    // split
    if (cashInput !== undefined || upiInput !== undefined) {
      cashPaid = Math.max(0, Number(cashInput) || 0);
      upiPaid = Math.max(0, Number(upiInput) || 0);
      paidAmount = Math.min(grandTotal, Math.round((cashPaid + upiPaid) * 100) / 100);
    } else {
      paidAmount = Math.min(grandTotal, Math.max(0, Number(paidInput) || 0));
      cashPaid = paidAmount;
    }
  }

  const creditAmount = Math.max(0, Math.round((grandTotal - paidAmount) * 100) / 100);
  return { items: cleanItems, subtotal, discount, grandTotal, paidAmount, cashPaid, upiPaid, creditAmount };
}

export interface UdhaarRiskEvaluation {
  level: 'Low Risk' | 'Watch' | 'High Overdue';
  reasons: string[];
  daysSinceLastActivity: number;
  repaymentRatioPct: number;
}

export function evaluateCustomerRisk(
  customer: Customer,
  ledgerEntries: LedgerEntry[]
): UdhaarRiskEvaluation {
  const now = Date.now();
  const lastMs = customer.lastTransactionAt ? new Date(customer.lastTransactionAt).getTime() : now;
  const daysSince = Math.max(0, Math.floor((now - lastMs) / (1000 * 60 * 60 * 24)));

  const custEntries = ledgerEntries.filter((e) => e.customerId === customer.id);
  const repayments = custEntries.filter((e) => e.type === 'repayment').length;
  const credits = custEntries.filter((e) => e.type === 'credit_given').length;

  const repaymentRatioPct =
    customer.totalCredit > 0
      ? Math.min(100, Math.round((customer.totalPaid / customer.totalCredit) * 100))
      : 100;

  const reasons: string[] = [];

  if (customer.outstandingBalance <= 0) {
    reasons.push('No overdue balance');
    if (repayments > 0) reasons.push(`${repayments} recorded repayment(s) on file`);
    return { level: 'Low Risk', reasons, daysSinceLastActivity: daysSince, repaymentRatioPct };
  }

  if (daysSince >= 15 || (customer.outstandingBalance >= 1500 && repaymentRatioPct < 45)) {
    reasons.push(`${formatINR(customer.outstandingBalance)} unpaid · last activity ${daysSince} days ago`);
    reasons.push(`Repayment ratio is ${repaymentRatioPct}% (${repayments} repayments vs ${credits} credit entries)`);
    return { level: 'High Overdue', reasons, daysSinceLastActivity: daysSince, repaymentRatioPct };
  }

  if (daysSince >= 7 || customer.outstandingBalance >= 800 || repaymentRatioPct < 65) {
    reasons.push(`${formatINR(customer.outstandingBalance)} outstanding (${daysSince}d since last payment/entry)`);
    reasons.push(`Historical repayment rate: ${repaymentRatioPct}%`);
    return { level: 'Watch', reasons, daysSinceLastActivity: daysSince, repaymentRatioPct };
  }

  reasons.push(`Active balance ${formatINR(customer.outstandingBalance)} within 7-day cycle`);
  reasons.push(`Strong repayment ratio (${repaymentRatioPct}%)`);
  return { level: 'Low Risk', reasons, daysSinceLastActivity: daysSince, repaymentRatioPct };
}

export interface InventoryAlertSummary {
  lowStock: Product[];
  expiredBatches: InventoryBatch[];
  expiringSoonBatches: InventoryBatch[];
  fastMovingProducts: Array<{ product: Product; recentUnits: number }>;
}

export function analyzeInventoryAlerts(
  products: Product[],
  batches: InventoryBatch[],
  bills: Bill[]
): InventoryAlertSummary {
  const lowStock = products.filter((p) => p.stockQty <= p.lowStockThreshold);

  const now = new Date();
  const expiredBatches: InventoryBatch[] = [];
  const expiringSoonBatches: InventoryBatch[] = [];

  for (const batch of batches) {
    if (!batch.expiryDate || batch.quantity <= 0) continue;
    const exp = new Date(batch.expiryDate);
    const diffDays = Math.ceil((exp.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
    if (diffDays <= 0) {
      expiredBatches.push(batch);
    } else if (diffDays <= 15) {
      expiringSoonBatches.push(batch);
    }
  }

  const threeDaysAgo = Date.now() - 3 * 24 * 60 * 60 * 1000;
  const recentMap = new Map<string, number>();
  for (const bill of bills) {
    if (new Date(bill.createdAt).getTime() >= threeDaysAgo) {
      for (const item of bill.items) {
        recentMap.set(item.productId, (recentMap.get(item.productId) || 0) + item.quantity);
      }
    }
  }

  const fastMovingProducts = products
    .map((p) => ({ product: p, recentUnits: recentMap.get(p.id) || 0 }))
    .filter((entry) => entry.recentUnits >= 5)
    .sort((a, b) => b.recentUnits - a.recentUnits);

  return { lowStock, expiredBatches, expiringSoonBatches, fastMovingProducts };
}

export function generateDeterministicDemandList(
  products: Product[],
  bills: Bill[],
  existingDemand: DemandItem[]
): DemandItem[] {
  const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
  const sold7d = new Map<string, number>();
  for (const bill of bills) {
    if (new Date(bill.createdAt).getTime() >= sevenDaysAgo) {
      for (const item of bill.items) {
        sold7d.set(item.productId, (sold7d.get(item.productId) || 0) + item.quantity);
      }
    }
  }

  const existingChecked = new Map(existingDemand.map((d) => [d.productId, d.checked]));
  const items: DemandItem[] = [];
  const now = new Date().toISOString();

  for (const p of products) {
    const weeklySold = sold7d.get(p.id) || 0;
    const isLow = p.stockQty <= p.lowStockThreshold;
    const highVelocity = weeklySold >= p.stockQty && weeklySold >= 4;

    if (!isLow && !highVelocity) continue;

    const targetStock = Math.max(p.lowStockThreshold * 2, weeklySold * 2, 10);
    const suggestedQty = Math.max(1, Math.ceil(targetStock - p.stockQty));
    const priority: 'high' | 'medium' | 'low' =
      p.stockQty <= Math.ceil(p.lowStockThreshold / 2) ? 'high' : isLow ? 'medium' : 'low';

    const reasons: string[] = [];
    if (isLow) reasons.push(`Stock ${p.stockQty} ${p.unit} (threshold ${p.lowStockThreshold})`);
    if (weeklySold > 0) reasons.push(`${weeklySold} ${p.unit} sold in 7d`);

    items.push({
      id: `dem-${p.id}`,
      productId: p.id,
      productName: p.name,
      suggestedQty,
      unit: p.unit,
      reason: reasons.join(' · '),
      priority,
      estimatedCost: Math.round(suggestedQty * p.purchasePrice),
      checked: existingChecked.get(p.id) ?? false,
      supplierName: p.supplierName || 'General Wholesale',
      createdAt: now,
    });
  }

  // Keep any manually spoken/custom items not tied to a catalog product
  for (const item of existingDemand) {
    if (!item.productId || !products.some((p) => p.id === item.productId)) {
      items.push(item);
    }
  }

  return items.sort((a, b) => {
    const order = { high: 0, medium: 1, low: 2 };
    return order[a.priority] - order[b.priority];
  });
}

export interface WholesalePriceAlert {
  productName: string;
  supplierName: string;
  prevPrice: number;
  newPrice: number;
  deltaPct: number;
  billDate: string;
}

export function detectWholesalePriceChanges(wholesaleBills: WholesaleBill[]): WholesalePriceAlert[] {
  const alerts: WholesalePriceAlert[] = [];
  for (const wb of wholesaleBills) {
    for (const item of wb.items) {
      if (Math.abs(item.priceDeltaPct) >= 2) {
        alerts.push({
          productName: item.productName,
          supplierName: wb.supplierName,
          prevPrice: item.prevPurchasePrice,
          newPrice: item.purchasePrice,
          deltaPct: item.priceDeltaPct,
          billDate: wb.billDate,
        });
      }
    }
  }
  return alerts;
}

export interface AnalyticsSummary {
  todaySales: number;
  todayExpenses: number;
  todayCash: number;
  todayUpi: number;
  todayCredit: number;
  totalUdhaarOutstanding: number;
  weekSales: number;
  weekExpenses: number;
  monthSales: number;
  dailySeries: Array<{ label: string; sales: number; expenses: number }>;
  topProducts: Array<{ name: string; qty: number; revenue: number }>;
  slowProducts: Product[];
}

export function computeAnalytics(snapshot: ShopSnapshot): AnalyticsSummary {
  const now = new Date();
  let todaySales = 0;
  let todayExpenses = 0;
  let todayCash = 0;
  let todayUpi = 0;
  let todayCredit = 0;
  let weekSales = 0;
  let weekExpenses = 0;
  let monthSales = 0;

  const weekMs = 7 * 24 * 60 * 60 * 1000;
  const monthMs = 30 * 24 * 60 * 60 * 1000;

  const productPerf = new Map<string, { name: string; qty: number; revenue: number }>();

  for (const bill of snapshot.bills) {
    const ageMs = now.getTime() - new Date(bill.createdAt).getTime();
    if (isSameDay(bill.createdAt, now)) {
      todaySales += bill.grandTotal;
      todayCash += bill.cashPaid;
      todayUpi += bill.upiPaid;
      todayCredit += bill.creditAmount;
    }
    if (ageMs <= weekMs) weekSales += bill.grandTotal;
    if (ageMs <= monthMs) monthSales += bill.grandTotal;

    for (const item of bill.items) {
      const prev = productPerf.get(item.productId) || { name: item.productName, qty: 0, revenue: 0 };
      prev.qty += item.quantity;
      prev.revenue += item.total;
      productPerf.set(item.productId, prev);
    }
  }

  for (const exp of snapshot.expenses) {
    const ageMs = now.getTime() - new Date(exp.createdAt).getTime();
    if (isSameDay(exp.createdAt, now)) todayExpenses += exp.amount;
    if (ageMs <= weekMs) weekExpenses += exp.amount;
  }

  const totalUdhaarOutstanding = snapshot.customers.reduce((s, c) => s + c.outstandingBalance, 0);

  // 7-day chart series
  const dailySeries: Array<{ label: string; sales: number; expenses: number }> = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const label = d.toLocaleDateString('en-IN', { weekday: 'short' });
    const daySales = snapshot.bills
      .filter((b) => isSameDay(b.createdAt, d))
      .reduce((s, b) => s + b.grandTotal, 0);
    const dayExpenses = snapshot.expenses
      .filter((e) => isSameDay(e.createdAt, d))
      .reduce((s, e) => s + e.amount, 0);
    dailySeries.push({ label, sales: daySales, expenses: dayExpenses });
  }

  const topProducts = Array.from(productPerf.values())
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, 6);

  const slowProducts = snapshot.products.filter((p) => {
    const perf = productPerf.get(p.id);
    return !perf || perf.qty <= 1;
  });

  return {
    todaySales,
    todayExpenses,
    todayCash,
    todayUpi,
    todayCredit,
    totalUdhaarOutstanding,
    weekSales,
    weekExpenses,
    monthSales,
    dailySeries,
    topProducts,
    slowProducts,
  };
}

// Deterministic offline voice/text command parser so core voice workflows work even without internet
const NUMBER_WORDS: Record<string, number> = {
  ek: 1, one: 1, '१': 1, '1': 1,
  do: 2, two: 2, '२': 2, '2': 2,
  teen: 3, tin: 3, three: 3, '३': 3, '3': 3,
  char: 4, chaar: 4, four: 4, '४': 4, '4': 4,
  paanch: 5, panch: 5, five: 5, '५': 5, '5': 5,
  chhe: 6, che: 6, six: 6, '६': 6, '6': 6,
  saat: 7, sat: 7, seven: 7, '७': 7, '7': 7,
  aath: 8, ath: 8, eight: 8, '८': 8, '8': 8,
  nau: 9, nine: 9, '९': 9, '9': 9,
  das: 10, ten: 10, '१०': 10, '10': 10,
  bees: 20, twenty: 20,
};

export function parseVoiceOffline(
  transcript: string,
  snapshot: ShopSnapshot,
  hasPendingDraft: boolean
): VoiceActionProposal {
  const clean = transcript.replace(/bol\s*bahi[,:]?/gi, '').trim();
  const lower = clean.toLowerCase();

  // 1. Confirmation check
  if (
    hasPendingDraft &&
    /^(haan|ha|han|yes|ok|confirm|confirm karo|save|save karo|pakka|theek hai|thik hai)$/i.test(lower)
  ) {
    return {
      intent: 'confirm_action',
      replyText: 'Confirmed! Bill saved and inventory & ledger updated.',
      confidence: 0.96,
      confirmed: true,
    };
  }

  // 2. Edit pending bill check
  if (hasPendingDraft && /(remove last|hatao|delete last|last item)/.test(lower)) {
    return {
      intent: 'edit_bill',
      replyText: 'Removed the last item from your draft bill. Say confirm to save.',
      confidence: 0.9,
      editAction: 'remove_item',
    };
  }

  if (hasPendingDraft && /(change quantity|quantity|qty).*\b(\d+)\b/.test(lower)) {
    const qtyMatch = lower.match(/\b(\d+)\b/);
    return {
      intent: 'edit_bill',
      replyText: `Updated quantity to ${qtyMatch?.[1]}. Please review and confirm.`,
      confidence: 0.88,
      editAction: 'update_qty',
      amount: Number(qtyMatch?.[1] || 1),
    };
  }

  // 3. Stock & Sales Q&A + Navigation commands
  if (/(check.*stock|low.*stock|stock status|stock check|kitna stock)/.test(lower)) {
    const alerts = analyzeInventoryAlerts(snapshot.products, snapshot.batches, snapshot.bills);
    const lowNames = alerts.lowStock
      .slice(0, 5)
      .map((p) => `${p.name} (${p.stockQty} ${p.unit})`)
      .join(', ');
    return {
      intent: 'business_qa',
      replyText:
        alerts.lowStock.length > 0
          ? `Stock Check: ${alerts.lowStock.length} low-stock item(s): ${lowNames}. Expiring soon batches: ${alerts.expiringSoonBatches.length}, Expired: ${alerts.expiredBatches.length}.`
          : `All ${snapshot.products.length} catalog items are above low-stock thresholds. Expiring soon batches: ${alerts.expiringSoonBatches.length}.`,
      confidence: 0.94,
    };
  }
  if (/(aaj.*kitna.*sale|today.*sales.*summary|sales summary)/.test(lower)) {
    const analytics = computeAnalytics(snapshot);
    return {
      intent: 'business_qa',
      replyText: `Today's sales are ${formatINR(analytics.todaySales)} (Cash ${formatINR(analytics.todayCash)}, UPI ${formatINR(analytics.todayUpi)}, Udhaar ${formatINR(analytics.todayCredit)}). Total customer udhaar pending: ${formatINR(analytics.totalUdhaarOutstanding)}.`,
      confidence: 0.94,
    };
  }
  if (/(show.*sales|today.*sales|aaj.*sale|dashboard)/.test(lower)) {
    const analytics = computeAnalytics(snapshot);
    return {
      intent: 'navigate',
      targetPage: 'dashboard',
      replyText: `Today's sales are ${formatINR(analytics.todaySales)} across cash (${formatINR(analytics.todayCash)}), UPI (${formatINR(analytics.todayUpi)}), and credit (${formatINR(analytics.todayCredit)}).`,
      confidence: 0.92,
    };
  }
  if (/(open.*ledger|khata|open.*udhaar)/.test(lower)) {
    const matchedCust = snapshot.customers.find((c) =>
      lower.includes(c.name.split(' ')[0].toLowerCase())
    );
    return {
      intent: 'navigate',
      targetPage: matchedCust ? 'udhaar' : 'ledger',
      filterQuery: matchedCust?.name,
      replyText: matchedCust
        ? `${matchedCust.name} has an outstanding balance of ${formatINR(matchedCust.outstandingBalance)}. Opening Udhaar view.`
        : 'Opening Digital Udhaar & Ledger.',
      confidence: 0.9,
    };
  }
  if (/(wholesale list|demand list|order list|saman mangwana)/.test(lower)) {
    return {
      intent: 'navigate',
      targetPage: 'demand',
      replyText: 'Opening your automated wholesale demand list based on low stock and sales velocity.',
      confidence: 0.9,
    };
  }

  // 4. Repayment check
  if (/(jama|repayment|paid back|udhaar diya wapas|vasuli|received from)/.test(lower)) {
    const matchedCust = snapshot.customers.find((c) =>
      lower.includes(c.name.split(' ')[0].toLowerCase())
    );
    const amtMatch = lower.match(/(\d+(?:\.\d+)?)/);
    const amount = amtMatch ? Number(amtMatch[1]) : 0;
    return {
      intent: 'record_payment',
      customerName: matchedCust?.name || 'Customer',
      matchedCustomerId: matchedCust?.id,
      amount,
      paymentMethod: /upi|gpay|phonepe|online/.test(lower) ? 'upi' : 'cash',
      replyText: `Prepared repayment of ${formatINR(amount)} from ${matchedCust?.name || 'customer'}. Please confirm to update ledger.`,
      confidence: 0.85,
    };
  }

  // 5. Expense check
  if (/(kharcha|expense|bhada|bijli|electricity|rent|chai pani|delivery)/.test(lower)) {
    const amtMatch = lower.match(/(\d+(?:\.\d+)?)/);
    const amount = amtMatch ? Number(amtMatch[1]) : 0;
    return {
      intent: 'record_expense',
      expenseTitle: clean.slice(0, 50),
      expenseCategory: /bhada|auto|tempo|delivery/.test(lower) ? 'Transport' : 'Shop Expense',
      amount,
      paymentMethod: /upi|gpay|phonepe/.test(lower) ? 'upi' : 'cash',
      replyText: `Ready to log expense "${clean.slice(0, 40)}" of ${formatINR(amount)}. Please confirm.`,
      confidence: 0.82,
    };
  }

  // 6. Sale / Bill parsing
  const matchedCust = snapshot.customers.find((c) =>
    lower.includes(c.name.split(' ')[0].toLowerCase())
  );

  const items: VoiceActionProposal['items'] = [];
  const words = lower.split(/[\s,]+/);

  for (const product of snapshot.products) {
    const terms = [product.name.toLowerCase(), ...product.aliases.map((a) => a.toLowerCase())];
    const hitIndex = words.findIndex((w) => terms.some((t) => t === w || t.split(' ').includes(w)));
    if (hitIndex !== -1) {
      let qty = 1;
      if (hitIndex > 0) {
        const prevWord = words[hitIndex - 1];
        if (NUMBER_WORDS[prevWord]) qty = NUMBER_WORDS[prevWord];
        else if (/^\d+$/.test(prevWord)) qty = Number(prevWord);
      }
      items.push({
        productName: product.name,
        matchedProductId: product.id,
        quantity: qty,
        unit: product.unit,
        unitPrice: product.sellingPrice,
        priceMissing: product.sellingPrice <= 0,
      });
    }
  }

  if (items.length > 0) {
    const cashMatch = lower.match(/(\d+(?:\.\d+)?)\s*(?:rupaye|rs|rupees|cash|upi|gpay)/i);
    const subtotal = items.reduce((s, i) => s + i.quantity * i.unitPrice, 0);
    const isUpi = /upi|gpay|phonepe|online/.test(lower);
    const isUdhaar = /udhaar|credit|baaki|baki/.test(lower);
    let paidAmount = subtotal;
    let paymentMethod: PaymentMethod = isUpi ? 'upi' : 'cash';

    if (cashMatch) {
      paidAmount = Number(cashMatch[1]);
      paymentMethod = paidAmount < subtotal ? 'split' : isUpi ? 'upi' : 'cash';
    } else if (isUdhaar) {
      paidAmount = 0;
      paymentMethod = 'credit';
    }

    return {
      intent: 'create_bill',
      customerName: matchedCust?.name || 'Walk-in Customer',
      matchedCustomerId: matchedCust?.id,
      items,
      paidAmount,
      paymentMethod,
      replyText: `Created draft bill for ${matchedCust?.name || 'Walk-in Customer'} (${items.length} item${items.length > 1 ? 's' : ''}, total ${formatINR(subtotal)}). Say "Haan, confirm karo" or tap Confirm to save.`,
      confidence: 0.85,
    };
  }

  // 7. Business Q&A fallback
  const analytics = computeAnalytics(snapshot);
  return {
    intent: 'business_qa',
    replyText: `Today's sales: ${formatINR(analytics.todaySales)}, Expenses: ${formatINR(analytics.todayExpenses)}, Total Udhaar: ${formatINR(analytics.totalUdhaarOutstanding)}. Try saying: "Ramesh ko do tel, teen biscuit diya. 100 rupaye cash liye."`,
    confidence: 0.7,
  };
}
