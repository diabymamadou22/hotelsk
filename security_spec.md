# Security Specification — L'Écrin (Cloud Firestore)

## 1. Data Invariants
1. **Master Source of Truth (RBAC)**: Roles (`super_admin`, `gerant`, `reception`, `menage`) live in `/users/{uid}` and elevated admins also exist in `/admins/{uid}` or match the verified runtime bootstrap email (`diabymamadou3344@gmail.com` with `email_verified == true`). Self-assignment of elevated roles on `/users/{uid}` creation is strictly forbidden.
2. **PII Isolation**: Staff emails and phone numbers live inside `/users/{uid}/private/info` readable only by the owner or an admin.
3. **Invoice Integrity (FNE)**: Invoices require strict `fneNumber` format (`YYYY-NNNNNN-FNE` or `YYYY-NNNNNN-FNE-AV`), non-negative amounts, verified `createdBy == request.auth.uid`, and cannot be deleted or modified once issued (only admins can mark `certificationStatus` updates).
4. **Immutable Audit Logs**: `/auditLogs/{logId}` are append-only (`update` and `delete` strictly denied).
5. **No Shadow Fields & Bounded Strings**: Every `create` verifies `hasAll` + `hasOnly`, every `update` verifies `isValid[Entity]()` + `affectedKeys().hasOnly(...)`, and every string enforces `.size()`.

## 2. The "Dirty Dozen" Attack Payloads (All Must Fail with PERMISSION_DENIED)
1. **Role Escalation**: Non-admin user creating `/users/{uid}` with `role: "super_admin"`.
2. **Shadow Field Injection**: Creating a `/rooms/{roomId}` doc with an extra ghost field `isFreeForever: true`.
3. **Email Spoofing**: Token claiming admin email while `email_verified: false`.
4. **PII Theft**: Reception user reading `/users/{otherUid}/private/info`.
5. **Orphan Reservation**: Creating `/reservations/{id}` with a non-existent `roomId`.
6. **Negative Invoice Total**: Creating `/invoices/{id}` with `amountTTC: -5000`.
7. **Invalid FNE Number**: Creating `/invoices/{id}` with `fneNumber: "FAKE-123"`.
8. **Invoice Tampering**: Updating an issued `/invoices/{id}` to lower `amountTTC`.
9. **Audit Log Deletion**: Calling `deleteDoc` on `/auditLogs/{id}`.
10. **ID Poisoning**: Creating `/rooms/{150-char-junk-id}` failing `isValidId()`.
11. **Identity Spoofing**: Creating `/payments/{id}` with `createdBy: "someone-else"`.
12. **Client Timestamp Forgery**: Creating `/reservations/{id}` with backdated `createdAt`.
