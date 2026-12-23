# Security Specification — Lunasi

## 1. Data Invariants
1. **Strict Ownership Isolation**: Every document under `/users/{userId}/profile/{docId}`, `/users/{userId}/debts/{debtId}`, and `/users/{userId}/payments/{paymentId}` can ONLY be read, listed, created, updated, or deleted by the authenticated owner whose `request.auth.uid == userId`, with `email_verified == true` for writes.
2. **Owner Field Integrity**: `ownerId` MUST equal `request.auth.uid` on create and MUST remain immutable on update.
3. **Referential Integrity**: A `PaymentRecord` created at `/users/{userId}/payments/{paymentId}` MUST reference an existing `Debt` at `/users/{userId}/debts/{debtId}` owned by the same user (`exists()`).
4. **Immutable Audit Timestamps**: `createdAt == request.time` on create and immutable on update; `updatedAt == request.time` on both create and update.
5. **Bounded Numeric & String Values**: No unbounded strings, no negative balances/payments, `dueDay` constrained to `1..31`, `annualInterestRate` constrained to `0..200`, `periodKey` matching `^\d{4}-\d{2}$`.
6. **No Shadow Fields**: Strict `hasAll()` + `hasOnly()` on create and `affectedKeys().hasOnly()` on update.

## 2. The "Dirty Dozen" Malicious Payloads
1. Cross-user read/list on `/users/victimUid/debts` by `attackerUid` -> `PERMISSION_DENIED`.
2. Create debt with `ownerId: "victimUid"` inside `/users/attackerUid/debts/d1` -> `PERMISSION_DENIED`.
3. Create debt with extra shadow field `{ isAdmin: true }` -> `PERMISSION_DENIED`.
4. Create debt with unverified email token (`email_verified: false`) -> `PERMISSION_DENIED`.
5. Create debt with poisoned 200-char ID `/users/u1/debts/<200 chars>` -> `PERMISSION_DENIED`.
6. Create debt with negative `principalRemaining: -500000` -> `PERMISSION_DENIED`.
7. Create debt with `dueDay: 35` or `annualInterestRate: 999` -> `PERMISSION_DENIED`.
8. Create debt with client-forged `createdAt` timestamp instead of `request.time` -> `PERMISSION_DENIED`.
9. Update debt attempting to change immutable `ownerId` or `createdAt` -> `PERMISSION_DENIED`.
10. Update debt with invalid type `monthlyPayment: "seratus"` -> `PERMISSION_DENIED`.
11. Create payment referencing non-existent `debtId: "ghost_debt"` -> `PERMISSION_DENIED`.
12. Create payment with malformed `periodKey: "2026-13"` or `note` exceeding 200 chars -> `PERMISSION_DENIED`.
