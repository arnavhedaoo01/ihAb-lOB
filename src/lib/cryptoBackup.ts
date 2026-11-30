import type { ShopSnapshot } from '../types';

export interface EncryptedBackupEnvelope {
  format: 'bol-bahi-encrypted-backup';
  version: 1;
  cipher: 'AES-256-GCM';
  kdf: 'PBKDF2-SHA256';
  iterations: 120000;
  shopName: string;
  recordSummary: string;
  createdAtIso: string;
  salt: string;
  iv: string;
  ciphertext: string;
}

export async function deriveAesKey(passphrase: string, salt: Uint8Array): Promise<CryptoKey> {
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: salt.buffer as ArrayBuffer,
      iterations: 120000,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export function toBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.byteLength; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

export function fromBase64(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export async function encryptSnapshotToEnvelope(
  snapshot: ShopSnapshot,
  passphrase: string
): Promise<EncryptedBackupEnvelope> {
  if (passphrase.trim().length < 4) {
    throw new Error('Encryption passphrase must be at least 4 characters.');
  }

  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesKey(passphrase, salt);

  const plaintext = new TextEncoder().encode(JSON.stringify(snapshot));
  const encryptedBuffer = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: iv.buffer as ArrayBuffer },
    key,
    plaintext
  );

  const shopName = (snapshot.shopProfile.shopName || 'My Shop').slice(0, 120);
  const auditCount = Array.isArray(snapshot.auditTrail) ? snapshot.auditTrail.length : 0;
  const recordSummary = `${snapshot.bills.length} bills · ${snapshot.customers.length} customers · ${snapshot.products.length} items · ${auditCount} audit logs`.slice(
    0,
    160
  );

  return {
    format: 'bol-bahi-encrypted-backup',
    version: 1,
    cipher: 'AES-256-GCM',
    kdf: 'PBKDF2-SHA256',
    iterations: 120000,
    shopName,
    recordSummary,
    createdAtIso: new Date().toISOString(),
    salt: toBase64(salt),
    iv: toBase64(iv),
    ciphertext: toBase64(new Uint8Array(encryptedBuffer)),
  };
}

export async function decryptEnvelopeFields(
  fields: { salt: string; iv: string; ciphertext: string },
  passphrase: string
): Promise<ShopSnapshot> {
  if (!passphrase) {
    throw new Error('Enter your encryption passphrase to decrypt.');
  }
  const salt = fromBase64(fields.salt);
  const iv = fromBase64(fields.iv);
  const ciphertext = fromBase64(fields.ciphertext);
  const key = await deriveAesKey(passphrase, salt);

  try {
    const decrypted = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: iv.buffer as ArrayBuffer },
      key,
      ciphertext.buffer as ArrayBuffer
    );
    const jsonStr = new TextDecoder().decode(decrypted);
    const parsed = JSON.parse(jsonStr) as ShopSnapshot;
    if (!parsed || !parsed.shopProfile || !Array.isArray(parsed.products)) {
      throw new Error('Invalid backup structure');
    }
    return {
      ...parsed,
      auditTrail: Array.isArray(parsed.auditTrail) ? parsed.auditTrail : [],
    };
  } catch {
    throw new Error('Incorrect passphrase or corrupted encrypted backup.');
  }
}

export async function downloadEncryptedBackupFile(
  snapshot: ShopSnapshot,
  passphrase: string
): Promise<EncryptedBackupEnvelope> {
  const envelope = await encryptSnapshotToEnvelope(snapshot, passphrase);
  const blob = new Blob([JSON.stringify(envelope, null, 2)], {
    type: 'application/json',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `bol-bahi-encrypted-${new Date().toISOString().slice(0, 10)}.bolbahi-enc.json`;
  a.click();
  URL.revokeObjectURL(url);
  return envelope;
}

export async function decryptBackupFileText(
  fileText: string,
  passphrase: string
): Promise<ShopSnapshot> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(fileText);
  } catch {
    throw new Error('Selected file is not valid JSON.');
  }

  const env = parsed as Partial<EncryptedBackupEnvelope>;
  if (
    env.format !== 'bol-bahi-encrypted-backup' ||
    !env.salt ||
    !env.iv ||
    !env.ciphertext
  ) {
    throw new Error('This file is not a BOL-BAHI encrypted backup (.bolbahi-enc.json).');
  }

  return decryptEnvelopeFields(
    {
      salt: env.salt,
      iv: env.iv,
      ciphertext: env.ciphertext,
    },
    passphrase
  );
}
