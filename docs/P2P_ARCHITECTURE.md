# Earning Pool — Secure P2P Marketplace Architecture & Operations Guide

## 1. Overview
This document specifies the architecture, data schema, REST API contract, security controls, testing checklist, and production upgrade path for the Binance P2P–style marketplace integrated into **Earning Pool**.

- **User Entry Point:** Header `P2P` button (`#/p2p` or `#/marketplace`) — publicly browseable by all users; authenticated actions require Firebase ID Token or verified email session Bearer token.
- **Admin / Moderator Entry Point:** Admin Portal → `P2P Marketplace` (`#/admin/p2p`) — accessible to Admins and Moderators (fee settings and manual escrow balance adjustments are strictly Admin-only).
- **Current Runtime Persistence (MVP):** Server-authoritative Node.js/Express engine (`p2pEngine.ts`) persisting state atomically via `.tmp` rename writes to `data/p2p-marketplace.json` guarded by an in-process async FIFO mutex (`withLock`), sliding-window rate limits, and idempotency keys.

---

## 2. System Architecture Diagram

```mermaid
flowchart TB
  subgraph Client["React SPA (Vite + Tailwind)"]
    P2PUI["P2PMarketplace.tsx\n(#/p2p)"]
    AdminP2P["AdminP2PPanel.tsx\n(#/admin/p2p)"]
    WalletUI["WalletView.tsx\n(Strict Country Filtering)"]
  end

  subgraph Server["Express API Server (server.ts)"]
    Auth["resolveAuthCaller\n(Firebase JWT / Session Token)"]
    Rate["Sliding-Window\nRate Limiter"]
    Idem["Idempotency Cache\n(x-idempotency-key)"]
    Mutex["FIFO Async Mutex\n(withLock)"]
    P2PEngine["p2pEngine.ts\nEscrow · TOTP · KYC · Chat · Disputes"]
    Sweep["Background Expiry Sweep\n(every 30s -> EXPIRED_REFUNDED)"]
    MerchAPI["GET /api/merchants/by-country\n(Non-PII public projection)"]
  end

  subgraph Storage["Authoritative State (MVP)"]
    JSONStore["data/p2p-marketplace.json\n(atomic temp-file rename)"]
    AuditLog["Immutable Audit Events\n(Actor, IP, Device ID, Timestamp)"]
  end

  P2PUI --> Auth
  AdminP2P --> Auth
  WalletUI --> MerchAPI
  Auth --> Rate --> Idem --> Mutex --> P2PEngine
  P2PEngine --> JSONStore
  P2PEngine --> AuditLog
  Sweep --> Mutex
```

---

## 3. Entity-Relationship Diagram (ERD)

```mermaid
erDiagram
  USER_SECURITY ||--o{ WALLET_BUCKET : owns
  USER_SECURITY ||--o{ P2P_AD : publishes
  USER_SECURITY ||--o{ P2P_ORDER : trades
  P2P_AD ||--o{ P2P_ORDER : spawns
  P2P_ORDER ||--o{ ORDER_MESSAGE : contains
  P2P_ORDER ||--o{ AUDIT_LOG : records
  USER_SECURITY ||--o{ RISK_ALERT : triggers

  USER_SECURITY {
    string uid PK
    string displayName
    string kycFullName
    string kycStatus "NONE | PENDING | VERIFIED | REJECTED"
    boolean isMerchant
    boolean isFrozen
    string antiPhishingCode
    boolean totpEnabled
    string totpSecretBase32 "Server-only, never returned in API"
    json linkedPaymentAccounts "accountHolderName matches kycFullName"
    number cancelCount24h
    string cooldownUntil
  }

  WALLET_BUCKET {
    string uid FK
    string asset "USDT | USD | BDT | INR | EUR | GBP | BRL | RUB"
    number available
    number locked "Held in Escrow"
  }

  P2P_AD {
    string adId PK
    string ownerUid FK
    string side "BUY | SELL"
    string asset
    string fiatCurrency
    string country
    number price
    number minOrderAmount
    number maxOrderAmount
    number totalAmount
    number remainingAmount
    string[] paymentMethods
    number paymentWindowMin
    string status "ACTIVE | PAUSED | COMPLETED | CANCELLED"
    boolean verifiedMerchantOnly
  }

  P2P_ORDER {
    string orderId PK
    string adId FK
    string buyerUid FK
    string sellerUid FK
    string asset
    string fiatCurrency
    number assetAmount
    number fiatTotal
    number feeAmount
    string escrowOwnerUid
    string status "PENDING_PAYMENT | PAID_AWAITING_RELEASE | DISPUTED | COMPLETED | CANCELLED | EXPIRED_REFUNDED"
    string paymentMethod
    string receiptImageDataUrl "Magic-bytes validated PNG/JPEG/WEBP <= 2MB"
    string expiresAt
    string disputeReason
    string resolvedBy
    string resolutionNote
  }

  ORDER_MESSAGE {
    string messageId PK
    string orderId FK
    string senderUid
    string senderRole "BUYER | SELLER | ADMIN | SYSTEM"
    string text
    string attachmentDataUrl
    string createdAt
  }

  AUDIT_LOG {
    string logId PK
    string action
    string actorUid
    string actorRole
    string targetId
    string ip
    string deviceId
    string details
    string createdAt
  }

  RISK_ALERT {
    string alertId PK
    string uid FK
    string severity "LOW | MEDIUM | HIGH"
    string reason
    string createdAt
    boolean resolved
  }
```

---

## 4. OpenAPI / REST Endpoint Reference

| Method | Path | Auth / Role | Idempotency | Purpose |
| --- | --- | --- | --- | --- |
| `GET` | `/api/merchants/by-country?country=...` | Public | N/A | Non-PII list of active/verified merchants filtered strictly by country |
| `GET` | `/api/p2p/summary` | Public | N/A | Active P2P ads & global marketplace settings (no secrets/PII) |
| `GET` | `/api/p2p/me` | User | N/A | Caller's P2P wallet buckets, security/KYC profile (no TOTP secret), own ads, and own orders |
| `POST` | `/api/p2p/security` | User | No | Configure P2P profile draft, anti-phishing code, KYC full name, linked fiat payment accounts (name-matching check), and RFC 6238 TOTP 2FA setup/verify/disable |
| `GET` | `/api/p2p/kyc/me` | User | N/A | Fetch caller's own P2P profile and uploaded KYC verification documents |
| `POST` | `/api/p2p/kyc/submit` | User | No | Create P2P profile & submit magic-bytes validated ID front/back + liveness selfie (sets `PENDING`, max 2MB each) |
| `POST` | `/api/p2p/ads` | User | Yes | Publish a BUY/SELL ad (SELL ads lock asset inventory inside atomic mutex) |
| `PATCH` | `/api/p2p/ads/:adId` | Owner | No | Pause/resume ad status |
| `DELETE` | `/api/p2p/ads/:adId` | Owner | No | Cancel ad and unlock remaining SELL inventory |
| `POST` | `/api/p2p/orders` | User | Yes | Create order from active ad, enforce limits/cooldown/self-trade block, lock seller asset in escrow |
| `GET` | `/api/p2p/orders/:orderId` | Buyer / Seller / Staff | N/A | Fetch order detail and immutable per-order chat thread |
| `POST` | `/api/p2p/orders/:orderId/mark-paid` | Buyer | Yes | Transition `PENDING_PAYMENT -> PAID_AWAITING_RELEASE` with optional magic-bytes validated payment receipt (<= 2MB) |
| `POST` | `/api/p2p/orders/:orderId/release` | Seller | Yes | Verify TOTP 2FA (when required/enabled) and atomically release escrow minus fee to buyer |
| `POST` | `/api/p2p/orders/:orderId/cancel` | Buyer / Seller | Yes | Cancel pending order, refund escrow back to seller, increment cancellation risk counter / trigger cooldown |
| `POST` | `/api/p2p/orders/:orderId/dispute` | Buyer / Seller | Yes | Freeze escrow and open appeal (`DISPUTED`) with reason |
| `POST` | `/api/p2p/orders/:orderId/messages` | Participant / Staff | No | Append immutable text or validated image message to per-order chat |
| `GET` | `/api/p2p/admin/overview` | Admin / Moderator | N/A | Full order/dispute queue, ads, risk alerts, user profiles (masked doc numbers), settings, and immutable audit log |
| `GET` | `/api/p2p/admin/users/:uid/kyc` | Admin / Moderator | N/A | Inspect user's full P2P profile & uploaded KYC verification documents (audit-logged) |
| `POST` | `/api/p2p/admin/orders/:orderId/resolve` | Admin / Moderator | Yes | Resolve `DISPUTED` order: `RELEASE_TO_BUYER` or `REFUND_TO_SELLER` with resolution note |
| `POST` | `/api/p2p/admin/settings` | Admin only | No | Update marketplace kill-switch, fee bps, default payment window, cooldown, and 2FA enforcement |
| `POST` | `/api/p2p/admin/users/:uid` | Admin / Moderator* | No | Approve/reject KYC (with reason), update merchant verification/freeze state (*manual escrow balance credits are strictly Admin-only) |

---

## 5. Security Controls & Testing Checklist

### Implemented Controls
- **Authentication & RBAC:** Server verifies Firebase ID tokens or signed session tokens via `resolveAuthCaller`. Unauthenticated calls to private/admin endpoints return `401`; non-staff calls to admin endpoints return `403`.
- **Escrow Atomicity:** Every balance lock, release, refund, and ad cancellation runs inside `withLock` (FIFO async mutex) and writes atomically via `.tmp` + `renameSync`.
- **Idempotency Protection:** State-changing escrow routes cache responses keyed by `x-idempotency-key` (bounded ring of 2,000 keys) to prevent double-spend / double-release on retries.
- **No Double-Self-Trade:** Users cannot accept their own ads (`buyerUid === sellerUid` rejected server-side).
- **2FA (RFC 6238 TOTP):** Real HMAC-SHA1 6-digit codes with ±1 window tolerance; `totpSecretBase32` is never exposed by read endpoints.
- **Receipt Upload Validation:** Scoped `3mb` JSON body limit on receipt/message endpoints; server validates Base64 binary magic bytes (PNG `89504E47`, JPEG `FFD8FF`, WEBP `RIFF..WEBP`) and rejects payloads over `2MB`.
- **KYC Name-Matching:** Linked fiat payment accounts are normalized and checked against the user's declared/verified KYC full name.
- **Abuse & Risk Controls:** Per-IP/user sliding-window rate limiter, 24h cancellation cooldowns, and automatic risk alerts at `>= 3` cancellations.
- **Immutable Audit Trail:** Every financial and administrative state transition logs actor UID, role, client IP, device ID, timestamp, and action summary.

### Testing Checklist (Pre-Release Verification)
- [ ] **Auth Boundary:** Unauthenticated `GET /api/p2p/me`, `POST /api/p2p/orders`, and `GET /api/p2p/admin/overview` return `401`.
- [ ] **Public Non-PII Safety:** `GET /api/merchants/by-country?country=Bangladesh` returns only public merchant display fields (no email/phone/KYC docs).
- [ ] **Concurrency / Double-Spend:** Sending 5 concurrent `POST /api/p2p/orders` against a single ad with remaining inventory for 1 order fills exactly 1 order and rejects the other 4.
- [ ] **Idempotency Replay:** Replaying `POST /api/p2p/orders/:orderId/release` with the same `x-idempotency-key` does not double-credit the buyer.
- [ ] **Magic-Bytes Rejection:** Submitting a `.html`/`.svg`/`.exe` disguised as `data:image/png;base64,...` returns `400`.
- [ ] **Expiry Sweep:** Leaving a `PENDING_PAYMENT` order past `expiresAt` automatically refunds seller escrow (`EXPIRED_REFUNDED`) within ~30s.
- [ ] **Dispute Freeze:** Calling `/dispute` prevents expiry auto-refund and keeps funds locked until Admin/Moderator resolution.
- [ ] **Top-Middle Admin Modal:** Opening a dispute evidence popup in `#/admin/p2p` renders cleanly at the top-middle viewport position.

---

## 6. Deployment & Production Upgrade Guide

### Current VPS Deployment
```bash
cd ~/Earning-Pool
git pull origin main
npm run build
pm2 restart earning-pool --update-env
pm2 save
```
*(Ensure `data/` directory is backed up and writable by the Node process user.)*

### Upgrading to Multi-Instance Production Infrastructure
When scaling beyond a single Node.js VPS instance:
1. **Database:** Replace `data/p2p-marketplace.json` with **PostgreSQL** using `SERIALIZABLE` transactions, row-level locks (`SELECT ... FOR UPDATE`), and a dedicated `ledger_entries` append-only double-entry table.
2. **Distributed Locking & Rate Limits:** Move `withLock`, sliding-window rate limits, and idempotency keys to **Redis** (`SET NX PX` / Lua scripts).
3. **Async Events & Notifications:** Publish order lifecycle events (`OrderCreated`, `OrderPaid`, `OrderDisputed`, `OrderReleased`) to **Kafka** or **RabbitMQ** for push/email/SMS notifications and AML screening workers.
4. **Object Storage:** Store uploaded payment receipts and KYC documents in **S3 / GCS** with KMS encryption, private ACLs, antivirus scanning, and short-lived pre-signed URLs.
5. **Passkeys / Hardware 2FA:** Add WebAuthn (`@simplewebauthn/server`) alongside the existing TOTP 2FA verifier.
