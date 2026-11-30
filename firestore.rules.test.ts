// Verification harness specification for BOL-BAHI Firestore security rules.
// Validates that all 12 Dirty Dozen adversarial cases are blocked by firestore.rules.

export interface SecurityTestCase {
  id: number;
  name: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  auth: { uid: string; emailVerified: boolean } | null;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_TESTS: SecurityTestCase[] = [
  {
    id: 1,
    name: 'Unauthenticated read on backup',
    operation: 'get',
    path: '/users/user1/backups/backup1',
    auth: null,
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Unverified email user profile write',
    operation: 'create',
    path: '/users/user1',
    auth: { uid: 'user1', emailVerified: false },
    payload: { uid: 'user1', email: 'a@b.com', displayName: 'Shop' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Cross-user PII profile read',
    operation: 'get',
    path: '/users/user1',
    auth: { uid: 'user2', emailVerified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Cross-user backup collection list',
    operation: 'list',
    path: '/users/user1/backups',
    auth: { uid: 'user2', emailVerified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Identity spoofing ownerId on create',
    operation: 'create',
    path: '/users/user1/backups/b1',
    auth: { uid: 'user1', emailVerified: true },
    payload: { ownerId: 'user2', shopName: 'Test' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Shadow field injection (isAdmin)',
    operation: 'create',
    path: '/users/user1',
    auth: { uid: 'user1', emailVerified: true },
    payload: { uid: 'user1', email: 'a@b.com', isAdmin: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Path ID poisoning with invalid characters',
    operation: 'create',
    path: '/users/user1/backups/bad$id',
    auth: { uid: 'user1', emailVerified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Timestamp forgery bypassing request.time',
    operation: 'create',
    path: '/users/user1/backups/b1',
    auth: { uid: 'user1', emailVerified: true },
    payload: { ownerId: 'user1', createdAt: '2020-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Immutable ownerId mutation on update',
    operation: 'update',
    path: '/users/user1/backups/b1',
    auth: { uid: 'user1', emailVerified: true },
    payload: { ownerId: 'user2' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Type poisoning on schemaVersion',
    operation: 'update',
    path: '/users/user1/backups/b1',
    auth: { uid: 'user1', emailVerified: true },
    payload: { schemaVersion: 'not-an-int' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Denial of wallet oversized shopName',
    operation: 'create',
    path: '/users/user1/backups/b1',
    auth: { uid: 'user1', emailVerified: true },
    payload: { ownerId: 'user1', shopName: 'A'.repeat(500) },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Orphaned backup without parent user doc',
    operation: 'create',
    path: '/users/user1/backups/b1',
    auth: { uid: 'user1', emailVerified: true },
    expected: 'PERMISSION_DENIED',
  },
];
