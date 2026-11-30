import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import type { ShopSnapshot } from '../types';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
const googleProvider = new GoogleAuthProvider();

export const OperationType = {
  CREATE: 'create',
  UPDATE: 'update',
  DELETE: 'delete',
  LIST: 'list',
  GET: 'get',
  WRITE: 'write',
} as const;

export type OperationTypeValue = (typeof OperationType)[keyof typeof OperationType];

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationTypeValue;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationTypeValue,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function canReachFirestoreEndpoint(timeoutMs = 3500): Promise<boolean> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return false;
  }
  if (!firebaseConfig.projectId || !firebaseConfig.firestoreDatabaseId || !firebaseConfig.apiKey) {
    return false;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      firebaseConfig.projectId
    )}/databases/${encodeURIComponent(
      firebaseConfig.firestoreDatabaseId
    )}/documents/test/connection?key=${encodeURIComponent(firebaseConfig.apiKey)}`;
    const res = await fetch(url, { method: 'GET', signal: controller.signal });
    // 200, 403 (rules deny), or 404 all confirm the Firestore backend responded
    return res.status > 0;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

export async function testConnection(): Promise<boolean> {
  const reachable = await canReachFirestoreEndpoint();
  if (!reachable) {
    return false;
  }
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      return false;
    }
    // permission-denied means Firestore backend responded cleanly
    return true;
  }
}
void testConnection();

export function subscribeAuth(callback: (user: User | null) => void) {
  return onAuthStateChanged(auth, callback);
}

export async function signInWithGoogle(): Promise<User> {
  const result = await signInWithPopup(auth, googleProvider);
  const user = result.user;

  // Ensure user account doc exists in Firestore for backup parent relation (never uploads local shop data)
  const userPath = `users/${user.uid}`;
  try {
    const userRef = doc(db, 'users', user.uid);
    const snap = await getDoc(userRef);
    const displayName = (user.displayName || 'Shopkeeper').slice(0, 120);
    const email = (user.email || '').slice(0, 254);

    if (!snap.exists()) {
      await setDoc(userRef, {
        uid: user.uid,
        email,
        displayName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(
        userRef,
        {
          email,
          displayName,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userPath);
  }

  return user;
}

export async function signOutGoogle(): Promise<void> {
  await signOut(auth);
}

import {
  decryptEnvelopeFields,
  encryptSnapshotToEnvelope,
} from './cryptoBackup';

export interface CloudBackupMeta {
  id: string;
  shopName: string;
  recordSummary: string;
  salt: string;
  iv: string;
  ciphertext: string;
  schemaVersion: number;
  createdAtIso: string;
}

export async function uploadEncryptedCloudBackup(
  snapshot: ShopSnapshot,
  passphrase: string
): Promise<CloudBackupMeta> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in with Google first to create a cloud backup.');

  const envelope = await encryptSnapshotToEnvelope(snapshot, passphrase);
  if (envelope.ciphertext.length > 790000) {
    throw new Error('Backup exceeds 800KB encrypted cloud document limit. Use Encrypted File export instead.');
  }

  const backupId = `bkp-${Date.now()}`;
  const path = `users/${user.uid}/backups/${backupId}`;

  try {
    await setDoc(doc(db, 'users', user.uid, 'backups', backupId), {
      ownerId: user.uid,
      shopName: envelope.shopName,
      salt: envelope.salt,
      iv: envelope.iv,
      ciphertext: envelope.ciphertext,
      recordSummary: envelope.recordSummary,
      schemaVersion: 1,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }

  return {
    id: backupId,
    shopName: envelope.shopName,
    recordSummary: envelope.recordSummary,
    salt: envelope.salt,
    iv: envelope.iv,
    ciphertext: envelope.ciphertext,
    schemaVersion: 1,
    createdAtIso: envelope.createdAtIso,
  };
}

export async function listEncryptedCloudBackups(): Promise<CloudBackupMeta[]> {
  const user = auth.currentUser;
  if (!user) return [];
  const path = `users/${user.uid}/backups`;
  try {
    const q = query(
      collection(db, 'users', user.uid, 'backups'),
      where('ownerId', '==', user.uid),
      orderBy('createdAt', 'desc')
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      const ts = data.createdAt?.toDate ? data.createdAt.toDate().toISOString() : new Date().toISOString();
      return {
        id: d.id,
        shopName: String(data.shopName || ''),
        recordSummary: String(data.recordSummary || ''),
        salt: String(data.salt || ''),
        iv: String(data.iv || ''),
        ciphertext: String(data.ciphertext || ''),
        schemaVersion: Number(data.schemaVersion || 1),
        createdAtIso: ts,
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function decryptCloudBackup(
  backup: CloudBackupMeta,
  passphrase: string
): Promise<ShopSnapshot> {
  return decryptEnvelopeFields(
    {
      salt: backup.salt,
      iv: backup.iv,
      ciphertext: backup.ciphertext,
    },
    passphrase
  );
}

export async function deleteEncryptedCloudBackup(backupId: string): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  const path = `users/${user.uid}/backups/${backupId}`;
  try {
    await deleteDoc(doc(db, 'users', user.uid, 'backups', backupId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
