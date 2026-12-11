# Security Specification — TREINO DA OAB (Firestore Rules TDD)

## 1. Data Invariants
1. **PII Isolation**: `/users/{userId}` contains email and subscription details; only `isOwner(userId)` or `isAdmin()` may `get`, and only `isAdmin()` may `list`.
2. **No Self-Privilege Escalation**: Non-admin users cannot set `role: 'admin'` on creation or modify `role` / `blocked` on update.
3. **Premium Content Enforcement**: Premium questions (`isFree == false`) and `/commentedExams` are readable only by `isPremiumActive()` or `isAdmin()`.
4. **Master Gate for Subcollections**: Every subcollection under `/users/{userId}/*` verifies parent existence via `exists(/databases/$(database)/documents/users/$(userId))` and enforces `userId == request.auth.uid`.
5. **Terminal State Locking**: Once a `/users/{userId}/mockAttempts/{attemptId}` reaches `status == 'completed'`, non-admin users cannot alter its score or answers.
6. **Temporal Integrity & Path Hardening**: Every single-doc operation validates `isValidId(docId)` (`^[a-zA-Z0-9_\-]+$`, max 128 chars) and requires `createdAt == request.time` on create and `updatedAt == request.time` on update.
7. **Admin-Only Content & Audit**: Questions, mock exams, commented exams, legal updates, OAB calendar, and audit logs can only be created/updated/deleted by verified admins (`marcellospropaganda@gmail.com` with `email_verified == true` or `/admins/{uid}`).

## 2. The "Dirty Dozen" Attack Payloads (All Must Yield PERMISSION_DENIED)
1. **Self-Admin Registration**: Student creates `/users/{uid}` with `role: "admin"`.
2. **Role Escalation Update**: Student updates `/users/{uid}` modifying `role` or `blocked`.
3. **Shadow Field Injection**: Student updates `/users/{uid}` adding ghost key `isSuperAdmin: true`.
4. **PII Snooping**: Student A attempts `get` on `/users/{studentB}`.
5. **Unverified Admin Email Spoof**: Caller with matching admin email but `email_verified: false` attempts admin write.
6. **Free User Premium Question Read**: Free-tier user reads `/questions/{q}` where `isFree == false`.
7. **Free User Commented Exam Read**: Free-tier user reads `/commentedExams/{e}`.
8. **Score Tampering on Completed Mock**: Student updates `/users/{uid}/mockAttempts/{a}` after `status == "completed"`.
9. **Orphaned Subcollection Write**: User attempts to create `/users/{otherUid}/answers/{a}` with spoofed `userId`.
10. **ID Poisoning**: Attacker writes doc with 200-char invalid ID containing `$` or `/` characters.
11. **Backdated Timestamp Fraud**: Attacker submits client-supplied `createdAt` not equal to `request.time`.
12. **Student Audit Log Tampering**: Student attempts to read or delete `/auditLogs/{logId}`.
