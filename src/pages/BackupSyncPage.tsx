import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Cloud,
  Database,
  Download,
  FileLock2,
  Lock,
  LogIn,
  LogOut,
  RefreshCw,
  Trash2,
  Upload,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { useShop } from '../context/ShopContext';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { formatDateTime } from '../lib/businessEngine';
import {
  decryptBackupFileText,
  downloadEncryptedBackupFile,
} from '../lib/cryptoBackup';
import {
  decryptCloudBackup,
  deleteEncryptedCloudBackup,
  listEncryptedCloudBackups,
  signInWithGoogle,
  signOutGoogle,
  uploadEncryptedCloudBackup,
  type CloudBackupMeta,
} from '../lib/firebase';
import { downloadJsonFile } from '../lib/shareUtils';
import type { ShopSnapshot } from '../types';

export const BackupSyncPage: React.FC = () => {
  const {
    snapshot,
    firebaseUser,
    syncQueue,
    syncMeta,
    pendingSyncCount,
    markBackupSynced,
    clearSyncedHistory,
    restoreSnapshot,
    showToast,
  } = useShop();
  const isOnline = useOnlineStatus();

  const [filePassphrase, setFilePassphrase] = useState('');
  const [restorePassphrase, setRestorePassphrase] = useState('');
  const [pendingFileText, setPendingFileText] = useState('');
  const [pendingFileName, setPendingFileName] = useState('');

  const [cloudPassphrase, setCloudPassphrase] = useState('');
  const [cloudBackups, setCloudBackups] = useState<CloudBackupMeta[]>([]);
  const [cloudBusy, setCloudBusy] = useState(false);
  const [loadingCloudList, setLoadingCloudList] = useState(false);

  const fetchCloudList = async () => {
    if (!firebaseUser) return;
    setLoadingCloudList(true);
    try {
      const list = await listEncryptedCloudBackups();
      setCloudBackups(list);
    } catch {
      // ignore offline read errors
    } finally {
      setLoadingCloudList(false);
    }
  };

  useEffect(() => {
    if (firebaseUser) {
      void fetchCloudList();
    } else {
      setCloudBackups([]);
    }
  }, [firebaseUser]);

  if (!snapshot) return null;

  const handleEncryptedFileExport = async () => {
    try {
      await downloadEncryptedBackupFile(snapshot, filePassphrase);
      await markBackupSynced('encrypted_file');
      showToast('Encrypted backup (.bolbahi-enc.json) downloaded and sync queue marked complete.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not export encrypted file.');
    }
  };

  const handleEncryptedFileRestore = async () => {
    if (!pendingFileText) {
      showToast('Select an encrypted .bolbahi-enc.json file first.');
      return;
    }
    try {
      const restored = await decryptBackupFileText(pendingFileText, restorePassphrase);
      await restoreSnapshot(restored);
      setPendingFileText('');
      setPendingFileName('');
      setRestorePassphrase('');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to decrypt backup file.');
    }
  };

  const handleCloudUpload = async () => {
    setCloudBusy(true);
    try {
      const created = await uploadEncryptedCloudBackup(snapshot, cloudPassphrase);
      setCloudBackups((prev) => [created, ...prev]);
      await markBackupSynced('cloud');
      showToast('Encrypted backup synced to your personal Firebase drive.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Cloud backup failed.');
    } finally {
      setCloudBusy(false);
    }
  };

  const recordTotal =
    snapshot.bills.length +
    snapshot.customers.length +
    snapshot.products.length +
    snapshot.ledgerEntries.length +
    (snapshot.auditTrail?.length || 0);

  return (
    <div className="space-y-6 max-w-5xl">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900">
          Offline Sync Manager & Private Backup
        </h1>
        <p className="text-sm text-slate-500">
          All business records stay on your device in IndexedDB. Export AES-256 encrypted backups to a local file or your personal Firebase drive.
        </p>
      </div>

      {/* 1. IndexedDB Offline-First Sync Manager Status */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-slate-900 text-white flex items-center justify-center shrink-0">
              <Database className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                IndexedDB Offline-First Sync Manager
              </h2>
              <div className="text-xs text-slate-500 flex flex-wrap items-center gap-2 mt-0.5">
                <span className="inline-flex items-center gap-1">
                  {isOnline ? <Wifi className="w-3.5 h-3.5 text-emerald-600" /> : <WifiOff className="w-3.5 h-3.5 text-amber-600" />}
                  {isOnline ? 'Online · Cloud Drive Ready' : 'Offline · Queuing Changes Locally'}
                </span>
                <span>·</span>
                <span className="font-mono tabular-nums">{recordTotal} local records</span>
              </div>
            </div>
          </div>

          {syncQueue.some((q) => q.synced) && (
            <button
              type="button"
              onClick={() => void clearSyncedHistory()}
              className="h-9 px-3 rounded-xl border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              Clear Synced Log
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
            <div className="text-xs text-slate-500">Pending Unbacked Changes</div>
            <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
              {pendingSyncCount}
            </div>
            <div className="text-[11px] text-slate-500 mt-1">
              {pendingSyncCount === 0
                ? 'All local edits backed up'
                : 'Queued in IndexedDB syncQueue'}
            </div>
          </div>
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
            <div className="text-xs text-slate-500">Last Encrypted File Export</div>
            <div className="text-sm font-semibold font-mono tabular-nums text-slate-900 mt-1.5">
              {syncMeta.lastEncryptedExportAt
                ? formatDateTime(syncMeta.lastEncryptedExportAt)
                : 'Not exported yet'}
            </div>
          </div>
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
            <div className="text-xs text-slate-500">Last Firebase Cloud Sync</div>
            <div className="text-sm font-semibold font-mono tabular-nums text-slate-900 mt-1.5">
              {syncMeta.lastCloudSyncAt
                ? formatDateTime(syncMeta.lastCloudSyncAt)
                : 'Not synced yet'}
            </div>
          </div>
        </div>

        {/* Sync Queue Activity List */}
        {syncQueue.length > 0 && (
          <div className="space-y-2">
            <div className="text-xs font-semibold text-slate-600">
              Recent Local IndexedDB Change Queue
            </div>
            <div className="max-h-48 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-xl">
              {syncQueue.slice(0, 12).map((q) => (
                <div key={q.id} className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <span className="font-semibold text-slate-800">{q.summary}</span>
                    <span className="text-slate-400 ml-2 font-mono">
                      {q.entityType} · {q.operation}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0 font-mono tabular-nums">
                    <span className={q.synced ? 'text-emerald-700' : 'text-amber-700 font-semibold'}>
                      {q.synced ? 'Backed Up' : 'Pending'}
                    </span>
                    <span className="text-slate-400">{formatDateTime(q.createdAt)}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* 2. Two Private Backup Destinations */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Option A: Encrypted Local File (.bolbahi-enc.json) */}
        <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 flex items-center justify-center shrink-0">
              <FileLock2 className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                Encrypted File Backup (.bolbahi-enc.json)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Encrypts all bills, udhaar, inventory & audit logs on your device with AES-256-GCM before saving a portable file.
              </p>
            </div>
          </div>

          <div className="space-y-3 pt-2 border-t border-slate-100">
            <div className="text-xs font-semibold text-slate-700">Export Encrypted File</div>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
              <input
                type="password"
                value={filePassphrase}
                onChange={(e) => setFilePassphrase(e.target.value)}
                placeholder="Set encryption passphrase (min 4 chars)"
                className="w-full h-11 pl-10 pr-4 rounded-xl border border-slate-300 text-sm"
              />
            </div>
            <button
              type="button"
              onClick={() => void handleEncryptedFileExport()}
              className="w-full h-11 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold inline-flex items-center justify-center gap-2"
            >
              <Download className="w-4 h-4" />
              <span>Export Encrypted Backup File</span>
            </button>
          </div>

          <div className="space-y-3 pt-4 border-t border-slate-100">
            <div className="text-xs font-semibold text-slate-700">
              Restore from Encrypted File
            </div>
            <label className="w-full h-11 px-4 rounded-xl border border-slate-300 hover:bg-slate-50 text-xs font-semibold text-slate-700 flex items-center justify-center gap-2 cursor-pointer">
              <Upload className="w-4 h-4" />
              <span className="truncate">
                {pendingFileName ? `Selected: ${pendingFileName}` : 'Choose .bolbahi-enc.json File'}
              </span>
              <input
                type="file"
                accept=".json,.bolbahi-enc.json,application/json"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  const reader = new FileReader();
                  reader.onload = () => {
                    setPendingFileText(String(reader.result || ''));
                    setPendingFileName(f.name);
                  };
                  reader.readAsText(f);
                }}
              />
            </label>
            {pendingFileName && (
              <div className="flex gap-2">
                <input
                  type="password"
                  value={restorePassphrase}
                  onChange={(e) => setRestorePassphrase(e.target.value)}
                  placeholder="Enter file passphrase to decrypt"
                  className="flex-1 h-11 px-3.5 rounded-xl border border-slate-300 text-sm"
                />
                <button
                  type="button"
                  onClick={() => void handleEncryptedFileRestore()}
                  className="h-11 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold whitespace-nowrap"
                >
                  Decrypt & Restore
                </button>
              </div>
            )}
          </div>

          <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-3">
            <span className="text-xs text-slate-500">Need unencrypted plain JSON?</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  downloadJsonFile(
                    `bol-bahi-plain-${new Date().toISOString().slice(0, 10)}.json`,
                    snapshot
                  )
                }
                className="text-xs font-semibold text-slate-700 hover:text-slate-900 underline"
              >
                Export JSON
              </button>
              <label className="text-xs font-semibold text-slate-700 hover:text-slate-900 underline cursor-pointer">
                Import JSON
                <input
                  type="file"
                  accept=".json,application/json"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    const reader = new FileReader();
                    reader.onload = async () => {
                      try {
                        const parsed = JSON.parse(String(reader.result || '')) as ShopSnapshot;
                        if (!parsed.shopProfile || !Array.isArray(parsed.products)) {
                          showToast('Invalid BOL-BAHI JSON file.');
                          return;
                        }
                        await restoreSnapshot(parsed);
                      } catch {
                        showToast('Could not parse JSON file.');
                      }
                    };
                    reader.readAsText(f);
                  }}
                />
              </label>
            </div>
          </div>
        </div>

        {/* Option B: Personal Cloud Drive via Firebase */}
        <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 flex items-center justify-center shrink-0">
                <Cloud className="w-5 h-5" />
              </div>
              <div>
                <h2 className="font-display text-base font-bold text-slate-900">
                  Personal Cloud Drive (Firebase)
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Client-side encrypted with your passphrase and isolated to your Google account. Signing in never auto-uploads data.
                </p>
              </div>
            </div>
          </div>

          {!firebaseUser ? (
            <div className="p-5 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
              <div className="text-sm font-semibold text-slate-800">
                Connect your Google account for private cloud backups
              </div>
              <p className="text-xs text-slate-500">
                Your shop ledger stays offline-first on this device. Only encrypted snapshots you manually push are stored in Firestore.
              </p>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await signInWithGoogle();
                    showToast('Connected Google account for private cloud backup.');
                  } catch (err) {
                    showToast(err instanceof Error ? err.message : 'Google Sign-In cancelled.');
                  }
                }}
                className="h-11 px-5 rounded-xl bg-slate-900 text-white text-sm font-semibold inline-flex items-center gap-2"
              >
                <LogIn className="w-4 h-4" />
                <span>Sign In with Google</span>
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-slate-50 border border-slate-200">
                <div className="flex items-center gap-2 text-xs text-slate-700 min-w-0">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span className="truncate font-medium">{firebaseUser.email}</span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void fetchCloudList()}
                    disabled={loadingCloudList}
                    className="h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 inline-flex items-center gap-1"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${loadingCloudList ? 'animate-spin' : ''}`} />
                    <span>Refresh</span>
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await signOutGoogle();
                      showToast('Signed out of Google.');
                    }}
                    className="h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 inline-flex items-center gap-1"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Sign Out</span>
                  </button>
                </div>
              </div>

              <div className="space-y-2.5">
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
                  <input
                    type="password"
                    value={cloudPassphrase}
                    onChange={(e) => setCloudPassphrase(e.target.value)}
                    placeholder="Passphrase to encrypt cloud snapshot (min 4 chars)"
                    className="w-full h-11 pl-10 pr-4 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
                <button
                  type="button"
                  disabled={cloudBusy || !isOnline}
                  onClick={() => void handleCloudUpload()}
                  className="w-full h-11 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold disabled:opacity-50"
                >
                  {cloudBusy
                    ? 'Encrypting & Uploading…'
                    : isOnline
                    ? `Sync Encrypted Snapshot (${pendingSyncCount} pending)`
                    : 'Offline — Connect Internet to Sync'}
                </button>
              </div>

              <div className="space-y-2">
                <div className="text-xs font-semibold text-slate-600">
                  Saved Encrypted Cloud Snapshots ({cloudBackups.length})
                </div>
                {cloudBackups.length === 0 ? (
                  <div className="p-4 rounded-xl border border-slate-200 text-xs text-slate-500 text-center">
                    No cloud backups uploaded yet.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl max-h-64 overflow-y-auto">
                    {cloudBackups.map((b) => (
                      <div key={b.id} className="p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-900 truncate">{b.shopName}</div>
                          <div className="text-slate-500 tabular-nums mt-0.5">
                            {formatDateTime(b.createdAtIso)} · {b.recordSummary}
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={async () => {
                              if (!cloudPassphrase) {
                                showToast('Enter your passphrase above to decrypt and restore.');
                                return;
                              }
                              try {
                                const restored = await decryptCloudBackup(b, cloudPassphrase);
                                await restoreSnapshot(restored);
                              } catch (err) {
                                showToast(err instanceof Error ? err.message : 'Restore failed.');
                              }
                            }}
                            className="h-8 px-3 rounded-lg bg-slate-900 text-white text-xs font-semibold"
                          >
                            Decrypt & Restore
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await deleteEncryptedCloudBackup(b.id);
                              setCloudBackups((prev) => prev.filter((x) => x.id !== b.id));
                              showToast('Cloud backup deleted.');
                            }}
                            className="h-8 px-2.5 rounded-lg border border-slate-300 text-slate-500 hover:text-red-600"
                            aria-label="Delete cloud backup"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
