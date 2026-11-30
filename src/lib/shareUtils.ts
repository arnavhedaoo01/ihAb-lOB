import QRCode from 'qrcode';
import { formatDateTime, formatINR } from './businessEngine';
import type { Bill, Customer, DemandItem, LedgerEntry, Product, ShopProfile } from '../types';

export function buildWhatsAppBillText(bill: Bill, shop: ShopProfile): string {
  const lines = [
    `*${shop.shopName}*`,
    `Bill No: ${bill.billNumber}`,
    `Date: ${formatDateTime(bill.createdAt)}`,
    `Customer: ${bill.customerName}`,
    `---`,
    ...bill.items.map(
      (i) => `${i.productName} × ${i.quantity} ${i.unit} = ${formatINR(i.total)}`
    ),
    `---`,
    `Subtotal: ${formatINR(bill.subtotal)}`,
  ];
  if (bill.discount > 0) lines.push(`Discount: -${formatINR(bill.discount)}`);
  lines.push(`*Total: ${formatINR(bill.grandTotal)}*`);
  lines.push(`Paid: ${formatINR(bill.paidAmount)} (${bill.paymentMethod.toUpperCase()})`);
  if (bill.creditAmount > 0) {
    lines.push(`Udhaar Balance Added: ${formatINR(bill.creditAmount)}`);
  }
  lines.push('', 'Thank you for shopping with us!');
  return lines.join('\n');
}

export function buildCustomerStatementText(
  customer: Customer,
  entries: LedgerEntry[],
  shop: ShopProfile
): string {
  const recent = entries.slice(0, 8);
  const lines = [
    `*${shop.shopName} — Account Statement*`,
    `Customer: ${customer.name}`,
    `*Outstanding Udhaar: ${formatINR(customer.outstandingBalance)}*`,
    `Total Credit: ${formatINR(customer.totalCredit)} | Repaid: ${formatINR(customer.totalPaid)}`,
    `--- Recent Transactions ---`,
    ...recent.map(
      (e) =>
        `${formatDateTime(e.createdAt)}: ${e.type === 'repayment' ? 'Paid' : 'Credit'} ${formatINR(e.amount)} (${e.note})`
    ),
  ];
  return lines.join('\n');
}

export function buildDemandListText(items: DemandItem[], shop: ShopProfile): string {
  const active = items.filter((i) => !i.checked);
  const lines = [
    `*${shop.shopName} — Wholesale Purchase List*`,
    ...active.map(
      (i, idx) =>
        `${idx + 1}. ${i.productName} — ${i.suggestedQty} ${i.unit} (${i.supplierName}) · Est. ${formatINR(i.estimatedCost)}`
    ),
    `Total Est. Budget: ${formatINR(active.reduce((s, i) => s + i.estimatedCost, 0))}`,
  ];
  return lines.join('\n');
}

export function buildStorefrontShareText(shop: ShopProfile, products: Product[]): string {
  const visible = products.filter((p) => p.storefrontVisible && p.stockQty > 0).slice(0, 20);
  const lines = [
    `*${shop.shopName}*`,
    shop.storefrontTagline,
    shop.address ? `Address: ${shop.address}${shop.city ? `, ${shop.city}` : ''}` : '',
    shop.phone ? `Call / WhatsApp Order: ${shop.phone}` : '',
    '--- Available Items ---',
    ...visible.map((p) => `• ${p.name} — ${formatINR(p.sellingPrice)} / ${p.unit}`),
  ].filter(Boolean);
  return lines.join('\n');
}

export function getWhatsAppShareUrl(message: string, phone?: string): string {
  const cleanDigits = (phone || '').replace(/\D/g, '');
  const withCountry =
    cleanDigits.length === 10 ? `91${cleanDigits}` : cleanDigits;
  const encoded = encodeURIComponent(message);
  return withCountry ? `https://wa.me/${withCountry}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}

export async function generateQrDataUrl(payload: string): Promise<string> {
  return QRCode.toDataURL(payload, {
    width: 240,
    margin: 2,
    color: { dark: '#0F172A', light: '#FFFFFF' },
  });
}

export async function downloadBillAsImage(bill: Bill, shop: ShopProfile): Promise<void> {
  const width = 640;
  const rowHeight = 36;
  const height = 360 + bill.items.length * rowHeight;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);

  ctx.fillStyle = '#0F172A';
  ctx.fillRect(0, 0, width, 96);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 24px sans-serif';
  ctx.fillText(shop.shopName, 28, 44);
  ctx.font = '14px sans-serif';
  ctx.fillStyle = '#CBD5E1';
  ctx.fillText(`${shop.address}${shop.city ? `, ${shop.city}` : ''} ${shop.phone ? `· Ph: ${shop.phone}` : ''}`, 28, 72);

  ctx.fillStyle = '#0F172A';
  ctx.font = 'bold 16px monospace';
  ctx.fillText(`BILL: ${bill.billNumber}`, 28, 134);
  ctx.font = '14px sans-serif';
  ctx.fillStyle = '#475569';
  ctx.fillText(`Customer: ${bill.customerName}`, 28, 160);
  ctx.fillText(`Date: ${formatDateTime(bill.createdAt)}`, 360, 134);

  ctx.strokeStyle = '#E2E8F0';
  ctx.beginPath();
  ctx.moveTo(28, 182);
  ctx.lineTo(width - 28, 182);
  ctx.stroke();

  ctx.fillStyle = '#64748B';
  ctx.font = 'bold 13px sans-serif';
  ctx.fillText('ITEM', 28, 206);
  ctx.fillText('QTY', 360, 206);
  ctx.fillText('RATE', 440, 206);
  ctx.fillText('TOTAL', 540, 206);

  let y = 240;
  ctx.font = '14px sans-serif';
  for (const item of bill.items) {
    ctx.fillStyle = '#0F172A';
    ctx.fillText(item.productName.slice(0, 32), 28, y);
    ctx.fillStyle = '#475569';
    ctx.fillText(`${item.quantity} ${item.unit}`, 360, y);
    ctx.fillText(`₹${item.unitPrice}`, 440, y);
    ctx.fillStyle = '#0F172A';
    ctx.fillText(`₹${item.total}`, 540, y);
    y += rowHeight;
  }

  ctx.strokeStyle = '#CBD5E1';
  ctx.beginPath();
  ctx.moveTo(28, y);
  ctx.lineTo(width - 28, y);
  ctx.stroke();

  y += 32;
  ctx.font = 'bold 20px sans-serif';
  ctx.fillStyle = '#0F172A';
  ctx.fillText(`Grand Total: ${formatINR(bill.grandTotal)}`, 28, y);
  y += 28;
  ctx.font = '14px sans-serif';
  ctx.fillStyle = '#059669';
  ctx.fillText(`Paid: ${formatINR(bill.paidAmount)} (${bill.paymentMethod.toUpperCase()})`, 28, y);
  if (bill.creditAmount > 0) {
    ctx.fillStyle = '#D97706';
    ctx.fillText(`Udhaar Added: ${formatINR(bill.creditAmount)}`, 320, y);
  }

  const url = canvas.toDataURL('image/png');
  const a = document.createElement('a');
  a.href = url;
  a.download = `${bill.billNumber}.png`;
  a.click();
}

export function downloadJsonFile(filename: string, data: unknown): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
