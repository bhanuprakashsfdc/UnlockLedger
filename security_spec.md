# Security Specification — UnlockLedger Firestore Rules

## 1. Data Invariants
1. **Default Deny**: All unmatched paths deny read and write.
2. **PII Isolation**: `/users/{userId}` and `/users/{userId}/alerts/{alertId}` are readable and writable exclusively by the authenticated, email-verified owner (`request.auth.uid == userId`).
3. **Referential Integrity**: A `/lockin_events/{eventId}` document cannot be created unless its `companyId` references an existing `/companies/{companyId}` document.
4. **Identity & Temporal Integrity**: All `createdBy` / `userId` fields must match `request.auth.uid`, remain immutable after creation, and `createdAt`/`updatedAt` must equal `request.time`.
5. **Strict Key & Volumetric Boundaries**: Every string enforces a `.size()` limit; every array (`leadDays`) enforces `.size() <= 6` and element validation; unknown ghost fields are rejected via `hasOnly()`.
6. **Path Variable Hardening**: Every single-document operation (`get`, `create`, `update`, `delete`) validates document IDs via `isValidId()`.
7. **Secure List Queries**: `allow list` never delegates filtering to the client; `/companies` and `/lockin_events` enforce `resource.data.visibility == 'public' || resource.data.createdBy == request.auth.uid`, and `/users/{userId}/alerts` enforces `resource.data.userId == request.auth.uid`.
8. **Admin Verification**: Admin override requires both matching email (`bhanusunny7@gmail.com`) or `/admins/{uid}` document AND `request.auth.token.email_verified == true`.

## 2. The "Dirty Dozen" Adversarial Payloads (Must All Return PERMISSION_DENIED)
1. **Shadow Field Injection on Company**: Creating `/companies/test_co` with an extra `isVerifiedAdmin: true` ghost field.
2. **Identity Spoofing on Lock-in Event**: Creating `/lockin_events/ev1` with `createdBy: "victim-uid"` while authenticated as `"attacker-uid"`.
3. **Orphaned Lock-in Event**: Creating `/lockin_events/ev2` referencing a non-existent `companyId: "non_existent_co"`.
4. **ID Poisoning**: Creating `/companies/../../admin$$$bad_id` or a 200-character document ID.
5. **Denial-of-Wallet String Overflow**: Creating `/lockin_events/ev3` with a 5,000-character `disclosureExcerpt`.
6. **Timestamp Forgery**: Creating `/users/u1/alerts/a1` with a client-supplied past timestamp instead of `request.time`.
7. **Immutable Field Tampering**: Updating `/lockin_events/ev1` to change `createdBy` or `companyId`.
8. **Cross-User PII Read**: Authenticated user `u2` attempting `get` on `/users/u1`.
9. **Cross-User Alert List Scrape**: Authenticated user `u2` attempting `list` on `/users/u1/alerts`.
10. **Unbounded Array Attack**: Creating `/users/u1/alerts/a2` with `leadDays` containing 50 items or string elements.
11. **Unverified Email Spoofing**: Admin email `bhanusunny7@gmail.com` with `email_verified: false` attempting an update on another user's record.
12. **Value Poisoning on Update**: Updating a whitelisted field (`sharesUnlocking`) on `/lockin_events/ev1` with a boolean `true` or negative number `-100`.
