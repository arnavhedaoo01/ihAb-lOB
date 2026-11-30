import { openDB, type DBSchema, type IDBPDatabase, type StoreNames } from 'idb';
import type {
  ActivityLog,
  AudioSession,
  AuditTrailEntry,
  Bill,
  Customer,
  DemandItem,
  Employee,
  Expense,
  InventoryBatch,
  LedgerEntry,
  Product,
  ShopProfile,
  ShopSnapshot,
  StockMovement,
  SyncMeta,
  SyncQueueItem,
  WholesaleBill,
} from '../types';

interface BolBahiDB extends DBSchema {
  shopProfile: { key: string; value: ShopProfile };
  products: { key: string; value: Product };
  batches: { key: string; value: InventoryBatch };
  customers: { key: string; value: Customer };
  bills: { key: string; value: Bill };
  ledgerEntries: { key: string; value: LedgerEntry };
  expenses: { key: string; value: Expense };
  wholesaleBills: { key: string; value: WholesaleBill };
  stockMovements: { key: string; value: StockMovement };
  demandList: { key: string; value: DemandItem };
  employees: { key: string; value: Employee };
  activityLogs: { key: string; value: ActivityLog };
  audioSessions: { key: string; value: AudioSession };
  auditTrail: { key: string; value: AuditTrailEntry };
  syncQueue: { key: string; value: SyncQueueItem };
  syncMeta: { key: string; value: SyncMeta };
}

type BolBahiStore = StoreNames<BolBahiDB>;

const SNAPSHOT_STORE_NAMES: BolBahiStore[] = [
  'shopProfile',
  'products',
  'batches',
  'customers',
  'bills',
  'ledgerEntries',
  'expenses',
  'wholesaleBills',
  'stockMovements',
  'demandList',
  'employees',
  'activityLogs',
  'audioSessions',
  'auditTrail',
];

const ALL_STORE_NAMES: BolBahiStore[] = [
  ...SNAPSHOT_STORE_NAMES,
  'syncQueue',
  'syncMeta',
];

const DB_NAME = 'bol-bahi-db';
const DB_VERSION = 2;

let dbPromise: Promise<IDBPDatabase<BolBahiDB>> | null = null;

export function getDb(): Promise<IDBPDatabase<BolBahiDB>> {
  if (!dbPromise) {
    dbPromise = openDB<BolBahiDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        for (const storeName of ALL_STORE_NAMES) {
          if (!db.objectStoreNames.contains(storeName)) {
            db.createObjectStore(storeName, { keyPath: 'id' });
          }
        }
      },
    });
  }
  return dbPromise;
}

export async function loadFullSnapshot(): Promise<ShopSnapshot | null> {
  const db = await getDb();
  const profile = await db.get('shopProfile', 'primary');
  if (!profile) {
    return null;
  }

  // Enforce automatic audio expiry on load
  const nowIso = new Date().toISOString();
  const allAudio = await db.getAll('audioSessions');
  const validAudio: AudioSession[] = [];
  for (const session of allAudio) {
    if (session.expiresAt && session.expiresAt <= nowIso) {
      await db.delete('audioSessions', session.id);
    } else {
      validAudio.push(session);
    }
  }

  const [
    products,
    batches,
    customers,
    bills,
    ledgerEntries,
    expenses,
    wholesaleBills,
    stockMovements,
    demandList,
    employees,
    activityLogs,
    auditTrail,
  ] = await Promise.all([
    db.getAll('products'),
    db.getAll('batches'),
    db.getAll('customers'),
    db.getAll('bills'),
    db.getAll('ledgerEntries'),
    db.getAll('expenses'),
    db.getAll('wholesaleBills'),
    db.getAll('stockMovements'),
    db.getAll('demandList'),
    db.getAll('employees'),
    db.getAll('activityLogs'),
    db.getAll('auditTrail'),
  ]);

  return {
    shopProfile: profile,
    products,
    batches,
    customers,
    bills: bills.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    ledgerEntries: ledgerEntries.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    expenses: expenses.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    wholesaleBills: wholesaleBills.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    stockMovements: stockMovements.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    demandList,
    employees,
    activityLogs: activityLogs.sort((a, b) => b.timestamp.localeCompare(a.timestamp)),
    audioSessions: validAudio.sort((a, b) => b.startedAt.localeCompare(a.startedAt)),
    auditTrail: auditTrail.sort((a, b) => b.timestamp.localeCompare(a.timestamp)),
  };
}

export async function saveFullSnapshot(snapshot: ShopSnapshot): Promise<void> {
  const db = await getDb();
  const tx = db.transaction(SNAPSHOT_STORE_NAMES, 'readwrite');
  await Promise.all(SNAPSHOT_STORE_NAMES.map((name) => tx.objectStore(name).clear()));

  await tx.objectStore('shopProfile').put(snapshot.shopProfile);
  await Promise.all([
    ...snapshot.products.map((item) => tx.objectStore('products').put(item)),
    ...snapshot.batches.map((item) => tx.objectStore('batches').put(item)),
    ...snapshot.customers.map((item) => tx.objectStore('customers').put(item)),
    ...snapshot.bills.map((item) => tx.objectStore('bills').put(item)),
    ...snapshot.ledgerEntries.map((item) => tx.objectStore('ledgerEntries').put(item)),
    ...snapshot.expenses.map((item) => tx.objectStore('expenses').put(item)),
    ...snapshot.wholesaleBills.map((item) => tx.objectStore('wholesaleBills').put(item)),
    ...snapshot.stockMovements.map((item) => tx.objectStore('stockMovements').put(item)),
    ...snapshot.demandList.map((item) => tx.objectStore('demandList').put(item)),
    ...snapshot.employees.map((item) => tx.objectStore('employees').put(item)),
    ...snapshot.activityLogs.map((item) => tx.objectStore('activityLogs').put(item)),
    ...snapshot.audioSessions.map((item) => tx.objectStore('audioSessions').put(item)),
    ...(snapshot.auditTrail || []).map((item) => tx.objectStore('auditTrail').put(item)),
  ]);

  await tx.done;
}

export async function clearAllLocalData(): Promise<void> {
  const db = await getDb();
  const tx = db.transaction(ALL_STORE_NAMES, 'readwrite');
  await Promise.all(ALL_STORE_NAMES.map((name) => tx.objectStore(name).clear()));
  await tx.done;
}

const DEFAULT_SYNC_META: SyncMeta = {
  id: 'sync-meta',
  lastCloudSyncAt: null,
  lastEncryptedExportAt: null,
  lastBackupDestination: null,
};

export async function loadSyncState(): Promise<{ queue: SyncQueueItem[]; meta: SyncMeta }> {
  const db = await getDb();
  const [queue, meta] = await Promise.all([
    db.getAll('syncQueue'),
    db.get('syncMeta', 'sync-meta'),
  ]);
  return {
    queue: queue.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    meta: meta || DEFAULT_SYNC_META,
  };
}

export async function enqueueSyncMutation(
  item: Omit<SyncQueueItem, 'id' | 'createdAt' | 'synced'>
): Promise<SyncQueueItem> {
  const db = await getDb();
  const entry: SyncQueueItem = {
    ...item,
    id: `sync-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    createdAt: new Date().toISOString(),
    synced: false,
  };
  await db.put('syncQueue', entry);
  return entry;
}

export async function markSyncCompleted(
  destination: 'cloud' | 'encrypted_file'
): Promise<{ queue: SyncQueueItem[]; meta: SyncMeta }> {
  const db = await getDb();
  const now = new Date().toISOString();
  const allQueue = await db.getAll('syncQueue');
  const existingMeta = (await db.get('syncMeta', 'sync-meta')) || DEFAULT_SYNC_META;

  const updatedMeta: SyncMeta = {
    id: 'sync-meta',
    lastCloudSyncAt: destination === 'cloud' ? now : existingMeta.lastCloudSyncAt,
    lastEncryptedExportAt:
      destination === 'encrypted_file' ? now : existingMeta.lastEncryptedExportAt,
    lastBackupDestination: destination,
  };

  const tx = db.transaction(['syncQueue', 'syncMeta'], 'readwrite');
  const updatedQueue: SyncQueueItem[] = [];
  for (const item of allQueue) {
    const nextItem: SyncQueueItem = item.synced
      ? item
      : { ...item, synced: true, syncedAt: now };
    updatedQueue.push(nextItem);
    await tx.objectStore('syncQueue').put(nextItem);
  }
  await tx.objectStore('syncMeta').put(updatedMeta);
  await tx.done;

  return {
    queue: updatedQueue.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    meta: updatedMeta,
  };
}

export async function clearSyncedQueueItems(): Promise<{ queue: SyncQueueItem[]; meta: SyncMeta }> {
  const db = await getDb();
  const allQueue = await db.getAll('syncQueue');
  const tx = db.transaction('syncQueue', 'readwrite');
  for (const item of allQueue) {
    if (item.synced) {
      await tx.objectStore('syncQueue').delete(item.id);
    }
  }
  await tx.done;
  return loadSyncState();
}

export async function hashPin(pin: string): Promise<string> {
  const data = new TextEncoder().encode(`bol-bahi-pin:${pin}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}
