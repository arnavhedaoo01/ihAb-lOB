export type AppLanguage = 'hinglish' | 'hi' | 'mr' | 'en';

export type PageId =
  | 'welcome'
  | 'setup'
  | 'dashboard'
  | 'assistant'
  | 'billing'
  | 'customers'
  | 'udhaar'
  | 'ledger'
  | 'inventory'
  | 'wholesale'
  | 'demand'
  | 'employees'
  | 'analytics'
  | 'storefront'
  | 'summary'
  | 'audit'
  | 'backup'
  | 'settings';

export type PaymentMethod = 'cash' | 'upi' | 'credit' | 'split';

export interface ShopProfile {
  id: 'primary';
  shopName: string;
  ownerName: string;
  phone: string;
  address: string;
  city: string;
  gstNumber: string;
  language: AppLanguage;
  billPrefix: string;
  billCounter: number;
  audioRetentionHours: 24 | 72 | 168;
  storefrontEnabled: boolean;
  storefrontTagline: string;
  setupCompleted: boolean;
  demoMode: boolean;
  updatedAt: string;
}

export interface Product {
  id: string;
  name: string;
  aliases: string[];
  sku: string;
  category: string;
  unit: string;
  purchasePrice: number;
  sellingPrice: number;
  stockQty: number;
  lowStockThreshold: number;
  supplierName: string;
  storefrontVisible: boolean;
  updatedAt: string;
}

export interface InventoryBatch {
  id: string;
  productId: string;
  productName: string;
  batchNo: string;
  quantity: number;
  purchasePrice: number;
  expiryDate: string; // YYYY-MM-DD or ''
  receivedAt: string;
  supplierName: string;
}

export interface Customer {
  id: string;
  name: string;
  phone: string;
  address: string;
  totalCredit: number;
  totalPaid: number;
  outstandingBalance: number;
  lastTransactionAt: string;
  createdAt: string;
  notes: string;
}

export interface BillItem {
  productId: string;
  productName: string;
  quantity: number;
  unit: string;
  unitPrice: number;
  total: number;
  priceMissing?: boolean;
}

export interface BillEditRecord {
  editedAt: string;
  editedBy: string;
  summary: string;
  prevTotal: number;
  newTotal: number;
}

export interface Bill {
  id: string;
  billNumber: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  items: BillItem[];
  subtotal: number;
  discount: number;
  grandTotal: number;
  paidAmount: number;
  cashPaid: number;
  upiPaid: number;
  creditAmount: number;
  paymentMethod: PaymentMethod;
  status: 'confirmed' | 'edited';
  notes: string;
  createdByStaffId: string;
  createdByStaffName: string;
  speakerUncertain?: boolean;
  createdAt: string;
  updatedAt: string;
  editHistory: BillEditRecord[];
}

export interface LedgerEntry {
  id: string;
  customerId: string;
  customerName: string;
  type: 'credit_given' | 'repayment' | 'cash_sale' | 'adjustment';
  amount: number;
  paymentMethod: PaymentMethod;
  billId?: string;
  billNumber?: string;
  note: string;
  createdByStaffId: string;
  createdByStaffName: string;
  createdAt: string;
}

export interface Expense {
  id: string;
  title: string;
  category: string;
  amount: number;
  paymentMethod: 'cash' | 'upi';
  supplierName: string;
  note: string;
  createdByStaffId: string;
  createdByStaffName: string;
  createdAt: string;
}

export interface WholesaleBillItem {
  productId: string;
  productName: string;
  quantity: number;
  unit: string;
  purchasePrice: number;
  prevPurchasePrice: number;
  priceDeltaPct: number;
  batchNo: string;
  expiryDate: string;
}

export interface WholesaleBill {
  id: string;
  supplierName: string;
  invoiceNo: string;
  billDate: string;
  items: WholesaleBillItem[];
  totalAmount: number;
  createdAt: string;
}

export interface StockMovement {
  id: string;
  productId: string;
  productName: string;
  type: 'sale' | 'wholesale_in' | 'adjustment' | 'wastage' | 'bill_edit_revert';
  deltaQty: number;
  previousQty: number;
  newQty: number;
  note: string;
  createdByStaffName: string;
  createdAt: string;
}

export interface DemandItem {
  id: string;
  productId: string;
  productName: string;
  suggestedQty: number;
  unit: string;
  reason: string;
  priority: 'high' | 'medium' | 'low';
  estimatedCost: number;
  checked: boolean;
  supplierName: string;
  createdAt: string;
}

export interface EmployeePermissions {
  canEditBills: boolean;
  canViewAnalytics: boolean;
  canManageInventory: boolean;
  canManageWholesale: boolean;
  canGiveUdhaar: boolean;
  canManageStaff: boolean;
}

export interface Employee {
  id: string;
  name: string;
  role: 'owner' | 'manager' | 'cashier';
  pinHash: string;
  permissions: EmployeePermissions;
  active: boolean;
  createdAt: string;
}

export interface ActivityLog {
  id: string;
  staffId: string;
  staffName: string;
  action: string;
  entityType: string;
  entityId: string;
  details: string;
  timestamp: string;
}

export interface CandidateAudioEntry {
  id: string;
  type: 'sale' | 'expense' | 'stock_update' | 'repayment' | 'unclear';
  summary: string;
  confidence: number;
  customerName?: string;
  amount?: number;
  paidAmount?: number;
  paymentMethod?: PaymentMethod;
  productName?: string;
  quantity?: number;
  speakerName?: string;
  speakerUncertain: boolean;
  status: 'pending' | 'confirmed' | 'discarded';
}

export interface AudioSession {
  id: string;
  title: string;
  startedAt: string;
  endedAt: string;
  expiresAt: string;
  transcript: string;
  summaryText: string;
  status: 'recorded' | 'reviewed';
  candidateEntries: CandidateAudioEntry[];
}

export type AuditTrailCategory = 'financial' | 'bill_edit' | 'stock_adjustment';

export interface AuditTrailEntry {
  id: string;
  timestamp: string;
  employeeId: string;
  employeeName: string;
  category: AuditTrailCategory;
  action: string;
  entityType: 'bill' | 'ledger' | 'expense' | 'product' | 'batch' | 'wholesale';
  entityId: string;
  entityLabel: string;
  previousValue: string;
  newValue: string;
  reason?: string;
}

export interface SyncQueueItem {
  id: string;
  entityType: string;
  entityId: string;
  operation: 'create' | 'update' | 'delete';
  summary: string;
  createdAt: string;
  synced: boolean;
  syncedAt?: string;
}

export interface SyncMeta {
  id: 'sync-meta';
  lastCloudSyncAt: string | null;
  lastEncryptedExportAt: string | null;
  lastBackupDestination: 'cloud' | 'encrypted_file' | null;
}

export interface ShopSnapshot {
  shopProfile: ShopProfile;
  products: Product[];
  batches: InventoryBatch[];
  customers: Customer[];
  bills: Bill[];
  ledgerEntries: LedgerEntry[];
  expenses: Expense[];
  wholesaleBills: WholesaleBill[];
  stockMovements: StockMovement[];
  demandList: DemandItem[];
  employees: Employee[];
  activityLogs: ActivityLog[];
  audioSessions: AudioSession[];
  auditTrail: AuditTrailEntry[];
}

export interface VoiceActionProposal {
  intent:
    | 'create_bill'
    | 'record_payment'
    | 'record_expense'
    | 'update_stock'
    | 'edit_bill'
    | 'confirm_action'
    | 'navigate'
    | 'create_demand_list'
    | 'business_qa'
    | 'clarify';
  replyText: string;
  confidence: number;
  customerName?: string;
  matchedCustomerId?: string;
  items?: Array<{
    productName: string;
    matchedProductId?: string;
    quantity: number;
    unit: string;
    unitPrice: number;
    priceMissing?: boolean;
    stockAction?: 'add' | 'set' | 'wastage';
  }>;
  amount?: number;
  paidAmount?: number;
  discount?: number;
  paymentMethod?: PaymentMethod;
  expenseTitle?: string;
  expenseCategory?: string;
  editAction?: string;
  editTargetItem?: string;
  targetPage?: PageId;
  filterQuery?: string;
  confirmed?: boolean;
  speakerAttributionUncertain?: boolean;
  notes?: string;
}
