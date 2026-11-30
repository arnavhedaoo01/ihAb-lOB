# BOL-BAHI Firestore Security Specification

## 1. Data Invariants
1. **Strict Owner Isolation**: Every user profile (`/users/{userId}`) and every encrypted cloud backup (`/users/{userId}/backups/{backupId}`) is strictly owned by `request.auth.uid == userId` and `request.auth.token.email_verified == true`.
2. **Encrypted Payload Only**: Backups stored in Firestore contain AES-GCM encrypted ciphertext (`ciphertext`, `iv`, `salt`) generated client-side; plaintext customer balances or bills are never stored unencrypted in Firestore.
3. **Immutable Ownership & Creation Timestamps**: `uid`, `ownerId`, and `createdAt` cannot be modified after creation. All timestamps (`createdAt`, `updatedAt`) must equal `request.time`.
4. **Strict Key & Size Constraints**: Unknown shadow fields are rejected via `hasAll` and `hasOnly` on `create` and `affectedKeys().hasOnly(...)` on `update`. All string and path IDs enforce strict length and regex bounds.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unauthenticated Read/Write**: `request.auth == null` reading `/users/u1/backups/b1` -> `PERMISSION_DENIED`.
2. **Unverified Email Write**: `request.auth.token.email_verified == false` writing `/users/u1` -> `PERMISSION_DENIED`.
3. **Cross-User Read (PII Leak)**: `u2` reading `/users/u1` or `/users/u1/backups/b1` -> `PERMISSION_DENIED`.
4. **Cross-User List Scraping**: `u2` querying `/users/u1/backups` -> `PERMISSION_DENIED`.
5. **Identity Spoofing on Create**: `u1` creating `/users/u1/backups/b1` with `ownerId: "u2"` -> `PERMISSION_DENIED`.
6. **Shadow Field Injection**: `u1` creating `/users/u1` with extra field `isAdmin: true` -> `PERMISSION_DENIED`.
7. **Path ID Poisoning**: `u1` creating `/users/u1/backups/../../evil` or 200-char ID -> `PERMISSION_DENIED`.
8. **Timestamp Forgery**: `u1` creating `/users/u1/backups/b1` with client-supplied past `createdAt` instead of `request.time` -> `PERMISSION_DENIED`.
9. **Immutable Field Tampering**: `u1` updating `/users/u1/backups/b1` changing `ownerId` or `createdAt` -> `PERMISSION_DENIED`.
10. **Type Poisoning**: `u1` updating `schemaVersion` to string `"1"` or `ciphertext` to number -> `PERMISSION_DENIED`.
11. **Denial of Wallet Size Exhaustion**: `u1` writing `shopName` with 5,000 characters or `ciphertext` > 800,000 bytes -> `PERMISSION_DENIED`.
12. **Orphaned Backup Without User Parent**: `u1` creating `/users/u1/backups/b1` when `/users/u1` parent document does not exist -> `PERMISSION_DENIED`.
