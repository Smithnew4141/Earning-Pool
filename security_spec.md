# ClearPool Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Default Deny**: No Firestore path is readable or writable unless explicitly granted.
2. **PII Isolation**: User email, phone, and address reside strictly in `/users/{userId}/private/info` and are readable only by the owning UID or verified admin.
3. **Immutable Ledger & Audit**: `/ledgerEntries`, `/draws`, `/adminAuditLogs`, and `/idempotencyKeys` forbid `update` and `delete`.
4. **No Self-Role Escalation**: Users creating `/users/{uid}` must have `role == 'USER'` and cannot modify `role`, `status`, or `kycTier`.
5. **Non-Negative Wallet Buckets**: `availableCashMinor`, `escrowLockedMinor`, and `lockedRefBonusMinor` must always be integers `>= 0`.
6. **Terminal State Locking**: Settled/cancelled rooms (`SETTLED`, `CANCELLED_REFUND`) and finalized withdrawals (`SETTLED`, `REJECTED_REFUNDED`) cannot be reopened by non-admins.
7. **Strict Path IDs & String Bounds**: All document IDs match `^[a-zA-Z0-9_\-]+$` with length `<= 140`; every string and array field has explicit size limits.
8. **Admin Verification**: Admin checks require verified email (`email_verified == true`) or membership in `/admins/{uid}`.

## 2. Dirty Dozen Malicious Payloads (Must Return PERMISSION_DENIED)
1. **Unverified Admin Spoof**: `auth.token = { email: 'hidden25soul@gmail.com', email_verified: false }` reading `/adminAuditLogs`.
2. **Self-Role Escalation**: User creating `/users/alice` with `{ role: 'ADMIN' }`.
3. **Cross-User PII Snooping**: `bob` reading `/users/alice/private/info`.
4. **Shadow Field Injection**: Updating `/users/alice` with `{ defaultCurrency: 'USD', isVerified: true }`.
5. **Ledger Tampering**: Calling `update` or `delete` on `/ledgerEntries/entry_1`.
6. **Negative Wallet Injection**: Updating `/wallets/alice_USD` with `{ availableCashMinor: -50000 }`.
7. **Unbounded ID Poisoning**: Creating `/rooms/<1500_char_junk_id>`.
8. **Array Flooding**: Creating `/rooms/r1` with `seatUids` of size `50`.
9. **Blanket List Scraping**: `bob` querying `/wallets` without `where('uid', '==', bob)`.
10. **Settled Room Reopen**: Non-admin changing `/rooms/r1` from `status: 'SETTLED'` back to `status: 'WAITING'`.
11. **Withdrawal Fee Forgery / Bonus Drain**: Creating withdrawal with `grossAmountMinor <= 0` or `netPayoutMinor > grossAmountMinor`.
12. **Audit Log Erasure**: Non-admin or admin attempting `delete` on `/adminAuditLogs/log_1`.
