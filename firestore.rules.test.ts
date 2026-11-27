/**
 * Security Rule Verification Specification (Dirty Dozen Payloads)
 * Maps each adversarial payload to the Firestore security rule assertion that rejects it.
 */
export interface SecurityTestCase {
  id: number;
  name: string;
  path: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  auth: { uid: string; email: string; email_verified: boolean } | null;
  payload?: Record<string, unknown>;
  expectedResult: 'PERMISSION_DENIED';
  blockingRule: string;
}

export const dirtyDozenPayloads: SecurityTestCase[] = [
  {
    id: 1,
    name: 'Shadow Field Injection on Company',
    path: '/companies/test_co',
    operation: 'create',
    auth: { uid: 'user1', email: 'user1@example.com', email_verified: true },
    payload: { companyName: 'Test', ticker: 'TST', isVerifiedAdmin: true },
    expectedResult: 'PERMISSION_DENIED',
    blockingRule: 'isValidCompany() enforces data.keys().hasOnly([...])',
  },
  {
    id: 2,
    name: 'Identity Spoofing on Lock-in Event',
    path: '/lockin_events/ev1',
    operation: 'create',
    auth: { uid: 'attacker', email: 'attacker@example.com', email_verified: true },
    payload: { createdBy: 'victim' },
    expectedResult: 'PERMISSION_DENIED',
    blockingRule: 'isValidLockinEvent() enforces data.createdBy == request.auth.uid',
  },
  {
    id: 3,
    name: 'Orphaned Lock-in Event',
    path: '/lockin_events/ev2',
    operation: 'create',
    auth: { uid: 'user1', email: 'user1@example.com', email_verified: true },
    payload: { companyId: 'non_existent_company' },
    expectedResult: 'PERMISSION_DENIED',
    blockingRule: 'create enforces exists(/databases/$(database)/documents/companies/$(incoming().companyId))',
  },
  {
    id: 4,
    name: 'ID Poisoning',
    path: '/companies/invalid$id!with*chars',
    operation: 'create',
    auth: { uid: 'user1', email: 'user1@example.com', email_verified: true },
    payload: {},
    expectedResult: 'PERMISSION_DENIED',
    blockingRule: 'isValidId(companyId) enforces ^[a-zA-Z0-9_\\-]+$ and size <= 128',
  },
  {
    id: 5,
    name: 'Denial-of-Wallet String Overflow',
    path: '/lockin_events/ev3',
    operation: 'create',
    auth: { uid: 'user1', email: 'user1@example.com', email_verified: true },
    payload: { disclosureExcerpt: 'A'.repeat(5000) },
    expectedResult: 'PERMISSION_DENIED',
    blockingRule: 'isValidLockinEvent() enforces data.disclosureExcerpt.size() <= 1000',
  },
  {
    id: 6,
    name: 'Timestamp Forgery',
    path: '/users/user1/alerts/a1',
    operation: 'create',
    auth: { uid: 'user1', email: 'user1@example.com', email_verified: true },
    payload: { createdAt: '2020-01-01T00:00:00Z' },
    expectedResult: 'PERMISSION_DENIED',
    blockingRule: 'create enforces incoming().createdAt == request.time',
  },
  {
    id: 7,
    name: 'Immutable Field Tampering',
    path: '/lockin_events/ev1',
    operation: 'update',
    auth: { uid: 'user1', email: 'user1@example.com', email_verified: true },
    payload: { createdBy: 'other_user', companyId: 'other_co' },
    expectedResult: 'PERMISSION_DENIED',
    blockingRule: 'update enforces incoming().createdBy == existing().createdBy && incoming().companyId == existing().companyId',
  },
  {
    id: 8,
    name: 'Cross-User PII Read',
    path: '/users/user1',
    operation: 'get',
    auth: { uid: 'user2', email: 'user2@example.com', email_verified: true },
    expectedResult: 'PERMISSION_DENIED',
    blockingRule: 'users get enforces isVerifiedOwner(userId)',
  },
  {
    id: 9,
    name: 'Cross-User Alert List Scrape',
    path: '/users/user1/alerts',
    operation: 'list',
    auth: { uid: 'user2', email: 'user2@example.com', email_verified: true },
    expectedResult: 'PERMISSION_DENIED',
    blockingRule: 'alerts list enforces isVerifiedOwner(userId) && resource.data.userId == request.auth.uid',
  },
  {
    id: 10,
    name: 'Unbounded Array Attack',
    path: '/users/user1/alerts/a2',
    operation: 'create',
    auth: { uid: 'user1', email: 'user1@example.com', email_verified: true },
    payload: { leadDays: Array.from({ length: 50 }, (_, i) => i) },
    expectedResult: 'PERMISSION_DENIED',
    blockingRule: 'isValidAlert() enforces data.leadDays.size() <= 6 && element type check',
  },
  {
    id: 11,
    name: 'Unverified Email Spoofing',
    path: '/companies/co1',
    operation: 'update',
    auth: { uid: 'spoofed', email: 'bhanusunny7@gmail.com', email_verified: false },
    payload: { currentSharePrice: 999 },
    expectedResult: 'PERMISSION_DENIED',
    blockingRule: 'isVerifiedUser() and isAdmin() strictly require request.auth.token.email_verified == true',
  },
  {
    id: 12,
    name: 'Value Poisoning on Update',
    path: '/lockin_events/ev1',
    operation: 'update',
    auth: { uid: 'user1', email: 'user1@example.com', email_verified: true },
    payload: { sharesUnlocking: true },
    expectedResult: 'PERMISSION_DENIED',
    blockingRule: 'update begins with isValidLockinEvent(incoming()) rejecting non-number sharesUnlocking',
  },
];
