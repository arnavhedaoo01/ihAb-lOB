import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  clearAllLocalData,
  clearSyncedQueueItems,
  enqueueSyncMutation,
  hashPin,
  loadFullSnapshot,
  loadSyncState,
  markSyncCompleted,
  saveFullSnapshot,
} from '../db/indexedDb';
import { createDemoSnapshot, createEmptySnapshot } from '../db/demoSeed';
import {
  computeBillTotals,
  generateDeterministicDemandList,
} from '../lib/businessEngine';
import { subscribeAuth } from '../lib/firebase';
import type {
  ActivityLog,
  AudioSession,
  AuditTrailCategory,
  AuditTrailEntry,
  Bill,
  BillItem,
  CandidateAudioEntry,
  Customer,
  DemandItem,
  Employee,
  EmployeePermissions,
  Expense,
  InventoryBatch,
  LedgerEntry,
  PageId,
  PaymentMethod,
  Product,
  ShopProfile,
  ShopSnapshot,
  StockMovement,
  SyncMeta,
  SyncQueueItem,
  WholesaleBill,
} from '../types';

interface CreateBillInput {
  customerId?: string;
  customerName: string;
  customerPhone?: string;
  items: BillItem[];
  discount: number;
  paidAmount: number;
  cashPaid?: number;
  upiPaid?: number;
  paymentMethod: PaymentMethod;
  notes?: string;
  speakerUncertain?: boolean;
}

interface ShopContextValue {
  snapshot: ShopSnapshot | null;
  loading: boolean;
  activePage: PageId;
  setActivePage: (page: PageId) => void;
  pageFilterQuery: string;
  setPageFilterQuery: (q: string) => void;
  activeEmployee: Employee | null;
  switchEmployee: (employeeId: string, pin: string) => Promise<boolean>;
  firebaseUser: User | null;
  toast: string | null;
  showToast: (msg: string) => void;
  initDemoShop: () => Promise<void>;
  completeSetup: (profile: Partial<ShopProfile>, withSampleCatalog: boolean) => Promise<void>;
  updateShopProfile: (patch: Partial<ShopProfile>) => Promise<void>;
  confirmNewBill: (input: CreateBillInput) => Promise<Bill>;
  editExistingBill: (billId: string, updated: CreateBillInput, reasonSummary: string) => Promise<Bill>;
  importBillFromTransfer: (bill: Bill) => Promise<void>;
  recordRepayment: (customerId: string, amount: number, method: 'cash' | 'upi', note: string) => Promise<void>;
  addCustomer: (name: string, phone: string, address: string, notes: string) => Promise<Customer>;
  recordExpense: (title: string, category: string, amount: number, method: 'cash' | 'upi', supplierName: string, note: string) => Promise<void>;
  saveProduct: (product: Omit<Product, 'id' | 'updatedAt'> & { id?: string }) => Promise<void>;
  addBatch: (batch: Omit<InventoryBatch, 'id' | 'receivedAt'>) => Promise<void>;
  adjustStock: (productId: string, deltaQty: number, type: 'adjustment' | 'wastage', note: string) => Promise<void>;
  recordWholesalePurchase: (input: {
    supplierName: string;
    invoiceNo: string;
    billDate: string;
    items: Array<{
      productId?: string;
      productName: string;
      quantity: number;
      unit: string;
      purchasePrice: number;
      batchNo?: string;
      expiryDate?: string;
    }>;
  }) => Promise<WholesaleBill>;
  refreshDemandList: () => Promise<void>;
  toggleDemandCheck: (demandId: string) => Promise<void>;
  addCustomDemandItem: (productName: string, qty: number, unit: string, supplierName: string) => Promise<void>;
  addEmployeeProfile: (name: string, role: Employee['role'], pin: string, permissions: EmployeePermissions) => Promise<void>;
  updateEmployeePermissions: (id: string, permissions: EmployeePermissions) => Promise<void>;
  saveAudioSession: (session: AudioSession) => Promise<void>;
  updateAudioCandidateStatus: (sessionId: string, candidateId: string, status: CandidateAudioEntry['status'], edited?: Partial<CandidateAudioEntry>) => Promise<void>;
  purgeAllAudioNow: () => Promise<void>;
  restoreSnapshot: (newSnapshot: ShopSnapshot) => Promise<void>;
  resetToClean: () => Promise<void>;
  syncQueue: SyncQueueItem[];
  syncMeta: SyncMeta;
  pendingSyncCount: number;
  markBackupSynced: (destination: 'cloud' | 'encrypted_file') => Promise<void>;
  clearSyncedHistory: () => Promise<void>;
}

const ShopContext = createContext<ShopContextValue | null>(null);

export const ShopProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [snapshot, setSnapshot] = useState<ShopSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [activePage, setActivePage] = useState<PageId>('welcome');
  const [pageFilterQuery, setPageFilterQuery] = useState('');
  const [activeEmployeeId, setActiveEmployeeId] = useState<string>('emp-owner');
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [syncQueue, setSyncQueue] = useState<SyncQueueItem[]>([]);
  const [syncMeta, setSyncMeta] = useState<SyncMeta>({
    id: 'sync-meta',
    lastCloudSyncAt: null,
    lastEncryptedExportAt: null,
    lastBackupDestination: null,
  });

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 3400);
  }, []);

  useEffect(() => {
    const unsub = subscribeAuth((u) => setFirebaseUser(u));
    return unsub;
  }, []);

  const refreshSyncState = useCallback(async () => {
    try {
      const state = await loadSyncState();
      setSyncQueue(state.queue);
      setSyncMeta(state.meta);
    } catch {
      // ignore if IndexedDB not ready
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const [existing, syncState] = await Promise.all([
          loadFullSnapshot(),
          loadSyncState(),
        ]);
        if (!mounted) return;
        setSyncQueue(syncState.queue);
        setSyncMeta(syncState.meta);
        if (existing) {
          setSnapshot({
            ...existing,
            auditTrail: Array.isArray(existing.auditTrail) ? existing.auditTrail : [],
          });
          setActiveEmployeeId(existing.employees[0]?.id || 'emp-owner');
          setActivePage(existing.shopProfile.setupCompleted ? 'dashboard' : 'welcome');
        } else {
          // Initialize demo-ready state or welcome onboarding
          const empty = await createEmptySnapshot();
          setSnapshot(empty);
          setActivePage('welcome');
        }
      } catch (err) {
        console.error('Failed to load IndexedDB:', err);
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  const persist = useCallback(
    async (
      next: ShopSnapshot,
      syncChange?: {
        entityType: string;
        entityId: string;
        operation: 'create' | 'update' | 'delete';
        summary: string;
      }
    ) => {
      setSnapshot(next);
      await saveFullSnapshot(next);
      if (syncChange) {
        const item = await enqueueSyncMutation(syncChange);
        setSyncQueue((prev) => [item, ...prev]);
      }
    },
    []
  );

  const activeEmployee =
    snapshot?.employees.find((e) => e.id === activeEmployeeId) ||
    snapshot?.employees[0] ||
    null;

  const appendLog = (
    base: ShopSnapshot,
    action: string,
    entityType: string,
    entityId: string,
    details: string
  ): ActivityLog[] => {
    const emp = base.employees.find((e) => e.id === activeEmployeeId) || base.employees[0];
    const log: ActivityLog = {
      id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      staffId: emp?.id || 'emp-owner',
      staffName: emp?.name || base.shopProfile.ownerName,
      action,
      entityType,
      entityId,
      details,
      timestamp: new Date().toISOString(),
    };
    return [log, ...base.activityLogs].slice(0, 200);
  };

  const buildAuditEntry = (
    base: ShopSnapshot,
    entry: {
      category: AuditTrailCategory;
      action: string;
      entityType: AuditTrailEntry['entityType'];
      entityId: string;
      entityLabel: string;
      previousValue: string;
      newValue: string;
      reason?: string;
    },
    timestampOverride?: string
  ): AuditTrailEntry => {
    const emp = base.employees.find((e) => e.id === activeEmployeeId) || base.employees[0];
    return {
      id: `audt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: timestampOverride || new Date().toISOString(),
      employeeId: emp?.id || 'emp-owner',
      employeeName: emp?.name || base.shopProfile.ownerName,
      category: entry.category,
      action: entry.action,
      entityType: entry.entityType,
      entityId: entry.entityId,
      entityLabel: entry.entityLabel,
      previousValue: entry.previousValue,
      newValue: entry.newValue,
      reason: entry.reason,
    };
  };

  const switchEmployee = async (employeeId: string, pin: string): Promise<boolean> => {
    if (!snapshot) return false;
    const emp = snapshot.employees.find((e) => e.id === employeeId);
    if (!emp) return false;
    const hashed = await hashPin(pin);
    if (hashed !== emp.pinHash) return false;
    setActiveEmployeeId(emp.id);
    showToast(`Switched active counter profile to ${emp.name}`);
    return true;
  };

  const initDemoShop = async () => {
    const demo = await createDemoSnapshot();
    await persist(demo);
    setActiveEmployeeId(demo.employees[0].id);
    setActivePage('dashboard');
    showToast('Loaded Sharma Kirana demo shop locally on this device.');
  };

  const completeSetup = async (profile: Partial<ShopProfile>, withSampleCatalog: boolean) => {
    if (withSampleCatalog) {
      const demo = await createDemoSnapshot();
      const next: ShopSnapshot = {
        ...demo,
        shopProfile: {
          ...demo.shopProfile,
          ...profile,
          setupCompleted: true,
          demoMode: false,
          updatedAt: new Date().toISOString(),
        },
        employees: demo.employees.map((e, i) =>
          i === 0 && profile.ownerName ? { ...e, name: profile.ownerName } : e
        ),
      };
      await persist(next);
      setActivePage('dashboard');
      showToast(`${next.shopProfile.shopName} is ready!`);
      return;
    }
    const fresh = await createEmptySnapshot({ ...profile, setupCompleted: true });
    await persist(fresh);
    setActivePage('dashboard');
    showToast(`${fresh.shopProfile.shopName} is ready!`);
  };

  const updateShopProfile = async (patch: Partial<ShopProfile>) => {
    if (!snapshot) return;
    const next: ShopSnapshot = {
      ...snapshot,
      shopProfile: {
        ...snapshot.shopProfile,
        ...patch,
        updatedAt: new Date().toISOString(),
      },
    };
    await persist(next, {
      entityType: 'shopProfile',
      entityId: 'primary',
      operation: 'update',
      summary: 'Updated shop settings',
    });
    showToast('Shop settings saved.');
  };

  const addCustomer = async (
    name: string,
    phone: string,
    address: string,
    notes: string
  ): Promise<Customer> => {
    if (!snapshot) throw new Error('Shop not initialized');
    const now = new Date().toISOString();
    const customer: Customer = {
      id: `cust-${Date.now()}`,
      name: name.trim(),
      phone: phone.trim(),
      address: address.trim(),
      totalCredit: 0,
      totalPaid: 0,
      outstandingBalance: 0,
      lastTransactionAt: now,
      createdAt: now,
      notes: notes.trim(),
    };
    const next: ShopSnapshot = {
      ...snapshot,
      customers: [customer, ...snapshot.customers],
      activityLogs: appendLog(snapshot, 'Customer Added', 'customer', customer.id, customer.name),
    };
    await persist(next, {
      entityType: 'customer',
      entityId: customer.id,
      operation: 'create',
      summary: `Customer added: ${customer.name}`,
    });
    showToast(`Added customer ${customer.name}`);
    return customer;
  };

  const confirmNewBill = async (input: CreateBillInput): Promise<Bill> => {
    if (!snapshot) throw new Error('Shop not initialized');
    const now = new Date().toISOString();
    const totals = computeBillTotals(
      input.items,
      input.discount,
      input.paidAmount,
      input.paymentMethod,
      input.cashPaid,
      input.upiPaid
    );

    const billNum = `${snapshot.shopProfile.billPrefix}-${snapshot.shopProfile.billCounter}`;
    let targetCustomer = snapshot.customers.find(
      (c) =>
        (input.customerId && c.id === input.customerId) ||
        c.name.toLowerCase() === input.customerName.trim().toLowerCase()
    );

    let nextCustomers = [...snapshot.customers];
    const isWalkin =
      !input.customerName.trim() ||
      input.customerName.trim().toLowerCase() === 'walk-in customer';

    if (!targetCustomer && !isWalkin) {
      targetCustomer = {
        id: `cust-${Date.now()}`,
        name: input.customerName.trim(),
        phone: input.customerPhone?.trim() || '',
        address: '',
        totalCredit: 0,
        totalPaid: 0,
        outstandingBalance: 0,
        lastTransactionAt: now,
        createdAt: now,
        notes: 'Created from billing',
      };
      nextCustomers = [targetCustomer, ...nextCustomers];
    }

    const emp = activeEmployee || snapshot.employees[0];
    const bill: Bill = {
      id: `bill-${Date.now()}`,
      billNumber: billNum,
      customerId: targetCustomer?.id || 'walkin',
      customerName: targetCustomer?.name || 'Walk-in Customer',
      customerPhone: targetCustomer?.phone || input.customerPhone || '',
      items: totals.items,
      subtotal: totals.subtotal,
      discount: totals.discount,
      grandTotal: totals.grandTotal,
      paidAmount: totals.paidAmount,
      cashPaid: totals.cashPaid,
      upiPaid: totals.upiPaid,
      creditAmount: totals.creditAmount,
      paymentMethod: input.paymentMethod,
      status: 'confirmed',
      notes: input.notes || '',
      createdByStaffId: emp?.id || 'emp-owner',
      createdByStaffName: emp?.name || snapshot.shopProfile.ownerName,
      speakerUncertain: input.speakerUncertain,
      createdAt: now,
      updatedAt: now,
      editHistory: [],
    };

    // Deduct stock deterministically
    const newMovements: StockMovement[] = [];
    const nextProducts = snapshot.products.map((prod) => {
      const soldQty = totals.items
        .filter((i) => i.productId === prod.id)
        .reduce((s, i) => s + i.quantity, 0);
      if (soldQty <= 0) return prod;
      const newQty = Math.max(0, Math.round((prod.stockQty - soldQty) * 100) / 100);
      newMovements.push({
        id: `sm-${Date.now()}-${prod.id}`,
        productId: prod.id,
        productName: prod.name,
        type: 'sale',
        deltaQty: -soldQty,
        previousQty: prod.stockQty,
        newQty,
        note: `Bill ${billNum}`,
        createdByStaffName: bill.createdByStaffName,
        createdAt: now,
      });
      return { ...prod, stockQty: newQty, updatedAt: now };
    });

    // Update customer udhaar & ledger if credit > 0
    let nextLedger = [...snapshot.ledgerEntries];
    if (targetCustomer && totals.creditAmount > 0) {
      nextCustomers = nextCustomers.map((c) =>
        c.id === targetCustomer!.id
          ? {
              ...c,
              totalCredit: Math.round((c.totalCredit + totals.creditAmount) * 100) / 100,
              outstandingBalance: Math.round((c.outstandingBalance + totals.creditAmount) * 100) / 100,
              lastTransactionAt: now,
            }
          : c
      );
      nextLedger = [
        {
          id: `led-${Date.now()}`,
          customerId: targetCustomer.id,
          customerName: targetCustomer.name,
          type: 'credit_given',
          amount: totals.creditAmount,
          paymentMethod: input.paymentMethod,
          billId: bill.id,
          billNumber: bill.billNumber,
          note: `Udhaar from ${bill.billNumber}`,
          createdByStaffId: bill.createdByStaffId,
          createdByStaffName: bill.createdByStaffName,
          createdAt: now,
        },
        ...nextLedger,
      ];
    }

    const nextBills = [bill, ...snapshot.bills];
    const nextDemand = generateDeterministicDemandList(nextProducts, nextBills, snapshot.demandList);
    const prevCustomerUdhaar = targetCustomer ? targetCustomer.outstandingBalance : 0;
    const newCustomerUdhaar = prevCustomerUdhaar + totals.creditAmount;

    const newAudits: AuditTrailEntry[] = [
      buildAuditEntry(
        snapshot,
        {
          category: 'financial',
          action: 'Bill Confirmed',
          entityType: 'bill',
          entityId: bill.id,
          entityLabel: `${bill.billNumber} (${bill.customerName})`,
          previousValue: targetCustomer
            ? `No bill · Customer Udhaar: ₹${prevCustomerUdhaar}`
            : 'No bill',
          newValue: `Total: ₹${bill.grandTotal} · Paid: ₹${bill.paidAmount} (${bill.paymentMethod.toUpperCase()}) · Udhaar: ₹${bill.creditAmount}${
            targetCustomer ? ` · Balance: ₹${newCustomerUdhaar}` : ''
          }`,
        },
        now
      ),
      ...newMovements.map((m) =>
        buildAuditEntry(
          snapshot,
          {
            category: 'stock_adjustment',
            action: 'Sale Stock Deduction',
            entityType: 'product',
            entityId: m.productId,
            entityLabel: m.productName,
            previousValue: `Stock: ${m.previousQty}`,
            newValue: `Stock: ${m.newQty} (${m.deltaQty})`,
            reason: `Bill ${bill.billNumber}`,
          },
          now
        )
      ),
    ];

    const next: ShopSnapshot = {
      ...snapshot,
      shopProfile: {
        ...snapshot.shopProfile,
        billCounter: snapshot.shopProfile.billCounter + 1,
        updatedAt: now,
      },
      products: nextProducts,
      customers: nextCustomers,
      bills: nextBills,
      ledgerEntries: nextLedger,
      stockMovements: [...newMovements, ...snapshot.stockMovements],
      demandList: nextDemand,
      activityLogs: appendLog(
        snapshot,
        'Bill Confirmed',
        'bill',
        bill.id,
        `${bill.billNumber} · ${bill.customerName} (${bill.grandTotal})`
      ),
      auditTrail: [...newAudits, ...(snapshot.auditTrail || [])].slice(0, 500),
    };
    await persist(next, {
      entityType: 'bill',
      entityId: bill.id,
      operation: 'create',
      summary: `Bill ${bill.billNumber} · ₹${bill.grandTotal}`,
    });
    showToast(`Bill ${bill.billNumber} saved and inventory updated.`);
    return bill;
  };

  const editExistingBill = async (
    billId: string,
    updated: CreateBillInput,
    reasonSummary: string
  ): Promise<Bill> => {
    if (!snapshot) throw new Error('Shop not initialized');
    const oldBill = snapshot.bills.find((b) => b.id === billId);
    if (!oldBill) throw new Error('Bill not found');

    const now = new Date().toISOString();
    const totals = computeBillTotals(
      updated.items,
      updated.discount,
      updated.paidAmount,
      updated.paymentMethod,
      updated.cashPaid,
      updated.upiPaid
    );

    // Revert old inventory deductions and apply new ones
    const prodDeltaMap = new Map<string, number>();
    for (const oldItem of oldBill.items) {
      if (oldItem.productId) {
        prodDeltaMap.set(oldItem.productId, (prodDeltaMap.get(oldItem.productId) || 0) + oldItem.quantity);
      }
    }
    for (const newItem of totals.items) {
      if (newItem.productId) {
        prodDeltaMap.set(newItem.productId, (prodDeltaMap.get(newItem.productId) || 0) - newItem.quantity);
      }
    }

    const emp = activeEmployee || snapshot.employees[0];
    const staffName = emp?.name || snapshot.shopProfile.ownerName;
    const movements: StockMovement[] = [];

    const nextProducts = snapshot.products.map((prod) => {
      const delta = prodDeltaMap.get(prod.id) || 0;
      if (delta === 0) return prod;
      const newQty = Math.max(0, Math.round((prod.stockQty + delta) * 100) / 100);
      movements.push({
        id: `sm-edit-${Date.now()}-${prod.id}`,
        productId: prod.id,
        productName: prod.name,
        type: 'bill_edit_revert',
        deltaQty: delta,
        previousQty: prod.stockQty,
        newQty,
        note: `Bill ${oldBill.billNumber} edited`,
        createdByStaffName: staffName,
        createdAt: now,
      });
      return { ...prod, stockQty: newQty, updatedAt: now };
    });

    // Adjust customer udhaar difference
    const creditDelta = Math.round((totals.creditAmount - oldBill.creditAmount) * 100) / 100;
    let nextCustomers = snapshot.customers;
    let nextLedger = snapshot.ledgerEntries;

    if (oldBill.customerId !== 'walkin' && creditDelta !== 0) {
      nextCustomers = snapshot.customers.map((c) =>
        c.id === oldBill.customerId
          ? {
              ...c,
              totalCredit: Math.max(0, Math.round((c.totalCredit + creditDelta) * 100) / 100),
              outstandingBalance: Math.max(0, Math.round((c.outstandingBalance + creditDelta) * 100) / 100),
              lastTransactionAt: now,
            }
          : c
      );
      nextLedger = [
        {
          id: `led-edit-${Date.now()}`,
          customerId: oldBill.customerId,
          customerName: oldBill.customerName,
          type: 'adjustment',
          amount: Math.abs(creditDelta),
          paymentMethod: updated.paymentMethod,
          billId: oldBill.id,
          billNumber: oldBill.billNumber,
          note: `Bill ${oldBill.billNumber} edit (${creditDelta > 0 ? '+' : '-'}${Math.abs(creditDelta)})`,
          createdByStaffId: emp?.id || 'emp-owner',
          createdByStaffName: staffName,
          createdAt: now,
        },
        ...snapshot.ledgerEntries,
      ];
    }

    const editedBill: Bill = {
      ...oldBill,
      items: totals.items,
      subtotal: totals.subtotal,
      discount: totals.discount,
      grandTotal: totals.grandTotal,
      paidAmount: totals.paidAmount,
      cashPaid: totals.cashPaid,
      upiPaid: totals.upiPaid,
      creditAmount: totals.creditAmount,
      paymentMethod: updated.paymentMethod,
      notes: updated.notes ?? oldBill.notes,
      status: 'edited',
      updatedAt: now,
      editHistory: [
        ...oldBill.editHistory,
        {
          editedAt: now,
          editedBy: staffName,
          summary: reasonSummary || 'Bill items/payment updated',
          prevTotal: oldBill.grandTotal,
          newTotal: totals.grandTotal,
        },
      ],
    };

    const oldSummary = `${oldBill.items.map((i) => `${i.productName}×${i.quantity}`).join(', ')} | Total: ₹${oldBill.grandTotal} | Paid: ₹${oldBill.paidAmount} | Udhaar: ₹${oldBill.creditAmount}`;
    const newSummary = `${editedBill.items.map((i) => `${i.productName}×${i.quantity}`).join(', ')} | Total: ₹${editedBill.grandTotal} | Paid: ₹${editedBill.paidAmount} | Udhaar: ₹${editedBill.creditAmount}`;

    const editAudits: AuditTrailEntry[] = [
      buildAuditEntry(
        snapshot,
        {
          category: 'bill_edit',
          action: 'Bill Edited',
          entityType: 'bill',
          entityId: editedBill.id,
          entityLabel: `${editedBill.billNumber} (${editedBill.customerName})`,
          previousValue: oldSummary,
          newValue: newSummary,
          reason: reasonSummary || 'Bill items/payment updated',
        },
        now
      ),
      ...movements.map((m) =>
        buildAuditEntry(
          snapshot,
          {
            category: 'stock_adjustment',
            action: 'Bill Edit Stock Recalculation',
            entityType: 'product',
            entityId: m.productId,
            entityLabel: m.productName,
            previousValue: `Stock: ${m.previousQty}`,
            newValue: `Stock: ${m.newQty} (${m.deltaQty > 0 ? `+${m.deltaQty}` : m.deltaQty})`,
            reason: `Edit on ${editedBill.billNumber}`,
          },
          now
        )
      ),
    ];

    const nextBills = snapshot.bills.map((b) => (b.id === billId ? editedBill : b));
    const next: ShopSnapshot = {
      ...snapshot,
      products: nextProducts,
      customers: nextCustomers,
      bills: nextBills,
      ledgerEntries: nextLedger,
      stockMovements: [...movements, ...snapshot.stockMovements],
      demandList: generateDeterministicDemandList(nextProducts, nextBills, snapshot.demandList),
      activityLogs: appendLog(
        snapshot,
        'Bill Edited',
        'bill',
        editedBill.id,
        `${editedBill.billNumber}: ₹${oldBill.grandTotal} -> ₹${editedBill.grandTotal}`
      ),
      auditTrail: [...editAudits, ...(snapshot.auditTrail || [])].slice(0, 500),
    };
    await persist(next, {
      entityType: 'bill',
      entityId: editedBill.id,
      operation: 'update',
      summary: `Edited ${editedBill.billNumber} (₹${oldBill.grandTotal} → ₹${editedBill.grandTotal})`,
    });
    showToast(`Updated ${editedBill.billNumber} and recalculated stock & ledger.`);
    return editedBill;
  };

  const importBillFromTransfer = async (bill: Bill) => {
    if (!snapshot) return;
    // Duplicate bill protection
    if (snapshot.bills.some((b) => b.billNumber === bill.billNumber)) {
      showToast(`Duplicate blocked: ${bill.billNumber} already exists.`);
      return;
    }
    const importAudit = buildAuditEntry(snapshot, {
      category: 'financial',
      action: 'Bill Imported',
      entityType: 'bill',
      entityId: bill.id,
      entityLabel: `${bill.billNumber} (${bill.customerName})`,
      previousValue: 'Not on device',
      newValue: `Imported Total: ₹${bill.grandTotal}`,
      reason: 'Peer device transfer',
    });
    const next: ShopSnapshot = {
      ...snapshot,
      bills: [bill, ...snapshot.bills],
      activityLogs: appendLog(snapshot, 'Bill Imported', 'bill', bill.id, `Transferred ${bill.billNumber}`),
      auditTrail: [importAudit, ...(snapshot.auditTrail || [])].slice(0, 500),
    };
    await persist(next, {
      entityType: 'bill',
      entityId: bill.id,
      operation: 'create',
      summary: `Imported bill ${bill.billNumber}`,
    });
    showToast(`Imported bill ${bill.billNumber}.`);
  };

  const recordRepayment = async (
    customerId: string,
    amount: number,
    method: 'cash' | 'upi',
    note: string
  ) => {
    if (!snapshot) return;
    const customer = snapshot.customers.find((c) => c.id === customerId);
    if (!customer) return;
    const cleanAmt = Math.max(0, Number(amount) || 0);
    if (cleanAmt <= 0) return;
    const now = new Date().toISOString();
    const emp = activeEmployee || snapshot.employees[0];

    const nextCustomers = snapshot.customers.map((c) =>
      c.id === customerId
        ? {
            ...c,
            totalPaid: Math.round((c.totalPaid + cleanAmt) * 100) / 100,
            outstandingBalance: Math.max(0, Math.round((c.outstandingBalance - cleanAmt) * 100) / 100),
            lastTransactionAt: now,
          }
        : c
    );

    const entry: LedgerEntry = {
      id: `led-pay-${Date.now()}`,
      customerId: customer.id,
      customerName: customer.name,
      type: 'repayment',
      amount: cleanAmt,
      paymentMethod: method,
      note: note || `Repayment via ${method.toUpperCase()}`,
      createdByStaffId: emp?.id || 'emp-owner',
      createdByStaffName: emp?.name || snapshot.shopProfile.ownerName,
      createdAt: now,
    };

    const newOutstanding = Math.max(
      0,
      Math.round((customer.outstandingBalance - cleanAmt) * 100) / 100
    );
    const repayAudit = buildAuditEntry(
      snapshot,
      {
        category: 'financial',
        action: 'Udhaar Repayment',
        entityType: 'ledger',
        entityId: entry.id,
        entityLabel: `${customer.name}`,
        previousValue: `Outstanding: ₹${customer.outstandingBalance}`,
        newValue: `Outstanding: ₹${newOutstanding} (Repaid ₹${cleanAmt} via ${method.toUpperCase()})`,
        reason: note || undefined,
      },
      now
    );

    const next: ShopSnapshot = {
      ...snapshot,
      customers: nextCustomers,
      ledgerEntries: [entry, ...snapshot.ledgerEntries],
      activityLogs: appendLog(
        snapshot,
        'Udhaar Repayment',
        'customer',
        customer.id,
        `${customer.name} repaid ₹${cleanAmt} (${method.toUpperCase()})`
      ),
      auditTrail: [repayAudit, ...(snapshot.auditTrail || [])].slice(0, 500),
    };
    await persist(next, {
      entityType: 'ledger',
      entityId: entry.id,
      operation: 'create',
      summary: `${customer.name} repaid ₹${cleanAmt}`,
    });
    showToast(`Recorded ₹${cleanAmt} repayment from ${customer.name}.`);
  };

  const addCustomerHandler = addCustomer;

  const recordExpense = async (
    title: string,
    category: string,
    amount: number,
    method: 'cash' | 'upi',
    supplierName: string,
    note: string
  ) => {
    if (!snapshot) return;
    const cleanAmt = Math.max(0, Number(amount) || 0);
    if (cleanAmt <= 0) return;
    const now = new Date().toISOString();
    const emp = activeEmployee || snapshot.employees[0];

    const exp: Expense = {
      id: `exp-${Date.now()}`,
      title: title.trim(),
      category: category.trim() || 'General',
      amount: cleanAmt,
      paymentMethod: method,
      supplierName: supplierName.trim(),
      note: note.trim(),
      createdByStaffId: emp?.id || 'emp-owner',
      createdByStaffName: emp?.name || snapshot.shopProfile.ownerName,
      createdAt: now,
    };

    const expAudit = buildAuditEntry(
      snapshot,
      {
        category: 'financial',
        action: 'Expense Logged',
        entityType: 'expense',
        entityId: exp.id,
        entityLabel: exp.title,
        previousValue: 'No entry',
        newValue: `₹${cleanAmt} (${method.toUpperCase()}) · ${exp.category}`,
        reason: exp.note || undefined,
      },
      now
    );

    const next: ShopSnapshot = {
      ...snapshot,
      expenses: [exp, ...snapshot.expenses],
      activityLogs: appendLog(snapshot, 'Expense Logged', 'expense', exp.id, `${exp.title} (₹${cleanAmt})`),
      auditTrail: [expAudit, ...(snapshot.auditTrail || [])].slice(0, 500),
    };
    await persist(next, {
      entityType: 'expense',
      entityId: exp.id,
      operation: 'create',
      summary: `Expense: ${exp.title} (₹${cleanAmt})`,
    });
    showToast(`Saved expense: ${exp.title}`);
  };

  const saveProduct = async (product: Omit<Product, 'id' | 'updatedAt'> & { id?: string }) => {
    if (!snapshot) return;
    const now = new Date().toISOString();
    const prevProd = product.id ? snapshot.products.find((p) => p.id === product.id) : undefined;
    const isEdit = Boolean(prevProd);
    const saved: Product = {
      ...product,
      id: product.id || `prod-${Date.now()}`,
      updatedAt: now,
    };
    const nextProducts = isEdit
      ? snapshot.products.map((p) => (p.id === saved.id ? saved : p))
      : [saved, ...snapshot.products];

    const productAudits: AuditTrailEntry[] = [];
    if (
      prevProd &&
      (prevProd.stockQty !== saved.stockQty ||
        prevProd.sellingPrice !== saved.sellingPrice ||
        prevProd.purchasePrice !== saved.purchasePrice)
    ) {
      productAudits.push(
        buildAuditEntry(
          snapshot,
          {
            category: prevProd.stockQty !== saved.stockQty ? 'stock_adjustment' : 'financial',
            action: 'Product Master Updated',
            entityType: 'product',
            entityId: saved.id,
            entityLabel: saved.name,
            previousValue: `Stock: ${prevProd.stockQty} ${prevProd.unit} · Sell: ₹${prevProd.sellingPrice} · Cost: ₹${prevProd.purchasePrice}`,
            newValue: `Stock: ${saved.stockQty} ${saved.unit} · Sell: ₹${saved.sellingPrice} · Cost: ₹${saved.purchasePrice}`,
          },
          now
        )
      );
    } else if (!prevProd) {
      productAudits.push(
        buildAuditEntry(
          snapshot,
          {
            category: 'stock_adjustment',
            action: 'Product Created',
            entityType: 'product',
            entityId: saved.id,
            entityLabel: saved.name,
            previousValue: 'Not in catalog',
            newValue: `Stock: ${saved.stockQty} ${saved.unit} · Sell: ₹${saved.sellingPrice}`,
          },
          now
        )
      );
    }

    const next: ShopSnapshot = {
      ...snapshot,
      products: nextProducts,
      demandList: generateDeterministicDemandList(nextProducts, snapshot.bills, snapshot.demandList),
      activityLogs: appendLog(snapshot, isEdit ? 'Product Updated' : 'Product Added', 'product', saved.id, saved.name),
      auditTrail: [...productAudits, ...(snapshot.auditTrail || [])].slice(0, 500),
    };
    await persist(next, {
      entityType: 'product',
      entityId: saved.id,
      operation: isEdit ? 'update' : 'create',
      summary: `${isEdit ? 'Updated' : 'Added'} product ${saved.name}`,
    });
    showToast(`Saved ${saved.name}`);
  };

  const addBatch = async (batchInput: Omit<InventoryBatch, 'id' | 'receivedAt'>) => {
    if (!snapshot) return;
    const now = new Date().toISOString();
    const batch: InventoryBatch = {
      ...batchInput,
      id: `batch-${Date.now()}`,
      receivedAt: now,
    };
    const prevProd = snapshot.products.find((p) => p.id === batch.productId);
    const prevQty = prevProd?.stockQty || 0;
    const newQty = Math.round((prevQty + batch.quantity) * 100) / 100;
    const nextProducts = snapshot.products.map((p) =>
      p.id === batch.productId
        ? { ...p, stockQty: newQty, updatedAt: now }
        : p
    );
    const batchAudit = buildAuditEntry(
      snapshot,
      {
        category: 'stock_adjustment',
        action: 'Batch Stock Added',
        entityType: 'batch',
        entityId: batch.id,
        entityLabel: `${batch.productName} (Batch ${batch.batchNo})`,
        previousValue: `Stock: ${prevQty}`,
        newValue: `Stock: ${newQty} (+${batch.quantity})`,
        reason: batch.expiryDate ? `Expiry: ${batch.expiryDate}` : undefined,
      },
      now
    );
    const next: ShopSnapshot = {
      ...snapshot,
      batches: [batch, ...snapshot.batches],
      products: nextProducts,
      activityLogs: appendLog(snapshot, 'Batch Added', 'batch', batch.id, `${batch.productName} (+${batch.quantity})`),
      auditTrail: [batchAudit, ...(snapshot.auditTrail || [])].slice(0, 500),
    };
    await persist(next, {
      entityType: 'batch',
      entityId: batch.id,
      operation: 'create',
      summary: `Batch ${batch.batchNo} (+${batch.quantity} ${batch.productName})`,
    });
    showToast(`Added batch ${batch.batchNo} for ${batch.productName}.`);
  };

  const adjustStock = async (
    productId: string,
    deltaQty: number,
    type: 'adjustment' | 'wastage',
    note: string
  ) => {
    if (!snapshot) return;
    const prod = snapshot.products.find((p) => p.id === productId);
    if (!prod) return;
    const now = new Date().toISOString();
    const newQty = Math.max(0, Math.round((prod.stockQty + deltaQty) * 100) / 100);
    const staffName = activeEmployee?.name || snapshot.shopProfile.ownerName;

    const movement: StockMovement = {
      id: `sm-${Date.now()}`,
      productId: prod.id,
      productName: prod.name,
      type,
      deltaQty,
      previousQty: prod.stockQty,
      newQty,
      note,
      createdByStaffName: staffName,
      createdAt: now,
    };

    const nextProducts = snapshot.products.map((p) =>
      p.id === prod.id ? { ...p, stockQty: newQty, updatedAt: now } : p
    );

    const stockAudit = buildAuditEntry(
      snapshot,
      {
        category: 'stock_adjustment',
        action: type === 'wastage' ? 'Wastage / Expiry Stock Deduction' : 'Manual Stock Adjustment',
        entityType: 'product',
        entityId: prod.id,
        entityLabel: prod.name,
        previousValue: `Stock: ${prod.stockQty} ${prod.unit}`,
        newValue: `Stock: ${newQty} ${prod.unit} (${deltaQty >= 0 ? `+${deltaQty}` : deltaQty})`,
        reason: note || undefined,
      },
      now
    );

    const next: ShopSnapshot = {
      ...snapshot,
      products: nextProducts,
      stockMovements: [movement, ...snapshot.stockMovements],
      demandList: generateDeterministicDemandList(nextProducts, snapshot.bills, snapshot.demandList),
      activityLogs: appendLog(
        snapshot,
        type === 'wastage' ? 'Wastage Logged' : 'Stock Adjusted',
        'product',
        prod.id,
        `${prod.name}: ${prod.stockQty} -> ${newQty} (${note})`
      ),
      auditTrail: [stockAudit, ...(snapshot.auditTrail || [])].slice(0, 500),
    };
    await persist(next, {
      entityType: 'product',
      entityId: prod.id,
      operation: 'update',
      summary: `Stock ${type}: ${prod.name} (${prod.stockQty} → ${newQty})`,
    });
    showToast(`Stock updated for ${prod.name}`);
  };

  const recordWholesalePurchase = async (input: {
    supplierName: string;
    invoiceNo: string;
    billDate: string;
    items: Array<{
      productId?: string;
      productName: string;
      quantity: number;
      unit: string;
      purchasePrice: number;
      batchNo?: string;
      expiryDate?: string;
    }>;
  }): Promise<WholesaleBill> => {
    if (!snapshot) throw new Error('Shop not initialized');
    const now = new Date().toISOString();
    const staffName = activeEmployee?.name || snapshot.shopProfile.ownerName;

    let nextProducts = [...snapshot.products];
    const newBatches: InventoryBatch[] = [];
    const newMovements: StockMovement[] = [];

    const wbItems = input.items.map((item, idx) => {
      let existing = nextProducts.find(
        (p) =>
          (item.productId && p.id === item.productId) ||
          p.name.toLowerCase() === item.productName.trim().toLowerCase()
      );

      const prevPrice = existing ? existing.purchasePrice : item.purchasePrice;
      const deltaPct =
        prevPrice > 0 ? Math.round(((item.purchasePrice - prevPrice) / prevPrice) * 1000) / 10 : 0;

      if (!existing) {
        existing = {
          id: `prod-${Date.now()}-${idx}`,
          name: item.productName.trim(),
          aliases: [item.productName.trim().toLowerCase()],
          sku: `NEW-${Date.now().toString().slice(-4)}`,
          category: 'General',
          unit: item.unit || 'Pc',
          purchasePrice: item.purchasePrice,
          sellingPrice: Math.ceil(item.purchasePrice * 1.15),
          stockQty: item.quantity,
          lowStockThreshold: 5,
          supplierName: input.supplierName,
          storefrontVisible: true,
          updatedAt: now,
        };
        nextProducts = [existing, ...nextProducts];
      } else {
        const oldQty = existing.stockQty;
        const newQty = Math.round((oldQty + item.quantity) * 100) / 100;
        nextProducts = nextProducts.map((p) =>
          p.id === existing!.id
            ? {
                ...p,
                purchasePrice: item.purchasePrice,
                supplierName: input.supplierName || p.supplierName,
                stockQty: newQty,
                updatedAt: now,
              }
            : p
        );
        newMovements.push({
          id: `sm-wb-${Date.now()}-${idx}`,
          productId: existing.id,
          productName: existing.name,
          type: 'wholesale_in',
          deltaQty: item.quantity,
          previousQty: oldQty,
          newQty,
          note: `Wholesale ${input.invoiceNo || input.supplierName}`,
          createdByStaffName: staffName,
          createdAt: now,
        });
      }

      if (item.batchNo || item.expiryDate) {
        newBatches.push({
          id: `batch-${Date.now()}-${idx}`,
          productId: existing.id,
          productName: existing.name,
          batchNo: item.batchNo || `WB-${Date.now().toString().slice(-4)}`,
          quantity: item.quantity,
          purchasePrice: item.purchasePrice,
          expiryDate: item.expiryDate || '',
          receivedAt: now,
          supplierName: input.supplierName,
        });
      }

      return {
        productId: existing.id,
        productName: existing.name,
        quantity: item.quantity,
        unit: item.unit || existing.unit,
        purchasePrice: item.purchasePrice,
        prevPurchasePrice: prevPrice,
        priceDeltaPct: deltaPct,
        batchNo: item.batchNo || '',
        expiryDate: item.expiryDate || '',
      };
    });

    const totalAmount = Math.round(
      wbItems.reduce((s, i) => s + i.quantity * i.purchasePrice, 0) * 100
    ) / 100;

    const wb: WholesaleBill = {
      id: `wb-${Date.now()}`,
      supplierName: input.supplierName.trim() || 'Wholesale Supplier',
      invoiceNo: input.invoiceNo.trim() || `INV-${Date.now().toString().slice(-5)}`,
      billDate: input.billDate || now.slice(0, 10),
      items: wbItems,
      totalAmount,
      createdAt: now,
    };

    const wbAudits: AuditTrailEntry[] = [
      buildAuditEntry(
        snapshot,
        {
          category: 'financial',
          action: 'Wholesale Purchase Recorded',
          entityType: 'wholesale',
          entityId: wb.id,
          entityLabel: `${wb.supplierName} (${wb.invoiceNo})`,
          previousValue: 'No invoice',
          newValue: `Total: ₹${wb.totalAmount} · ${wb.items.length} item(s)`,
        },
        now
      ),
      ...newMovements.map((m, idx) => {
        const wbItem = wbItems[idx];
        return buildAuditEntry(
          snapshot,
          {
            category: 'stock_adjustment',
            action: 'Wholesale Stock & Rate Update',
            entityType: 'product',
            entityId: m.productId,
            entityLabel: m.productName,
            previousValue: wbItem
              ? `Stock: ${m.previousQty} · Cost: ₹${wbItem.prevPurchasePrice}`
              : `Stock: ${m.previousQty}`,
            newValue: wbItem
              ? `Stock: ${m.newQty} (+${m.deltaQty}) · Cost: ₹${wbItem.purchasePrice}`
              : `Stock: ${m.newQty} (+${m.deltaQty})`,
            reason: `Wholesale ${wb.invoiceNo}`,
          },
          now
        );
      }),
    ];

    const next: ShopSnapshot = {
      ...snapshot,
      products: nextProducts,
      batches: [...newBatches, ...snapshot.batches],
      wholesaleBills: [wb, ...snapshot.wholesaleBills],
      stockMovements: [...newMovements, ...snapshot.stockMovements],
      demandList: generateDeterministicDemandList(nextProducts, snapshot.bills, snapshot.demandList),
      activityLogs: appendLog(
        snapshot,
        'Wholesale Bill Recorded',
        'wholesale',
        wb.id,
        `${wb.supplierName} (${wb.invoiceNo}) · ₹${wb.totalAmount}`
      ),
      auditTrail: [...wbAudits, ...(snapshot.auditTrail || [])].slice(0, 500),
    };
    await persist(next, {
      entityType: 'wholesale',
      entityId: wb.id,
      operation: 'create',
      summary: `Wholesale ${wb.invoiceNo} · ₹${wb.totalAmount}`,
    });
    showToast(`Wholesale bill ${wb.invoiceNo} saved and stock updated.`);
    return wb;
  };

  const refreshDemandList = async () => {
    if (!snapshot) return;
    const demandList = generateDeterministicDemandList(
      snapshot.products,
      snapshot.bills,
      snapshot.demandList
    );
    await persist({ ...snapshot, demandList });
    showToast('Demand list refreshed from current stock and 7-day sales velocity.');
  };

  const toggleDemandCheck = async (demandId: string) => {
    if (!snapshot) return;
    const demandList = snapshot.demandList.map((d) =>
      d.id === demandId ? { ...d, checked: !d.checked } : d
    );
    await persist({ ...snapshot, demandList });
  };

  const addCustomDemandItem = async (
    productName: string,
    qty: number,
    unit: string,
    supplierName: string
  ) => {
    if (!snapshot) return;
    const item: DemandItem = {
      id: `dem-custom-${Date.now()}`,
      productId: '',
      productName: productName.trim(),
      suggestedQty: Math.max(1, qty),
      unit: unit || 'Pc',
      reason: 'Added manually / via voice request',
      priority: 'medium',
      estimatedCost: 0,
      checked: false,
      supplierName: supplierName || 'General Wholesale',
      createdAt: new Date().toISOString(),
    };
    await persist({ ...snapshot, demandList: [item, ...snapshot.demandList] });
    showToast(`Added ${item.productName} to Demand List.`);
  };

  const addEmployeeProfile = async (
    name: string,
    role: Employee['role'],
    pin: string,
    permissions: EmployeePermissions
  ) => {
    if (!snapshot) return;
    const pinHash = await hashPin(pin);
    const emp: Employee = {
      id: `emp-${Date.now()}`,
      name: name.trim(),
      role,
      pinHash,
      permissions,
      active: true,
      createdAt: new Date().toISOString(),
    };
    const next: ShopSnapshot = {
      ...snapshot,
      employees: [...snapshot.employees, emp],
      activityLogs: appendLog(snapshot, 'Employee Added', 'employee', emp.id, `${emp.name} (${emp.role})`),
    };
    await persist(next);
    showToast(`Added staff member ${emp.name}`);
  };

  const updateEmployeePermissions = async (id: string, permissions: EmployeePermissions) => {
    if (!snapshot) return;
    const next: ShopSnapshot = {
      ...snapshot,
      employees: snapshot.employees.map((e) => (e.id === id ? { ...e, permissions } : e)),
    };
    await persist(next);
    showToast('Updated staff permissions.');
  };

  const saveAudioSession = async (session: AudioSession) => {
    if (!snapshot) return;
    const next: ShopSnapshot = {
      ...snapshot,
      audioSessions: [session, ...snapshot.audioSessions.filter((s) => s.id !== session.id)],
    };
    await persist(next);
  };

  const updateAudioCandidateStatus = async (
    sessionId: string,
    candidateId: string,
    status: CandidateAudioEntry['status'],
    edited?: Partial<CandidateAudioEntry>
  ) => {
    if (!snapshot) return;
    const nextSessions = snapshot.audioSessions.map((sess) => {
      if (sess.id !== sessionId) return sess;
      const updatedEntries = sess.candidateEntries.map((c) =>
        c.id === candidateId ? { ...c, ...edited, status } : c
      );
      const allDone = updatedEntries.every((c) => c.status !== 'pending');
      return {
        ...sess,
        status: allDone ? ('reviewed' as const) : sess.status,
        candidateEntries: updatedEntries,
      };
    });
    await persist({ ...snapshot, audioSessions: nextSessions });
  };

  const purgeAllAudioNow = async () => {
    if (!snapshot) return;
    await persist({ ...snapshot, audioSessions: [] });
    showToast('All recorded audio sessions and transcripts purged.');
  };

  const restoreSnapshot = async (newSnapshot: ShopSnapshot) => {
    const normalized: ShopSnapshot = {
      ...newSnapshot,
      auditTrail: Array.isArray(newSnapshot.auditTrail) ? newSnapshot.auditTrail : [],
    };
    await persist(normalized);
    await refreshSyncState();
    setActiveEmployeeId(normalized.employees[0]?.id || 'emp-owner');
    setActivePage('dashboard');
    showToast(`Restored ${normalized.shopProfile.shopName} to device storage.`);
  };

  const resetToClean = async () => {
    await clearAllLocalData();
    const blank = await createEmptySnapshot();
    await persist(blank);
    await refreshSyncState();
    setActivePage('welcome');
    showToast('Local device data cleared.');
  };

  const markBackupSynced = async (destination: 'cloud' | 'encrypted_file') => {
    const updated = await markSyncCompleted(destination);
    setSyncQueue(updated.queue);
    setSyncMeta(updated.meta);
  };

  const clearSyncedHistory = async () => {
    const updated = await clearSyncedQueueItems();
    setSyncQueue(updated.queue);
    setSyncMeta(updated.meta);
    showToast('Cleared synced queue history.');
  };

  const pendingSyncCount = syncQueue.filter((q) => !q.synced).length;

  return (
    <ShopContext.Provider
      value={{
        snapshot,
        loading,
        activePage,
        setActivePage,
        pageFilterQuery,
        setPageFilterQuery,
        activeEmployee,
        switchEmployee,
        firebaseUser,
        toast,
        showToast,
        initDemoShop,
        completeSetup,
        updateShopProfile,
        confirmNewBill,
        editExistingBill,
        importBillFromTransfer,
        recordRepayment,
        addCustomer: addCustomerHandler,
        recordExpense,
        saveProduct,
        addBatch,
        adjustStock,
        recordWholesalePurchase,
        refreshDemandList,
        toggleDemandCheck,
        addCustomDemandItem,
        addEmployeeProfile,
        updateEmployeePermissions,
        saveAudioSession,
        updateAudioCandidateStatus,
        purgeAllAudioNow,
        restoreSnapshot,
        resetToClean,
        syncQueue,
        syncMeta,
        pendingSyncCount,
        markBackupSynced,
        clearSyncedHistory,
      }}
    >
      {children}
    </ShopContext.Provider>
  );
};

export function useShop(): ShopContextValue {
  const ctx = useContext(ShopContext);
  if (!ctx) throw new Error('useShop must be used inside ShopProvider');
  return ctx;
}
