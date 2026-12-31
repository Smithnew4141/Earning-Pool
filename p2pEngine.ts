import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';

// Node v22 native type-stripping compatible module (no enums, namespaces, or parameter properties)

export interface P2PVerifiedCaller {
  uid: string;
  email: string;
  emailVerified: boolean;
  isAdmin: boolean;
  permissions: string[];
}

export interface P2PDeps {
  dataDir: string;
  resolveAuthCaller: (req: express.Request) => Promise<P2PVerifiedCaller | null>;
  parseClientIp: (req: express.Request) => string;
  onAdminActivity?: (entry: {
    actorUid: string;
    actorEmail: string;
    action: string;
    targetType: string;
    targetId: string;
    summary: string;
  }) => void;
}

type P2PAsset = 'USDT' | 'USD' | 'EUR' | 'GBP' | 'INR' | 'BRL' | 'BDT' | 'RUB';
type P2PAdSide = 'BUY' | 'SELL';
type P2POrderStatus =
  | 'PENDING_PAYMENT'
  | 'PAID_CONFIRMING'
  | 'RELEASED'
  | 'CANCELLED'
  | 'EXPIRED_REFUNDED'
  | 'DISPUTED'
  | 'RESOLVED_BUYER'
  | 'RESOLVED_SELLER';

interface P2PAd {
  adId: string;
  ownerUid: string;
  ownerName: string;
  ownerVerifiedMerchant: boolean;
  ownerCompletedOrders: number;
  ownerCompletionRate: number;
  side: P2PAdSide;
  asset: P2PAsset;
  fiatCurrency: string;
  country: string;
  unitPrice: number;
  totalAmount: number;
  availableAmount: number;
  minLimitFiat: number;
  maxLimitFiat: number;
  paymentMethods: string[];
  paymentWindowMin: number;
  terms: string;
  status: 'ACTIVE' | 'PAUSED' | 'CLOSED';
  createdAt: string;
  updatedAt: string;
}

interface P2POrderMessage {
  messageId: string;
  orderId: string;
  senderUid: string;
  senderName: string;
  senderRole: 'BUYER' | 'SELLER' | 'ADMIN' | 'MODERATOR' | 'SYSTEM';
  text: string;
  attachmentUrl?: string;
  attachmentName?: string;
  createdAt: string;
}

interface P2POrder {
  orderId: string;
  adId: string;
  asset: P2PAsset;
  fiatCurrency: string;
  country: string;
  unitPrice: number;
  assetAmount: number;
  fiatAmount: number;
  feeAmount: number;
  buyerUid: string;
  buyerName: string;
  sellerUid: string;
  sellerName: string;
  paymentMethod: string;
  paymentWindowMin: number;
  status: P2POrderStatus;
  escrowLocked: boolean;
  escrowAmount: number;
  receiptUrl?: string;
  receiptName?: string;
  disputeReason?: string;
  disputeOpenedBy?: string;
  resolutionNote?: string;
  resolvedBy?: string;
  expiresAtMs: number;
  paidAt?: string;
  releasedAt?: string;
  createdAt: string;
  updatedAt: string;
}

interface P2PBalanceBucket {
  available: number;
  escrowLocked: number;
}

type P2PKycDocumentType = 'NATIONAL_ID' | 'PASSPORT' | 'DRIVERS_LICENSE';

interface P2PKycDocuments {
  idDocType: P2PKycDocumentType;
  idDocNumber: string;
  idFrontUrl: string;
  idFrontName: string;
  idBackUrl?: string;
  idBackName?: string;
  selfieUrl: string;
  selfieName: string;
  submittedAt: string;
}

interface P2PSecurityRecord {
  uid: string;
  profileCreated?: boolean;
  p2pNickname?: string;
  bio?: string;
  country?: string;
  defaultFiatCurrency?: string;
  dateOfBirth?: string;
  address?: string;
  idDocType?: P2PKycDocumentType;
  twoFaEnabled: boolean;
  twoFaSecretBase32?: string;
  antiPhishingCode: string;
  kycFullName: string;
  kycStatus: 'UNVERIFIED' | 'PENDING' | 'VERIFIED' | 'REJECTED';
  kycSubmittedAt?: string;
  kycReviewedAt?: string;
  kycReviewedBy?: string;
  kycRejectionReason?: string;
  linkedAccountName: string;
  nameMatched: boolean;
  verifiedMerchant: boolean;
  merchantDepositUsd: number;
  cooldownUntilMs: number;
  completedOrders: number;
  cancelledOrders: number;
  disputeCount: number;
  frozen: boolean;
  updatedAt: string;
}

interface P2PAuditLog {
  logId: string;
  actorUid: string;
  actorEmail: string;
  action: string;
  targetType: 'ORDER' | 'AD' | 'SECURITY' | 'SETTINGS' | 'WALLET' | 'KYC';
  targetId: string;
  summary: string;
  ipAddress: string;
  deviceId: string;
  createdAt: string;
}

interface P2PRiskAlert {
  alertId: string;
  uid: string;
  severity: 'LOW' | 'MEDIUM' | 'HIGH';
  reason: string;
  orderId?: string;
  createdAt: string;
}

interface P2PSettings {
  enabled: boolean;
  feeBps: number;
  defaultPaymentWindowMin: number;
  cooldownMinutes: number;
  minMerchantDepositUsd: number;
  require2FaForRelease: boolean;
  updatedAt: string;
}

interface P2PStore {
  version: number;
  settings: P2PSettings;
  balances: Record<string, Record<string, P2PBalanceBucket>>;
  security: Record<string, P2PSecurityRecord>;
  kycDocs: Record<string, P2PKycDocuments>;
  ads: P2PAd[];
  orders: P2POrder[];
  messages: Record<string, P2POrderMessage[]>;
  auditLogs: P2PAuditLog[];
  riskAlerts: P2PRiskAlert[];
  idempotencyKeys: Record<string, { status: number; body: Record<string, unknown>; createdAtMs: number }>;
}

const SUPPORTED_ASSETS: P2PAsset[] = ['USDT', 'USD', 'EUR', 'GBP', 'INR', 'BRL', 'BDT', 'RUB'];
const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const MAX_AUDIT_LOGS = 1000;
const MAX_IDEMPOTENCY_KEYS = 2000;
const MAX_RECEIPT_BYTES = 2 * 1024 * 1024; // 2 MB

function roundAmt(n: number): number {
  return Math.round(n * 10000) / 10000;
}

function cleanStr(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, maxLen);
}

function normalizeName(raw: string): string {
  return raw.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function generateBase32Secret(byteLen = 20): string {
  const bytes = crypto.randomBytes(byteLen);
  let bits = '';
  for (const b of bytes) bits += b.toString(2).padStart(8, '0');
  let out = '';
  for (let i = 0; i + 5 <= bits.length; i += 5) {
    out += BASE32_ALPHABET[parseInt(bits.slice(i, i + 5), 2)];
  }
  return out;
}

function decodeBase32(secret: string): Buffer {
  const cleaned = secret.toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = '';
  for (const ch of cleaned) {
    const idx = BASE32_ALPHABET.indexOf(ch);
    if (idx < 0) continue;
    bits += idx.toString(2).padStart(5, '0');
  }
  const bytes: number[] = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) {
    bytes.push(parseInt(bits.slice(i, i + 8), 2));
  }
  return Buffer.from(bytes);
}

function totpForCounter(secretBase32: string, counter: number): string {
  const key = decodeBase32(secretBase32);
  const buf = Buffer.alloc(8);
  let tmp = Math.floor(counter);
  for (let i = 7; i >= 0; i--) {
    buf[i] = tmp & 0xff;
    tmp = Math.floor(tmp / 256);
  }
  const hmac = crypto.createHmac('sha1', key).update(buf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const code =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(code % 1_000_000).padStart(6, '0');
}

function verifyTotpCode(secretBase32: string, rawCode: string): boolean {
  const code = rawCode.replace(/\D/g, '');
  if (code.length !== 6 || !secretBase32) return false;
  const counter = Math.floor(Date.now() / 30_000);
  for (let delta = -1; delta <= 1; delta++) {
    const expected = totpForCounter(secretBase32, counter + delta);
    if (
      expected.length === code.length &&
      crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(code))
    ) {
      return true;
    }
  }
  return false;
}

function validateReceiptDataUrl(
  rawUrl: unknown,
  rawName: unknown
): { ok: true; url: string; name: string } | { ok: false; error: string } {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
    return { ok: false, error: 'Empty receipt file.' };
  }
  const trimmed = rawUrl.trim();
  const match = trimmed.match(/^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=]+)$/);
  if (!match) {
    return { ok: false, error: 'Only PNG, JPEG, or WEBP receipt images are allowed.' };
  }
  const buf = Buffer.from(match[2], 'base64');
  if (buf.length < 16 || buf.length > MAX_RECEIPT_BYTES) {
    return { ok: false, error: 'Receipt image must be between 16 bytes and 2 MB.' };
  }
  // Verify magic bytes match claimed image format (reject disguised HTML/SVG/scripts/EXEs)
  const isPng = buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  const isJpeg = buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  const isWebp =
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP';
  if (!isPng && !isJpeg && !isWebp) {
    return { ok: false, error: 'Receipt file content failed image signature verification.' };
  }
  const safeName = cleanStr(rawName, 80).replace(/[^a-zA-Z0-9._-]/g, '_') || `receipt.${match[1]}`;
  return { ok: true, url: trimmed, name: safeName };
}

function defaultStore(): P2PStore {
  return {
    version: 1,
    settings: {
      enabled: true,
      feeBps: 25,
      defaultPaymentWindowMin: 15,
      cooldownMinutes: 15,
      minMerchantDepositUsd: 500,
      require2FaForRelease: false,
      updatedAt: new Date().toISOString(),
    },
    balances: {},
    security: {},
    kycDocs: {},
    ads: [],
    orders: [],
    messages: {},
    auditLogs: [],
    riskAlerts: [],
    idempotencyKeys: {},
  };
}

function maskDocNumber(raw?: string): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  if (trimmed.length <= 4) return '•'.repeat(trimmed.length);
  return `${'•'.repeat(Math.max(4, trimmed.length - 4))}${trimmed.slice(-4)}`;
}

function publicSecurityView(rec: P2PSecurityRecord, docs?: P2PKycDocuments) {
  const { twoFaSecretBase32: _secret, ...safe } = rec;
  return {
    ...safe,
    profileCreated: Boolean(
      rec.profileCreated || (rec.p2pNickname && rec.country && rec.kycFullName)
    ),
    idDocType: docs?.idDocType || rec.idDocType,
    idDocNumberMasked: docs?.idDocNumber ? maskDocNumber(docs.idDocNumber) : undefined,
    hasKycDocuments: Boolean(docs?.idFrontUrl && docs?.selfieUrl),
    kycFrontUploaded: Boolean(docs?.idFrontUrl),
    kycBackUploaded: Boolean(docs?.idBackUrl),
    kycSelfieUploaded: Boolean(docs?.selfieUrl),
  };
}

export function registerP2PRoutes(app: express.Express, deps: P2PDeps): void {
  const STORE_FILE = path.join(deps.dataDir, 'p2p-marketplace.json');

  // Async FIFO mutex lock — guarantees atomic escrow / ledger state transitions with zero race conditions
  let lockChain: Promise<void> = Promise.resolve();
  async function withLock<T>(fn: () => Promise<T> | T): Promise<T> {
    let release!: () => void;
    const next = new Promise<void>((resolve) => {
      release = resolve;
    });
    const prev = lockChain;
    lockChain = lockChain.then(() => next);
    await prev;
    try {
      return await fn();
    } finally {
      release();
    }
  }

  // Sliding-window per-key rate limiter for sensitive P2P mutations
  const rateBuckets = new Map<string, number[]>();
  function checkRateLimit(key: string, maxPerMin: number): boolean {
    const now = Date.now();
    const cutoff = now - 60_000;
    const arr = (rateBuckets.get(key) || []).filter((t) => t > cutoff);
    if (arr.length >= maxPerMin) {
      rateBuckets.set(key, arr);
      return false;
    }
    arr.push(now);
    rateBuckets.set(key, arr);
    return true;
  }

  function loadStore(): P2PStore {
    try {
      if (!fs.existsSync(STORE_FILE)) return defaultStore();
      const raw = fs.readFileSync(STORE_FILE, 'utf8');
      const parsed = JSON.parse(raw) as Partial<P2PStore>;
      return {
        ...defaultStore(),
        ...parsed,
        settings: { ...defaultStore().settings, ...(parsed.settings || {}) },
        balances: parsed.balances || {},
        security: parsed.security || {},
        kycDocs: parsed.kycDocs || {},
        ads: Array.isArray(parsed.ads) ? parsed.ads : [],
        orders: Array.isArray(parsed.orders) ? parsed.orders : [],
        messages: parsed.messages || {},
        auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : [],
        riskAlerts: Array.isArray(parsed.riskAlerts) ? parsed.riskAlerts : [],
        idempotencyKeys: parsed.idempotencyKeys || {},
      };
    } catch {
      return defaultStore();
    }
  }

  function saveStore(store: P2PStore): void {
    try {
      if (!fs.existsSync(deps.dataDir)) {
        fs.mkdirSync(deps.dataDir, { recursive: true });
      }
      if (store.auditLogs.length > MAX_AUDIT_LOGS) {
        store.auditLogs = store.auditLogs.slice(0, MAX_AUDIT_LOGS);
      }
      const idemKeys = Object.keys(store.idempotencyKeys);
      if (idemKeys.length > MAX_IDEMPOTENCY_KEYS) {
        idemKeys
          .sort((a, b) => (store.idempotencyKeys[a]?.createdAtMs || 0) - (store.idempotencyKeys[b]?.createdAtMs || 0))
          .slice(0, idemKeys.length - MAX_IDEMPOTENCY_KEYS)
          .forEach((k) => delete store.idempotencyKeys[k]);
      }
      const tmp = `${STORE_FILE}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(store, null, 2), 'utf8');
      fs.renameSync(tmp, STORE_FILE);
    } catch (err) {
      console.warn('[p2p] save failed:', err instanceof Error ? err.message : 'unknown');
    }
  }

  function getOrInitBucket(store: P2PStore, uid: string, asset: P2PAsset): P2PBalanceBucket {
    if (!store.balances[uid]) store.balances[uid] = {};
    if (!store.balances[uid][asset]) store.balances[uid][asset] = { available: 0, escrowLocked: 0 };
    return store.balances[uid][asset];
  }

  function getOrInitSecurity(store: P2PStore, uid: string): P2PSecurityRecord {
    if (!store.security[uid]) {
      store.security[uid] = {
        uid,
        twoFaEnabled: false,
        antiPhishingCode: '',
        kycFullName: '',
        kycStatus: 'UNVERIFIED',
        linkedAccountName: '',
        nameMatched: false,
        verifiedMerchant: false,
        merchantDepositUsd: 0,
        cooldownUntilMs: 0,
        completedOrders: 0,
        cancelledOrders: 0,
        disputeCount: 0,
        frozen: false,
        updatedAt: new Date().toISOString(),
      };
    }
    return store.security[uid];
  }

  function pushAudit(
    store: P2PStore,
    req: express.Request,
    caller: P2PVerifiedCaller | null,
    action: string,
    targetType: P2PAuditLog['targetType'],
    targetId: string,
    summary: string
  ): void {
    const deviceId = cleanStr(req.headers['x-device-id'] || '', 128) || 'server';
    store.auditLogs.unshift({
      logId: `p2p_log_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      actorUid: caller?.uid || 'SYSTEM',
      actorEmail: caller?.email || 'system@escrow',
      action,
      targetType,
      targetId,
      summary: cleanStr(summary, 300),
      ipAddress: deps.parseClientIp(req),
      deviceId,
      createdAt: new Date().toISOString(),
    });
  }

  function pushSystemMsg(store: P2PStore, orderId: string, text: string): void {
    if (!store.messages[orderId]) store.messages[orderId] = [];
    store.messages[orderId].push({
      messageId: `msg_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      orderId,
      senderUid: 'SYSTEM',
      senderName: 'Escrow Guard',
      senderRole: 'SYSTEM',
      text: cleanStr(text, 800),
      createdAt: new Date().toISOString(),
    });
  }

  function pushRiskAlert(
    store: P2PStore,
    uid: string,
    severity: P2PRiskAlert['severity'],
    reason: string,
    orderId?: string
  ): void {
    store.riskAlerts.unshift({
      alertId: `alt_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      uid,
      severity,
      reason: cleanStr(reason, 240),
      orderId,
      createdAt: new Date().toISOString(),
    });
    if (store.riskAlerts.length > 200) {
      store.riskAlerts = store.riskAlerts.slice(0, 200);
    }
  }

  // Sweeps expired unpaid orders, atomically unlocks seller escrow & logs audit event
  function sweepExpiredOrders(store: P2PStore): boolean {
    const nowMs = Date.now();
    let changed = false;
    for (const order of store.orders) {
      if (order.status === 'PENDING_PAYMENT' && order.expiresAtMs <= nowMs) {
        order.status = 'EXPIRED_REFUNDED';
        order.updatedAt = new Date(nowMs).toISOString();
        if (order.escrowLocked && order.escrowAmount > 0) {
          const sellerBucket = getOrInitBucket(store, order.sellerUid, order.asset);
          sellerBucket.escrowLocked = roundAmt(Math.max(0, sellerBucket.escrowLocked - order.escrowAmount));
          sellerBucket.available = roundAmt(sellerBucket.available + order.escrowAmount);
          order.escrowLocked = false;
        }
        // Restore available amount on ad if ad is still open
        const ad = store.ads.find((a) => a.adId === order.adId);
        if (ad && ad.status !== 'CLOSED') {
          ad.availableAmount = roundAmt(ad.availableAmount + order.assetAmount);
          ad.updatedAt = order.updatedAt;
        }
        const buyerSec = getOrInitSecurity(store, order.buyerUid);
        buyerSec.cancelledOrders += 1;
        buyerSec.updatedAt = order.updatedAt;
        if (buyerSec.cancelledOrders >= 3) {
          pushRiskAlert(
            store,
            order.buyerUid,
            buyerSec.cancelledOrders >= 5 ? 'HIGH' : 'MEDIUM',
            `Frequent unpaid cancellations detected (${buyerSec.cancelledOrders} total).`,
            order.orderId
          );
        }
        pushSystemMsg(
          store,
          order.orderId,
          `Payment window expired. Order auto-cancelled and ${order.escrowAmount} ${order.asset} refunded from escrow to seller.`
        );
        store.auditLogs.unshift({
          logId: `p2p_log_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
          actorUid: 'SYSTEM',
          actorEmail: 'escrow-timer@system',
          action: 'ORDER_EXPIRED_REFUND',
          targetType: 'ORDER',
          targetId: order.orderId,
          summary: `Auto-refunded ${order.escrowAmount} ${order.asset} to seller ${order.sellerUid}`,
          ipAddress: '127.0.0.1',
          deviceId: 'scheduler',
          createdAt: order.updatedAt,
        });
        changed = true;
      }
    }
    return changed;
  }

  // Periodic background sweep every 30s
  const sweepInterval = setInterval(() => {
    void withLock(() => {
      const store = loadStore();
      if (sweepExpiredOrders(store)) {
        saveStore(store);
      }
    });
  }, 30_000);
  if (typeof sweepInterval.unref === 'function') sweepInterval.unref();

  const isModeratorOrAdmin = (caller: P2PVerifiedCaller) =>
    caller.isAdmin || caller.permissions.includes('manage_users');

  function getIdempotencyKey(req: express.Request, scope: string, uid: string): string | null {
    const raw =
      (typeof req.headers['x-idempotency-key'] === 'string' && req.headers['x-idempotency-key']) ||
      (typeof req.body?.idempotencyKey === 'string' && req.body.idempotencyKey) ||
      '';
    const clean = cleanStr(raw, 128).replace(/[^a-zA-Z0-9_:-]/g, '');
    if (clean.length < 6) return null;
    return `${scope}:${uid}:${clean}`;
  }

  // 1) PUBLIC MARKETPLACE LISTINGS (Visible to EVERY user)
  app.get('/api/p2p/summary', async (req, res) => {
    await withLock(() => {
      const store = loadStore();
      if (sweepExpiredOrders(store)) saveStore(store);

      const sideParam = cleanStr(req.query?.side, 10).toUpperCase();
      const assetParam = cleanStr(req.query?.asset, 10).toUpperCase();
      const fiatParam = cleanStr(req.query?.fiat, 10).toUpperCase();
      const countryParam = cleanStr(req.query?.country, 64).toLowerCase();
      const methodParam = cleanStr(req.query?.paymentMethod, 64).toLowerCase();
      const amountParam = Number(req.query?.amount || 0);
      const verifiedOnly = req.query?.verifiedOnly === 'true' || req.query?.verifiedOnly === '1';

      const filteredAds = store.ads.filter((ad) => {
        if (ad.status !== 'ACTIVE' || ad.availableAmount <= 0) return false;
        if (sideParam && (sideParam === 'BUY' || sideParam === 'SELL') && ad.side !== sideParam) return false;
        if (assetParam && ad.asset !== assetParam) return false;
        if (fiatParam && ad.fiatCurrency.toUpperCase() !== fiatParam) return false;
        if (countryParam && !ad.country.toLowerCase().includes(countryParam)) return false;
        if (
          methodParam &&
          !ad.paymentMethods.some((pm) => pm.toLowerCase().includes(methodParam))
        ) {
          return false;
        }
        if (Number.isFinite(amountParam) && amountParam > 0) {
          if (amountParam < ad.minLimitFiat || amountParam > ad.maxLimitFiat) return false;
        }
        if (verifiedOnly && !ad.ownerVerifiedMerchant) return false;
        return true;
      });

      filteredAds.sort((a, b) =>
        sideParam === 'SELL' ? b.unitPrice - a.unitPrice : a.unitPrice - b.unitPrice
      );

      res.json({
        ok: true,
        settings: store.settings,
        serverNowMs: Date.now(),
        totalActiveAds: store.ads.filter((a) => a.status === 'ACTIVE').length,
        ads: filteredAds.slice(0, 120),
      });
    });
  });

  // 2) AUTHENTICATED USER DASHBOARD (Balances, Security Profile, My Ads, My Orders)
  app.get('/api/p2p/me', async (req, res) => {
    const caller = await deps.resolveAuthCaller(req);
    if (!caller) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    await withLock(() => {
      const store = loadStore();
      if (sweepExpiredOrders(store)) saveStore(store);

      const balances: Record<string, P2PBalanceBucket> = {};
      for (const a of SUPPORTED_ASSETS) {
        balances[a] = getOrInitBucket(store, caller.uid, a);
      }
      const sec = getOrInitSecurity(store, caller.uid);
      saveStore(store);

      res.json({
        ok: true,
        serverNowMs: Date.now(),
        balances,
        security: publicSecurityView(sec, store.kycDocs[caller.uid]),
        myAds: store.ads.filter((a) => a.ownerUid === caller.uid),
        myOrders: store.orders
          .filter((o) => o.buyerUid === caller.uid || o.sellerUid === caller.uid)
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
          .slice(0, 60),
      });
    });
  });

  // 3) USER SECURITY CENTER (Anti-phishing, KYC name match, real TOTP 2FA setup/verify)
  app.post('/api/p2p/security', async (req, res) => {
    const caller = await deps.resolveAuthCaller(req);
    if (!caller) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!checkRateLimit(`sec:${caller.uid}`, 15)) {
      res.status(429).json({ error: 'Too many security updates. Please wait a minute.' });
      return;
    }

    await withLock(() => {
      const store = loadStore();
      const sec = getOrInitSecurity(store, caller.uid);
      const body = (req.body || {}) as Record<string, unknown>;
      const action = cleanStr(body.action, 40);

      if (action === 'generate_2fa') {
        const secret = generateBase32Secret(20);
        sec.twoFaSecretBase32 = secret;
        sec.twoFaEnabled = false;
        sec.updatedAt = new Date().toISOString();
        saveStore(store);
        const otpauthUrl = `otpauth://totp/EarningPool:${encodeURIComponent(
          caller.email || caller.uid
        )}?secret=${secret}&issuer=EarningPool`;
        res.json({ ok: true, secret, otpauthUrl, security: publicSecurityView(sec) });
        return;
      }

      if (action === 'enable_2fa') {
        const code = cleanStr(body.totpCode, 10);
        if (!sec.twoFaSecretBase32 || !verifyTotpCode(sec.twoFaSecretBase32, code)) {
          res.status(400).json({ error: 'Invalid 6-digit authenticator code.' });
          return;
        }
        sec.twoFaEnabled = true;
        sec.updatedAt = new Date().toISOString();
        pushAudit(store, req, caller, 'TWO_FA_ENABLED', 'SECURITY', caller.uid, 'User enabled TOTP 2FA.');
        saveStore(store);
        res.json({ ok: true, security: publicSecurityView(sec) });
        return;
      }

      if (action === 'disable_2fa') {
        const code = cleanStr(body.totpCode, 10);
        if (sec.twoFaEnabled && (!sec.twoFaSecretBase32 || !verifyTotpCode(sec.twoFaSecretBase32, code))) {
          res.status(400).json({ error: 'Valid 6-digit 2FA code required to disable 2FA.' });
          return;
        }
        sec.twoFaEnabled = false;
        sec.twoFaSecretBase32 = undefined;
        sec.cooldownUntilMs = Date.now() + store.settings.cooldownMinutes * 60_000;
        sec.updatedAt = new Date().toISOString();
        pushAudit(
          store,
          req,
          caller,
          'TWO_FA_DISABLED',
          'SECURITY',
          caller.uid,
          `2FA disabled; ${store.settings.cooldownMinutes}m release cooldown applied.`
        );
        saveStore(store);
        res.json({ ok: true, security: publicSecurityView(sec) });
        return;
      }

      if (action === 'update_profile') {
        if (typeof body.p2pNickname === 'string') {
          const nick = cleanStr(body.p2pNickname, 40);
          if (nick) {
            sec.p2pNickname = nick;
            for (const ad of store.ads) {
              if (ad.ownerUid === caller.uid) ad.ownerName = nick;
            }
          }
        }
        if (typeof body.bio === 'string') sec.bio = cleanStr(body.bio, 240);
        if (typeof body.country === 'string') sec.country = cleanStr(body.country, 80);
        if (typeof body.defaultFiatCurrency === 'string') {
          sec.defaultFiatCurrency = cleanStr(body.defaultFiatCurrency, 8).toUpperCase();
        }
        if (typeof body.dateOfBirth === 'string') sec.dateOfBirth = cleanStr(body.dateOfBirth, 20);
        if (typeof body.address === 'string') sec.address = cleanStr(body.address, 200);
        if (typeof body.antiPhishingCode === 'string') {
          sec.antiPhishingCode = cleanStr(body.antiPhishingCode, 24);
        }
        if (typeof body.kycFullName === 'string') {
          const nextName = cleanStr(body.kycFullName, 80);
          if (nextName && nextName !== sec.kycFullName) {
            sec.kycFullName = nextName;
          }
        }
        if (typeof body.linkedAccountName === 'string') {
          sec.linkedAccountName = cleanStr(body.linkedAccountName, 80);
        }
        if (sec.p2pNickname && sec.country && sec.kycFullName) {
          sec.profileCreated = true;
        }
        sec.nameMatched =
          Boolean(sec.kycFullName) &&
          Boolean(sec.linkedAccountName) &&
          normalizeName(sec.kycFullName) === normalizeName(sec.linkedAccountName);
        sec.updatedAt = new Date().toISOString();
        pushAudit(
          store,
          req,
          caller,
          'SECURITY_PROFILE_UPDATED',
          'SECURITY',
          caller.uid,
          `Updated P2P profile (profileCreated=${Boolean(sec.profileCreated)}, nameMatched=${sec.nameMatched}).`
        );
        saveStore(store);
        res.json({ ok: true, security: publicSecurityView(sec, store.kycDocs[caller.uid]) });
        return;
      }

      res.status(400).json({ error: 'Unknown security action.' });
    });
  });

  // 3b) GET OWN KYC DOCUMENTS (Owner only)
  app.get('/api/p2p/kyc/me', async (req, res) => {
    const caller = await deps.resolveAuthCaller(req);
    if (!caller) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    await withLock(() => {
      const store = loadStore();
      const sec = getOrInitSecurity(store, caller.uid);
      const docs = store.kycDocs[caller.uid] || null;
      res.json({
        ok: true,
        security: publicSecurityView(sec, docs || undefined),
        documents: docs,
      });
    });
  });

  // 3c) CREATE P2P PROFILE & SUBMIT KYC DOCUMENT VERIFICATION (ID Front/Back + Liveness Selfie)
  app.post(
    '/api/p2p/kyc/submit',
    express.json({ limit: '10mb' }),
    async (req, res) => {
      const caller = await deps.resolveAuthCaller(req);
      if (!caller) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      if (!checkRateLimit(`kyc:${caller.uid}`, 8)) {
        res.status(429).json({ error: 'Too many verification submissions. Please wait a minute.' });
        return;
      }
      await withLock(() => {
        const store = loadStore();
        const sec = getOrInitSecurity(store, caller.uid);
        const body = (req.body || {}) as Record<string, unknown>;

        const p2pNickname = cleanStr(body.p2pNickname, 40);
        const bio = cleanStr(body.bio, 240);
        const country = cleanStr(body.country, 80);
        const defaultFiatCurrency = cleanStr(body.defaultFiatCurrency, 8).toUpperCase();
        const kycFullName = cleanStr(body.kycFullName, 80);
        const linkedAccountName = cleanStr(body.linkedAccountName, 80);
        const dateOfBirth = cleanStr(body.dateOfBirth, 20);
        const address = cleanStr(body.address, 200);
        const antiPhishingCode = cleanStr(body.antiPhishingCode, 24);
        const idDocTypeRaw = cleanStr(body.idDocType, 24).toUpperCase();
        const idDocNumber = cleanStr(body.idDocNumber, 40).replace(/[^a-zA-Z0-9-]/g, '');
        const declarationAccepted = body.declarationAccepted === true;

        if (!p2pNickname || p2pNickname.length < 2) {
          res.status(400).json({ error: 'P2P Nickname must be at least 2 characters.' });
          return;
        }
        if (!country || !defaultFiatCurrency) {
          res.status(400).json({ error: 'Country and default fiat currency are required.' });
          return;
        }
        if (!kycFullName || kycFullName.length < 3) {
          res.status(400).json({ error: 'Legal full name (as shown on ID) is required.' });
          return;
        }
        if (!linkedAccountName || linkedAccountName.length < 3) {
          res.status(400).json({ error: 'Linked bank / mobile wallet account holder name is required.' });
          return;
        }
        if (!dateOfBirth || !/^\d{4}-\d{2}-\d{2}$/.test(dateOfBirth)) {
          res.status(400).json({ error: 'Valid Date of Birth (YYYY-MM-DD) is required.' });
          return;
        }
        if (!address || address.length < 5) {
          res.status(400).json({ error: 'Residential address / city is required.' });
          return;
        }
        if (
          idDocTypeRaw !== 'NATIONAL_ID' &&
          idDocTypeRaw !== 'PASSPORT' &&
          idDocTypeRaw !== 'DRIVERS_LICENSE'
        ) {
          res.status(400).json({ error: 'Select National ID, Passport, or Driver\'s License.' });
          return;
        }
        if (!idDocNumber || idDocNumber.length < 4) {
          res.status(400).json({ error: 'Valid ID document number (at least 4 characters) is required.' });
          return;
        }
        if (!declarationAccepted) {
          res.status(400).json({ error: 'Please accept the identity & AML accuracy declaration.' });
          return;
        }

        const frontCheck = validateReceiptDataUrl(body.idFrontUrl, body.idFrontName || 'id_front.jpg');
        if (!frontCheck.ok) {
          res.status(400).json({ error: `ID Front image error: ${frontCheck.error}` });
          return;
        }

        let backUrl: string | undefined;
        let backName: string | undefined;
        if (typeof body.idBackUrl === 'string' && body.idBackUrl.trim()) {
          const backCheck = validateReceiptDataUrl(body.idBackUrl, body.idBackName || 'id_back.jpg');
          if (!backCheck.ok) {
            res.status(400).json({ error: `ID Back image error: ${backCheck.error}` });
            return;
          }
          backUrl = backCheck.url;
          backName = backCheck.name;
        } else if (idDocTypeRaw !== 'PASSPORT') {
          res.status(400).json({
            error: 'ID Back image is required for National ID and Driver\'s License.',
          });
          return;
        }

        const selfieCheck = validateReceiptDataUrl(body.selfieUrl, body.selfieName || 'liveness_selfie.jpg');
        if (!selfieCheck.ok) {
          res.status(400).json({ error: `Liveness Selfie error: ${selfieCheck.error}` });
          return;
        }

        const nowIso = new Date().toISOString();
        const docs: P2PKycDocuments = {
          idDocType: idDocTypeRaw,
          idDocNumber,
          idFrontUrl: frontCheck.url,
          idFrontName: frontCheck.name,
          ...(backUrl ? { idBackUrl: backUrl, idBackName: backName } : {}),
          selfieUrl: selfieCheck.url,
          selfieName: selfieCheck.name,
          submittedAt: nowIso,
        };
        store.kycDocs[caller.uid] = docs;

        sec.profileCreated = true;
        sec.p2pNickname = p2pNickname;
        sec.bio = bio;
        sec.country = country;
        sec.defaultFiatCurrency = defaultFiatCurrency;
        sec.dateOfBirth = dateOfBirth;
        sec.address = address;
        sec.idDocType = idDocTypeRaw;
        if (antiPhishingCode) sec.antiPhishingCode = antiPhishingCode;
        sec.kycFullName = kycFullName;
        sec.linkedAccountName = linkedAccountName;
        sec.nameMatched = normalizeName(kycFullName) === normalizeName(linkedAccountName);
        sec.kycStatus = 'PENDING';
        sec.kycSubmittedAt = nowIso;
        sec.kycRejectionReason = undefined;
        sec.updatedAt = nowIso;

        for (const ad of store.ads) {
          if (ad.ownerUid === caller.uid) ad.ownerName = p2pNickname;
        }

        pushAudit(
          store,
          req,
          caller,
          'KYC_SUBMITTED',
          'KYC',
          caller.uid,
          `Submitted P2P Profile (${p2pNickname}) & ${idDocTypeRaw} documents (${maskDocNumber(idDocNumber)}, nameMatched=${sec.nameMatched}).`
        );
        saveStore(store);
        res.json({
          ok: true,
          security: publicSecurityView(sec, docs),
          documents: docs,
        });
      });
    }
  );

  // 4) POST / UPDATE / DELETE ADVERTISEMENTS
  app.post('/api/p2p/ads', async (req, res) => {
    const caller = await deps.resolveAuthCaller(req);
    if (!caller) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!checkRateLimit(`ad:${caller.uid}`, 15)) {
      res.status(429).json({ error: 'Too many ad requests. Please wait a minute.' });
      return;
    }
    await withLock(() => {
      const store = loadStore();
      if (!store.settings.enabled) {
        res.status(503).json({ error: 'P2P Marketplace is temporarily paused by Admin.' });
        return;
      }
      const sec = getOrInitSecurity(store, caller.uid);
      if (sec.frozen) {
        res.status(403).json({ error: 'Your P2P account is frozen by Risk Control.' });
        return;
      }

      const body = (req.body || {}) as Record<string, unknown>;
      const side = cleanStr(body.side, 6).toUpperCase() as P2PAdSide;
      const asset = cleanStr(body.asset, 10).toUpperCase() as P2PAsset;
      const fiatCurrency = cleanStr(body.fiatCurrency, 8).toUpperCase();
      const country = cleanStr(body.country, 80);
      const unitPrice = Number(body.unitPrice);
      const totalAmount = roundAmt(Number(body.totalAmount));
      const minLimitFiat = Number(body.minLimitFiat);
      const maxLimitFiat = Number(body.maxLimitFiat);
      const paymentWindowMin = [15, 30, 45].includes(Number(body.paymentWindowMin))
        ? Number(body.paymentWindowMin)
        : store.settings.defaultPaymentWindowMin;
      const paymentMethods = Array.isArray(body.paymentMethods)
        ? body.paymentMethods
            .map((m) => cleanStr(m, 40))
            .filter(Boolean)
            .slice(0, 6)
        : [];
      const terms = cleanStr(body.terms, 400);
      const ownerName =
        cleanStr(body.ownerName, 60) ||
        sec.p2pNickname ||
        (caller.email ? caller.email.split('@')[0] : caller.uid.slice(0, 10));

      if (side !== 'BUY' && side !== 'SELL') {
        res.status(400).json({ error: 'Invalid ad side.' });
        return;
      }
      if (!SUPPORTED_ASSETS.includes(asset)) {
        res.status(400).json({ error: 'Unsupported asset.' });
        return;
      }
      if (!fiatCurrency || !country || paymentMethods.length === 0) {
        res.status(400).json({ error: 'Country, fiat currency, and at least one payment method are required.' });
        return;
      }
      if (!Number.isFinite(unitPrice) || unitPrice <= 0 || !Number.isFinite(totalAmount) || totalAmount <= 0) {
        res.status(400).json({ error: 'Price and total amount must be positive numbers.' });
        return;
      }
      if (!Number.isFinite(minLimitFiat) || !Number.isFinite(maxLimitFiat) || minLimitFiat <= 0 || maxLimitFiat < minLimitFiat) {
        res.status(400).json({ error: 'Invalid min/max fiat order limits.' });
        return;
      }
      if (side === 'SELL') {
        const bucket = getOrInitBucket(store, caller.uid, asset);
        if (bucket.available < totalAmount) {
          res.status(400).json({
            error: `Insufficient P2P ${asset} balance (${bucket.available} available). Ask Admin to credit your P2P wallet first.`,
          });
          return;
        }
      }

      const now = new Date().toISOString();
      const totalTrades = sec.completedOrders + sec.cancelledOrders;
      const ad: P2PAd = {
        adId: `ad_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
        ownerUid: caller.uid,
        ownerName,
        ownerVerifiedMerchant: sec.verifiedMerchant,
        ownerCompletedOrders: sec.completedOrders,
        ownerCompletionRate: totalTrades > 0 ? Math.round((sec.completedOrders / totalTrades) * 100) : 100,
        side,
        asset,
        fiatCurrency,
        country,
        unitPrice: roundAmt(unitPrice),
        totalAmount,
        availableAmount: totalAmount,
        minLimitFiat: roundAmt(minLimitFiat),
        maxLimitFiat: roundAmt(maxLimitFiat),
        paymentMethods,
        paymentWindowMin,
        terms,
        status: 'ACTIVE',
        createdAt: now,
        updatedAt: now,
      };
      store.ads.unshift(ad);
      pushAudit(store, req, caller, 'AD_CREATED', 'AD', ad.adId, `Posted ${side} ${totalAmount} ${asset} @ ${unitPrice} ${fiatCurrency}`);
      saveStore(store);
      res.json({ ok: true, ad });
    });
  });

  app.patch('/api/p2p/ads/:adId', async (req, res) => {
    const caller = await deps.resolveAuthCaller(req);
    if (!caller) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    await withLock(() => {
      const store = loadStore();
      const ad = store.ads.find((a) => a.adId === req.params.adId);
      if (!ad) {
        res.status(404).json({ error: 'Ad not found.' });
        return;
      }
      if (ad.ownerUid !== caller.uid && !isModeratorOrAdmin(caller)) {
        res.status(403).json({ error: 'Not authorized to modify this ad.' });
        return;
      }
      const nextStatus = cleanStr(req.body?.status, 16).toUpperCase();
      if (nextStatus === 'ACTIVE' || nextStatus === 'PAUSED' || nextStatus === 'CLOSED') {
        ad.status = nextStatus;
        ad.updatedAt = new Date().toISOString();
        pushAudit(store, req, caller, 'AD_STATUS_CHANGED', 'AD', ad.adId, `Changed ad status to ${nextStatus}`);
        saveStore(store);
      }
      res.json({ ok: true, ad });
    });
  });

  app.delete('/api/p2p/ads/:adId', async (req, res) => {
    const caller = await deps.resolveAuthCaller(req);
    if (!caller) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    await withLock(() => {
      const store = loadStore();
      const idx = store.ads.findIndex((a) => a.adId === req.params.adId);
      if (idx < 0) {
        res.status(404).json({ error: 'Ad not found.' });
        return;
      }
      const ad = store.ads[idx];
      if (ad.ownerUid !== caller.uid && !isModeratorOrAdmin(caller)) {
        res.status(403).json({ error: 'Not authorized to delete this ad.' });
        return;
      }
      store.ads.splice(idx, 1);
      pushAudit(store, req, caller, 'AD_DELETED', 'AD', ad.adId, 'Deleted P2P advertisement.');
      saveStore(store);
      deps.onAdminActivity?.({
        actorUid: caller.uid,
        actorEmail: caller.email || caller.uid,
        action: 'P2P_AD_DELETED',
        targetType: 'P2P',
        targetId: ad.adId,
        summary: `Deleted P2P ${ad.side} ad ${ad.adId} (${ad.asset}/${ad.fiatCurrency}, owner ${ad.ownerName || ad.ownerUid}) from server.`,
      });
      res.json({ ok: true });
    });
  });

  // 5) CREATE ORDER + ATOMIC ESCROW LOCK (IDEMPOTENT)
  app.post('/api/p2p/orders', async (req, res) => {
    const caller = await deps.resolveAuthCaller(req);
    if (!caller) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!checkRateLimit(`ord:${caller.uid}`, 12)) {
      res.status(429).json({ error: 'Too many order requests. Please wait a minute.' });
      return;
    }

    await withLock(() => {
      const store = loadStore();
      if (sweepExpiredOrders(store)) saveStore(store);
      if (!store.settings.enabled) {
        res.status(503).json({ error: 'P2P Marketplace is temporarily paused.' });
        return;
      }
      const idemKey = getIdempotencyKey(req, 'create_order', caller.uid);
      if (idemKey && store.idempotencyKeys[idemKey]) {
        const cached = store.idempotencyKeys[idemKey];
        res.status(cached.status).json(cached.body);
        return;
      }

      const takerSec = getOrInitSecurity(store, caller.uid);
      if (takerSec.frozen) {
        res.status(403).json({ error: 'Your P2P account is frozen by Risk Control.' });
        return;
      }

      const adId = cleanStr(req.body?.adId, 80);
      const fiatAmount = roundAmt(Number(req.body?.fiatAmount));
      const paymentMethod = cleanStr(req.body?.paymentMethod, 60);
      const takerName =
        cleanStr(req.body?.takerName, 60) ||
        (caller.email ? caller.email.split('@')[0] : caller.uid.slice(0, 10));

      const ad = store.ads.find((a) => a.adId === adId);
      if (!ad || ad.status !== 'ACTIVE') {
        res.status(404).json({ error: 'Advertisement is not active or no longer available.' });
        return;
      }
      if (ad.ownerUid === caller.uid) {
        res.status(400).json({ error: 'You cannot trade with your own advertisement.' });
        return;
      }
      if (!Number.isFinite(fiatAmount) || fiatAmount < ad.minLimitFiat || fiatAmount > ad.maxLimitFiat) {
        res.status(400).json({
          error: `Order amount must be between ${ad.minLimitFiat} and ${ad.maxLimitFiat} ${ad.fiatCurrency}.`,
        });
        return;
      }
      const chosenPayment =
        paymentMethod && ad.paymentMethods.includes(paymentMethod)
          ? paymentMethod
          : ad.paymentMethods[0];
      const assetAmount = roundAmt(fiatAmount / ad.unitPrice);
      if (assetAmount <= 0 || assetAmount > ad.availableAmount) {
        res.status(400).json({
          error: `Requested amount exceeds ad remaining balance (${ad.availableAmount} ${ad.asset}).`,
        });
        return;
      }

      // If ad.side === 'SELL', advertiser is seller & taker is buyer; if ad.side === 'BUY', taker is seller & advertiser is buyer.
      const isSellAd = ad.side === 'SELL';
      const buyerUid = isSellAd ? caller.uid : ad.ownerUid;
      const buyerName = isSellAd ? takerName : ad.ownerName;
      const sellerUid = isSellAd ? ad.ownerUid : caller.uid;
      const sellerName = isSellAd ? ad.ownerName : takerName;

      const feeAmount = roundAmt((assetAmount * store.settings.feeBps) / 10_000);
      const sellerBucket = getOrInitBucket(store, sellerUid, ad.asset);
      if (sellerBucket.available < assetAmount) {
        res.status(400).json({
          error: `Seller has insufficient P2P ${ad.asset} balance to lock in escrow.`,
        });
        return;
      }

      // ATOMIC ESCROW LOCK
      sellerBucket.available = roundAmt(sellerBucket.available - assetAmount);
      sellerBucket.escrowLocked = roundAmt(sellerBucket.escrowLocked + assetAmount);
      ad.availableAmount = roundAmt(ad.availableAmount - assetAmount);

      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      const order: P2POrder = {
        orderId: `ord_${nowMs}_${crypto.randomBytes(3).toString('hex')}`,
        adId: ad.adId,
        asset: ad.asset,
        fiatCurrency: ad.fiatCurrency,
        country: ad.country,
        unitPrice: ad.unitPrice,
        assetAmount,
        fiatAmount,
        feeAmount,
        buyerUid,
        buyerName,
        sellerUid,
        sellerName,
        paymentMethod: chosenPayment,
        paymentWindowMin: ad.paymentWindowMin,
        status: 'PENDING_PAYMENT',
        escrowLocked: true,
        escrowAmount: assetAmount,
        expiresAtMs: nowMs + ad.paymentWindowMin * 60_000,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      ad.updatedAt = nowIso;
      store.orders.unshift(order);
      pushSystemMsg(
        store,
        order.orderId,
        `Order created. ${assetAmount} ${ad.asset} has been locked in Escrow. Buyer must pay ${fiatAmount} ${ad.fiatCurrency} via ${chosenPayment} within ${ad.paymentWindowMin} minutes.`
      );
      pushAudit(
        store,
        req,
        caller,
        'ORDER_CREATED_ESCROW_LOCKED',
        'ORDER',
        order.orderId,
        `Locked ${assetAmount} ${ad.asset} from seller ${sellerUid} for buyer ${buyerUid}`
      );
      const responseBody = { ok: true, order, serverNowMs: nowMs };
      if (idemKey) {
        store.idempotencyKeys[idemKey] = { status: 200, body: responseBody, createdAtMs: nowMs };
      }
      saveStore(store);
      res.json(responseBody);
    });
  });

  // 6) ORDER DETAIL + IMMUTABLE CHAT HISTORY
  app.get('/api/p2p/orders/:orderId', async (req, res) => {
    const caller = await deps.resolveAuthCaller(req);
    if (!caller) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    await withLock(() => {
      const store = loadStore();
      if (sweepExpiredOrders(store)) saveStore(store);
      const order = store.orders.find((o) => o.orderId === req.params.orderId);
      if (!order) {
        res.status(404).json({ error: 'Order not found.' });
        return;
      }
      if (order.buyerUid !== caller.uid && order.sellerUid !== caller.uid && !isModeratorOrAdmin(caller)) {
        res.status(403).json({ error: 'Access denied to this order.' });
        return;
      }
      res.json({
        ok: true,
        order,
        messages: store.messages[order.orderId] || [],
        serverNowMs: Date.now(),
      });
    });
  });

  // 7) BUYER MARKS ORDER PAID (+ Optional validated receipt image upload)
  app.post(
    '/api/p2p/orders/:orderId/mark-paid',
    express.json({ limit: '3mb' }),
    async (req, res) => {
      const caller = await deps.resolveAuthCaller(req);
      if (!caller) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      await withLock(() => {
        const store = loadStore();
        if (sweepExpiredOrders(store)) saveStore(store);
        const order = store.orders.find((o) => o.orderId === req.params.orderId);
        if (!order) {
          res.status(404).json({ error: 'Order not found.' });
          return;
        }
        if (order.buyerUid !== caller.uid) {
          res.status(403).json({ error: 'Only the buyer can mark this order as paid.' });
          return;
        }
        if (order.status !== 'PENDING_PAYMENT') {
          res.status(409).json({ error: `Cannot mark order paid from state ${order.status}.` });
          return;
        }
        if (req.body?.receiptUrl) {
          const check = validateReceiptDataUrl(req.body.receiptUrl, req.body.receiptName);
          if (!check.ok) {
            res.status(400).json({ error: check.error });
            return;
          }
          order.receiptUrl = check.url;
          order.receiptName = check.name;
        }
        const nowIso = new Date().toISOString();
        order.status = 'PAID_CONFIRMING';
        order.paidAt = nowIso;
        order.updatedAt = nowIso;
        pushSystemMsg(
          store,
          order.orderId,
          `Buyer marked order as PAID${order.receiptName ? ` (receipt attached: ${order.receiptName})` : ''}. Seller: please verify payment in your bank/app before releasing escrow.`
        );
        pushAudit(store, req, caller, 'ORDER_MARKED_PAID', 'ORDER', order.orderId, 'Buyer marked payment sent.');
        saveStore(store);
        res.json({ ok: true, order, messages: store.messages[order.orderId] || [] });
      });
    }
  );

  // 8) SELLER RELEASES ESCROW FUNDS TO BUYER (IDEMPOTENT + 2FA + COOLDOWN CHECK)
  app.post('/api/p2p/orders/:orderId/release', async (req, res) => {
    const caller = await deps.resolveAuthCaller(req);
    if (!caller) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!checkRateLimit(`rel:${caller.uid}`, 10)) {
      res.status(429).json({ error: 'Too many release attempts. Please wait a minute.' });
      return;
    }
    await withLock(() => {
      const store = loadStore();
      const idemKey = getIdempotencyKey(req, 'release_order', caller.uid);
      if (idemKey && store.idempotencyKeys[idemKey]) {
        const cached = store.idempotencyKeys[idemKey];
        res.status(cached.status).json(cached.body);
        return;
      }

      const order = store.orders.find((o) => o.orderId === req.params.orderId);
      if (!order) {
        res.status(404).json({ error: 'Order not found.' });
        return;
      }
      if (order.sellerUid !== caller.uid) {
        res.status(403).json({ error: 'Only the seller can release escrow funds.' });
        return;
      }
      if (order.status !== 'PAID_CONFIRMING') {
        res.status(409).json({ error: `Funds can only be released after buyer marks paid (current: ${order.status}).` });
        return;
      }
      if (!order.escrowLocked || order.escrowAmount <= 0) {
        res.status(409).json({ error: 'Escrow balance already released or unlocked.' });
        return;
      }

      const sellerSec = getOrInitSecurity(store, caller.uid);
      if (sellerSec.frozen) {
        res.status(403).json({ error: 'Your P2P account is frozen.' });
        return;
      }
      if (sellerSec.cooldownUntilMs > Date.now()) {
        const mins = Math.ceil((sellerSec.cooldownUntilMs - Date.now()) / 60_000);
        res.status(423).json({ error: `Security cooldown active (${mins} min left) after security settings change.` });
        return;
      }
      if (sellerSec.twoFaEnabled || store.settings.require2FaForRelease) {
        const totpCode = cleanStr(req.body?.totpCode, 10);
        if (!sellerSec.twoFaSecretBase32 || !verifyTotpCode(sellerSec.twoFaSecretBase32, totpCode)) {
          res.status(400).json({ error: 'Valid 6-digit 2FA authenticator code is required to release escrow.' });
          return;
        }
      }

      // ATOMIC ESCROW RELEASE
      const sellerBucket = getOrInitBucket(store, order.sellerUid, order.asset);
      const buyerBucket = getOrInitBucket(store, order.buyerUid, order.asset);
      const netToBuyer = roundAmt(Math.max(0, order.escrowAmount - order.feeAmount));
      sellerBucket.escrowLocked = roundAmt(Math.max(0, sellerBucket.escrowLocked - order.escrowAmount));
      buyerBucket.available = roundAmt(buyerBucket.available + netToBuyer);

      const nowIso = new Date().toISOString();
      order.escrowLocked = false;
      order.status = 'RELEASED';
      order.releasedAt = nowIso;
      order.updatedAt = nowIso;

      const buyerSec = getOrInitSecurity(store, order.buyerUid);
      sellerSec.completedOrders += 1;
      buyerSec.completedOrders += 1;
      sellerSec.updatedAt = nowIso;
      buyerSec.updatedAt = nowIso;

      pushSystemMsg(
        store,
        order.orderId,
        `Seller confirmed receipt and released ${netToBuyer} ${order.asset} (fee: ${order.feeAmount} ${order.asset}) to buyer.`
      );
      pushAudit(
        store,
        req,
        caller,
        'ESCROW_RELEASED',
        'ORDER',
        order.orderId,
        `Released ${netToBuyer} ${order.asset} to ${order.buyerUid} (fee ${order.feeAmount})`
      );
      const responseBody = { ok: true, order, messages: store.messages[order.orderId] || [] };
      if (idemKey) {
        store.idempotencyKeys[idemKey] = { status: 200, body: responseBody, createdAtMs: Date.now() };
      }
      saveStore(store);
      res.json(responseBody);
    });
  });

  // 9) BUYER CANCEL (while PENDING_PAYMENT)
  app.post('/api/p2p/orders/:orderId/cancel', async (req, res) => {
    const caller = await deps.resolveAuthCaller(req);
    if (!caller) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    await withLock(() => {
      const store = loadStore();
      const order = store.orders.find((o) => o.orderId === req.params.orderId);
      if (!order) {
        res.status(404).json({ error: 'Order not found.' });
        return;
      }
      if (order.buyerUid !== caller.uid) {
        res.status(403).json({ error: 'Only the buyer can cancel an unpaid order.' });
        return;
      }
      if (order.status !== 'PENDING_PAYMENT') {
        res.status(409).json({ error: `Cannot cancel order in state ${order.status}. Open a dispute instead.` });
        return;
      }
      const sellerBucket = getOrInitBucket(store, order.sellerUid, order.asset);
      sellerBucket.escrowLocked = roundAmt(Math.max(0, sellerBucket.escrowLocked - order.escrowAmount));
      sellerBucket.available = roundAmt(sellerBucket.available + order.escrowAmount);
      order.escrowLocked = false;
      order.status = 'CANCELLED';
      order.updatedAt = new Date().toISOString();

      const ad = store.ads.find((a) => a.adId === order.adId);
      if (ad && ad.status !== 'CLOSED') {
        ad.availableAmount = roundAmt(ad.availableAmount + order.assetAmount);
        ad.updatedAt = order.updatedAt;
      }

      const buyerSec = getOrInitSecurity(store, caller.uid);
      buyerSec.cancelledOrders += 1;
      buyerSec.updatedAt = order.updatedAt;
      if (buyerSec.cancelledOrders >= 3) {
        pushRiskAlert(
          store,
          caller.uid,
          buyerSec.cancelledOrders >= 5 ? 'HIGH' : 'MEDIUM',
          `Frequent order cancellations (${buyerSec.cancelledOrders} total).`,
          order.orderId
        );
      }
      pushSystemMsg(store, order.orderId, `Buyer cancelled the order. ${order.escrowAmount} ${order.asset} returned to seller.`);
      pushAudit(store, req, caller, 'ORDER_CANCELLED', 'ORDER', order.orderId, 'Buyer cancelled unpaid order; escrow unlocked.');
      saveStore(store);
      res.json({ ok: true, order, messages: store.messages[order.orderId] || [] });
    });
  });

  // 10) OPEN APPEAL / DISPUTE
  app.post('/api/p2p/orders/:orderId/dispute', async (req, res) => {
    const caller = await deps.resolveAuthCaller(req);
    if (!caller) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    await withLock(() => {
      const store = loadStore();
      const order = store.orders.find((o) => o.orderId === req.params.orderId);
      if (!order) {
        res.status(404).json({ error: 'Order not found.' });
        return;
      }
      if (order.buyerUid !== caller.uid && order.sellerUid !== caller.uid) {
        res.status(403).json({ error: 'Only order participants can open a dispute.' });
        return;
      }
      if (order.status !== 'PENDING_PAYMENT' && order.status !== 'PAID_CONFIRMING') {
        res.status(409).json({ error: `Cannot dispute order in state ${order.status}.` });
        return;
      }
      const reason = cleanStr(req.body?.reason, 400);
      if (reason.length < 5) {
        res.status(400).json({ error: 'Please provide a clear dispute reason (at least 5 characters).' });
        return;
      }
      order.status = 'DISPUTED';
      order.disputeReason = reason;
      order.disputeOpenedBy = caller.uid;
      order.updatedAt = new Date().toISOString();

      const sec = getOrInitSecurity(store, caller.uid);
      sec.disputeCount += 1;
      sec.updatedAt = order.updatedAt;
      pushRiskAlert(store, caller.uid, 'MEDIUM', `Dispute opened on order ${order.orderId}: ${reason.slice(0, 120)}`, order.orderId);
      pushSystemMsg(store, order.orderId, `DISPUTE OPENED by ${caller.uid === order.buyerUid ? 'Buyer' : 'Seller'}: ${reason}. Escrow remains safely locked until Moderator review.`);
      pushAudit(store, req, caller, 'ORDER_DISPUTED', 'ORDER', order.orderId, reason);
      saveStore(store);
      res.json({ ok: true, order, messages: store.messages[order.orderId] || [] });
    });
  });

  // 11) IMMUTABLE PER-ORDER CHAT (+ Optional validated image attachment)
  app.post(
    '/api/p2p/orders/:orderId/messages',
    express.json({ limit: '3mb' }),
    async (req, res) => {
      const caller = await deps.resolveAuthCaller(req);
      if (!caller) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      if (!checkRateLimit(`msg:${caller.uid}`, 40)) {
        res.status(429).json({ error: 'Message rate limit exceeded. Slow down slightly.' });
        return;
      }
      await withLock(() => {
        const store = loadStore();
        const order = store.orders.find((o) => o.orderId === req.params.orderId);
        if (!order) {
          res.status(404).json({ error: 'Order not found.' });
          return;
        }
        const isStaff = isModeratorOrAdmin(caller);
        if (order.buyerUid !== caller.uid && order.sellerUid !== caller.uid && !isStaff) {
          res.status(403).json({ error: 'Not authorized to message in this order.' });
          return;
        }
        const text = cleanStr(req.body?.text, 800);
        let attachmentUrl: string | undefined;
        let attachmentName: string | undefined;
        if (req.body?.attachmentUrl) {
          const check = validateReceiptDataUrl(req.body.attachmentUrl, req.body.attachmentName);
          if (!check.ok) {
            res.status(400).json({ error: check.error });
            return;
          }
          attachmentUrl = check.url;
          attachmentName = check.name;
        }
        if (!text && !attachmentUrl) {
          res.status(400).json({ error: 'Message text or receipt image is required.' });
          return;
        }
        const senderRole: P2POrderMessage['senderRole'] =
          caller.uid === order.buyerUid
            ? 'BUYER'
            : caller.uid === order.sellerUid
            ? 'SELLER'
            : caller.isAdmin
            ? 'ADMIN'
            : 'MODERATOR';
        const senderName =
          cleanStr(req.body?.senderName, 60) ||
          (senderRole === 'BUYER'
            ? order.buyerName
            : senderRole === 'SELLER'
            ? order.sellerName
            : caller.isAdmin
            ? 'Admin'
            : 'Moderator');
        if (!store.messages[order.orderId]) store.messages[order.orderId] = [];
        const msg: P2POrderMessage = {
          messageId: `msg_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
          orderId: order.orderId,
          senderUid: caller.uid,
          senderName,
          senderRole,
          text: text || `[Attached receipt: ${attachmentName || 'image'}]`,
          ...(attachmentUrl ? { attachmentUrl, attachmentName } : {}),
          createdAt: new Date().toISOString(),
        };
        store.messages[order.orderId].push(msg);
        if (store.messages[order.orderId].length > 200) {
          store.messages[order.orderId] = store.messages[order.orderId].slice(-200);
        }
        saveStore(store);
        res.json({ ok: true, message: msg, messages: store.messages[order.orderId] });
      });
    }
  );

  // 12) ADMIN & MODERATOR OVERVIEW
  app.get('/api/p2p/admin/overview', async (req, res) => {
    const caller = await deps.resolveAuthCaller(req);
    if (!caller) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!isModeratorOrAdmin(caller)) {
      res.status(403).json({ error: 'Admin or Moderator access required.' });
      return;
    }
    await withLock(() => {
      const store = loadStore();
      if (sweepExpiredOrders(store)) saveStore(store);
      const users = Object.values(store.security).map((s) => ({
        ...publicSecurityView(s, store.kycDocs[s.uid]),
        balances: store.balances[s.uid] || {},
      }));
      res.json({
        ok: true,
        settings: store.settings,
        ads: store.ads,
        orders: store.orders.sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 150),
        riskAlerts: store.riskAlerts.slice(0, 80),
        auditLogs: store.auditLogs.slice(0, 150),
        users,
        serverNowMs: Date.now(),
      });
    });
  });

  // 13) ADMIN / MODERATOR DISPUTE RESOLUTION (FORCE RELEASE / FORCE REFUND, IDEMPOTENT)
  app.post('/api/p2p/admin/orders/:orderId/resolve', async (req, res) => {
    const caller = await deps.resolveAuthCaller(req);
    if (!caller) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!isModeratorOrAdmin(caller)) {
      res.status(403).json({ error: 'Admin or Moderator access required.' });
      return;
    }
    await withLock(() => {
      const store = loadStore();
      const idemKey = getIdempotencyKey(req, 'resolve_order', caller.uid);
      if (idemKey && store.idempotencyKeys[idemKey]) {
        const cached = store.idempotencyKeys[idemKey];
        res.status(cached.status).json(cached.body);
        return;
      }

      const order = store.orders.find((o) => o.orderId === req.params.orderId);
      if (!order) {
        res.status(404).json({ error: 'Order not found.' });
        return;
      }
      if (order.status !== 'DISPUTED' && order.status !== 'PAID_CONFIRMING') {
        res.status(409).json({ error: `Order in state ${order.status} cannot be resolved.` });
        return;
      }
      if (!order.escrowLocked || order.escrowAmount <= 0) {
        res.status(409).json({ error: 'Escrow already released or unlocked.' });
        return;
      }

      const decision = cleanStr(req.body?.decision, 40).toUpperCase();
      const note = cleanStr(req.body?.note, 300) || 'Resolved by Moderator review.';
      const sellerBucket = getOrInitBucket(store, order.sellerUid, order.asset);
      const buyerBucket = getOrInitBucket(store, order.buyerUid, order.asset);
      const nowIso = new Date().toISOString();

      if (decision === 'FORCE_RELEASE_TO_BUYER') {
        const netToBuyer = roundAmt(Math.max(0, order.escrowAmount - order.feeAmount));
        sellerBucket.escrowLocked = roundAmt(Math.max(0, sellerBucket.escrowLocked - order.escrowAmount));
        buyerBucket.available = roundAmt(buyerBucket.available + netToBuyer);
        order.escrowLocked = false;
        order.status = 'RESOLVED_BUYER';
        order.releasedAt = nowIso;
        pushSystemMsg(store, order.orderId, `MODERATOR RESOLUTION: Force-released ${netToBuyer} ${order.asset} to buyer. Note: ${note}`);
      } else if (decision === 'FORCE_REFUND_TO_SELLER') {
        sellerBucket.escrowLocked = roundAmt(Math.max(0, sellerBucket.escrowLocked - order.escrowAmount));
        sellerBucket.available = roundAmt(sellerBucket.available + order.escrowAmount);
        order.escrowLocked = false;
        order.status = 'RESOLVED_SELLER';
        pushSystemMsg(store, order.orderId, `MODERATOR RESOLUTION: Refunded ${order.escrowAmount} ${order.asset} to seller. Note: ${note}`);
      } else {
        res.status(400).json({ error: 'Invalid decision. Use FORCE_RELEASE_TO_BUYER or FORCE_REFUND_TO_SELLER.' });
        return;
      }

      order.resolutionNote = note;
      order.resolvedBy = caller.email || caller.uid;
      order.updatedAt = nowIso;
      pushAudit(store, req, caller, decision, 'ORDER', order.orderId, note);

      const responseBody = { ok: true, order, messages: store.messages[order.orderId] || [] };
      if (idemKey) {
        store.idempotencyKeys[idemKey] = { status: 200, body: responseBody, createdAtMs: Date.now() };
      }
      saveStore(store);
      res.json(responseBody);
    });
  });

  // 14) ADMIN: UPDATE P2P SETTINGS, CREDIT P2P WALLET, OR FREEZE/VERIFY MERCHANT
  app.post('/api/p2p/admin/settings', async (req, res) => {
    const caller = await deps.resolveAuthCaller(req);
    if (!caller || !caller.isAdmin) {
      res.status(403).json({ error: 'Admin access required.' });
      return;
    }
    await withLock(() => {
      const store = loadStore();
      const b = (req.body || {}) as Record<string, unknown>;
      if (typeof b.enabled === 'boolean') store.settings.enabled = b.enabled;
      if (typeof b.require2FaForRelease === 'boolean') store.settings.require2FaForRelease = b.require2FaForRelease;
      if (Number.isFinite(Number(b.feeBps))) {
        store.settings.feeBps = Math.max(0, Math.min(500, Math.round(Number(b.feeBps))));
      }
      if (Number.isFinite(Number(b.cooldownMinutes))) {
        store.settings.cooldownMinutes = Math.max(0, Math.min(1440, Math.round(Number(b.cooldownMinutes))));
      }
      if (Number.isFinite(Number(b.minMerchantDepositUsd))) {
        store.settings.minMerchantDepositUsd = Math.max(0, Number(b.minMerchantDepositUsd));
      }
      store.settings.updatedAt = new Date().toISOString();
      pushAudit(store, req, caller, 'SETTINGS_UPDATED', 'SETTINGS', 'global', `feeBps=${store.settings.feeBps}, enabled=${store.settings.enabled}`);
      saveStore(store);
      res.json({ ok: true, settings: store.settings });
    });
  });

  app.post('/api/p2p/admin/users/:uid', async (req, res) => {
    const caller = await deps.resolveAuthCaller(req);
    if (!caller || !isModeratorOrAdmin(caller)) {
      res.status(403).json({ error: 'Admin or Moderator access required.' });
      return;
    }
    await withLock(() => {
      const targetUid = cleanStr(req.params.uid, 128).replace(/[^a-zA-Z0-9_-]/g, '');
      if (!targetUid) {
        res.status(400).json({ error: 'Invalid uid.' });
        return;
      }
      const store = loadStore();
      const sec = getOrInitSecurity(store, targetUid);
      const b = (req.body || {}) as Record<string, unknown>;

      if (typeof b.frozen === 'boolean') {
        sec.frozen = b.frozen;
        pushAudit(store, req, caller, b.frozen ? 'USER_FROZEN' : 'USER_UNFROZEN', 'SECURITY', targetUid, `Set frozen=${b.frozen}`);
      }
      if (typeof b.verifiedMerchant === 'boolean' && caller.isAdmin) {
        sec.verifiedMerchant = b.verifiedMerchant;
        for (const ad of store.ads) {
          if (ad.ownerUid === targetUid) ad.ownerVerifiedMerchant = b.verifiedMerchant;
        }
        pushAudit(store, req, caller, 'MERCHANT_BADGE_UPDATED', 'SECURITY', targetUid, `Set verifiedMerchant=${b.verifiedMerchant}`);
      }
      if (
        b.kycStatus === 'VERIFIED' ||
        b.kycStatus === 'REJECTED' ||
        b.kycStatus === 'PENDING' ||
        b.kycStatus === 'UNVERIFIED'
      ) {
        sec.kycStatus = b.kycStatus;
        sec.kycReviewedAt = new Date().toISOString();
        sec.kycReviewedBy = caller.email || caller.uid;
        if (b.kycStatus === 'REJECTED') {
          sec.kycRejectionReason = cleanStr(b.kycRejectionReason, 300) || 'Documents were unclear or did not match profile details.';
        } else if (b.kycStatus === 'VERIFIED') {
          sec.kycRejectionReason = undefined;
        }
        pushAudit(
          store,
          req,
          caller,
          b.kycStatus === 'VERIFIED' ? 'KYC_VERIFIED' : b.kycStatus === 'REJECTED' ? 'KYC_REJECTED' : 'KYC_STATUS_UPDATED',
          'KYC',
          targetUid,
          `Set kycStatus=${b.kycStatus}${sec.kycRejectionReason ? ` (${sec.kycRejectionReason})` : ''}`
        );
      }
      if (Number.isFinite(Number(b.merchantDepositUsd)) && caller.isAdmin) {
        sec.merchantDepositUsd = Math.max(0, Number(b.merchantDepositUsd));
      }
      // Admin-only P2P wallet balance credit/debit adjustment
      if (caller.isAdmin && b.adjustAsset && Number.isFinite(Number(b.adjustDelta))) {
        const asset = cleanStr(b.adjustAsset, 10).toUpperCase() as P2PAsset;
        const delta = roundAmt(Number(b.adjustDelta));
        if (SUPPORTED_ASSETS.includes(asset) && delta !== 0) {
          const bucket = getOrInitBucket(store, targetUid, asset);
          bucket.available = roundAmt(Math.max(0, bucket.available + delta));
          pushAudit(
            store,
            req,
            caller,
            'WALLET_ADJUSTED',
            'WALLET',
            targetUid,
            `Adjusted P2P ${asset} by ${delta} (new available: ${bucket.available})`
          );
        }
      }

      sec.updatedAt = new Date().toISOString();
      saveStore(store);
      res.json({ ok: true, security: publicSecurityView(sec, store.kycDocs[targetUid]), balances: store.balances[targetUid] || {} });
    });
  });

  // 15) ADMIN / MODERATOR: INSPECT FULL KYC DOCUMENTS FOR A USER
  app.get('/api/p2p/admin/users/:uid/kyc', async (req, res) => {
    const caller = await deps.resolveAuthCaller(req);
    if (!caller || !isModeratorOrAdmin(caller)) {
      res.status(403).json({ error: 'Admin or Moderator access required.' });
      return;
    }
    await withLock(() => {
      const targetUid = cleanStr(req.params.uid, 128).replace(/[^a-zA-Z0-9_-]/g, '');
      if (!targetUid) {
        res.status(400).json({ error: 'Invalid uid.' });
        return;
      }
      const store = loadStore();
      const sec = store.security[targetUid];
      if (!sec) {
        res.status(404).json({ error: 'P2P user profile not found.' });
        return;
      }
      const docs = store.kycDocs[targetUid] || null;
      pushAudit(store, req, caller, 'KYC_DOCS_VIEWED', 'KYC', targetUid, 'Moderator opened KYC verification documents for review.');
      saveStore(store);
      res.json({
        ok: true,
        profile: publicSecurityView(sec, docs || undefined),
        documents: docs,
      });
    });
  });
}
