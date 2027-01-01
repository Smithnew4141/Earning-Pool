import crypto from 'crypto';
import dotenv from 'dotenv';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import zlib from 'zlib';
import { z } from 'zod';
import { registerP2PRoutes } from './p2pEngine.ts';

dotenv.config();

// Load public Firebase web config for ID token verification (never contains server secrets)
let FIREBASE_WEB_API_KEY = '';
let FIREBASE_PROJECT_ID = '';
let FIREBASE_DATABASE_ID = '(default)';
try {
  const cfgRaw = fs.readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'firebase-applet-config.json'), 'utf8');
  const cfg = JSON.parse(cfgRaw) as {
    apiKey?: string;
    projectId?: string;
    firestoreDatabaseId?: string;
  };
  if (typeof cfg?.apiKey === 'string') FIREBASE_WEB_API_KEY = cfg.apiKey;
  if (typeof cfg?.projectId === 'string') FIREBASE_PROJECT_ID = cfg.projectId;
  if (typeof cfg?.firestoreDatabaseId === 'string' && cfg.firestoreDatabaseId.trim()) {
    FIREBASE_DATABASE_ID = cfg.firestoreDatabaseId.trim();
  }
} catch {
  // optional if missing
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const SECRETS_FILE = path.resolve(__dirname, '.runtime-secrets.json');

interface ScryptPasswordRecord {
  salt: string;
  hash: string;
}

interface RuntimeSecretsData {
  fairness: string;
  depositWebhook: string;
  authSession: string;
  claimedAdminPassword?: ScryptPasswordRecord | null;
}

function isValidScryptRecord(val: unknown): val is ScryptPasswordRecord {
  if (!val || typeof val !== 'object') return false;
  const r = val as Record<string, unknown>;
  return (
    typeof r.salt === 'string' &&
    /^[a-f0-9]{16,128}$/i.test(r.salt) &&
    typeof r.hash === 'string' &&
    /^[a-f0-9]{64,256}$/i.test(r.hash)
  );
}

function readPersistedSecretsFile(): Partial<RuntimeSecretsData> {
  try {
    if (!fs.existsSync(SECRETS_FILE)) return {};
    const parsed = JSON.parse(fs.readFileSync(SECRETS_FILE, 'utf8'));
    return parsed && typeof parsed === 'object' ? (parsed as Partial<RuntimeSecretsData>) : {};
  } catch {
    return {};
  }
}

function writePersistedSecretsFile(data: RuntimeSecretsData): void {
  try {
    fs.writeFileSync(SECRETS_FILE, JSON.stringify(data, null, 2), { mode: 0o600 });
  } catch {
    // ignore read-only fs
  }
}

function loadOrCreateSecrets(): RuntimeSecretsData {
  const envFairness = process.env.FAIRNESS_SECRET;
  const envDeposit = process.env.DEPOSIT_WEBHOOK_SECRET;
  const envAuthSession =
    process.env.AUTH_SESSION_SECRET && process.env.AUTH_SESSION_SECRET.length >= 16
      ? process.env.AUTH_SESSION_SECRET
      : process.env.JWT_SECRET && process.env.JWT_SECRET.length >= 16
      ? process.env.JWT_SECRET
      : undefined;

  const existing = readPersistedSecretsFile();
  const next: RuntimeSecretsData = {
    fairness:
      envFairness && envFairness.length >= 16
        ? envFairness
        : typeof existing.fairness === 'string' && existing.fairness.length >= 32
        ? existing.fairness
        : crypto.randomBytes(32).toString('hex'),
    depositWebhook:
      envDeposit && envDeposit.length >= 16
        ? envDeposit
        : typeof existing.depositWebhook === 'string' && existing.depositWebhook.length >= 32
        ? existing.depositWebhook
        : crypto.randomBytes(32).toString('hex'),
    authSession:
      envAuthSession
        ? envAuthSession
        : typeof existing.authSession === 'string' && existing.authSession.length >= 32
        ? existing.authSession
        : crypto.randomBytes(32).toString('hex'),
    claimedAdminPassword: isValidScryptRecord(existing.claimedAdminPassword)
      ? existing.claimedAdminPassword
      : null,
  };

  if (
    existing.fairness !== next.fairness ||
    existing.depositWebhook !== next.depositWebhook ||
    existing.authSession !== next.authSession
  ) {
    writePersistedSecretsFile(next);
  }
  return next;
}

const RUNTIME_SECRETS = loadOrCreateSecrets();
const FAIRNESS_SECRET = RUNTIME_SECRETS.fairness;
const PREVIOUS_FAIRNESS_SECRETS = (process.env.FAIRNESS_SECRET_PREVIOUS || '')
  .split(',')
  .map((s) => s.trim())
  .filter((s) => s.length >= 16);
const FAIRNESS_KEY_ID = crypto.createHash('sha256').update(FAIRNESS_SECRET, 'utf8').digest('hex').slice(0, 8);
const DEPOSIT_WEBHOOK_SECRET = RUNTIME_SECRETS.depositWebhook;
const AUTH_SESSION_SECRET = RUNTIME_SECRETS.authSession;

const RATE_LOCK_SECRET =
  process.env.JWT_SECRET && process.env.JWT_SECRET.length >= 16
    ? process.env.JWT_SECRET
    : AUTH_SESSION_SECRET;

const RATE_CACHE_TTL_MS = (() => {
  const raw = Number(process.env.RATE_CACHE_TTL_MS);
  if (Number.isFinite(raw) && raw >= 30_000 && raw <= 60_000) return Math.round(raw);
  return 45_000;
})();

const OTP_TTL_MS = 5 * 60 * 1000;
const OTP_COOLDOWN_MS = 30 * 1000;
const OTP_MAX_ATTEMPTS = 5;
const OTP_MAX_SENDS_WINDOW = 5;
const OTP_RATE_WINDOW_MS = 15 * 60 * 1000;
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const SESSION_COOKIE_NAME = 'ep_session';

const DEFAULT_ADMIN_EMAIL = 'hidden25soul@gmail.com';
const ADMIN_EMAIL = (() => {
  const raw = process.env.ADMIN_EMAIL?.trim().toLowerCase() || '';
  if (
    !raw ||
    raw === 'your-admin@example.com' ||
    raw === 'admin@example.com' ||
    raw.endsWith('@example.com') ||
    raw.endsWith('@example.org')
  ) {
    if (raw) {
      console.warn(
        `[auth] Ignoring placeholder ADMIN_EMAIL="${raw}" from environment; using "${DEFAULT_ADMIN_EMAIL}". Update ADMIN_EMAIL in .env to override.`
      );
    }
    return DEFAULT_ADMIN_EMAIL;
  }
  return raw;
})();
const ADMIN_LOGIN_MAX_FAILS = 5;
const ADMIN_LOGIN_WINDOW_MS = 15 * 60 * 1000;

interface OtpChallenge {
  email: string;
  codeHash: string;
  expiresAtMs: number;
  lastSentAtMs: number;
  attempts: number;
}

const otpStore = new Map<string, OtpChallenge>();
const otpSendHistory = new Map<string, number[]>();
const revokedSessionJtis = new Map<string, number>();
const adminLoginFailures = new Map<string, number[]>();
let claimedAdminPassword: ScryptPasswordRecord | null = RUNTIME_SECRETS.claimedAdminPassword ?? null;

function persistClaimedAdminPassword(record: ScryptPasswordRecord): void {
  claimedAdminPassword = record;
  RUNTIME_SECRETS.claimedAdminPassword = record;
  writePersistedSecretsFile(RUNTIME_SECRETS);
}

function hashPasswordScrypt(password: string, saltHex?: string): ScryptPasswordRecord {
  const salt = saltHex || crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { salt, hash };
}

function verifyPasswordScrypt(password: string, record: ScryptPasswordRecord): boolean {
  const derived = crypto.scryptSync(password, record.salt, 64);
  const stored = Buffer.from(record.hash, 'hex');
  if (derived.length !== stored.length) return false;
  return crypto.timingSafeEqual(derived, stored);
}

function isAdminIpLocked(ip: string): boolean {
  const now = Date.now();
  const prev = (adminLoginFailures.get(ip) || []).filter((t) => now - t < ADMIN_LOGIN_WINDOW_MS);
  if (prev.length !== (adminLoginFailures.get(ip)?.length || 0)) {
    if (prev.length === 0) adminLoginFailures.delete(ip);
    else adminLoginFailures.set(ip, prev);
  }
  return prev.length >= ADMIN_LOGIN_MAX_FAILS;
}

function recordAdminIpFailure(ip: string): void {
  const now = Date.now();
  const prev = (adminLoginFailures.get(ip) || []).filter((t) => now - t < ADMIN_LOGIN_WINDOW_MS);
  prev.push(now);
  adminLoginFailures.set(ip, prev);
}

const otpCleanupTimer = setInterval(() => {
  const now = Date.now();
  for (const [key, ch] of otpStore.entries()) {
    if (now > ch.expiresAtMs) otpStore.delete(key);
  }
  for (const [key, stamps] of otpSendHistory.entries()) {
    const kept = stamps.filter((t) => now - t < OTP_RATE_WINDOW_MS);
    if (kept.length === 0) otpSendHistory.delete(key);
    else otpSendHistory.set(key, kept);
  }
  for (const [jti, exp] of revokedSessionJtis.entries()) {
    if (now > exp) revokedSessionJtis.delete(jti);
  }
  for (const [ip, stamps] of adminLoginFailures.entries()) {
    const kept = stamps.filter((t) => now - t < ADMIN_LOGIN_WINDOW_MS);
    if (kept.length === 0) adminLoginFailures.delete(ip);
    else adminLoginFailures.set(ip, kept);
  }
  for (const [key, entry] of genericRateBuckets.entries()) {
    const kept = entry.stamps.filter((t) => now - t < entry.windowMs);
    if (kept.length === 0) genericRateBuckets.delete(key);
    else genericRateBuckets.set(key, { stamps: kept, windowMs: entry.windowMs });
  }
}, 60_000);
otpCleanupTimer.unref?.();

const emailSchema = z.string().trim().toLowerCase().email().max(254);
const verifyOtpSchema = z.object({
  email: emailSchema,
  code: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit verification code.'),
});
const adminCredsSchema = z.object({
  email: emailSchema,
  password: z.string().min(8, 'Password must be at least 8 characters.').max(128),
});
const adminLoginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, 'Enter your password.').max(128),
});
const adminChangePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Enter your current admin password.').max(128),
  newPassword: z.string().min(8, 'New password must be at least 8 characters.').max(128),
});

function sealAuthToken(payload: {
  uid: string;
  email: string;
  displayName: string;
  role?: 'USER' | 'ADMIN';
}): {
  token: string;
  expiresAtMs: number;
} {
  const jti = crypto.randomBytes(16).toString('hex');
  const expiresAtMs = Date.now() + SESSION_TTL_MS;
  const role = payload.role === 'ADMIN' ? 'ADMIN' : 'USER';
  const body = Buffer.from(
    JSON.stringify({ uid: payload.uid, email: payload.email, displayName: payload.displayName, role, jti, exp: expiresAtMs }),
    'utf8'
  ).toString('base64url');
  const sig = hmacHex(AUTH_SESSION_SECRET, body);
  return { token: `${body}.${sig}`, expiresAtMs };
}

function openAuthToken(
  token: string
): { uid: string; email: string; displayName: string; role: 'USER' | 'ADMIN'; jti: string; exp: number } | null {
  if (typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  const expected = hmacHex(AUTH_SESSION_SECRET, body);
  if (!safeEqualHex(sig, expected)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as Record<string, unknown>;
    if (
      !parsed ||
      typeof parsed.uid !== 'string' ||
      typeof parsed.email !== 'string' ||
      typeof parsed.displayName !== 'string' ||
      typeof parsed.jti !== 'string' ||
      typeof parsed.exp !== 'number'
    ) {
      return null;
    }
    if (Date.now() > parsed.exp || revokedSessionJtis.has(parsed.jti)) return null;
    const role: 'USER' | 'ADMIN' = parsed.role === 'ADMIN' ? 'ADMIN' : 'USER';
    return {
      uid: parsed.uid,
      email: parsed.email,
      displayName: parsed.displayName,
      role,
      jti: parsed.jti,
      exp: parsed.exp,
    };
  } catch {
    return null;
  }
}

function extractBearerToken(req: express.Request): string | null {
  const header = req.headers.authorization;
  if (typeof header !== 'string' || !header.startsWith('Bearer ')) return null;
  const tok = header.slice(7).trim();
  return tok.length > 10 && tok.length < 4096 ? tok : null;
}

function isHttpsRequest(req: express.Request): boolean {
  if (req.secure) return true;
  const xfProto = String(req.headers['x-forwarded-proto'] || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  return xfProto === 'https';
}

function extractCookieToken(req: express.Request): string | null {
  const rawCookie = req.headers.cookie;
  if (typeof rawCookie !== 'string' || !rawCookie) return null;
  const pairs = rawCookie.split(';');
  for (const part of pairs) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    if (key !== SESSION_COOKIE_NAME) continue;
    const val = decodeURIComponent(part.slice(idx + 1).trim());
    return val.length > 10 && val.length < 4096 ? val : null;
  }
  return null;
}

function isTrustedCookieMutation(req: express.Request): boolean {
  const method = (req.method || 'GET').toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return true;
  if (req.headers['x-requested-with']) return true;
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  if (!host) return false;
  const origin = String(req.headers.origin || '').trim();
  if (origin) {
    try {
      return new URL(origin).host.toLowerCase() === host;
    } catch {
      return false;
    }
  }
  const referer = String(req.headers.referer || '').trim();
  if (referer) {
    try {
      return new URL(referer).host.toLowerCase() === host;
    } catch {
      return false;
    }
  }
  return false;
}

function extractSessionToken(req: express.Request): string | null {
  const bearer = extractBearerToken(req);
  if (bearer) return bearer;
  const cookieTok = extractCookieToken(req);
  if (!cookieTok) return null;
  if (!isTrustedCookieMutation(req)) return null;
  return cookieTok;
}

function setSessionCookie(
  req: express.Request,
  res: express.Response,
  token: string,
  expiresAtMs: number
): void {
  const maxAgeSec = Math.max(60, Math.floor((expiresAtMs - Date.now()) / 1000));
  const attrs = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${maxAgeSec}`,
  ];
  if (isHttpsRequest(req)) {
    attrs.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    attrs.push('SameSite=Lax');
  }
  res.append('Set-Cookie', attrs.join('; '));
}

function clearSessionCookie(req: express.Request, res: express.Response): void {
  const attrs = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'Max-Age=0',
  ];
  if (isHttpsRequest(req)) {
    attrs.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    attrs.push('SameSite=Lax');
  }
  res.append('Set-Cookie', attrs.join('; '));
}

function isRateLimited(bucketKey: string): boolean {
  const now = Date.now();
  const prev = (otpSendHistory.get(bucketKey) || []).filter((t) => now - t < OTP_RATE_WINDOW_MS);
  if (prev.length >= OTP_MAX_SENDS_WINDOW) {
    otpSendHistory.set(bucketKey, prev);
    return true;
  }
  prev.push(now);
  otpSendHistory.set(bucketKey, prev);
  return false;
}

// Generic sliding-window rate limiter for webhooks, rates, and Binance endpoints
const genericRateBuckets = new Map<string, { stamps: number[]; windowMs: number }>();

function hitRateLimit(bucketKey: string, maxRequests: number, windowMs: number): boolean {
  const now = Date.now();
  const existing = genericRateBuckets.get(bucketKey);
  const stamps = (existing?.stamps || []).filter((t) => now - t < windowMs);
  if (stamps.length >= maxRequests) {
    genericRateBuckets.set(bucketKey, { stamps, windowMs });
    return true;
  }
  stamps.push(now);
  genericRateBuckets.set(bucketKey, { stamps, windowMs });
  return false;
}

function isSafeHttpsExternalUrl(rawUrl: string, allowedHostSuffixes?: string[]): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host === '169.254.169.254' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
      host.endsWith('.local')
    ) {
      return false;
    }
    if (allowedHostSuffixes && allowedHostSuffixes.length > 0) {
      return allowedHostSuffixes.some((suffix) => host === suffix || host.endsWith(`.${suffix}`));
    }
    return true;
  } catch {
    return false;
  }
}

function hmacSha512Hex(secret: string, input: string): string {
  return crypto.createHmac('sha512', secret).update(input, 'utf8').digest('hex');
}

function safeEqualText(a: string, b: string): boolean {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

interface VerifiedCaller {
  uid: string;
  email: string;
  emailVerified: boolean;
  isAdmin: boolean;
  permissions: string[];
  source: 'server-jwt' | 'firebase';
}

function callerHasPermission(caller: VerifiedCaller | null, perm?: string): boolean {
  if (!caller) return false;
  if (caller.isAdmin) return true;
  if (perm && caller.permissions.includes(perm)) return true;
  return false;
}

async function fetchFirestoreAdminRecord(
  uid: string,
  idToken: string
): Promise<{ isAdmin: boolean; permissions: string[] }> {
  if (!FIREBASE_PROJECT_ID || !uid || !/^[a-zA-Z0-9_-]{1,140}$/.test(uid)) {
    return { isAdmin: false, permissions: [] };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);
  try {
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      FIREBASE_PROJECT_ID
    )}/databases/${encodeURIComponent(FIREBASE_DATABASE_ID)}/documents/admins/${encodeURIComponent(uid)}`;
    const res = await fetch(url, {
      method: 'GET',
      headers: { Authorization: `Bearer ${idToken}` },
      signal: controller.signal,
    });
    if (!res.ok) return { isAdmin: false, permissions: [] };
    const docJson = (await res.json()) as {
      fields?: {
        role?: { stringValue?: string };
        permissions?: { arrayValue?: { values?: Array<{ stringValue?: string }> } };
      };
    };
    const role = docJson.fields?.role?.stringValue || '';
    const permissions = Array.isArray(docJson.fields?.permissions?.arrayValue?.values)
      ? docJson.fields!.permissions!.arrayValue!.values!
          .map((v) => v?.stringValue)
          .filter((v): v is string => typeof v === 'string' && v.length > 0)
      : [];
    return {
      isAdmin: role !== 'DELEGATED',
      permissions,
    };
  } catch {
    return { isAdmin: false, permissions: [] };
  } finally {
    clearTimeout(timer);
  }
}

async function resolveAuthCaller(req: express.Request): Promise<VerifiedCaller | null> {
  const tok = extractSessionToken(req);
  if (!tok) return null;

  // 1) Try server-issued signed session token
  const opened = openAuthToken(tok);
  if (opened) {
    return {
      uid: opened.uid,
      email: opened.email,
      emailVerified: true,
      isAdmin: opened.role === 'ADMIN',
      permissions: opened.role === 'ADMIN' ? ['*'] : [],
      source: 'server-jwt',
    };
  }

  // 2) Fallback: verify Firebase Auth ID token via Google Identity Toolkit lookup
  if (!FIREBASE_WEB_API_KEY) {
    console.warn('[auth] FIREBASE_WEB_API_KEY is missing; cannot verify Firebase ID token.');
    return null;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(FIREBASE_WEB_API_KEY)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken: tok }),
        signal: controller.signal,
      }
    );
    if (!res.ok) {
      let reason = `HTTP ${res.status}`;
      try {
        const errJson = (await res.json()) as { error?: { message?: string } };
        if (errJson?.error?.message) reason = `${res.status} ${errJson.error.message}`;
      } catch {
        // ignore parse error
      }
      console.warn(`[auth] Firebase ID token verification failed: ${reason}`);
      return null;
    }
    const json = (await res.json()) as {
      users?: Array<{ localId?: string; email?: string; emailVerified?: boolean; phoneNumber?: string }>;
    };
    const u = json?.users?.[0];
    if (!u?.localId) return null;
    const email = (u.email || '').trim().toLowerCase();
    const emailVerified = Boolean(u.emailVerified);
    let isAdmin = Boolean(emailVerified && email && email === ADMIN_EMAIL);
    let permissions: string[] = isAdmin ? ['*'] : [];

    // Also honor secondary admins & delegated staff stored in Firestore /admins/{uid}
    // (Firestore rules verify request.auth.uid == uid and email_verified == true.)
    if (!isAdmin && emailVerified) {
      const adminDoc = await fetchFirestoreAdminRecord(u.localId, tok);
      if (adminDoc.isAdmin) isAdmin = true;
      if (adminDoc.permissions.length > 0) permissions = adminDoc.permissions;
    }

    return {
      uid: u.localId,
      email: email || u.phoneNumber || '',
      emailVerified,
      isAdmin,
      permissions,
      source: 'firebase',
    };
  } catch (err) {
    console.warn('[auth] Firebase ID token verification error:', err instanceof Error ? err.message : 'unknown');
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function normalizeTrxId(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
}

function parseSmsPayload(smsText: string): {
  trxId: string | null;
  amount: number | null;
  senderNumber: string | null;
  provider: string;
} {
  const text = smsText.trim();
  const lower = text.toLowerCase();

  let provider = 'MOBILE_BANKING';
  if (lower.includes('bkash')) provider = 'bKash';
  else if (lower.includes('nagad')) provider = 'Nagad';
  else if (lower.includes('rocket') || lower.includes('dbbl')) provider = 'Rocket';
  else if (lower.includes('upay')) provider = 'Upay';
  else if (lower.includes('upi') || lower.includes('phonepe') || lower.includes('paytm') || lower.includes('gpay')) provider = 'UPI';
  else if (lower.includes('gcash')) provider = 'GCash';
  else if (lower.includes('easypaisa')) provider = 'Easypaisa';
  else if (lower.includes('jazzcash')) provider = 'JazzCash';
  else if (lower.includes('binance')) provider = 'Binance';
  else if (lower.includes('bank') || lower.includes('imps') || lower.includes('neft') || lower.includes('beftn')) provider = 'Bank Transfer';

  const trxMatch =
    text.match(/(?:trx\s*id|txnid|tx\s*id|transaction\s*(?:id|no|ref)|utr|ref(?:erence)?)\s*[:#\-]?\s*([A-Za-z0-9_-]{6,32})/i) ||
    text.match(/\b([A-Z]{2,4}\d{6,14}[A-Z0-9]{0,6})\b/);
  const trxId = trxMatch ? normalizeTrxId(trxMatch[1]) : null;

  const amtMatch =
    text.match(/(?:tk|bdt|৳|usd|\$|eur|€|gbp|£|inr|₹|rs\.?|rub|₽|brl|r\$|usdt)\s*([0-9][0-9,]*(?:\.[0-9]{1,4})?)/i) ||
    text.match(/(?:received|amount|amt|credited|paid|sent)\s*(?:of\s*)?(?:tk|bdt|usd|inr|rs\.?|usdt)?\s*([0-9][0-9,]*(?:\.[0-9]{1,4})?)/i) ||
    text.match(/([0-9][0-9,]*(?:\.[0-9]{1,4})?)\s*(?:tk|bdt|usd|eur|gbp|inr|rub|brl|usdt)\b/i);
  const parsedAmt = amtMatch ? Number(amtMatch[1].replace(/,/g, '')) : NaN;
  const amount = Number.isFinite(parsedAmt) && parsedAmt > 0 && parsedAmt < 1_000_000_000 ? parsedAmt : null;

  const senderMatch =
    text.match(/(?:from|sender|by)\s*[:\-]?\s*(\+?[0-9][0-9\-\s]{6,18})/i) ||
    text.match(/(\+?\d{10,14})/);
  const senderNumber = senderMatch ? senderMatch[1].replace(/\s+/g, '').slice(0, 24) : null;

  return { trxId, amount, senderNumber, provider };
}

function formatBrandFromAddress(raw?: string, fallbackEmail = 'onboarding@resend.dev'): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return `Earning Pool <${fallbackEmail}>`;
  if (trimmed.includes('<') && trimmed.includes('>')) return trimmed;
  return `Earning Pool <${trimmed}>`;
}

async function sendOtpEmailViaResend(toEmail: string, code: string): Promise<boolean> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) return false;
  const fromAddress = formatBrandFromAddress(process.env.AUTH_FROM_EMAIL, 'onboarding@resend.dev');
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: fromAddress,
      to: [toEmail],
      subject: `${code} is your Earning Pool verification code`,
      text: `Your Earning Pool sign-in verification code is ${code}. It expires in 5 minutes. If you did not request this code, ignore this email.`,
      html: `<div style="font-family:Arial,sans-serif;max-width:480px;margin:0 auto;padding:24px;background:#0b1120;color:#f1f5f9;border-radius:12px;border:1px solid #334155;">
  <h2 style="margin:0 0 12px;color:#fde08d;">Earning Pool</h2>
  <p style="margin:0 0 16px;font-size:14px;line-height:1.6;">Your sign-in verification code is:</p>
  <div style="font-size:28px;font-weight:800;letter-spacing:6px;padding:14px 18px;background:#020617;border:1px solid #eab308;border-radius:10px;text-align:center;color:#fef3c7;">${code}</div>
  <p style="margin:16px 0 0;font-size:12px;color:#94a3b8;">This code expires in 5 minutes. If you did not request this email, you can safely ignore it.</p>
  <p style="margin:12px 0 0;font-size:12px;color:#64748b;">— Earning Pool Team</p>
</div>`,
    }),
  });
  return res.ok;
}

function sha256Hex(input: string): string {
  return crypto.createHash('sha256').update(input, 'utf8').digest('hex');
}

function hmacHex(secret: string, input: string): string {
  return crypto.createHmac('sha256', secret).update(input, 'utf8').digest('hex');
}

function safeEqualHex(a: string, b: string): boolean {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) {
    return false;
  }
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  return crypto.timingSafeEqual(bufA, bufB);
}

function sealEnvelope(payload: Record<string, unknown>): string {
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = hmacHex(FAIRNESS_SECRET, body);
  return `${body}.${sig}`;
}

function openEnvelope(envelope: string): Record<string, unknown> | null {
  if (typeof envelope !== 'string') return null;
  const parts = envelope.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  const candidates = [FAIRNESS_SECRET, ...PREVIOUS_FAIRNESS_SECRETS];
  const matched = candidates.some((secret) => safeEqualHex(sig, hmacHex(secret, body)));
  if (!matched) return null;
  try {
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (!parsed || typeof parsed !== 'object') return null;
    return parsed as Record<string, unknown>;
  } catch {
    return null;
  }
}

function parseClientIp(req: express.Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim().length > 0) {
    return fwd.split(',')[0].trim().slice(0, 64);
  }
  return (req.socket.remoteAddress || '127.0.0.1').replace('::ffff:', '').slice(0, 64);
}

function isPrivateOrLocalIp(ip: string): boolean {
  return (
    ip === '127.0.0.1' ||
    ip === '::1' ||
    ip === '0.0.0.0' ||
    ip.startsWith('10.') ||
    ip.startsWith('192.168.') ||
    ip.startsWith('172.16.') ||
    ip.startsWith('172.17.') ||
    ip.startsWith('172.18.') ||
    ip.startsWith('172.19.') ||
    ip.startsWith('172.2') ||
    ip.startsWith('172.30.') ||
    ip.startsWith('172.31.') ||
    ip.startsWith('169.254.') ||
    ip.startsWith('fc') ||
    ip.startsWith('fd') ||
    ip.startsWith('fe80:')
  );
}

function isValidPublicIpLiteral(ip: string): boolean {
  if (!ip || isPrivateOrLocalIp(ip)) return false;
  // IPv4 strict check or IPv6 hex/colon check
  const isV4 = /^(?:\d{1,3}\.){3}\d{1,3}$/.test(ip) && ip.split('.').every((p) => {
    const n = Number(p);
    return Number.isInteger(n) && n >= 0 && n <= 255;
  });
  const isV6 = /^[0-9a-fA-F:]{3,45}$/.test(ip) && ip.includes(':');
  return isV4 || isV6;
}

interface IpGeoInfo {
  geoCountry: string;
  countryName: string;
  location: string;
  geoCoords: string;
  asn: string;
  isp: string;
  isVpnProxy: boolean;
}

const IP_GEO_CACHE_TTL_MS = 30 * 60 * 1000;
const ipGeoCache = new Map<string, { data: IpGeoInfo; expiresAt: number }>();

const COUNTRY_CODE_LABELS: Record<string, string> = {
  BD: 'Bangladesh',
  US: 'United States',
  GB: 'United Kingdom',
  IN: 'India',
  PK: 'Pakistan',
  BR: 'Brazil',
  RU: 'Russia',
  DE: 'Germany',
  FR: 'France',
  CA: 'Canada',
  AU: 'Australia',
  SG: 'Singapore',
  MY: 'Malaysia',
  AE: 'United Arab Emirates',
  SA: 'Saudi Arabia',
  ID: 'Indonesia',
  PH: 'Philippines',
  NG: 'Nigeria',
  TR: 'Turkey',
  VN: 'Vietnam',
};

function sanitizeTelemetryStr(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, maxLen);
}

function sanitizeMediaPerm(raw: unknown): 'granted' | 'denied' | 'prompt' | 'unsupported' | 'skipped' | undefined {
  if (raw === 'granted' || raw === 'denied' || raw === 'prompt' || raw === 'unsupported' || raw === 'skipped') {
    return raw;
  }
  return undefined;
}

function sanitizeAuthMethod(raw: unknown): 'GOOGLE' | 'EMAIL' | 'EMAIL_OTP' | 'PHONE' | 'REFERRAL' | 'UNKNOWN' {
  if (raw === 'GOOGLE' || raw === 'EMAIL' || raw === 'EMAIL_OTP' || raw === 'PHONE' || raw === 'REFERRAL') {
    return raw;
  }
  return 'UNKNOWN';
}

async function resolveIpGeo(ipAddress: string, req: express.Request): Promise<IpGeoInfo> {
  const headerCountry = String(
    req.headers['cf-ipcountry'] ||
      req.headers['x-appengine-country'] ||
      req.headers['x-country-code'] ||
      ''
  )
    .toUpperCase()
    .replace(/[^A-Z]/g, '')
    .slice(0, 2);
  const headerCity = sanitizeTelemetryStr(
    req.headers['x-appengine-city'] || req.headers['cf-ipcity'] || '',
    60
  );
  const headerRegion = sanitizeTelemetryStr(
    req.headers['x-appengine-region'] || req.headers['cf-region'] || '',
    60
  );
  const headerVpn =
    Boolean(req.headers['x-vpn-proxy']) ||
    /tor|proxy|vpn/i.test(String(req.headers['via'] || ''));

  const fallbackCountry = headerCountry || (isPrivateOrLocalIp(ipAddress) ? 'LO' : 'ZZ');
  const fallback: IpGeoInfo = {
    geoCountry: fallbackCountry === 'LO' ? 'US' : fallbackCountry,
    countryName:
      isPrivateOrLocalIp(ipAddress)
        ? 'Local / Private Network'
        : COUNTRY_CODE_LABELS[headerCountry] || headerCountry || 'Unknown',
    location: [headerCity, headerRegion].filter(Boolean).join(', ') || (isPrivateOrLocalIp(ipAddress) ? 'Localhost' : 'Unknown'),
    geoCoords: '',
    asn: isPrivateOrLocalIp(ipAddress) ? 'AS0-LOCAL' : 'Unknown',
    isp: isPrivateOrLocalIp(ipAddress) ? 'Local Loopback' : 'Unknown',
    isVpnProxy: headerVpn,
  };

  if (!isValidPublicIpLiteral(ipAddress)) {
    return fallback;
  }

  const cached = ipGeoCache.get(ipAddress);
  if (cached && cached.expiresAt > Date.now()) {
    return {
      ...cached.data,
      isVpnProxy: cached.data.isVpnProxy || headerVpn,
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2500);
  try {
    const resp = await fetch(`https://ipwho.is/${encodeURIComponent(ipAddress)}`, {
      method: 'GET',
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (!resp.ok) return fallback;
    const json = (await resp.json()) as {
      success?: boolean;
      country?: string;
      country_code?: string;
      region?: string;
      city?: string;
      latitude?: number;
      longitude?: number;
      connection?: { asn?: number; org?: string; isp?: string; domain?: string };
      security?: { vpn?: boolean; proxy?: boolean; tor?: boolean; hosting?: boolean };
    };
    if (!json || json.success === false) return fallback;

    const cc = sanitizeTelemetryStr(json.country_code, 8).toUpperCase().replace(/[^A-Z]/g, '') || fallback.geoCountry;
    const countryName = sanitizeTelemetryStr(json.country, 80) || COUNTRY_CODE_LABELS[cc] || fallback.countryName;
    const location = [sanitizeTelemetryStr(json.city, 60), sanitizeTelemetryStr(json.region, 60)].filter(Boolean).join(', ') || fallback.location;
    const geoCoords =
      typeof json.latitude === 'number' && typeof json.longitude === 'number'
        ? `${json.latitude.toFixed(4)}, ${json.longitude.toFixed(4)}`
        : '';
    const asnNum = json.connection?.asn;
    const asn = typeof asnNum === 'number' && asnNum > 0 ? `AS${asnNum}` : fallback.asn;
    const isp = sanitizeTelemetryStr(json.connection?.isp || json.connection?.org || '', 120) || fallback.isp;
    const orgText = `${isp} ${json.connection?.domain || ''}`.toLowerCase();
    const isVpnProxy =
      headerVpn ||
      Boolean(json.security?.vpn || json.security?.proxy || json.security?.tor || json.security?.hosting) ||
      /\b(vpn|proxy|tor|mullvad|nordvpn|expressvpn|surfshark|proton|digitalocean|linode|vultr|ovh|hetzner|choopa)\b/.test(orgText);

    const result: IpGeoInfo = {
      geoCountry: cc.slice(0, 8),
      countryName,
      location,
      geoCoords,
      asn,
      isp,
      isVpnProxy,
    };

    if (ipGeoCache.size >= 1000) {
      const oldestKey = ipGeoCache.keys().next().value;
      if (oldestKey) ipGeoCache.delete(oldestKey);
    }
    ipGeoCache.set(ipAddress, { data: result, expiresAt: Date.now() + IP_GEO_CACHE_TTL_MS });
    return result;
  } catch {
    return fallback;
  } finally {
    clearTimeout(timer);
  }
}

interface StoredTelemetrySession {
  sessionId: string;
  uid: string;
  ipAddress: string;
  asn: string;
  geoCountry: string;
  isVpnProxy: boolean;
  deviceId: string;
  userAgent: string;
  status: 'ACTIVE' | 'REVOKED';
  createdAt: string;
  lastSeenAt: string;
  displayName?: string;
  email?: string;
  phone?: string;
  authMethod?: 'GOOGLE' | 'EMAIL' | 'EMAIL_OTP' | 'PHONE' | 'REFERRAL' | 'UNKNOWN';
  referredByCode?: string;
  deviceName?: string;
  deviceModel?: string;
  osName?: string;
  browserName?: string;
  screenResolution?: string;
  timezone?: string;
  countryName?: string;
  location?: string;
  geoCoords?: string;
  isp?: string;
  macAddress?: string;
  cameraPermission?: 'granted' | 'denied' | 'prompt' | 'unsupported' | 'skipped';
  micPermission?: 'granted' | 'denied' | 'prompt' | 'unsupported' | 'skipped';
}

const TELEMETRY_DATA_DIR = path.resolve(__dirname, 'data');
const TELEMETRY_SESSIONS_FILE = path.join(TELEMETRY_DATA_DIR, 'telemetry-sessions.json');
const MAX_TELEMETRY_SESSIONS = 500;

interface StoredAdminActivityLog {
  logId: string;
  actorUid: string;
  actorEmail: string;
  action: string;
  targetType: string;
  targetId: string;
  summary: string;
  createdAt: string;
}

const ADMIN_ACTIVITY_LOGS_FILE = path.join(TELEMETRY_DATA_DIR, 'admin-activity-logs.json');
const MAX_ADMIN_ACTIVITY_LOGS = 1000;

function loadStoredAdminActivityLogs(): StoredAdminActivityLog[] {
  try {
    if (!fs.existsSync(ADMIN_ACTIVITY_LOGS_FILE)) return [];
    const raw = fs.readFileSync(ADMIN_ACTIVITY_LOGS_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (x): x is StoredAdminActivityLog =>
        Boolean(x && typeof x.logId === 'string' && typeof x.action === 'string' && typeof x.createdAt === 'string')
    );
  } catch {
    return [];
  }
}

function saveStoredAdminActivityLogs(list: StoredAdminActivityLog[]): void {
  try {
    if (!fs.existsSync(TELEMETRY_DATA_DIR)) {
      fs.mkdirSync(TELEMETRY_DATA_DIR, { recursive: true });
    }
    const trimmed = [...list]
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))
      .slice(0, MAX_ADMIN_ACTIVITY_LOGS);
    fs.writeFileSync(ADMIN_ACTIVITY_LOGS_FILE, JSON.stringify(trimmed, null, 2), 'utf8');
  } catch {
    // ignore read-only fs errors
  }
}

function appendAdminActivityLog(input: {
  actorUid: string;
  actorEmail: string;
  action: string;
  targetType: string;
  targetId: string;
  summary: string;
}): StoredAdminActivityLog {
  const entry: StoredAdminActivityLog = {
    logId: `srvact_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
    actorUid: String(input.actorUid || 'admin').slice(0, 140),
    actorEmail: String(input.actorEmail || 'admin@earningpool').slice(0, 254),
    action: String(input.action || 'ADMIN_ACTION').trim().toUpperCase().slice(0, 80),
    targetType: String(input.targetType || 'SYSTEM').trim().toUpperCase().slice(0, 48),
    targetId: String(input.targetId || 'global').trim().slice(0, 128),
    summary: String(input.summary || '').trim().slice(0, 300),
    createdAt: new Date().toISOString(),
  };
  const current = loadStoredAdminActivityLogs();
  current.unshift(entry);
  saveStoredAdminActivityLogs(current);
  return entry;
}

function loadStoredTelemetrySessions(): StoredTelemetrySession[] {
  try {
    if (!fs.existsSync(TELEMETRY_SESSIONS_FILE)) return [];
    const raw = fs.readFileSync(TELEMETRY_SESSIONS_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((x): x is StoredTelemetrySession => Boolean(x && typeof x.sessionId === 'string' && typeof x.uid === 'string'));
  } catch {
    return [];
  }
}

function saveStoredTelemetrySessions(list: StoredTelemetrySession[]): void {
  try {
    if (!fs.existsSync(TELEMETRY_DATA_DIR)) {
      fs.mkdirSync(TELEMETRY_DATA_DIR, { recursive: true });
    }
    const trimmed = [...list]
      .sort((a, b) => (b.lastSeenAt || '').localeCompare(a.lastSeenAt || ''))
      .slice(0, MAX_TELEMETRY_SESSIONS);
    fs.writeFileSync(TELEMETRY_SESSIONS_FILE, JSON.stringify(trimmed, null, 2), 'utf8');
  } catch (err) {
    console.warn('[telemetry] failed to save sessions file:', err instanceof Error ? err.message : 'unknown');
  }
}

async function createServer() {
  const app = express();
  app.set('trust proxy', 1);

  // Zero-dependency gzip compression for text/JS/CSS/JSON/SVG/HTML responses > 1 KB.
  // Cuts web & Android APK download sizes by ~70% over mobile connections.
  app.use((req, res, next) => {
    const acceptEnc = String(req.headers['accept-encoding'] || '');
    const lowerUrl = (req.url || '').toLowerCase().split('?')[0];
    const isBinaryPath =
      /\.(png|jpe?g|webp|gif|ico|mp3|wav|ogg|m4a|mp4|webm|woff2?|zip|apk)$/.test(lowerUrl) ||
      lowerUrl.startsWith('/api/audio/file') ||
      lowerUrl.startsWith('/api/audio/stream') ||
      lowerUrl.startsWith('/api/realtime/stream');
    if (req.method === 'HEAD' || !acceptEnc.includes('gzip') || isBinaryPath) {
      next();
      return;
    }
    const origWrite = res.write.bind(res);
    const origEnd = res.end.bind(res);
    const chunks: Buffer[] = [];
    let skipped = false;

    const shouldCompress = () => {
      if (res.getHeader('Content-Encoding')) return false;
      const ct = String(res.getHeader('Content-Type') || '').toLowerCase();
      if (ct.includes('event-stream')) return false;
      return (
        ct.includes('text/') ||
        ct.includes('javascript') ||
        ct.includes('json') ||
        ct.includes('svg+xml') ||
        ct.includes('manifest')
      );
    };

    res.write = ((chunk: unknown, encoding?: unknown, cb?: unknown) => {
      if (skipped || (!chunks.length && !shouldCompress() && res.headersSent)) {
        skipped = true;
        return origWrite(chunk as string, encoding as BufferEncoding, cb as () => void);
      }
      if (chunk != null) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk), typeof encoding === 'string' ? (encoding as BufferEncoding) : 'utf8'));
      }
      if (typeof encoding === 'function') encoding();
      else if (typeof cb === 'function') cb();
      return true;
    }) as typeof res.write;

    res.end = ((chunk?: unknown, encoding?: unknown, cb?: unknown) => {
      if (skipped) {
        return origEnd(chunk as string, encoding as BufferEncoding, cb as () => void);
      }
      if (chunk != null) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk), typeof encoding === 'string' ? (encoding as BufferEncoding) : 'utf8'));
      }
      const raw = Buffer.concat(chunks);
      if (raw.length >= 1024 && shouldCompress() && !res.headersSent) {
        try {
          const gz = zlib.gzipSync(raw, { level: zlib.constants.Z_BEST_SPEED });
          res.setHeader('Content-Encoding', 'gzip');
          res.setHeader('Vary', 'Accept-Encoding');
          res.setHeader('Content-Length', String(gz.length));
          return origEnd(gz, cb as () => void);
        } catch {
          // fall through to uncompressed response
        }
      }
      if (!res.headersSent && raw.length > 0 && !res.getHeader('Content-Length')) {
        res.setHeader('Content-Length', String(raw.length));
      }
      return origEnd(raw, cb as () => void);
    }) as typeof res.end;

    next();
  });

  // Keep opener channel alive for OAuth popups (prevents detached tabs / auth popup errors)
  app.use((_req, res, next) => {
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    res.setHeader('Permissions-Policy', 'identity-credentials-get=(self "https://accounts.google.com")');
    next();
  });

  // Allow cross-origin requests from packaged mobile app runtimes (Capacitor Android/iOS)
  // plus any explicitly configured origin in ALLOWED_APP_ORIGINS.
  const extraAllowedOrigins = new Set(
    String(process.env.ALLOWED_APP_ORIGINS || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
  );
  app.use((req, res, next) => {
    const origin = String(req.headers.origin || '');
    const isCapacitorOrigin =
      origin === 'https://localhost' ||
      origin === 'http://localhost' ||
      origin === 'capacitor://localhost' ||
      origin === 'ionic://localhost';
    if (origin && (isCapacitorOrigin || extraAllowedOrigins.has(origin))) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader(
        'Access-Control-Allow-Headers',
        'Content-Type, Authorization, X-Requested-With, X-Admin-Session, X-Session-Token, X-EP-Token, X-EP-Admin-Token'
      );
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
      if (req.method === 'OPTIONS') {
        res.status(204).end();
        return;
      }
    }
    next();
  });

  app.use(
    express.json({
      limit: '100kb',
      verify: (req, _res, buf) => {
        (req as express.Request & { rawBody?: string }).rawBody = buf.toString('utf8');
      },
    })
  );

  // Authoritative server clock for 20s pool countdown synchronization
  app.get('/api/time', (_req, res) => {
    const serverNowMs = Date.now();
    res.setHeader('Cache-Control', 'no-store');
    res.json({ serverNowMs, iso: new Date(serverNowMs).toISOString() });
  });

  // Real-time Server-Sent Events (SSE) sync hub so Admin/Backend updates propagate immediately
  // to all open Web and Android APK clients without manual page reloads.
  type RealtimeTopic =
    | 'audio'
    | 'appearance'
    | 'policies'
    | 'referrals'
    | 'admin_layout'
    | 'merchants'
    | 'notifications'
    | 'animations'
    | 'popups'
    | 'game_modes'
    | 'presence'
    | 'system_credit'
    | 'config';
  const sseClients = new Set<express.Response>();
  let realtimeVersion = 1;
  const realtimeTopicVersions: Record<Exclude<RealtimeTopic, 'config'>, number> = {
    audio: 1,
    appearance: 1,
    policies: 1,
    referrals: 1,
    admin_layout: 1,
    merchants: 1,
    notifications: 1,
    animations: 1,
    popups: 1,
    game_modes: 1,
    presence: 1,
    system_credit: 1,
  };

  function broadcastRealtimeEvent(topic: RealtimeTopic): void {
    realtimeVersion += 1;
    if (topic !== 'config') {
      realtimeTopicVersions[topic] = realtimeVersion;
    }
    const payload = JSON.stringify({
      topic,
      version: realtimeVersion,
      serverNowMs: Date.now(),
    });
    const chunk = `event: ${topic}\ndata: ${payload}\n\n`;
    for (const client of sseClients) {
      try {
        if (!client.writableEnded && !client.destroyed) {
          client.write(chunk);
        } else {
          sseClients.delete(client);
        }
      } catch {
        sseClients.delete(client);
      }
    }
  }

  app.get('/api/realtime/version', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      version: realtimeVersion,
      serverNowMs: Date.now(),
      topics: realtimeTopicVersions,
    });
  });

  app.get('/api/realtime/stream', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    sseClients.add(res);
    res.write(
      `event: hello\ndata: ${JSON.stringify({
        version: realtimeVersion,
        serverNowMs: Date.now(),
        topics: realtimeTopicVersions,
      })}\n\n`
    );

    const keepAlive = setInterval(() => {
      try {
        if (!res.writableEnded && !res.destroyed) {
          res.write(': keepalive\n\n');
        } else {
          clearInterval(keepAlive);
          sseClients.delete(res);
        }
      } catch {
        clearInterval(keepAlive);
        sseClients.delete(res);
      }
    }, 25_000);

    const cleanup = () => {
      clearInterval(keepAlive);
      sseClients.delete(res);
    };
    req.on('close', cleanup);
    req.on('error', cleanup);
    res.on('close', cleanup);
  });

  // Session telemetry context derived from request IP + cached geolocation lookup
  app.get('/api/telemetry/context', async (req, res) => {
    const ipAddress = parseClientIp(req);
    const userAgent = String(req.headers['user-agent'] || 'Unknown Browser').slice(0, 280);
    const geo = await resolveIpGeo(ipAddress, req);
    const deviceId = `dev_${sha256Hex(`${ipAddress}|${userAgent}`).slice(0, 16)}`;

    res.json({
      ipAddress,
      geoCountry: geo.geoCountry,
      countryName: geo.countryName,
      location: geo.location,
      geoCoords: geo.geoCoords,
      asn: geo.asn,
      isp: geo.isp,
      isVpnProxy: geo.isVpnProxy,
      deviceId,
      userAgent,
      macAddress: 'Unavailable (browser security)',
      serverNowMs: Date.now(),
    });
  });

  // Record authenticated user session telemetry (works for Google, Email, Email OTP, Phone, and Referral sign-ins)
  app.post('/api/telemetry/record', async (req, res) => {
    const caller = await resolveAuthCaller(req);
    if (!caller) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const ipAddress = parseClientIp(req);
    const userAgent = String(req.headers['user-agent'] || body.userAgent || 'Unknown Browser').slice(0, 280);
    const geo = await resolveIpGeo(ipAddress, req);

    const rawDeviceId = sanitizeTelemetryStr(body.deviceId, 128).replace(/[^a-zA-Z0-9_-]/g, '');
    const deviceId = rawDeviceId.length >= 6 ? rawDeviceId : `dev_${sha256Hex(`${ipAddress}|${userAgent}`).slice(0, 16)}`;
    const sessionSuffix = deviceId.slice(0, 16);
    const safeUid = caller.uid.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48);
    const sessionId = `ses_${safeUid.slice(0, 12)}_${sessionSuffix}`;
    const nowIso = new Date().toISOString();

    const list = loadStoredTelemetrySessions();
    const existingIdx = list.findIndex((s) => s.sessionId === sessionId);
    const prev = existingIdx >= 0 ? list[existingIdx] : undefined;

    const camPerm = sanitizeMediaPerm(body.cameraPermission);
    const micPerm = sanitizeMediaPerm(body.micPermission);
    const refCode = sanitizeTelemetryStr(body.referredByCode, 40).toUpperCase().replace(/[^A-Z0-9_-]/g, '');

    const record: StoredTelemetrySession = {
      sessionId,
      uid: caller.uid,
      ipAddress,
      asn: geo.asn,
      geoCountry: geo.geoCountry,
      isVpnProxy: geo.isVpnProxy,
      deviceId,
      userAgent,
      status: 'ACTIVE',
      createdAt: prev?.createdAt || nowIso,
      lastSeenAt: nowIso,
      displayName: sanitizeTelemetryStr(body.displayName, 80) || prev?.displayName || '',
      email: sanitizeTelemetryStr(caller.email && caller.email.includes('@') ? caller.email : body.email, 254) || prev?.email || '',
      phone: sanitizeTelemetryStr(body.phone || (caller.email && !caller.email.includes('@') ? caller.email : ''), 40) || prev?.phone || '',
      authMethod: sanitizeAuthMethod(body.authMethod || prev?.authMethod),
      referredByCode: refCode || prev?.referredByCode || '',
      deviceName: sanitizeTelemetryStr(body.deviceName, 120) || prev?.deviceName || '',
      deviceModel: sanitizeTelemetryStr(body.deviceModel, 120) || prev?.deviceModel || '',
      osName: sanitizeTelemetryStr(body.osName, 80) || prev?.osName || '',
      browserName: sanitizeTelemetryStr(body.browserName, 80) || prev?.browserName || '',
      screenResolution: sanitizeTelemetryStr(body.screenResolution, 40) || prev?.screenResolution || '',
      timezone: sanitizeTelemetryStr(body.timezone, 64) || prev?.timezone || '',
      countryName: geo.countryName,
      location: geo.location,
      geoCoords: geo.geoCoords,
      isp: geo.isp,
      macAddress: 'Unavailable (browser security)',
      cameraPermission: camPerm || prev?.cameraPermission || 'prompt',
      micPermission: micPerm || prev?.micPermission || 'prompt',
    };

    if (existingIdx >= 0) {
      list[existingIdx] = record;
    } else {
      list.unshift(record);
    }
    saveStoredTelemetrySessions(list);

    res.json({ ok: true, session: record });
  });

  // Admin & Moderator-only listing of server-tracked session telemetry
  app.get('/api/telemetry/sessions', async (req, res) => {
    const caller = await resolveAuthCaller(req);
    if (!caller) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!caller.isAdmin && !caller.permissions.includes('manage_users')) {
      res.status(403).json({ error: 'Admin or Moderator access required.' });
      return;
    }
    const sessions = loadStoredTelemetrySessions().sort((a, b) =>
      (b.lastSeenAt || '').localeCompare(a.lastSeenAt || '')
    );
    res.json({ ok: true, sessions });
  });

  // Admin-only deletion of a server-tracked telemetry session
  app.delete('/api/telemetry/sessions/:sessionId', async (req, res) => {
    const caller = await resolveAuthCaller(req);
    if (!caller) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!caller.isAdmin) {
      res.status(403).json({ error: 'Admin access required.' });
      return;
    }
    const targetId = String(req.params.sessionId || '').trim();
    if (!/^[a-zA-Z0-9_-]{3,140}$/.test(targetId)) {
      res.status(400).json({ error: 'Invalid sessionId.' });
      return;
    }
    const list = loadStoredTelemetrySessions();
    const removed = list.find((s) => s.sessionId === targetId);
    const next = list.filter((s) => s.sessionId !== targetId);
    if (next.length !== list.length) {
      saveStoredTelemetrySessions(next);
      appendAdminActivityLog({
        actorUid: caller.uid,
        actorEmail: caller.email || caller.uid,
        action: 'SESSION_DELETED',
        targetType: 'SESSION',
        targetId,
        summary: `Deleted telemetry session ${removed?.deviceId || targetId}${removed?.email ? ` (${removed.email})` : ''} from server.`,
      });
    }
    res.json({ ok: true, deleted: list.length - next.length });
  });

  // Admin-only server Activity Log read & manual append endpoints
  app.get('/api/admin/activity-logs', async (req, res) => {
    const caller = await resolveAuthCaller(req);
    if (!caller) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!caller.isAdmin) {
      res.status(403).json({ error: 'Admin access required.' });
      return;
    }
    const logs = loadStoredAdminActivityLogs().sort((a, b) =>
      (b.createdAt || '').localeCompare(a.createdAt || '')
    );
    res.json({ ok: true, logs });
  });

  const adminActivityLogSchema = z.object({
    action: z.string().trim().min(1).max(80),
    targetType: z.string().trim().min(1).max(48),
    targetId: z.string().trim().min(1).max(128).default('global'),
    summary: z.string().trim().min(1).max(300),
  });

  app.post('/api/admin/activity-logs', async (req, res) => {
    const caller = await resolveAuthCaller(req);
    if (!caller) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!caller.isAdmin) {
      res.status(403).json({ error: 'Admin access required.' });
      return;
    }
    const parsed = adminActivityLogSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid activity log payload.' });
      return;
    }
    const entry = appendAdminActivityLog({
      actorUid: caller.uid,
      actorEmail: caller.email || caller.uid,
      action: parsed.data.action,
      targetType: parsed.data.targetType,
      targetId: parsed.data.targetId,
      summary: parsed.data.summary,
    });
    res.status(201).json({ ok: true, log: entry });
  });

  // Public non-secret fairness signing status (only exposes 8-char key fingerprint)
  app.get('/api/fairness/status', (_req, res) => {
    res.json({
      keyId: FAIRNESS_KEY_ID,
      fairnessSecretConfigured: Boolean(process.env.FAIRNESS_SECRET?.trim()),
      previousSecretsCount: PREVIOUS_FAIRNESS_SECRETS.length,
    });
  });

  // Lightweight envelope verification without revealing serverSeed
  app.post('/api/fairness/verify-envelope', (req, res) => {
    const roomId = typeof req.body?.roomId === 'string' ? req.body.roomId.slice(0, 128) : '';
    const cycle = Number(req.body?.cycle);
    const commitEnvelope =
      typeof req.body?.commitEnvelope === 'string' ? req.body.commitEnvelope : '';

    if (!roomId || !Number.isInteger(cycle) || cycle < 1 || !commitEnvelope) {
      res.json({ valid: false, reason: 'missing_fields', keyId: FAIRNESS_KEY_ID });
      return;
    }

    const opened = openEnvelope(commitEnvelope);
    if (!opened || opened.roomId !== roomId || opened.cycle !== cycle) {
      res.json({ valid: false, reason: 'key_mismatch', keyId: FAIRNESS_KEY_ID });
      return;
    }

    const serverSeed = String(opened.serverSeed);
    const commitHash = String(opened.commitHash);
    if (sha256Hex(serverSeed) !== commitHash) {
      res.json({ valid: false, reason: 'hash_mismatch', keyId: FAIRNESS_KEY_ID });
      return;
    }

    res.json({ valid: true, keyId: FAIRNESS_KEY_ID });
  });

  // Provably fair commit-reveal: generate sealed server seed commit
  app.post('/api/fairness/commit', (req, res) => {
    const roomId = typeof req.body?.roomId === 'string' ? req.body.roomId.slice(0, 128) : '';
    const cycleRaw = Number(req.body?.cycle);
    const cycle = Number.isInteger(cycleRaw) && cycleRaw >= 1 ? cycleRaw : 1;

    if (!roomId || !/^[a-zA-Z0-9_-]+$/.test(roomId)) {
      res.status(400).json({ error: 'Invalid roomId' });
      return;
    }

    const serverSeed = crypto.randomBytes(32).toString('hex');
    const commitHash = sha256Hex(serverSeed);
    const commitEnvelope = sealEnvelope({
      roomId,
      cycle,
      serverSeed,
      commitHash,
      keyId: FAIRNESS_KEY_ID,
      issuedAtMs: Date.now(),
    });

    res.json({ roomId, cycle, commitHash, commitEnvelope, keyId: FAIRNESS_KEY_ID });
  });

  // Provably fair reveal: unseal server seed and deterministically pick winner index 0..(seatCount-1)
  app.post('/api/fairness/reveal', (req, res) => {
    const roomId = typeof req.body?.roomId === 'string' ? req.body.roomId.slice(0, 128) : '';
    const cycle = Number(req.body?.cycle);
    const commitEnvelope =
      typeof req.body?.commitEnvelope === 'string' ? req.body.commitEnvelope : '';
    const seatUids = Array.isArray(req.body?.seatUids)
      ? req.body.seatUids.filter((u: unknown): u is string => typeof u === 'string').slice(0, 6)
      : [];

    if (!roomId || !Number.isInteger(cycle) || cycle < 1 || (seatUids.length !== 6 && seatUids.length !== 4)) {
      res.status(400).json({ error: 'roomId, cycle, and exactly 6 (or legacy 4) seatUids are required.' });
      return;
    }

    const opened = openEnvelope(commitEnvelope);
    if (!opened || opened.roomId !== roomId || opened.cycle !== cycle) {
      res.status(409).json({
        error: 'This round was created by another server instance with a different signing key.',
        code: 'ENVELOPE_KEY_MISMATCH',
        serverKeyId: FAIRNESS_KEY_ID,
      });
      return;
    }

    const serverSeed = String(opened.serverSeed);
    const commitHash = String(opened.commitHash);
    if (sha256Hex(serverSeed) !== commitHash) {
      res.status(409).json({
        error: 'Commit hash verification failed.',
        code: 'ENVELOPE_KEY_MISMATCH',
        serverKeyId: FAIRNESS_KEY_ID,
      });
      return;
    }

    const rawSeatBalls: number[] | null = Array.isArray(req.body?.seatBallNumbers)
      ? req.body.seatBallNumbers.map((n: unknown) => Number(n))
      : null;
    const validSeatBalls =
      rawSeatBalls &&
      rawSeatBalls.length === seatUids.length &&
      rawSeatBalls.every((n) => Number.isInteger(n) && n >= 1 && n <= 15)
        ? rawSeatBalls
        : null;

    const rawLockedBalls: number[] = validSeatBalls
      ? validSeatBalls
      : Array.isArray(req.body?.lockedBallNumbers)
      ? req.body.lockedBallNumbers
          .map((n: unknown) => Number(n))
          .filter((n: number): n is number => Number.isInteger(n) && n >= 1 && n <= 15)
      : [];
    const lockedBallSet = Array.from(new Set(rawLockedBalls)).sort((a, b) => a - b);

    const clientSeedDigest = sha256Hex(
      `${roomId}:${cycle}:${seatUids.join('|')}${lockedBallSet.length ? `:${lockedBallSet.join(',')}` : ''}`
    );
    const proofDigest = hmacHex(serverSeed, `${roomId}:${cycle}:${clientSeedDigest}`);
    const slice = parseInt(proofDigest.slice(0, 8), 16);
    const ballSlice = parseInt(proofDigest.slice(8, 16), 16);
    const winningBallNumber =
      lockedBallSet.length > 0
        ? lockedBallSet[ballSlice % lockedBallSet.length]
        : (ballSlice % 15) + 1;

    const matchingSeatIndices = validSeatBalls
      ? validSeatBalls
          .map((ball, idx) => (ball === winningBallNumber ? idx : -1))
          .filter((idx) => idx >= 0)
      : [];
    const winnerIndex =
      matchingSeatIndices.length > 0
        ? matchingSeatIndices[slice % matchingSeatIndices.length]
        : slice % seatUids.length;

    res.json({
      roomId,
      cycle,
      serverSeed,
      commitHash,
      clientSeedDigest,
      proofDigest,
      winnerIndex,
      winnerUid: seatUids[winnerIndex],
      winningBallNumber,
      revealedAtMs: Date.now(),
    });
  });

  // Deposit webhook signature helper (signs & verifies canonical deposit payload)
  app.post('/api/deposit/sign-webhook', (req, res) => {
    const idempotencyKey =
      typeof req.body?.idempotencyKey === 'string' ? req.body.idempotencyKey.slice(0, 160) : '';
    const txHash = typeof req.body?.txHash === 'string' ? req.body.txHash.slice(0, 128) : '';
    const currency = typeof req.body?.currency === 'string' ? req.body.currency.slice(0, 8) : '';
    const amountMinor = Number(req.body?.amountMinor);
    const confirmations = Number(req.body?.confirmations);

    if (!idempotencyKey || !txHash || !currency || !Number.isInteger(amountMinor) || amountMinor <= 0) {
      res.status(400).json({ error: 'Invalid deposit webhook payload.' });
      return;
    }

    const canonical = `${idempotencyKey}|${txHash}|${currency}|${amountMinor}|${confirmations}`;
    const signature = hmacHex(DEPOSIT_WEBHOOK_SECRET, canonical);
    res.json({ canonical, signature, algorithm: 'HMAC-SHA256' });
  });

  app.post('/api/deposit/verify-webhook', (req, res) => {
    const idempotencyKey =
      typeof req.body?.idempotencyKey === 'string' ? req.body.idempotencyKey.slice(0, 160) : '';
    const txHash = typeof req.body?.txHash === 'string' ? req.body.txHash.slice(0, 128) : '';
    const currency = typeof req.body?.currency === 'string' ? req.body.currency.slice(0, 8) : '';
    const amountMinor = Number(req.body?.amountMinor);
    const confirmations = Number(req.body?.confirmations);
    const signature = typeof req.body?.signature === 'string' ? req.body.signature : '';

    if (!idempotencyKey || !txHash || !currency || !Number.isInteger(amountMinor) || amountMinor <= 0 || !signature) {
      res.status(400).json({ valid: false, error: 'Missing required fields.' });
      return;
    }

    const canonical = `${idempotencyKey}|${txHash}|${currency}|${amountMinor}|${confirmations}`;
    const expected = hmacHex(DEPOSIT_WEBHOOK_SECRET, canonical);
    res.json({ valid: safeEqualHex(signature, expected) });
  });

  // Email 6-digit OTP request
  app.post('/api/auth/email/send-code', async (req, res) => {
    const parsed = emailSchema.safeParse(req.body?.email);
    if (!parsed.success) {
      res.status(400).json({ error: 'Enter a valid email address.' });
      return;
    }
    const email = parsed.data;
    const ip = parseClientIp(req);
    const now = Date.now();

    const apiKey = process.env.RESEND_API_KEY?.trim();
    if (!apiKey) {
      res.status(503).json({
        needsConfig: true,
        error:
          'Inbox code delivery needs RESEND_API_KEY in Settings → Secrets. You can sign in right now using Email & Password, Google, or Phone.',
      });
      return;
    }

    const existingChallenge = otpStore.get(email);
    if (existingChallenge && now - existingChallenge.lastSentAtMs < OTP_COOLDOWN_MS) {
      const waitSec = Math.ceil((OTP_COOLDOWN_MS - (now - existingChallenge.lastSentAtMs)) / 1000);
      res.status(429).json({ error: `Please wait ${waitSec}s before requesting another code.` });
      return;
    }

    if (isRateLimited(`email:${email}`) || isRateLimited(`ip:${ip}`)) {
      res.status(429).json({ error: 'Too many code requests. Please try again in 15 minutes.' });
      return;
    }

    const code = String(crypto.randomInt(100000, 1000000));
    const codeHash = hmacHex(AUTH_SESSION_SECRET, `${email}:${code}`);

    try {
      const sent = await sendOtpEmailViaResend(email, code);
      if (!sent) {
        res.status(502).json({ error: 'Could not send verification email. Check your email provider settings.' });
        return;
      }
      otpStore.set(email, {
        email,
        codeHash,
        expiresAtMs: now + OTP_TTL_MS,
        lastSentAtMs: now,
        attempts: 0,
      });
      res.json({ sent: true, expiresInSec: Math.floor(OTP_TTL_MS / 1000), cooldownSec: Math.floor(OTP_COOLDOWN_MS / 1000) });
    } catch {
      res.status(502).json({ error: 'Email delivery request failed. Please try again.' });
    }
  });

  // Email 6-digit OTP verification -> issues signed bearer session token
  app.post('/api/auth/email/verify-code', (req, res) => {
    const parsed = verifyOtpSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Enter a valid email and 6-digit code.' });
      return;
    }
    const { email, code } = parsed.data;
    const challenge = otpStore.get(email);
    if (!challenge) {
      res.status(400).json({ error: 'No active code found. Please request a new verification code.' });
      return;
    }
    if (Date.now() > challenge.expiresAtMs) {
      otpStore.delete(email);
      res.status(400).json({ error: 'Verification code expired. Please request a new code.' });
      return;
    }
    if (challenge.attempts >= OTP_MAX_ATTEMPTS) {
      otpStore.delete(email);
      res.status(429).json({ error: 'Too many incorrect attempts. Please request a new code.' });
      return;
    }

    const expectedHash = hmacHex(AUTH_SESSION_SECRET, `${email}:${code}`);
    if (!safeEqualHex(challenge.codeHash, expectedHash)) {
      challenge.attempts += 1;
      const left = Math.max(0, OTP_MAX_ATTEMPTS - challenge.attempts);
      if (left === 0) otpStore.delete(email);
      res.status(401).json({
        error: left > 0 ? `Invalid code. ${left} attempt${left === 1 ? '' : 's'} remaining.` : 'Code locked. Request a new code.',
      });
      return;
    }

    otpStore.delete(email);
    const uid = `email_${sha256Hex(email).slice(0, 20)}`;
    const displayName = email.split('@')[0].replace(/[^a-zA-Z0-9._-]/g, '').slice(0, 40) || 'Player';
    const role: 'USER' | 'ADMIN' = email === ADMIN_EMAIL ? 'ADMIN' : 'USER';
    const { token, expiresAtMs } = sealAuthToken({ uid, email, displayName, role });
    setSessionCookie(req, res, token, expiresAtMs);
    res.json({
      token,
      expiresAtMs,
      user: { uid, email, displayName, role, provider: 'email' as const },
    });
  });

  // Server-side Admin password status (never exposes secrets or hashes)
  app.get('/api/auth/admin/status', (_req, res) => {
    const envPasswordConfigured = Boolean(process.env.ADMIN_PASSWORD?.trim());
    res.json({
      adminEmail: ADMIN_EMAIL,
      envPasswordConfigured,
      passwordClaimed: Boolean(claimedAdminPassword),
      needsSetup: !envPasswordConfigured && !claimedAdminPassword,
    });
  });

  // One-time first-run Admin password claim (locks itself immediately once claimed or when ADMIN_PASSWORD is set)
  app.post('/api/auth/admin/setup', (req, res) => {
    const envPassword = process.env.ADMIN_PASSWORD?.trim();
    if (envPassword || claimedAdminPassword) {
      res.status(409).json({
        error: 'Admin password is already configured. Please sign in with your password.',
      });
      return;
    }
    const parsed = adminCredsSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Enter a valid admin email and password (8+ characters).' });
      return;
    }
    const { email, password } = parsed.data;
    if (email !== ADMIN_EMAIL) {
      res.status(403).json({ error: `Use the configured administrator email (${ADMIN_EMAIL}).` });
      return;
    }
    persistClaimedAdminPassword(hashPasswordScrypt(password));
    const uid = `admin_${sha256Hex(email).slice(0, 20)}`;
    const displayName = 'Admin';
    const { token, expiresAtMs } = sealAuthToken({ uid, email, displayName, role: 'ADMIN' });
    setSessionCookie(req, res, token, expiresAtMs);
    res.json({
      token,
      expiresAtMs,
      user: { uid, email, displayName, role: 'ADMIN' as const, provider: 'email' as const },
    });
  });

  // Admin password login (process.env.ADMIN_PASSWORD overrides any claimed fallback hash)
  app.post('/api/auth/admin/login', (req, res) => {
    const ip = parseClientIp(req);
    if (isAdminIpLocked(ip)) {
      res.status(429).json({ error: 'Too many failed attempts. Please wait 15 minutes and try again.' });
      return;
    }
    const parsed = adminLoginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Enter your admin email and password.' });
      return;
    }
    const { email, password } = parsed.data;
    const envPassword = process.env.ADMIN_PASSWORD?.trim();
    if (!envPassword && !claimedAdminPassword) {
      res.status(409).json({
        needsSetup: true,
        error: 'No admin password is set yet. Claim your admin password first or configure ADMIN_PASSWORD in Settings → Secrets.',
      });
      return;
    }

    const emailMatch = safeEqualHex(sha256Hex(email), sha256Hex(ADMIN_EMAIL));
    const passwordMatch = envPassword
      ? safeEqualHex(sha256Hex(password), sha256Hex(envPassword))
      : Boolean(claimedAdminPassword && verifyPasswordScrypt(password, claimedAdminPassword));

    if (!emailMatch || !passwordMatch) {
      recordAdminIpFailure(ip);
      res.status(401).json({ error: 'Invalid admin email or password.' });
      return;
    }

    adminLoginFailures.delete(ip);
    const uid = `admin_${sha256Hex(ADMIN_EMAIL).slice(0, 20)}`;
    const displayName = 'Admin';
    const { token, expiresAtMs } = sealAuthToken({ uid, email: ADMIN_EMAIL, displayName, role: 'ADMIN' });
    setSessionCookie(req, res, token, expiresAtMs);
    res.json({
      token,
      expiresAtMs,
      user: { uid, email: ADMIN_EMAIL, displayName, role: 'ADMIN' as const, provider: 'email' as const },
    });
  });

  // Authenticated admin password change (updates the in-memory claimed hash when ADMIN_PASSWORD env var is not set)
  app.post('/api/auth/admin/change-password', (req, res) => {
    const ip = parseClientIp(req);
    if (isAdminIpLocked(ip)) {
      res.status(429).json({ error: 'Too many failed attempts. Please wait 15 minutes and try again.' });
      return;
    }
    const tok = extractSessionToken(req);
    const opened = tok ? openAuthToken(tok) : null;
    if (!opened || opened.role !== 'ADMIN') {
      res.status(401).json({ error: 'Sign in with your admin password first to change it.' });
      return;
    }
    const envPassword = process.env.ADMIN_PASSWORD?.trim();
    if (envPassword) {
      res.status(409).json({
        error: 'Admin password is managed by ADMIN_PASSWORD in Settings → Secrets. Update it there to change the password.',
      });
      return;
    }
    if (!claimedAdminPassword) {
      res.status(409).json({
        needsSetup: true,
        error: 'No admin password is set yet. Use first-time setup on the Admin sign-in tab.',
      });
      return;
    }
    const parsed = adminChangePasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Enter your current password and a new password (8+ characters).' });
      return;
    }
    const { currentPassword, newPassword } = parsed.data;
    if (!verifyPasswordScrypt(currentPassword, claimedAdminPassword)) {
      recordAdminIpFailure(ip);
      res.status(401).json({ error: 'Current admin password is incorrect.' });
      return;
    }
    adminLoginFailures.delete(ip);
    persistClaimedAdminPassword(hashPasswordScrypt(newPassword));
    revokedSessionJtis.set(opened.jti, opened.exp);
    const { token, expiresAtMs } = sealAuthToken({
      uid: opened.uid,
      email: ADMIN_EMAIL,
      displayName: 'Admin',
      role: 'ADMIN',
    });
    setSessionCookie(req, res, token, expiresAtMs);
    res.json({
      ok: true,
      token,
      expiresAtMs,
      user: { uid: opened.uid, email: ADMIN_EMAIL, displayName: 'Admin', role: 'ADMIN' as const, provider: 'email' as const },
    });
  });

  interface AdminResetChallenge {
    codeHash: string;
    expiresAtMs: number;
    attempts: number;
  }
  let adminResetChallenge: AdminResetChallenge | null = null;

  app.post('/api/auth/admin/forgot-password', async (req, res) => {
    const ip = parseClientIp(req);
    if (hitRateLimit(`admin_forgot:${ip}`, 5, 15 * 60_000)) {
      res.status(429).json({ error: 'Too many admin reset requests. Please wait 15 minutes and try again.' });
      return;
    }
    const parsed = z.object({ email: emailSchema }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Enter a valid administrator email address.' });
      return;
    }
    if (parsed.data.email !== ADMIN_EMAIL) {
      res.status(403).json({ error: `Enter the configured administrator email (${ADMIN_EMAIL}).` });
      return;
    }
    const envPassword = process.env.ADMIN_PASSWORD?.trim();
    if (envPassword) {
      res.status(409).json({
        envManaged: true,
        error: 'Admin password is managed by ADMIN_PASSWORD in Settings → Secrets. Update it there to reset it.',
      });
      return;
    }
    const resendKey = process.env.RESEND_API_KEY?.trim();
    if (!resendKey) {
      res.status(503).json({
        ok: false,
        needsConfig: true,
        error: 'Email code delivery is not configured yet (RESEND_API_KEY unset). Use "Reset with Admin Google Account" instead.',
      });
      return;
    }
    const code = String(crypto.randomInt(100000, 1000000));
    const codeHash = hmacHex(AUTH_SESSION_SECRET, `admin_reset:${ADMIN_EMAIL}:${code}`);
    const fromEmail = formatBrandFromAddress(process.env.AUTH_FROM_EMAIL, 'onboarding@resend.dev');
    try {
      const mailRes = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: fromEmail,
          to: [ADMIN_EMAIL],
          subject: 'Earning Pool Admin Password Reset Code',
          text: `Your Earning Pool Admin password reset code is: ${code}. It expires in 10 minutes.`,
          html: `<div style="font-family:Arial,sans-serif;max-width:480px;margin:0 auto;padding:24px;background:#0b1120;color:#f1f5f9;border-radius:12px;border:1px solid #eab308;">
  <h2 style="margin:0 0 12px;color:#fde08d;">Earning Pool Admin</h2>
  <p style="margin:0 0 16px;font-size:14px;line-height:1.6;">Use this 6-digit code to reset your Administrator Portal password:</p>
  <div style="font-size:28px;font-weight:800;letter-spacing:6px;padding:14px 18px;background:#020617;border:1px solid #eab308;border-radius:10px;text-align:center;color:#fef3c7;">${code}</div>
  <p style="margin:16px 0 0;font-size:12px;color:#94a3b8;">This code expires in 10 minutes. If you did not request this, secure your account immediately.</p>
  <p style="margin:12px 0 0;font-size:12px;color:#64748b;">— Earning Pool Security</p>
</div>`,
        }),
      });
      if (!mailRes.ok) {
        res.status(502).json({ error: 'Could not send admin reset email right now. Use "Reset with Admin Google Account" instead.' });
        return;
      }
      adminResetChallenge = {
        codeHash,
        expiresAtMs: Date.now() + 10 * 60_000,
        attempts: 0,
      };
      res.json({
        ok: true,
        message: `A 6-digit reset code was sent to ${ADMIN_EMAIL}.`,
      });
    } catch {
      res.status(502).json({ error: 'Email service error while sending admin reset code.' });
    }
  });

  app.post('/api/auth/admin/reset-password', (req, res) => {
    const ip = parseClientIp(req);
    if (hitRateLimit(`admin_reset:${ip}`, 10, 15 * 60_000)) {
      res.status(429).json({ error: 'Too many reset attempts. Please wait 15 minutes and try again.' });
      return;
    }
    const envPassword = process.env.ADMIN_PASSWORD?.trim();
    if (envPassword) {
      res.status(409).json({
        envManaged: true,
        error: 'Admin password is managed by ADMIN_PASSWORD in Settings → Secrets. Update it there to reset it.',
      });
      return;
    }
    const parsed = z
      .object({
        email: emailSchema,
        code: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit verification code.'),
        newPassword: z.string().min(8, 'New password must be at least 8 characters.').max(128),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Enter the 6-digit code and a new password (8+ characters).' });
      return;
    }
    if (parsed.data.email !== ADMIN_EMAIL) {
      res.status(403).json({ error: `Use the configured administrator email (${ADMIN_EMAIL}).` });
      return;
    }
    if (!adminResetChallenge || Date.now() > adminResetChallenge.expiresAtMs) {
      adminResetChallenge = null;
      res.status(400).json({ error: 'Reset code expired or not requested. Request a new code first.' });
      return;
    }
    adminResetChallenge.attempts += 1;
    if (adminResetChallenge.attempts > 5) {
      adminResetChallenge = null;
      res.status(429).json({ error: 'Too many invalid attempts. Request a new 6-digit code.' });
      return;
    }
    const expectedHash = hmacHex(AUTH_SESSION_SECRET, `admin_reset:${ADMIN_EMAIL}:${parsed.data.code}`);
    if (!safeEqualHex(expectedHash, adminResetChallenge.codeHash)) {
      res.status(401).json({ error: 'Incorrect 6-digit reset code.' });
      return;
    }
    adminResetChallenge = null;
    adminLoginFailures.delete(ip);
    persistClaimedAdminPassword(hashPasswordScrypt(parsed.data.newPassword));
    const uid = `admin_${sha256Hex(ADMIN_EMAIL).slice(0, 20)}`;
    const { token, expiresAtMs } = sealAuthToken({ uid, email: ADMIN_EMAIL, displayName: 'Admin', role: 'ADMIN' });
    setSessionCookie(req, res, token, expiresAtMs);
    res.json({
      ok: true,
      token,
      expiresAtMs,
      user: { uid, email: ADMIN_EMAIL, displayName: 'Admin', role: 'ADMIN' as const, provider: 'email' as const },
    });
  });

  app.post('/api/auth/admin/reset-with-firebase', async (req, res) => {
    const ip = parseClientIp(req);
    if (hitRateLimit(`admin_fb_reset:${ip}`, 10, 15 * 60_000)) {
      res.status(429).json({ error: 'Too many reset attempts. Please wait 15 minutes and try again.' });
      return;
    }
    const caller = await resolveAuthCaller(req);
    if (
      !caller ||
      caller.source !== 'firebase' ||
      !caller.emailVerified ||
      !caller.isAdmin ||
      caller.email.toLowerCase() !== ADMIN_EMAIL
    ) {
      res.status(403).json({
        error: `Sign in with your verified administrator Google account (${ADMIN_EMAIL}) first to reset the Admin password.`,
      });
      return;
    }
    const envPassword = process.env.ADMIN_PASSWORD?.trim();
    if (envPassword) {
      res.status(409).json({
        envManaged: true,
        error: 'Admin password is managed by ADMIN_PASSWORD in Settings → Secrets. Update it there to reset it.',
      });
      return;
    }
    const parsed = z
      .object({
        newPassword: z.string().min(8, 'New password must be at least 8 characters.').max(128),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Enter a new password (8+ characters).' });
      return;
    }
    adminResetChallenge = null;
    adminLoginFailures.delete(ip);
    persistClaimedAdminPassword(hashPasswordScrypt(parsed.data.newPassword));
    const uid = `admin_${sha256Hex(ADMIN_EMAIL).slice(0, 20)}`;
    const { token, expiresAtMs } = sealAuthToken({ uid, email: ADMIN_EMAIL, displayName: 'Admin', role: 'ADMIN' });
    setSessionCookie(req, res, token, expiresAtMs);
    res.json({
      ok: true,
      token,
      expiresAtMs,
      user: { uid, email: ADMIN_EMAIL, displayName: 'Admin', role: 'ADMIN' as const, provider: 'email' as const },
    });
  });

  app.get('/api/auth/session', (req, res) => {
    const tok = extractSessionToken(req);
    const opened = tok ? openAuthToken(tok) : null;
    if (!opened) {
      res.status(200).json({
        authenticated: false,
        token: null,
        user: null,
        expiresAtMs: null,
      });
      return;
    }
    res.json({
      authenticated: true,
      token: tok,
      user: {
        uid: opened.uid,
        email: opened.email,
        displayName: opened.displayName,
        role: opened.role,
        provider: 'email' as const,
      },
      expiresAtMs: opened.exp,
    });
  });

  app.post('/api/auth/logout', (req, res) => {
    const bearerTok = extractBearerToken(req);
    if (!bearerTok && !isTrustedCookieMutation(req)) {
      res.status(403).json({ error: 'Cross-origin logout blocked.' });
      return;
    }
    const cookieTok = extractCookieToken(req);
    for (const t of [bearerTok, cookieTok]) {
      const opened = t ? openAuthToken(t) : null;
      if (opened) revokedSessionJtis.set(opened.jti, opened.exp);
    }
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  app.get('/api/auth/whoami', async (req, res) => {
    const caller = await resolveAuthCaller(req);
    if (!caller) {
      res.status(401).json({ authenticated: false, error: 'Session expired or invalid. Please sign in again.' });
      return;
    }
    res.json({
      authenticated: true,
      uid: caller.uid,
      email: caller.email,
      emailVerified: caller.emailVerified,
      isAdmin: caller.isAdmin,
      permissions: caller.permissions,
      source: caller.source,
      adminEmailMatch: caller.email.toLowerCase() === ADMIN_EMAIL,
    });
  });

  // Cached live USDT/local-currency market reference rates (refreshed every 30-60s, default 45s)
  const FALLBACK_USDT_RATES: Record<string, number> = {
    USD: 1,
    USDT: 1,
    USDC: 1,
    EUR: 0.92,
    GBP: 0.79,
    INR: 84.5,
    BRL: 5.8,
    BDT: 120,
    RUB: 98,
  };
  let cachedRates: { rates: Record<string, number>; source: string; fetchedAtMs: number } = {
    rates: { ...FALLBACK_USDT_RATES },
    source: 'fallback',
    fetchedAtMs: 0,
  };
  let adminRateSpreadBps = 0; // Admin-controlled spread (-1000..1500 bps)
  const adminRateOverrides: Record<string, number> = {}; // Currency -> units per 1 USD/USDT

  async function refreshMarketRatesIfStale(): Promise<typeof cachedRates> {
    const now = Date.now();
    if (cachedRates.fetchedAtMs > 0 && now - cachedRates.fetchedAtMs < RATE_CACHE_TTL_MS) {
      return cachedRates;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    try {
      const customRateUrl = process.env.RATE_API_URL?.trim();
      const useCustom = Boolean(customRateUrl && isSafeHttpsExternalUrl(customRateUrl));
      const targetUrl = useCustom ? (customRateUrl as string) : 'https://open.er-api.com/v6/latest/USD';
      const headers: Record<string, string> = {};
      if (useCustom && process.env.RATE_API_KEY?.trim()) {
        headers['x-api-key'] = process.env.RATE_API_KEY.trim();
        headers['Authorization'] = `Bearer ${process.env.RATE_API_KEY.trim()}`;
      }
      const apiRes = await fetch(targetUrl, { headers, signal: controller.signal });
      if (apiRes.ok) {
        const json = (await apiRes.json()) as {
          rates?: Record<string, unknown>;
          conversion_rates?: Record<string, unknown>;
        };
        const rawMap = json?.rates || json?.conversion_rates;
        if (rawMap && typeof rawMap === 'object') {
          const next: Record<string, number> = { ...FALLBACK_USDT_RATES, USD: 1, USDT: 1, USDC: 1 };
          for (const [rawCode, rawVal] of Object.entries(rawMap)) {
            const code = rawCode.toUpperCase();
            if (!/^[A-Z]{2,6}$/.test(code)) continue;
            const val = Number(rawVal);
            if (Number.isFinite(val) && val > 0 && val < 10_000_000) {
              next[code] = Number(val.toFixed(6));
            }
          }
          cachedRates = {
            rates: next,
            source: useCustom ? 'custom-rate-api' : 'live-market',
            fetchedAtMs: now,
          };
        }
      }
    } catch {
      if (cachedRates.fetchedAtMs === 0) {
        cachedRates = { rates: { ...FALLBACK_USDT_RATES }, source: 'fallback', fetchedAtMs: now };
      }
    } finally {
      clearTimeout(timer);
    }
    return cachedRates;
  }

  function getEffectiveRatesMap(baseRates: Record<string, number>): Record<string, number> {
    const out: Record<string, number> = { ...baseRates };
    for (const [code, overrideVal] of Object.entries(adminRateOverrides)) {
      if (Number.isFinite(overrideVal) && overrideVal > 0) {
        out[code] = overrideVal;
      }
    }
    return out;
  }

  app.get('/api/market/usdt-rates', async (_req, res) => {
    const data = await refreshMarketRatesIfStale();
    res.json({
      base: 'USDT',
      rates: getEffectiveRatesMap(data.rates),
      source: data.source,
      cacheTtlMs: RATE_CACHE_TTL_MS,
      updatedAt: new Date(data.fetchedAtMs || Date.now()).toISOString(),
    });
  });

  // Rate-lock quote endpoint: returns locked conversion rate + HMAC-signed token (10m TTL)
  app.get('/api/rates/locked', async (req, res) => {
    const ip = parseClientIp(req);
    if (hitRateLimit(`rate_lock:${ip}`, 60, 60_000)) {
      res.status(429).json({ error: 'Too many rate requests. Please slow down.' });
      return;
    }
    const from = String(req.query.from || 'USD').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 6);
    const to = String(req.query.to || 'USD').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 6);
    const amount = Number(req.query.amount || 0);
    if (!from || !to || !Number.isFinite(amount) || amount <= 0 || amount > 1_000_000_000) {
      res.status(400).json({ error: 'Valid from, to, and positive amount are required.' });
      return;
    }

    const market = await refreshMarketRatesIfStale();
    const eff = getEffectiveRatesMap(market.rates);
    const fromPerUsd = eff[from];
    const toPerUsd = eff[to];
    if (!fromPerUsd || !toPerUsd) {
      res.status(400).json({ error: `Unsupported currency pair ${from}/${to}.` });
      return;
    }

    // Apply admin spread when converting local currency -> credit balance (negative spread reduces credit)
    const rawRate = toPerUsd / fromPerUsd; // credit units per 1 local unit
    const spreadMultiplier = from === to ? 1 : Math.max(0.85, Math.min(1.15, 1 - adminRateSpreadBps / 10_000));
    const lockedRate = Number((rawRate * spreadMultiplier).toFixed(6));
    const expectedCredit = Number((amount * lockedRate).toFixed(2));
    const issuedAtMs = Date.now();
    const expiresAtMs = issuedAtMs + 10 * 60 * 1000;

    const payload = { from, to, amount, lockedRate, expectedCredit, issuedAtMs, expiresAtMs };
    const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
    const sig = hmacHex(RATE_LOCK_SECRET, body);
    const rateLockToken = `${body}.${sig}`;

    res.json({
      from,
      to,
      amountLocal: amount,
      rateSnapshot: lockedRate,
      expectedCredit,
      rateLockToken,
      cacheTtlMs: RATE_CACHE_TTL_MS,
      expiresAt: new Date(expiresAtMs).toISOString(),
      updatedAt: new Date(market.fetchedAtMs || issuedAtMs).toISOString(),
    });
  });

  // Admin: inspect live rate cache, spread bps & overrides
  app.get('/api/rates/admin', async (req, res) => {
    const caller = await resolveAuthCaller(req);
    if (!caller || !caller.isAdmin) {
      res.status(403).json({ error: 'Admin access required.' });
      return;
    }
    const market = await refreshMarketRatesIfStale();
    res.json({
      source: market.source,
      cacheTtlMs: RATE_CACHE_TTL_MS,
      updatedAt: new Date(market.fetchedAtMs || Date.now()).toISOString(),
      spreadBps: adminRateSpreadBps,
      overrides: adminRateOverrides,
      sampleRates: {
        USD: market.rates.USD,
        EUR: market.rates.EUR,
        GBP: market.rates.GBP,
        INR: market.rates.INR,
        BRL: market.rates.BRL,
        BDT: market.rates.BDT,
        RUB: market.rates.RUB,
      },
      envConfigured: Boolean(process.env.RATE_API_URL?.trim()),
    });
  });

  // Admin: update conversion spread or per-currency manual rate override
  const rateOverrideSchema = z.object({
    spreadBps: z.number().int().min(-1000).max(1500).optional(),
    currency: z.string().trim().toUpperCase().regex(/^[A-Z]{2,6}$/).optional(),
    overridePerUsd: z.number().positive().max(10_000_000).nullable().optional(),
  });

  app.post('/api/rates/admin-override', async (req, res) => {
    const caller = await resolveAuthCaller(req);
    if (!caller || !caller.isAdmin) {
      res.status(403).json({ error: 'Admin access required.' });
      return;
    }
    const parsed = rateOverrideSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid spread or override parameters.' });
      return;
    }
    if (typeof parsed.data.spreadBps === 'number') {
      adminRateSpreadBps = parsed.data.spreadBps;
    }
    if (parsed.data.currency) {
      if (parsed.data.overridePerUsd === null) {
        delete adminRateOverrides[parsed.data.currency];
      } else if (typeof parsed.data.overridePerUsd === 'number') {
        adminRateOverrides[parsed.data.currency] = Number(parsed.data.overridePerUsd.toFixed(6));
      }
    }
    res.json({
      ok: true,
      spreadBps: adminRateSpreadBps,
      overrides: adminRateOverrides,
    });
  });

  // ---------------- SECURED SMS FORWARDER WEBHOOK ----------------
  interface ReceivedSmsPayment {
    paymentId: string;
    trxId: string; // normalized uppercase
    amount: number;
    senderNumber: string;
    provider: string;
    rawSnippet: string;
    status: 'UNUSED' | 'MATCHED';
    matchedOrderId?: string;
    receivedAt: string;
  }
  const receivedPaymentsByTrx = new Map<string, ReceivedSmsPayment>();
  const MAX_RECEIVED_PAYMENTS = 500;

  app.post('/api/webhooks/sms', (req, res) => {
    const ip = parseClientIp(req);
    if (hitRateLimit(`sms_webhook:${ip}`, 30, 60_000)) {
      res.status(429).json({ error: 'Rate limit exceeded.' });
      return;
    }
    const configuredSecret = process.env.SMS_WEBHOOK_SECRET?.trim();
    if (!configuredSecret || configuredSecret.length < 12) {
      res.status(503).json({
        error: 'SMS_WEBHOOK_SECRET is not configured in Settings → Secrets.',
      });
      return;
    }
    const provided = String(req.headers['x-webhook-secret'] || '');
    if (!provided || !safeEqualText(provided, configuredSecret)) {
      res.status(401).json({ error: 'Invalid webhook secret.' });
      return;
    }

    const messageText = String(req.body?.message || req.body?.text || req.body?.body || '').trim();
    const explicitTrx = typeof req.body?.trxId === 'string' ? normalizeTrxId(req.body.trxId) : '';
    const explicitAmt = Number(req.body?.amount);

    const parsed = parseSmsPayload(messageText);
    const trxId = explicitTrx.length >= 6 ? explicitTrx : parsed.trxId;
    const amount = Number.isFinite(explicitAmt) && explicitAmt > 0 ? explicitAmt : parsed.amount;
    const senderNumber = String(req.body?.sender || req.body?.from || parsed.senderNumber || '').slice(0, 24);
    const provider = String(req.body?.provider || parsed.provider || 'MOBILE_BANKING').slice(0, 40);

    if (!trxId || !amount) {
      res.status(422).json({
        error: 'Could not extract valid TrxID and Amount from SMS payload.',
        parsed: { trxId, amount, senderNumber, provider },
      });
      return;
    }

    if (receivedPaymentsByTrx.has(trxId)) {
      res.status(200).json({
        ok: true,
        duplicate: true,
        payment: receivedPaymentsByTrx.get(trxId),
      });
      return;
    }

    if (receivedPaymentsByTrx.size >= MAX_RECEIVED_PAYMENTS) {
      const oldestKey = receivedPaymentsByTrx.keys().next().value;
      if (oldestKey) receivedPaymentsByTrx.delete(oldestKey);
    }

    const record: ReceivedSmsPayment = {
      paymentId: `sms_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`,
      trxId,
      amount,
      senderNumber,
      provider,
      rawSnippet: messageText.slice(0, 240),
      status: 'UNUSED',
      receivedAt: new Date().toISOString(),
    };
    receivedPaymentsByTrx.set(trxId, record);

    res.status(201).json({ ok: true, duplicate: false, payment: record });
  });

  app.get('/api/webhooks/sms/queue', async (req, res) => {
    const caller = await resolveAuthCaller(req);
    if (!caller || !caller.isAdmin) {
      res.status(403).json({ error: 'Admin access required.' });
      return;
    }
    const items = Array.from(receivedPaymentsByTrx.values()).sort((a, b) =>
      b.receivedAt.localeCompare(a.receivedAt)
    );
    res.json({
      configured: Boolean(process.env.SMS_WEBHOOK_SECRET?.trim()),
      count: items.length,
      items,
    });
  });

  app.post('/api/webhooks/sms/mark-used', async (req, res) => {
    const caller = await resolveAuthCaller(req);
    if (!caller || !caller.isAdmin) {
      res.status(403).json({ error: 'Admin access required.' });
      return;
    }
    const trxId = normalizeTrxId(String(req.body?.trxId || ''));
    const orderId = String(req.body?.orderId || '').slice(0, 128);
    const existing = receivedPaymentsByTrx.get(trxId);
    if (!existing) {
      res.status(404).json({ error: 'Parsed SMS transaction not found.' });
      return;
    }
    if (existing.status === 'MATCHED') {
      res.status(409).json({ error: 'Transaction already matched to an order.' });
      return;
    }
    existing.status = 'MATCHED';
    existing.matchedOrderId = orderId;
    receivedPaymentsByTrx.set(trxId, existing);
    res.json({ ok: true, payment: existing });
  });

  app.post('/api/webhooks/sms/test-parse', async (req, res) => {
    const caller = await resolveAuthCaller(req);
    if (!caller || !caller.isAdmin) {
      res.status(403).json({ error: 'Admin access required.' });
      return;
    }
    const messageText = String(req.body?.message || '').slice(0, 500);
    res.json({ parsed: parseSmsPayload(messageText) });
  });

  // ---------------- BINANCE API (SPOT DEPOSIT VERIFY + BINANCE PAY) ----------------
  const binancePayOrders = new Map<
    string,
    {
      merchantTradeNo: string;
      prepayId?: string;
      status: 'PENDING' | 'PAID' | 'EXPIRED' | 'CANCELED';
      amount: number;
      currency: string;
      uid: string;
      updatedAt: string;
    }
  >();
  const usedBinanceTxIds = new Set<string>();

  function getBinanceSpotBaseUrl(): string {
    const envUrl = process.env.BINANCE_API_BASE_URL?.trim();
    if (envUrl && isSafeHttpsExternalUrl(envUrl, ['binance.com', 'binance.us'])) {
      return envUrl.replace(/\/+$/, '');
    }
    return 'https://api.binance.com';
  }

  function getBinancePayBaseUrl(): string {
    const envUrl = process.env.BINANCE_PAY_BASE_URL?.trim();
    if (envUrl && isSafeHttpsExternalUrl(envUrl, ['binanceapi.com', 'binance.com'])) {
      return envUrl.replace(/\/+$/, '');
    }
    return 'https://bpay.binanceapi.com';
  }

  function buildBinancePayHeaders(bodyStr: string): Record<string, string> | null {
    const apiKey = process.env.BINANCE_PAY_API_KEY?.trim();
    const secret = process.env.BINANCE_PAY_SECRET_KEY?.trim();
    if (!apiKey || !secret) return null;
    const timestamp = String(Date.now());
    const nonce = crypto.randomBytes(16).toString('hex');
    const payload = `${timestamp}\n${nonce}\n${bodyStr}\n`;
    const signature = hmacSha512Hex(secret, payload).toUpperCase();
    return {
      'Content-Type': 'application/json',
      'BinancePay-Timestamp': timestamp,
      'BinancePay-Nonce': nonce,
      'BinancePay-Certificate-SN': process.env.BINANCE_PAY_CERT_SN?.trim() || apiKey,
      'BinancePay-Signature': signature,
    };
  }

  app.get('/api/binance/status', (_req, res) => {
    res.json({
      spotApiConfigured: Boolean(process.env.BINANCE_API_KEY?.trim() && process.env.BINANCE_API_SECRET?.trim()),
      binancePayConfigured: Boolean(
        process.env.BINANCE_PAY_API_KEY?.trim() && process.env.BINANCE_PAY_SECRET_KEY?.trim()
      ),
      smsWebhookConfigured: Boolean(process.env.SMS_WEBHOOK_SECRET?.trim()),
      rateApiConfigured: Boolean(process.env.RATE_API_URL?.trim()),
      rateCacheTtlMs: RATE_CACHE_TTL_MS,
      emailOtpConfigured: Boolean(process.env.RESEND_API_KEY?.trim()),
      adminPasswordConfigured: Boolean(process.env.ADMIN_PASSWORD?.trim() || claimedAdminPassword),
      depositWebhookConfigured: Boolean(process.env.DEPOSIT_WEBHOOK_SECRET?.trim()),
      fairnessSecretConfigured: Boolean(process.env.FAIRNESS_SECRET?.trim()),
      databaseUrlConfigured: Boolean(process.env.DATABASE_URL?.trim()),
      jwtSecretConfigured: Boolean(process.env.JWT_SECRET?.trim() || process.env.AUTH_SESSION_SECRET?.trim()),
      storageConfigured: Boolean(
        process.env.STORAGE_BUCKET_NAME?.trim() &&
          process.env.STORAGE_ACCESS_KEY?.trim() &&
          process.env.STORAGE_SECRET_KEY?.trim()
      ),
    });
  });

  // Verify a user's Binance deposit TxID against live Binance Spot API deposit history
  const verifyBinanceTxSchema = z.object({
    txId: z.string().trim().min(6).max(160),
    coin: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{2,10}$/).default('USDT'),
    expectedMinAmount: z.number().positive().max(10_000_000).optional(),
  });

  app.post('/api/binance/verify-txid', async (req, res) => {
    const ip = parseClientIp(req);
    if (hitRateLimit(`binance_verify:${ip}`, 10, 60_000)) {
      res.status(429).json({ error: 'Too many verification attempts. Please wait a minute.' });
      return;
    }
    const caller = await resolveAuthCaller(req);
    if (!caller) {
      res.status(401).json({ error: 'Sign in required to verify a Binance deposit.' });
      return;
    }
    const apiKey = process.env.BINANCE_API_KEY?.trim();
    const apiSecret = process.env.BINANCE_API_SECRET?.trim();
    if (!apiKey || !apiSecret) {
      res.status(503).json({
        needsConfig: true,
        error: 'Binance Spot API credentials (BINANCE_API_KEY / BINANCE_API_SECRET) are not configured yet.',
      });
      return;
    }
    const parsed = verifyBinanceTxSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Enter a valid Binance Transaction ID (TxID).' });
      return;
    }

    const wantedTx = parsed.data.txId.trim().toLowerCase();
    const normalizedKey = normalizeTrxId(parsed.data.txId);
    if (usedBinanceTxIds.has(normalizedKey)) {
      res.status(409).json({ error: 'This Binance TxID has already been used for another deposit.' });
      return;
    }

    const timestamp = Date.now();
    const qs = `coin=${encodeURIComponent(parsed.data.coin)}&limit=100&timestamp=${timestamp}`;
    const sig = hmacHex(apiSecret, qs);
    const url = `${getBinanceSpotBaseUrl()}/sapi/v1/capital/deposit/hisrec?${qs}&signature=${sig}`;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    try {
      const apiRes = await fetch(url, {
        headers: { 'X-MBX-APIKEY': apiKey },
        signal: controller.signal,
      });
      if (!apiRes.ok) {
        res.status(502).json({ error: 'Binance API rejected the request. Check API key permissions (Read-Only).' });
        return;
      }
      const list = (await apiRes.json()) as Array<{
        id?: string;
        amount?: string;
        coin?: string;
        network?: string;
        status?: number;
        txId?: string;
        insertTime?: number;
      }>;
      if (!Array.isArray(list)) {
        res.status(502).json({ error: 'Unexpected response from Binance deposit history API.' });
        return;
      }

      const match = list.find((d) => {
        const txStr = String(d.txId || '').trim().toLowerCase();
        const idStr = String(d.id || '').trim().toLowerCase();
        return txStr === wantedTx || txStr.includes(wantedTx) || (idStr && idStr === wantedTx);
      });

      if (!match) {
        res.status(404).json({
          verified: false,
          error: 'Transaction not found yet in Binance deposit history. Please wait a few confirmations and retry.',
        });
        return;
      }
      if (match.status !== 1) {
        res.status(200).json({
          verified: false,
          status: match.status,
          error: 'Deposit found on Binance but is not yet fully credited (waiting for confirmations).',
        });
        return;
      }
      const amount = Number(match.amount || 0);
      if (parsed.data.expectedMinAmount && amount + 0.0001 < parsed.data.expectedMinAmount) {
        res.status(422).json({
          verified: false,
          error: `Received ${amount} ${match.coin}, which is below the expected ${parsed.data.expectedMinAmount}.`,
        });
        return;
      }

      usedBinanceTxIds.add(normalizedKey);
      const proofPayload = {
        txId: match.txId || parsed.data.txId,
        coin: match.coin || parsed.data.coin,
        network: match.network || 'UNKNOWN',
        amount,
        uid: caller.uid,
        verifiedAtMs: Date.now(),
      };
      const proofBody = Buffer.from(JSON.stringify(proofPayload), 'utf8').toString('base64url');
      const proofToken = `${proofBody}.${hmacHex(RATE_LOCK_SECRET, proofBody)}`;

      res.json({
        verified: true,
        deposit: {
          txId: proofPayload.txId,
          coin: proofPayload.coin,
          network: proofPayload.network,
          amount,
          insertTime: match.insertTime || Date.now(),
        },
        proofToken,
      });
    } catch {
      res.status(502).json({ error: 'Network error while verifying with Binance API.' });
    } finally {
      clearTimeout(timer);
    }
  });

  // Admin: view recent Binance Spot deposits for quick reconciliation
  app.get('/api/binance/recent-deposits', async (req, res) => {
    const caller = await resolveAuthCaller(req);
    if (!caller || !caller.isAdmin) {
      res.status(403).json({ error: 'Admin access required.' });
      return;
    }
    const apiKey = process.env.BINANCE_API_KEY?.trim();
    const apiSecret = process.env.BINANCE_API_SECRET?.trim();
    if (!apiKey || !apiSecret) {
      res.status(503).json({
        needsConfig: true,
        error: 'Set BINANCE_API_KEY and BINANCE_API_SECRET in Settings → Secrets.',
      });
      return;
    }
    const qs = `limit=25&timestamp=${Date.now()}`;
    const sig = hmacHex(apiSecret, qs);
    const url = `${getBinanceSpotBaseUrl()}/sapi/v1/capital/deposit/hisrec?${qs}&signature=${sig}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    try {
      const apiRes = await fetch(url, {
        headers: { 'X-MBX-APIKEY': apiKey },
        signal: controller.signal,
      });
      if (!apiRes.ok) {
        res.status(502).json({ error: 'Could not read Binance deposit history.' });
        return;
      }
      const list = (await apiRes.json()) as Array<Record<string, unknown>>;
      const sanitized = (Array.isArray(list) ? list : []).slice(0, 25).map((d) => ({
        txId: String(d.txId || '').slice(0, 128),
        coin: String(d.coin || ''),
        network: String(d.network || ''),
        amount: Number(d.amount || 0),
        status: Number(d.status ?? 0),
        insertTime: Number(d.insertTime || 0),
      }));
      res.json({ deposits: sanitized });
    } catch {
      res.status(502).json({ error: 'Binance API connection timed out.' });
    } finally {
      clearTimeout(timer);
    }
  });

  // Create Binance Pay Merchant Checkout Order (USDT/USDC/BTC/etc.)
  const createBinancePaySchema = z.object({
    orderAmount: z.number().positive().max(1_000_000),
    currency: z.string().trim().toUpperCase().regex(/^[A-Z]{2,8}$/).default('USDT'),
    description: z.string().trim().max(120).optional(),
  });

  app.post('/api/binance/pay/create-order', async (req, res) => {
    const ip = parseClientIp(req);
    if (hitRateLimit(`binance_pay:${ip}`, 10, 60_000)) {
      res.status(429).json({ error: 'Too many payment requests. Please wait a minute.' });
      return;
    }
    const caller = await resolveAuthCaller(req);
    if (!caller) {
      res.status(401).json({ error: 'Sign in required to create a Binance Pay order.' });
      return;
    }
    const parsed = createBinancePaySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Valid positive amount and currency are required.' });
      return;
    }
    const merchantTradeNo = `EP${Date.now()}${crypto.randomBytes(4).toString('hex').toUpperCase()}`.slice(0, 32);
    const bodyObj = {
      env: { terminalType: 'WEB' },
      merchantTradeNo,
      orderAmount: Number(parsed.data.orderAmount.toFixed(2)),
      currency: parsed.data.currency,
      goods: {
        goodsType: '02',
        goodsCategory: 'Z000',
        referenceGoodsId: 'WALLET_DEPOSIT',
        goodsName: parsed.data.description || `Earning Pool Wallet Deposit (${parsed.data.currency})`,
      },
    };
    const bodyStr = JSON.stringify(bodyObj);
    const headers = buildBinancePayHeaders(bodyStr);
    if (!headers) {
      res.status(503).json({
        needsConfig: true,
        error: 'Binance Pay credentials (BINANCE_PAY_API_KEY / BINANCE_PAY_SECRET_KEY) are not configured yet.',
      });
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const apiRes = await fetch(`${getBinancePayBaseUrl()}/binancepay/openapi/v3/order`, {
        method: 'POST',
        headers,
        body: bodyStr,
        signal: controller.signal,
      });
      const json = (await apiRes.json()) as {
        status?: string;
        data?: { prepayId?: string; checkoutUrl?: string; qrcodeLink?: string; qrContent?: string; expireTime?: number };
        errorMessage?: string;
      };
      if (!apiRes.ok || json.status !== 'SUCCESS' || !json.data) {
        res.status(502).json({ error: json.errorMessage || 'Binance Pay order creation failed.' });
        return;
      }
      const checkoutUrl =
        json.data.checkoutUrl && isSafeHttpsExternalUrl(json.data.checkoutUrl) ? json.data.checkoutUrl : '';
      const qrcodeLink =
        json.data.qrcodeLink && isSafeHttpsExternalUrl(json.data.qrcodeLink) ? json.data.qrcodeLink : '';

      binancePayOrders.set(merchantTradeNo, {
        merchantTradeNo,
        prepayId: json.data.prepayId,
        status: 'PENDING',
        amount: bodyObj.orderAmount,
        currency: bodyObj.currency,
        uid: caller.uid,
        updatedAt: new Date().toISOString(),
      });

      res.json({
        ok: true,
        merchantTradeNo,
        prepayId: json.data.prepayId,
        checkoutUrl,
        qrcodeLink,
        qrContent: json.data.qrContent || '',
        expireTime: json.data.expireTime,
      });
    } catch {
      res.status(502).json({ error: 'Network error communicating with Binance Pay.' });
    } finally {
      clearTimeout(timer);
    }
  });

  app.post('/api/binance/pay/query-order', async (req, res) => {
    const caller = await resolveAuthCaller(req);
    if (!caller) {
      res.status(401).json({ error: 'Sign in required.' });
      return;
    }
    const merchantTradeNo = String(req.body?.merchantTradeNo || '').trim().replace(/[^A-Za-z0-9]/g, '').slice(0, 32);
    if (!merchantTradeNo) {
      res.status(400).json({ error: 'merchantTradeNo is required.' });
      return;
    }
    const cached = binancePayOrders.get(merchantTradeNo);
    if (cached && cached.uid !== caller.uid && !caller.isAdmin) {
      res.status(403).json({ error: 'Forbidden.' });
      return;
    }
    if (cached?.status === 'PAID') {
      res.json({ ok: true, status: 'PAID', order: cached });
      return;
    }

    const bodyStr = JSON.stringify({ merchantTradeNo });
    const headers = buildBinancePayHeaders(bodyStr);
    if (!headers) {
      res.status(503).json({ needsConfig: true, error: 'Binance Pay credentials not configured.' });
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    try {
      const apiRes = await fetch(`${getBinancePayBaseUrl()}/binancepay/openapi/v2/order/query`, {
        method: 'POST',
        headers,
        body: bodyStr,
        signal: controller.signal,
      });
      const json = (await apiRes.json()) as {
        status?: string;
        data?: { status?: string; orderAmount?: string; currency?: string; transactionId?: string };
      };
      const remoteStatus = String(json?.data?.status || 'PENDING').toUpperCase();
      if (cached && (remoteStatus === 'PAID' || remoteStatus === 'EXPIRED' || remoteStatus === 'CANCELED')) {
        cached.status = remoteStatus;
        cached.updatedAt = new Date().toISOString();
      }
      res.json({
        ok: true,
        status: remoteStatus,
        merchantTradeNo,
        transactionId: json?.data?.transactionId || '',
        orderAmount: Number(json?.data?.orderAmount || cached?.amount || 0),
        currency: json?.data?.currency || cached?.currency || 'USDT',
      });
    } catch {
      res.status(502).json({ error: 'Could not verify order with Binance Pay.' });
    } finally {
      clearTimeout(timer);
    }
  });

  // ── On-Chain Blockchain Deposit Auto-Detection & Verification ──────────────
  const usedOnchainTxIds = new Set<string>();
  const ONCHAIN_TOKEN_CONTRACTS: Record<string, Record<string, { address: string; decimals: number }>> = {
    TRC20: {
      USDT: { address: 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t', decimals: 6 },
      USDC: { address: 'TEkxiTehnzSmSe2XqrBj4w32RUN966rdz8', decimals: 6 },
    },
    ERC20: {
      USDT: { address: '0xdac17f958d2ee523a2206206994597c13d831ec7', decimals: 6 },
      USDC: { address: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48', decimals: 6 },
    },
    BEP20: {
      USDT: { address: '0x55d398326f99059ff775485246999027b3197955', decimals: 18 },
      USDC: { address: '0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d', decimals: 18 },
    },
    POLYGON: {
      USDT: { address: '0xc2132d05d31c914a87c6611c10748aeb04b58e8f', decimals: 6 },
      USDC: { address: '0x3c499c542cef5e3811e1192ce70d8cc03d5c3359', decimals: 6 },
    },
    ARBITRUM: {
      USDT: { address: '0xfd086bc7cd5c481dcc9c85ebe478a1c0b69fcbb9', decimals: 6 },
      USDC: { address: '0xaf88d065e77c8cc2239327c5edb3a432268e5831', decimals: 6 },
    },
    OPTIMISM: {
      USDT: { address: '0x94b008aa00579c1307b0ef2c499ad98a8ce58e58', decimals: 6 },
      USDC: { address: '0x0b2c639c533813f4aa9d7837caf62653d097ff85', decimals: 6 },
    },
  };
  const EVM_RPC_URLS: Record<string, string> = {
    ERC20: 'https://cloudflare-eth.com',
    BEP20: 'https://bsc-dataseed.binance.org',
    POLYGON: 'https://polygon-rpc.com',
    ARBITRUM: 'https://arb1.arbitrum.io/rpc',
    OPTIMISM: 'https://mainnet.optimism.io',
  };
  const ERC20_TRANSFER_TOPIC = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';

  const checkOnchainSchema = z.object({
    address: z.string().trim().min(10).max(160),
    network: z.string().trim().toUpperCase().min(2).max(24),
    token: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{2,10}$/).default('USDT'),
    txHash: z.string().trim().max(160).optional(),
    sinceMs: z.number().int().positive().optional(),
    expectedMinAmount: z.number().positive().max(10_000_000).optional(),
  });

  function signOnchainProof(payload: {
    txHash: string;
    token: string;
    network: string;
    amount: number;
    toAddress: string;
    uid: string;
    source: string;
    verifiedAtMs: number;
  }): string {
    const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
    return `${body}.${hmacHex(RATE_LOCK_SECRET, body)}`;
  }

  async function fetchJsonWithTimeout(url: string, init: RequestInit = {}, timeoutMs = 8000): Promise<unknown> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const r = await fetch(url, { ...init, signal: controller.signal });
      if (!r.ok) return null;
      return await r.json();
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  app.post('/api/crypto/check-onchain-deposit', async (req, res) => {
    const ip = parseClientIp(req);
    if (hitRateLimit(`onchain_check:${ip}`, 25, 60_000)) {
      res.status(429).json({ error: 'Too many blockchain checks. Please wait a moment.' });
      return;
    }
    const caller = await resolveAuthCaller(req);
    if (!caller) {
      res.status(401).json({ error: 'Sign in required to check and credit crypto deposits.' });
      return;
    }
    const parsed = checkOnchainSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid receiving address, network, or token.' });
      return;
    }

    const { address, network, token } = parsed.data;
    const rawTxHash = (parsed.data.txHash || '').trim();
    const wantedTxLower = rawTxHash.toLowerCase();
    const sinceMs = parsed.data.sinceMs || Date.now() - 24 * 60 * 60 * 1000;
    const expectedMin = parsed.data.expectedMinAmount || 0;

    let detected: {
      txHash: string;
      amount: number;
      confirmations: number;
      status: 'CONFIRMED' | 'PENDING';
      blockTimestamp: number;
      source: string;
    } | null = null;

    // 1) TRON (TRC20 USDT / USDC or native TRX) via public TronGrid API
    if (network === 'TRC20' && /^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(address)) {
      if (token === 'TRX') {
        const data = (await fetchJsonWithTimeout(
          `https://api.trongrid.io/v1/accounts/${encodeURIComponent(address)}/transactions?only_confirmed=true&limit=25`
        )) as {
          data?: Array<{
            txID?: string;
            block_timestamp?: number;
            ret?: Array<{ contractRet?: string }>;
            raw_data?: {
              contract?: Array<{
                type?: string;
                parameter?: { value?: { amount?: number; to_address?: string } };
              }>;
            };
          }>;
        } | null;
        const rows = Array.isArray(data?.data) ? data.data : [];
        for (const row of rows) {
          const txId = String(row.txID || '');
          if (!txId || row.ret?.[0]?.contractRet !== 'SUCCESS') continue;
          const norm = normalizeTrxId(txId);
          if (usedOnchainTxIds.has(norm)) continue;
          if (wantedTxLower && txId.toLowerCase() !== wantedTxLower) continue;
          const ts = Number(row.block_timestamp || 0);
          if (!wantedTxLower && ts < sinceMs) continue;
          const c = row.raw_data?.contract?.[0];
          if (c?.type !== 'TransferContract') continue;
          const amt = Number(c.parameter?.value?.amount || 0) / 1_000_000;
          if (amt <= 0 || (expectedMin > 0 && amt + 0.0001 < expectedMin)) continue;
          detected = { txHash: txId, amount: amt, confirmations: 19, status: 'CONFIRMED', blockTimestamp: ts, source: 'TRONGRID_TRX' };
          break;
        }
      } else {
        const contractMeta = ONCHAIN_TOKEN_CONTRACTS.TRC20[token];
        if (contractMeta) {
          const data = (await fetchJsonWithTimeout(
            `https://api.trongrid.io/v1/accounts/${encodeURIComponent(address)}/transactions/trc20?only_confirmed=true&only_to=true&limit=25&contract_address=${encodeURIComponent(contractMeta.address)}`
          )) as {
            data?: Array<{
              transaction_id?: string;
              block_timestamp?: number;
              to?: string;
              value?: string;
              token_info?: { decimals?: number; symbol?: string };
            }>;
          } | null;
          const rows = Array.isArray(data?.data) ? data.data : [];
          for (const row of rows) {
            const txId = String(row.transaction_id || '');
            if (!txId) continue;
            if (String(row.to || '') !== address) continue;
            const norm = normalizeTrxId(txId);
            if (usedOnchainTxIds.has(norm)) continue;
            if (wantedTxLower && txId.toLowerCase() !== wantedTxLower) continue;
            const ts = Number(row.block_timestamp || 0);
            if (!wantedTxLower && ts < sinceMs) continue;
            const decimals = Number(row.token_info?.decimals ?? contractMeta.decimals);
            const amt = Number(BigInt(row.value || '0')) / Math.pow(10, decimals);
            if (amt <= 0 || (expectedMin > 0 && amt + 0.0001 < expectedMin)) continue;
            detected = {
              txHash: txId,
              amount: Number(amt.toFixed(6)),
              confirmations: 19,
              status: 'CONFIRMED',
              blockTimestamp: ts,
              source: 'TRONGRID_TRC20',
            };
            break;
          }
        }
      }
    }

    // 2) Bitcoin (BTC) via public Blockstream API
    if (!detected && network === 'BTC' && /^(bc1|[13])[a-zA-HJ-NP-Z0-9]{25,62}$/.test(address)) {
      const txs = (await fetchJsonWithTimeout(
        `https://blockstream.info/api/address/${encodeURIComponent(address)}/txs`
      )) as Array<{
        txid?: string;
        status?: { confirmed?: boolean; block_time?: number };
        vout?: Array<{ scriptpubkey_address?: string; value?: number }>;
      }> | null;
      if (Array.isArray(txs)) {
        for (const tx of txs) {
          const txId = String(tx.txid || '');
          if (!txId) continue;
          const norm = normalizeTrxId(txId);
          if (usedOnchainTxIds.has(norm)) continue;
          if (wantedTxLower && txId.toLowerCase() !== wantedTxLower) continue;
          const blockMs = tx.status?.block_time ? tx.status.block_time * 1000 : Date.now();
          if (!wantedTxLower && blockMs < sinceMs) continue;
          const receivedSats = (tx.vout || [])
            .filter((o) => o.scriptpubkey_address === address)
            .reduce((sum, o) => sum + Number(o.value || 0), 0);
          const amt = receivedSats / 100_000_000;
          if (amt <= 0 || (expectedMin > 0 && amt + 0.00000001 < expectedMin)) continue;
          detected = {
            txHash: txId,
            amount: Number(amt.toFixed(8)),
            confirmations: tx.status?.confirmed ? 2 : 0,
            status: tx.status?.confirmed ? 'CONFIRMED' : 'PENDING',
            blockTimestamp: blockMs,
            source: 'BLOCKSTREAM_BTC',
          };
          break;
        }
      }
    }

    // 3) EVM chains (BEP20 / ERC20 / POLYGON / ARBITRUM / OPTIMISM) via public JSON-RPC receipt check
    if (
      !detected &&
      EVM_RPC_URLS[network] &&
      /^0x[a-fA-F0-9]{40}$/.test(address) &&
      /^0x[a-fA-F0-9]{64}$/.test(rawTxHash)
    ) {
      const rpcUrl = EVM_RPC_URLS[network];
      const norm = normalizeTrxId(rawTxHash);
      if (!usedOnchainTxIds.has(norm)) {
        const receiptRes = (await fetchJsonWithTimeout(rpcUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_getTransactionReceipt', params: [rawTxHash] }),
        })) as {
          result?: {
            status?: string;
            to?: string;
            logs?: Array<{ address?: string; topics?: string[]; data?: string }>;
          } | null;
        } | null;
        const receipt = receiptRes?.result;
        if (receipt && receipt.status === '0x1') {
          const contractMeta = ONCHAIN_TOKEN_CONTRACTS[network]?.[token];
          const paddedTo = address.toLowerCase().slice(2).padStart(64, '0');
          if (contractMeta && Array.isArray(receipt.logs)) {
            const matchLog = receipt.logs.find(
              (l) =>
                String(l.address || '').toLowerCase() === contractMeta.address.toLowerCase() &&
                Array.isArray(l.topics) &&
                l.topics[0]?.toLowerCase() === ERC20_TRANSFER_TOPIC &&
                l.topics[2]?.toLowerCase().endsWith(paddedTo)
            );
            if (matchLog && matchLog.data) {
              const rawVal = BigInt(matchLog.data);
              const amt = Number(rawVal) / Math.pow(10, contractMeta.decimals);
              if (amt > 0 && (expectedMin <= 0 || amt + 0.0001 >= expectedMin)) {
                detected = {
                  txHash: rawTxHash,
                  amount: Number(amt.toFixed(6)),
                  confirmations: 12,
                  status: 'CONFIRMED',
                  blockTimestamp: Date.now(),
                  source: `EVM_RPC_${network}`,
                };
              }
            }
          } else if (token === 'ETH' || token === 'BNB') {
            const txRes = (await fetchJsonWithTimeout(rpcUrl, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'eth_getTransactionByHash', params: [rawTxHash] }),
            })) as { result?: { to?: string; value?: string } | null } | null;
            const txObj = txRes?.result;
            if (txObj && String(txObj.to || '').toLowerCase() === address.toLowerCase() && txObj.value) {
              const amt = Number(BigInt(txObj.value)) / 1e18;
              if (amt > 0 && (expectedMin <= 0 || amt + 0.00001 >= expectedMin)) {
                detected = {
                  txHash: rawTxHash,
                  amount: Number(amt.toFixed(8)),
                  confirmations: 12,
                  status: 'CONFIRMED',
                  blockTimestamp: Date.now(),
                  source: `EVM_RPC_${network}_NATIVE`,
                };
              }
            }
          }
        }
      }
    }

    // 4) Binance Spot API fallback (covers Binance exchange deposit addresses across all networks)
    if (!detected) {
      const apiKey = process.env.BINANCE_API_KEY?.trim();
      const apiSecret = process.env.BINANCE_API_SECRET?.trim();
      if (apiKey && apiSecret) {
        const timestamp = Date.now();
        const qs = `coin=${encodeURIComponent(token)}&limit=50&timestamp=${timestamp}`;
        const sig = hmacHex(apiSecret, qs);
        const list = (await fetchJsonWithTimeout(
          `${getBinanceSpotBaseUrl()}/sapi/v1/capital/deposit/hisrec?${qs}&signature=${sig}`,
          { headers: { 'X-MBX-APIKEY': apiKey } }
        )) as Array<{
          txId?: string;
          amount?: string;
          coin?: string;
          network?: string;
          status?: number;
          insertTime?: number;
          address?: string;
        }> | null;
        if (Array.isArray(list)) {
          for (const d of list) {
            const txId = String(d.txId || '');
            if (!txId || d.status !== 1) continue;
            const norm = normalizeTrxId(txId);
            if (usedOnchainTxIds.has(norm) || usedBinanceTxIds.has(norm)) continue;
            if (wantedTxLower && !txId.toLowerCase().includes(wantedTxLower)) continue;
            const ts = Number(d.insertTime || 0);
            if (!wantedTxLower && ts < sinceMs) continue;
            if (d.address && d.address.trim().toLowerCase() !== address.toLowerCase() && !wantedTxLower) continue;
            const amt = Number(d.amount || 0);
            if (amt <= 0 || (expectedMin > 0 && amt + 0.0001 < expectedMin)) continue;
            detected = {
              txHash: txId,
              amount: amt,
              confirmations: 12,
              status: 'CONFIRMED',
              blockTimestamp: ts,
              source: 'BINANCE_SPOT',
            };
            break;
          }
        }
      }
    }

    if (!detected) {
      const hint =
        EVM_RPC_URLS[network] && !/^0x[a-fA-F0-9]{64}$/.test(rawTxHash)
          ? `Paste your ${network} transaction hash (0x...) to verify immediately on-chain.`
          : 'No new confirmed incoming transfer detected yet on the blockchain. Please wait a few confirmations and retry.';
      res.json({ found: false, message: hint });
      return;
    }

    if (detected.status !== 'CONFIRMED') {
      res.json({
        found: true,
        status: 'PENDING',
        deposit: {
          txHash: detected.txHash,
          token,
          network,
          amount: detected.amount,
          confirmations: detected.confirmations,
          toAddress: address,
          source: detected.source,
          blockTimestamp: detected.blockTimestamp,
        },
        message: 'Transfer detected on-chain and waiting for confirmations before crediting.',
      });
      return;
    }

    const proofToken = signOnchainProof({
      txHash: detected.txHash,
      token,
      network,
      amount: detected.amount,
      toAddress: address,
      uid: caller.uid,
      source: detected.source,
      verifiedAtMs: Date.now(),
    });

    res.json({
      found: true,
      status: 'CONFIRMED',
      deposit: {
        txHash: detected.txHash,
        token,
        network,
        amount: detected.amount,
        confirmations: detected.confirmations,
        toAddress: address,
        source: detected.source,
        blockTimestamp: detected.blockTimestamp,
      },
      proofToken,
    });
  });

  app.post('/api/crypto/confirm-proof', async (req, res) => {
    const caller = await resolveAuthCaller(req);
    if (!caller) {
      res.status(401).json({ valid: false, error: 'Sign in required.' });
      return;
    }
    const proofToken = String(req.body?.proofToken || '').trim();
    const parts = proofToken.split('.');
    if (parts.length !== 2) {
      res.status(400).json({ valid: false, error: 'Malformed proof token.' });
      return;
    }
    const [body, sig] = parts;
    const expectedSig = hmacHex(RATE_LOCK_SECRET, body);
    const sigBuf = Buffer.from(sig, 'utf8');
    const expBuf = Buffer.from(expectedSig, 'utf8');
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      res.status(403).json({ valid: false, error: 'Invalid blockchain proof signature.' });
      return;
    }
    try {
      const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as {
        txHash: string;
        token: string;
        network: string;
        amount: number;
        toAddress: string;
        uid: string;
        source: string;
        verifiedAtMs: number;
      };
      if (payload.uid !== caller.uid) {
        res.status(403).json({ valid: false, error: 'Proof belongs to another account.' });
        return;
      }
      if (Date.now() - payload.verifiedAtMs > 15 * 60_000) {
        res.status(410).json({ valid: false, error: 'Blockchain proof expired. Re-check the transfer.' });
        return;
      }
      const norm = normalizeTrxId(payload.txHash);
      if (usedOnchainTxIds.has(norm)) {
        res.status(409).json({ valid: false, error: 'This blockchain transaction has already been credited.' });
        return;
      }
      usedOnchainTxIds.add(norm);
      usedBinanceTxIds.add(norm);
      res.json({ valid: true, payload });
    } catch {
      res.status(400).json({ valid: false, error: 'Could not decode blockchain proof.' });
    }
  });

  // Binance Pay Webhook receiver (verifies HMAC-SHA512 signature over timestamp\nnonce\nrawBody\n)
  app.post('/api/webhooks/binance-pay', (req, res) => {
    const secret = process.env.BINANCE_PAY_SECRET_KEY?.trim();
    if (!secret) {
      res.status(503).json({ returnCode: 'FAIL', returnMessage: 'BINANCE_PAY_SECRET_KEY not configured' });
      return;
    }
    const tsHeader = String(req.headers['binancepay-timestamp'] || '');
    const nonceHeader = String(req.headers['binancepay-nonce'] || '');
    const sigHeader = String(req.headers['binancepay-signature'] || '').toUpperCase();
    const rawBody = (req as express.Request & { rawBody?: string }).rawBody || JSON.stringify(req.body || {});
    if (!tsHeader || !nonceHeader || !sigHeader) {
      res.status(401).json({ returnCode: 'FAIL', returnMessage: 'Missing signature headers' });
      return;
    }
    const expected = hmacSha512Hex(secret, `${tsHeader}\n${nonceHeader}\n${rawBody}\n`).toUpperCase();
    if (!safeEqualText(sigHeader, expected)) {
      res.status(401).json({ returnCode: 'FAIL', returnMessage: 'Invalid signature' });
      return;
    }
    try {
      const bizStatus = String(req.body?.bizStatus || '');
      const dataObj = typeof req.body?.data === 'string' ? JSON.parse(req.body.data) : req.body?.data || {};
      const tradeNo = String(dataObj?.merchantTradeNo || '');
      if (tradeNo && bizStatus === 'PAY_SUCCESS') {
        const prev = binancePayOrders.get(tradeNo);
        binancePayOrders.set(tradeNo, {
          merchantTradeNo: tradeNo,
          prepayId: prev?.prepayId,
          status: 'PAID',
          amount: Number(dataObj?.orderAmount || prev?.amount || 0),
          currency: String(dataObj?.currency || prev?.currency || 'USDT'),
          uid: prev?.uid || '',
          updatedAt: new Date().toISOString(),
        });
      }
      res.json({ returnCode: 'SUCCESS', returnMessage: null });
    } catch {
      res.status(400).json({ returnCode: 'FAIL', returnMessage: 'Malformed webhook payload' });
    }
  });

  // Backend service overview endpoint
  app.get('/api/status', (_req, res) => {
    res.json({
      app: 'Earning Pool',
      status: 'running',
      serverNowMs: Date.now(),
      emailOtpConfigured: Boolean(process.env.RESEND_API_KEY?.trim()),
      adminPasswordConfigured: Boolean(process.env.ADMIN_PASSWORD?.trim() || claimedAdminPassword),
      binanceSpotConfigured: Boolean(process.env.BINANCE_API_KEY?.trim() && process.env.BINANCE_API_SECRET?.trim()),
      binancePayConfigured: Boolean(process.env.BINANCE_PAY_API_KEY?.trim() && process.env.BINANCE_PAY_SECRET_KEY?.trim()),
      smsWebhookConfigured: Boolean(process.env.SMS_WEBHOOK_SECRET?.trim()),
      rateCacheTtlMs: RATE_CACHE_TTL_MS,
      services: [
        'GET /api/time',
        'GET /api/telemetry/context',
        'GET /api/market/usdt-rates',
        'GET /api/rates/locked',
        'GET /api/rates/admin',
        'POST /api/rates/admin-override',
        'POST /api/webhooks/sms',
        'GET /api/webhooks/sms/queue',
        'POST /api/webhooks/sms/mark-used',
        'GET /api/binance/status',
        'POST /api/binance/verify-txid',
        'GET /api/binance/recent-deposits',
        'POST /api/binance/pay/create-order',
        'POST /api/binance/pay/query-order',
        'POST /api/webhooks/binance-pay',
        'POST /api/fairness/commit',
        'POST /api/fairness/reveal',
        'POST /api/deposit/sign-webhook',
        'POST /api/deposit/verify-webhook',
        'POST /api/auth/email/send-code',
        'POST /api/auth/email/verify-code',
        'GET /api/auth/admin/status',
        'POST /api/auth/admin/setup',
        'POST /api/auth/admin/login',
        'POST /api/auth/admin/change-password',
        'GET /api/auth/session',
        'POST /api/auth/logout',
        'GET /api/audio/config',
        'POST /api/audio/config',
        'POST /api/audio/upload',
        'DELETE /api/audio/slot/:slot',
        'GET /api/audio/files/:filename',
      ],
    });
  });

  // ---------------------------------------------------------------------------
  // Custom Audio & Music Integration Endpoints (Admin upload, public playback)
  // ---------------------------------------------------------------------------
  const AUDIO_SLOTS = [
    'openingMusic',
    'backgroundMusic',
    'uiClick',
    'joinSeat',
    'roundLock',
    'countdown',
    'spinStart',
    'winnerAnnouncement',
    'winnerFanfare',
    'otherWinner',
    'coinsFly',
    'coinsArrive',
    'newRound',
  ] as const;
  type ServerAudioSlotKey = (typeof AUDIO_SLOTS)[number];

  interface ServerAudioSlotConfig {
    slot: ServerAudioSlotKey;
    url: string;
    fileName?: string;
    mimeType?: string;
    volume: number;
    enabled: boolean;
    loop: boolean;
    updatedAt: string;
  }

  interface ServerCountdownAudioConfig {
    enabled: boolean;
    thresholdSec: number;
    heartbeatEnabled: boolean;
    bellEnabled: boolean;
    heartbeatVolume: number;
    bellVolume: number;
    style: 'heartbeat_bell' | 'intense_heartbeat' | 'classic_bell';
    bpmStart: number;
    bpmEnd: number;
    updatedAt: string;
  }

  interface ServerAudioGlobalConfig {
    slots: Record<ServerAudioSlotKey, ServerAudioSlotConfig>;
    countdownConfig: ServerCountdownAudioConfig;
    updatedAt: string;
  }

  const AUDIO_DATA_DIR = path.resolve(__dirname, 'data');
  const AUDIO_UPLOADS_DIR = path.resolve(AUDIO_DATA_DIR, 'audio-uploads');
  const AUDIO_CONFIG_FILE = path.resolve(AUDIO_DATA_DIR, 'audio-config.json');
  const AUDIO_MAX_BYTES = 8 * 1024 * 1024; // 8 MB max per track

  const EXT_TO_MIME: Record<string, string> = {
    '.mp3': 'audio/mpeg',
    '.wav': 'audio/wav',
    '.ogg': 'audio/ogg',
    '.webm': 'audio/webm',
    '.m4a': 'audio/mp4',
    '.aac': 'audio/aac',
    '.flac': 'audio/flac',
  };

  const MIME_TO_EXT: Record<string, string> = {
    'audio/mpeg': '.mp3',
    'audio/mp3': '.mp3',
    'audio/wav': '.wav',
    'audio/x-wav': '.wav',
    'audio/wave': '.wav',
    'audio/ogg': '.ogg',
    'audio/webm': '.webm',
    'audio/mp4': '.m4a',
    'audio/x-m4a': '.m4a',
    'audio/aac': '.aac',
    'audio/flac': '.flac',
  };

  function ensureAudioDirs(): void {
    try {
      fs.mkdirSync(AUDIO_UPLOADS_DIR, { recursive: true });
    } catch {
      // ignore if read-only fs
    }
  }

  function buildDefaultCountdownConfig(now = new Date().toISOString()): ServerCountdownAudioConfig {
    return {
      enabled: true,
      thresholdSec: 5, // First 15s: Bell only; final 5s: Bell + Heartbeat synchronized
      heartbeatEnabled: true,
      bellEnabled: true,
      heartbeatVolume: 0.92,
      bellVolume: 0.78,
      style: 'heartbeat_bell',
      bpmStart: 68,
      bpmEnd: 132,
      updatedAt: now,
    };
  }

  function buildDefaultAudioConfig(): ServerAudioGlobalConfig {
    const now = new Date().toISOString();
    const slots = {} as Record<ServerAudioSlotKey, ServerAudioSlotConfig>;
    for (const slot of AUDIO_SLOTS) {
      slots[slot] = {
        slot,
        url: '',
        volume: slot === 'backgroundMusic' ? 0.55 : 0.85,
        enabled: true,
        loop: slot === 'backgroundMusic',
        updatedAt: now,
      };
    }
    return { slots, countdownConfig: buildDefaultCountdownConfig(now), updatedAt: now };
  }

  function loadAudioConfig(): ServerAudioGlobalConfig {
    ensureAudioDirs();
    const base = buildDefaultAudioConfig();
    try {
      if (fs.existsSync(AUDIO_CONFIG_FILE)) {
        const parsed = JSON.parse(fs.readFileSync(AUDIO_CONFIG_FILE, 'utf8')) as Partial<ServerAudioGlobalConfig>;
        if (parsed?.slots && typeof parsed.slots === 'object') {
          for (const slot of AUDIO_SLOTS) {
            const item = parsed.slots[slot];
            if (item && typeof item === 'object') {
              base.slots[slot] = {
                slot,
                url: typeof item.url === 'string' ? item.url : '',
                ...(typeof item.fileName === 'string' ? { fileName: item.fileName } : {}),
                ...(typeof item.mimeType === 'string' ? { mimeType: item.mimeType } : {}),
                volume: typeof item.volume === 'number' && Number.isFinite(item.volume) ? Math.max(0, Math.min(1, item.volume)) : base.slots[slot].volume,
                enabled: typeof item.enabled === 'boolean' ? item.enabled : true,
                loop: slot === 'backgroundMusic',
                updatedAt: typeof item.updatedAt === 'string' ? item.updatedAt : base.updatedAt,
              };
            }
          }
          if (typeof parsed.updatedAt === 'string') base.updatedAt = parsed.updatedAt;
        }
        const cc = parsed?.countdownConfig;
        if (cc && typeof cc === 'object') {
          const validStyles = ['heartbeat_bell', 'intense_heartbeat', 'classic_bell'] as const;
          const styleVal = (validStyles as readonly string[]).includes(String(cc.style))
            ? (cc.style as ServerCountdownAudioConfig['style'])
            : 'heartbeat_bell';
          base.countdownConfig = {
            enabled: typeof cc.enabled === 'boolean' ? cc.enabled : true,
            thresholdSec:
              typeof cc.thresholdSec === 'number' && Number.isFinite(cc.thresholdSec)
                ? Math.max(1, Math.min(20, Math.round(cc.thresholdSec)))
                : 5,
            heartbeatEnabled: typeof cc.heartbeatEnabled === 'boolean' ? cc.heartbeatEnabled : true,
            bellEnabled: typeof cc.bellEnabled === 'boolean' ? cc.bellEnabled : true,
            heartbeatVolume:
              typeof cc.heartbeatVolume === 'number' && Number.isFinite(cc.heartbeatVolume)
                ? Math.max(0, Math.min(1, cc.heartbeatVolume))
                : 0.92,
            bellVolume:
              typeof cc.bellVolume === 'number' && Number.isFinite(cc.bellVolume)
                ? Math.max(0, Math.min(1, cc.bellVolume))
                : 0.72,
            style: styleVal,
            bpmStart:
              typeof cc.bpmStart === 'number' && Number.isFinite(cc.bpmStart)
                ? Math.max(50, Math.min(120, Math.round(cc.bpmStart)))
                : 68,
            bpmEnd:
              typeof cc.bpmEnd === 'number' && Number.isFinite(cc.bpmEnd)
                ? Math.max(80, Math.min(180, Math.round(cc.bpmEnd)))
                : 132,
            updatedAt: typeof cc.updatedAt === 'string' ? cc.updatedAt : base.updatedAt,
          };
        }
      }
    } catch {
      // return defaults if file corrupt
    }
    return base;
  }

  function saveAudioConfig(cfg: ServerAudioGlobalConfig): void {
    ensureAudioDirs();
    fs.writeFileSync(AUDIO_CONFIG_FILE, JSON.stringify(cfg, null, 2), 'utf8');
    broadcastRealtimeEvent('audio');
  }

  function removeLocalUploadedFileIfOwned(urlStr: string): void {
    const prefix = '/api/audio/files/';
    if (!urlStr || !urlStr.startsWith(prefix)) return;
    const fname = urlStr.slice(prefix.length);
    if (!/^[a-zA-Z0-9_-]+\.(mp3|wav|ogg|webm|m4a|aac|flac)$/.test(fname)) return;
    const target = path.resolve(AUDIO_UPLOADS_DIR, fname);
    if (!target.startsWith(AUDIO_UPLOADS_DIR + path.sep)) return;
    try {
      if (fs.existsSync(target)) fs.unlinkSync(target);
    } catch {
      // ignore cleanup error
    }
  }

  function isValidAudioUrl(raw: string): boolean {
    if (raw === '') return true;
    if (raw.startsWith('/api/audio/files/')) {
      const fname = raw.slice('/api/audio/files/'.length);
      return /^[a-zA-Z0-9_-]+\.(mp3|wav|ogg|webm|m4a|aac|flac)$/.test(fname);
    }
    try {
      const u = new URL(raw);
      return u.protocol === 'https:';
    } catch {
      return false;
    }
  }

  const audioConfigPatchSchema = z.object({
    slot: z.enum(AUDIO_SLOTS),
    url: z.string().max(600).optional(),
    fileName: z.string().max(160).optional(),
    volume: z.number().min(0).max(1).optional(),
    enabled: z.boolean().optional(),
  });

  app.get('/api/audio/config', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json(loadAudioConfig());
  });

  app.post('/api/audio/config', async (req, res) => {
    const caller = await resolveAuthCaller(req);
    if (!caller) {
      res.status(401).json({ error: 'Admin session expired or missing. Please sign in again.' });
      return;
    }
    if (!callerHasPermission(caller, 'manage_music')) {
      res.status(403).json({ error: 'Admin authorization required.' });
      return;
    }
    const parsed = audioConfigPatchSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid audio configuration payload.' });
      return;
    }
    const { slot, url, fileName, volume, enabled } = parsed.data;
    if (url !== undefined && !isValidAudioUrl(url.trim())) {
      res.status(400).json({ error: 'Audio URL must be a valid https:// link or uploaded file.' });
      return;
    }

    const cfg = loadAudioConfig();
    const cur = cfg.slots[slot];
    const now = new Date().toISOString();

    if (url !== undefined) {
      const nextUrl = url.trim();
      if (cur.url !== nextUrl && cur.url.startsWith('/api/audio/files/')) {
        removeLocalUploadedFileIfOwned(cur.url);
      }
      cur.url = nextUrl;
      if (!nextUrl) {
        delete cur.fileName;
        delete cur.mimeType;
      } else if (fileName) {
        cur.fileName = fileName.slice(0, 140);
      } else if (nextUrl.startsWith('https://')) {
        cur.fileName = nextUrl.split('/').pop()?.split('?')[0]?.slice(0, 120) || 'External Audio';
      }
    }
    if (volume !== undefined) cur.volume = volume;
    if (enabled !== undefined) cur.enabled = enabled;
    cur.updatedAt = now;
    cfg.updatedAt = now;

    try {
      saveAudioConfig(cfg);
      res.json(cfg);
    } catch {
      res.status(500).json({ error: 'Failed to persist audio configuration.' });
    }
  });

  const countdownAudioPatchSchema = z.object({
    enabled: z.boolean().optional(),
    thresholdSec: z.number().int().min(1).max(20).optional(),
    heartbeatEnabled: z.boolean().optional(),
    bellEnabled: z.boolean().optional(),
    heartbeatVolume: z.number().min(0).max(1).optional(),
    bellVolume: z.number().min(0).max(1).optional(),
    style: z.enum(['heartbeat_bell', 'intense_heartbeat', 'classic_bell']).optional(),
    bpmStart: z.number().int().min(50).max(120).optional(),
    bpmEnd: z.number().int().min(80).max(180).optional(),
  });

  app.post('/api/audio/countdown-config', async (req, res) => {
    const caller = await resolveAuthCaller(req);
    if (!caller) {
      res.status(401).json({ error: 'Admin session expired or missing. Please sign in again.' });
      return;
    }
    if (!callerHasPermission(caller, 'manage_music')) {
      res.status(403).json({ error: 'Admin authorization required.' });
      return;
    }
    const parsed = countdownAudioPatchSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid countdown audio configuration.' });
      return;
    }
    const cfg = loadAudioConfig();
    const now = new Date().toISOString();
    cfg.countdownConfig = {
      ...cfg.countdownConfig,
      ...parsed.data,
      updatedAt: now,
    };
    cfg.updatedAt = now;
    try {
      saveAudioConfig(cfg);
      res.json(cfg);
    } catch {
      res.status(500).json({ error: 'Failed to save countdown audio settings.' });
    }
  });

  // Safe TTS audio proxy fallback for Android APK WebView / iOS WKWebView when speechSynthesis voices fail
  const TTS_LANG_ALLOWLIST: Record<string, string> = {
    en: 'en',
    bn: 'bn',
    hi: 'hi',
    ar: 'ar',
    ur: 'ur',
    es: 'es',
    fr: 'fr',
    de: 'de',
    pt: 'pt',
    ru: 'ru',
    zh: 'zh-CN',
    ja: 'ja',
    ko: 'ko',
    tr: 'tr',
    id: 'id',
    ms: 'ms',
    th: 'th',
    vi: 'vi',
    fil: 'tl',
    it: 'it',
    nl: 'nl',
  };
  const ttsCache = new Map<string, { data: Buffer; ts: number }>();
  const ttsRateByIp = new Map<string, { count: number; resetAt: number }>();

  app.get('/api/tts', async (req, res) => {
    const rawLang = String(req.query.lang || 'en').toLowerCase().split('-')[0].trim();
    const tl = TTS_LANG_ALLOWLIST[rawLang] || 'en';
    const text = String(req.query.text || '').replace(/\s+/g, ' ').trim().slice(0, 180);
    if (!text) {
      res.status(400).json({ error: 'Missing text parameter.' });
      return;
    }

    const ip = req.ip || 'unknown';
    const now = Date.now();
    const rate = ttsRateByIp.get(ip);
    if (!rate || now > rate.resetAt) {
      ttsRateByIp.set(ip, { count: 1, resetAt: now + 60_000 });
    } else {
      rate.count += 1;
      if (rate.count > 24) {
        res.status(429).json({ error: 'Too many TTS requests.' });
        return;
      }
    }

    const cacheKey = `${tl}:${text}`;
    const cached = ttsCache.get(cacheKey);
    if (cached && now - cached.ts < 30 * 60_000) {
      res.setHeader('Content-Type', 'audio/mpeg');
      res.setHeader('Cache-Control', 'public, max-age=1800');
      res.send(cached.data);
      return;
    }

    try {
      const targetUrl = `https://translate.googleapis.com/translate_tts?ie=UTF-8&client=tw-ob&tl=${encodeURIComponent(tl)}&q=${encodeURIComponent(text)}`;
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 3500);
      let upstream: Response;
      try {
        upstream = await fetch(targetUrl, {
          method: 'GET',
          signal: controller.signal,
          headers: {
            'User-Agent': 'Mozilla/5.0',
            Accept: 'audio/mpeg,*/*',
          },
        });
      } finally {
        clearTimeout(timeout);
      }
      if (!upstream.ok) {
        res.status(503).json({ error: 'TTS service unavailable.' });
        return;
      }
      const arr = await upstream.arrayBuffer();
      const buf = Buffer.from(arr);
      if (buf.length < 256 || buf.length > 512 * 1024) {
        res.status(503).json({ error: 'Unexpected TTS audio response.' });
        return;
      }
      if (ttsCache.size >= 60) {
        const oldestKey = ttsCache.keys().next().value;
        if (oldestKey) ttsCache.delete(oldestKey);
      }
      ttsCache.set(cacheKey, { data: buf, ts: now });
      res.setHeader('Content-Type', 'audio/mpeg');
      res.setHeader('Cache-Control', 'public, max-age=1800');
      res.send(buf);
    } catch {
      res.status(503).json({ error: 'TTS service unreachable.' });
    }
  });

  app.post(
    '/api/audio/upload',
    express.raw({
      type: ['audio/*', 'application/octet-stream'],
      limit: `${AUDIO_MAX_BYTES}`,
    }),
    async (req, res) => {
      const caller = await resolveAuthCaller(req);
      if (!caller) {
        res.status(401).json({ error: 'Admin session expired or missing. Please sign in again.' });
        return;
      }
      if (!callerHasPermission(caller, 'manage_music')) {
        res.status(403).json({ error: 'Admin authorization required.' });
        return;
      }
      const slotRaw = String(req.query.slot || '').trim();
      if (!AUDIO_SLOTS.includes(slotRaw as ServerAudioSlotKey)) {
        res.status(400).json({ error: 'Invalid audio slot.' });
        return;
      }
      const slot = slotRaw as ServerAudioSlotKey;
      const bodyBuf = req.body as Buffer;
      if (!Buffer.isBuffer(bodyBuf) || bodyBuf.length === 0) {
        res.status(400).json({ error: 'Empty audio file.' });
        return;
      }
      if (bodyBuf.length > AUDIO_MAX_BYTES) {
        res.status(413).json({ error: 'Audio file exceeds 8 MB limit.' });
        return;
      }

      const rawName = String(req.query.fileName || 'track.mp3').replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120);
      const headerMime = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
      const origExt = path.extname(rawName).toLowerCase();
      const ext = EXT_TO_MIME[origExt] ? origExt : MIME_TO_EXT[headerMime] || '';
      if (!ext || !EXT_TO_MIME[ext]) {
        res.status(400).json({ error: 'Unsupported audio format. Upload MP3, WAV, OGG, M4A, AAC, WebM, or FLAC.' });
        return;
      }
      const mimeType = EXT_TO_MIME[ext];

      ensureAudioDirs();
      const safeName = `${slot}_${Date.now()}_${crypto.randomBytes(4).toString('hex')}${ext}`;
      const destPath = path.resolve(AUDIO_UPLOADS_DIR, safeName);
      if (!destPath.startsWith(AUDIO_UPLOADS_DIR + path.sep)) {
        res.status(400).json({ error: 'Invalid destination path.' });
        return;
      }

      try {
        fs.writeFileSync(destPath, bodyBuf);
        const cfg = loadAudioConfig();
        const cur = cfg.slots[slot];
        if (cur.url.startsWith('/api/audio/files/')) {
          removeLocalUploadedFileIfOwned(cur.url);
        }
        const now = new Date().toISOString();
        const publicUrl = `/api/audio/files/${safeName}`;
        cfg.slots[slot] = {
          slot,
          url: publicUrl,
          fileName: rawName,
          mimeType,
          volume: cur.volume,
          enabled: true,
          loop: slot === 'backgroundMusic',
          updatedAt: now,
        };
        cfg.updatedAt = now;
        saveAudioConfig(cfg);
        res.json({ url: publicUrl, config: cfg });
      } catch {
        res.status(500).json({ error: 'Failed to store uploaded audio file.' });
      }
    }
  );

  app.delete('/api/audio/slot/:slot', async (req, res) => {
    const caller = await resolveAuthCaller(req);
    if (!caller) {
      res.status(401).json({ error: 'Admin session expired or missing. Please sign in again.' });
      return;
    }
    if (!callerHasPermission(caller, 'manage_music')) {
      res.status(403).json({ error: 'Admin authorization required.' });
      return;
    }
    const slotRaw = String(req.params.slot || '').trim();
    if (!AUDIO_SLOTS.includes(slotRaw as ServerAudioSlotKey)) {
      res.status(400).json({ error: 'Invalid audio slot.' });
      return;
    }
    const slot = slotRaw as ServerAudioSlotKey;
    const cfg = loadAudioConfig();
    const cur = cfg.slots[slot];
    if (cur.url.startsWith('/api/audio/files/')) {
      removeLocalUploadedFileIfOwned(cur.url);
    }
    const now = new Date().toISOString();
    cfg.slots[slot] = {
      slot,
      url: '',
      volume: slot === 'backgroundMusic' ? 0.55 : 0.85,
      enabled: true,
      loop: slot === 'backgroundMusic',
      updatedAt: now,
    };
    cfg.updatedAt = now;
    try {
      saveAudioConfig(cfg);
      appendAdminActivityLog({
        actorUid: caller.uid,
        actorEmail: caller.email || caller.uid,
        action: 'AUDIO_SLOT_DELETED',
        targetType: 'CONFIG',
        targetId: slot,
        summary: `Removed custom audio file/URL for slot "${slot}" and reset to default sound.`,
      });
      res.json(cfg);
    } catch {
      res.status(500).json({ error: 'Failed to reset audio slot.' });
    }
  });

  app.get('/api/audio/files/:filename', (req, res) => {
    const fname = String(req.params.filename || '');
    if (!/^[a-zA-Z0-9_-]+\.(mp3|wav|ogg|webm|m4a|aac|flac)$/.test(fname)) {
      res.status(400).json({ error: 'Invalid audio filename.' });
      return;
    }
    const filePath = path.resolve(AUDIO_UPLOADS_DIR, fname);
    if (!filePath.startsWith(AUDIO_UPLOADS_DIR + path.sep) || !fs.existsSync(filePath)) {
      res.status(404).json({ error: 'Audio file not found.' });
      return;
    }
    const ext = path.extname(fname).toLowerCase();
    const contentType = EXT_TO_MIME[ext] || 'application/octet-stream';
    const stat = fs.statSync(filePath);
    const total = stat.size;
    const range = req.headers.range;

    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.setHeader('Content-Type', contentType);

    if (range) {
      const m = /^bytes=(\d*)-(\d*)$/.exec(range);
      if (m) {
        const start = m[1] ? parseInt(m[1], 10) : 0;
        const end = m[2] ? Math.min(total - 1, parseInt(m[2], 10)) : total - 1;
        if (start <= end && start < total) {
          res.status(206);
          res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
          res.setHeader('Content-Length', String(end - start + 1));
          fs.createReadStream(filePath, { start, end }).pipe(res);
          return;
        }
      }
      res.status(416).setHeader('Content-Range', `bytes */${total}`).end();
      return;
    }

    res.setHeader('Content-Length', String(total));
    fs.createReadStream(filePath).pipe(res);
  });

  // ---------------- PLATFORM DATA STORAGE HELPERS ----------------
  const PLATFORM_DATA_DIR = path.resolve(__dirname, 'data');
  const APPEARANCE_FILE = path.join(PLATFORM_DATA_DIR, 'platform-appearance.json');
  const POLICIES_FILE = path.join(PLATFORM_DATA_DIR, 'policies.json');
  const APK_CONFIG_FILE = path.join(PLATFORM_DATA_DIR, 'apk-config.json');
  const REFERRAL_MLM_FILE = path.join(PLATFORM_DATA_DIR, 'referral-mlm.json');
  const MERCHANTS_FILE = path.join(PLATFORM_DATA_DIR, 'merchants.json');
  const AUTH_ACCOUNTS_FILE = path.join(PLATFORM_DATA_DIR, 'auth-accounts.json');
  const NOTIFICATIONS_FILE = path.join(PLATFORM_DATA_DIR, 'notifications-store.json');

  function ensurePlatformDataDir(): void {
    try {
      fs.mkdirSync(PLATFORM_DATA_DIR, { recursive: true });
    } catch {
      // ignore if read-only
    }
  }

  function readJsonFile<T>(filePath: string, fallback: T): T {
    try {
      if (fs.existsSync(filePath)) {
        return JSON.parse(fs.readFileSync(filePath, 'utf8')) as T;
      }
    } catch {
      // return fallback
    }
    return fallback;
  }

  function writeJsonFile(filePath: string, data: unknown): void {
    ensurePlatformDataDir();
    fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf8');
    if (filePath === APPEARANCE_FILE) broadcastRealtimeEvent('appearance');
    else if (filePath === ADMIN_LAYOUT_FILE) broadcastRealtimeEvent('admin_layout');
    else if (filePath === POLICIES_FILE) broadcastRealtimeEvent('policies');
    else if (filePath === APK_CONFIG_FILE) broadcastRealtimeEvent('config');
    else if (filePath === REFERRAL_MLM_FILE) broadcastRealtimeEvent('referrals');
    else if (filePath === MERCHANTS_FILE) broadcastRealtimeEvent('merchants');
    else if (filePath === NOTIFICATIONS_FILE) broadcastRealtimeEvent('notifications');
  }

  // ---------------- CUSTOM THEMES, MARGINS, ROLE TOGGLES & BOARD CHARACTER ----------------
  const CHARACTER_UPLOADS_DIR = path.resolve(PLATFORM_DATA_DIR, 'character-uploads');
  const CHARACTER_IMAGE_MAX_BYTES = 6 * 1024 * 1024;
  const CHARACTER_EXT_TO_MIME: Record<string, string> = {
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.gif': 'image/gif',
  };
  const CHARACTER_MIME_TO_EXT: Record<string, string> = {
    'image/png': '.png',
    'image/jpeg': '.jpg',
    'image/jpg': '.jpg',
    'image/webp': '.webp',
    'image/gif': '.gif',
  };

  function ensureCharacterUploadsDir(): void {
    try {
      fs.mkdirSync(CHARACTER_UPLOADS_DIR, { recursive: true });
    } catch {
      // ignore if read-only
    }
  }

  function removeOwnedCharacterFile(fileUrl: string): boolean {
    if (!fileUrl.startsWith('/api/platform/character/files/')) return false;
    const base = path.basename(fileUrl.slice('/api/platform/character/files/'.length));
    if (!/^[a-zA-Z0-9._-]+$/.test(base)) return false;
    const target = path.resolve(CHARACTER_UPLOADS_DIR, base);
    if (!target.startsWith(CHARACTER_UPLOADS_DIR + path.sep)) return false;
    try {
      if (fs.existsSync(target)) {
        fs.unlinkSync(target);
        return true;
      }
    } catch {
      // ignore unlink errors
    }
    return false;
  }

  function isAllowedCharacterImageUrl(url: string): boolean {
    const trimmed = url.trim();
    if (!trimmed || trimmed.length > 500) return false;
    if (trimmed.startsWith('/api/platform/character/files/')) {
      const base = trimmed.slice('/api/platform/character/files/'.length);
      return /^[a-zA-Z0-9._-]+\.(png|jpe?g|webp|gif)$/i.test(base);
    }
    return /^https:\/\/[^\s]+$/i.test(trimmed);
  }

  const DEFAULT_BOARD_CHARACTER = {
    enabled: true,
    label: 'Pool Host',
    images: [] as string[],
    randomizeImage: false,
    changeIntervalSec: 6,
    animationStyle: 'float' as 'float' | 'bounce' | 'sway' | 'pulse' | 'spin' | 'none',
    showCaption: true,
  };

  const DEFAULT_APPEARANCE = {
    feltTheme: 'emerald' as 'emerald' | 'royal_blue' | 'crimson' | 'imperial_purple' | 'obsidian',
    railTheme: 'walnut_gold' as 'walnut_gold' | 'obsidian_gold' | 'rose_gold' | 'platinum',
    accentHex: '#EAB308',
    boardBackgroundHex: '#060509',
    outerRailPaddingPx: 18,
    innerBezelPaddingPx: 6,
    boardOuterMarginPx: 12,
    buttonGapPx: 14,
    buttonRowGapPx: 14,
    bottomSafeMarginPx: 16,
    profileTopMarginPx: 12,
    roleToggles: {
      adminCustomThemesEnabled: true,
      editorPortalEnabled: true,
      editorCanSetUserBonus: true,
      moderatorPortalEnabled: true,
      moderatorCanSetEditorBonus: true,
      userCanReferUsers: true,
    },
    boardCharacter: DEFAULT_BOARD_CHARACTER,
    updatedAt: new Date().toISOString(),
  };

  const boardCharacterSchema = z.object({
    enabled: z.boolean().optional(),
    label: z.string().max(40).optional(),
    images: z
      .array(z.string().refine(isAllowedCharacterImageUrl, 'Invalid character image URL.'))
      .max(20)
      .optional(),
    randomizeImage: z.boolean().optional(),
    changeIntervalSec: z.number().min(2).max(60).optional(),
    animationStyle: z.enum(['float', 'bounce', 'sway', 'pulse', 'spin', 'none']).optional(),
    showCaption: z.boolean().optional(),
  });

  const appearancePatchSchema = z.object({
    feltTheme: z.enum(['emerald', 'royal_blue', 'crimson', 'imperial_purple', 'obsidian']).optional(),
    railTheme: z.enum(['walnut_gold', 'obsidian_gold', 'rose_gold', 'platinum']).optional(),
    accentHex: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
    boardBackgroundHex: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
    outerRailPaddingPx: z.number().min(8).max(36).optional(),
    innerBezelPaddingPx: z.number().min(2).max(16).optional(),
    boardOuterMarginPx: z.number().min(0).max(40).optional(),
    buttonGapPx: z.number().min(6).max(32).optional(),
    buttonRowGapPx: z.number().min(6).max(32).optional(),
    bottomSafeMarginPx: z.number().min(6).max(48).optional(),
    profileTopMarginPx: z.number().min(0).max(160).optional(),
    roleToggles: z
      .object({
        adminCustomThemesEnabled: z.boolean().optional(),
        editorPortalEnabled: z.boolean().optional(),
        editorCanSetUserBonus: z.boolean().optional(),
        moderatorPortalEnabled: z.boolean().optional(),
        moderatorCanSetEditorBonus: z.boolean().optional(),
        userCanReferUsers: z.boolean().optional(),
      })
      .optional(),
    boardCharacter: boardCharacterSchema.optional(),
  });

  app.get('/api/platform/character/files/:fileName', (req, res) => {
    const fileName = path.basename(String(req.params.fileName || ''));
    const ext = path.extname(fileName).toLowerCase();
    const mime = CHARACTER_EXT_TO_MIME[ext];
    if (!/^[a-zA-Z0-9._-]+$/.test(fileName) || !mime) {
      res.status(404).json({ error: 'Character image not found.' });
      return;
    }
    const filePath = path.resolve(CHARACTER_UPLOADS_DIR, fileName);
    if (!filePath.startsWith(CHARACTER_UPLOADS_DIR + path.sep) || !fs.existsSync(filePath)) {
      res.status(404).json({ error: 'Character image not found.' });
      return;
    }
    res.setHeader('Content-Type', mime);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.sendFile(filePath);
  });

  app.post(
    '/api/platform/character/upload',
    express.raw({
      type: ['image/*', 'application/octet-stream'],
      limit: `${CHARACTER_IMAGE_MAX_BYTES}`,
    }),
    async (req, res) => {
      const caller = await resolveAuthCaller(req);
      if (!caller) {
        res.status(401).json({ error: 'Admin session expired or missing. Please sign in again.' });
        return;
      }
      if (!callerHasPermission(caller, 'manage_themes')) {
        res.status(403).json({ error: 'Admin authorization required to upload character images.' });
        return;
      }
      const bodyBuf = req.body as Buffer;
      if (!Buffer.isBuffer(bodyBuf) || bodyBuf.length === 0) {
        res.status(400).json({ error: 'Empty image file.' });
        return;
      }
      if (bodyBuf.length > CHARACTER_IMAGE_MAX_BYTES) {
        res.status(413).json({ error: 'Image file exceeds 6 MB limit.' });
        return;
      }
      const rawName = String(req.query.fileName || 'character.png')
        .replace(/[^a-zA-Z0-9._-]/g, '_')
        .slice(0, 100);
      const headerMime = String(req.headers['content-type'] || '')
        .split(';')[0]
        .trim()
        .toLowerCase();
      const origExt = path.extname(rawName).toLowerCase();
      const ext = CHARACTER_EXT_TO_MIME[origExt] ? origExt : CHARACTER_MIME_TO_EXT[headerMime] || '';
      if (!ext || !CHARACTER_EXT_TO_MIME[ext]) {
        res.status(400).json({ error: 'Unsupported format. Upload PNG, JPG, WebP, or GIF.' });
        return;
      }
      ensureCharacterUploadsDir();
      const safeName = `char_${Date.now()}_${crypto.randomBytes(4).toString('hex')}${ext}`;
      const destPath = path.resolve(CHARACTER_UPLOADS_DIR, safeName);
      if (!destPath.startsWith(CHARACTER_UPLOADS_DIR + path.sep)) {
        res.status(400).json({ error: 'Invalid file path.' });
        return;
      }
      try {
        fs.writeFileSync(destPath, bodyBuf);
        const publicUrl = `/api/platform/character/files/${safeName}`;
        res.json({ url: publicUrl, fileName: rawName });
      } catch {
        res.status(500).json({ error: 'Failed to store uploaded character image.' });
      }
    }
  );

  app.delete('/api/platform/character/files/:fileName', async (req, res) => {
    const caller = await resolveAuthCaller(req);
    if (!caller) {
      res.status(401).json({ error: 'Admin session expired or missing. Please sign in again.' });
      return;
    }
    if (!callerHasPermission(caller, 'manage_themes')) {
      res.status(403).json({ error: 'Admin authorization required to delete character images.' });
      return;
    }
    const base = path.basename(String(req.params.fileName || ''));
    const removed = removeOwnedCharacterFile(`/api/platform/character/files/${base}`);
    res.json({ ok: true, removed });
  });

  app.get('/api/platform/appearance', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const saved = readJsonFile(APPEARANCE_FILE, DEFAULT_APPEARANCE);
    res.json({
      ...DEFAULT_APPEARANCE,
      ...saved,
      roleToggles: { ...DEFAULT_APPEARANCE.roleToggles, ...(saved.roleToggles || {}) },
      boardCharacter: {
        ...DEFAULT_BOARD_CHARACTER,
        ...(saved.boardCharacter || {}),
        images: Array.isArray(saved.boardCharacter?.images)
          ? saved.boardCharacter.images.filter((u: unknown): u is string => typeof u === 'string' && isAllowedCharacterImageUrl(u))
          : [],
      },
    });
  });

  app.post('/api/platform/appearance', async (req, res) => {
    const caller = await resolveAuthCaller(req);
    if (!caller) {
      res.status(401).json({ error: 'Admin session expired or missing. Please sign in again with your Admin account.' });
      return;
    }
    if (!callerHasPermission(caller, 'manage_themes')) {
      res.status(403).json({ error: 'Admin authorization required to update themes and margins.' });
      return;
    }
    const parsed = appearancePatchSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid theme or margin values.' });
      return;
    }
    const current = readJsonFile(APPEARANCE_FILE, DEFAULT_APPEARANCE);
    const nextCharacter = parsed.data.boardCharacter
      ? {
          ...DEFAULT_BOARD_CHARACTER,
          ...(current.boardCharacter || {}),
          ...parsed.data.boardCharacter,
          images:
            parsed.data.boardCharacter.images !== undefined
              ? parsed.data.boardCharacter.images
              : Array.isArray(current.boardCharacter?.images)
              ? current.boardCharacter.images
              : [],
        }
      : {
          ...DEFAULT_BOARD_CHARACTER,
          ...(current.boardCharacter || {}),
          images: Array.isArray(current.boardCharacter?.images) ? current.boardCharacter.images : [],
        };
    const next = {
      ...DEFAULT_APPEARANCE,
      ...current,
      ...parsed.data,
      roleToggles: {
        ...DEFAULT_APPEARANCE.roleToggles,
        ...(current.roleToggles || {}),
        ...(parsed.data.roleToggles || {}),
      },
      boardCharacter: nextCharacter,
      updatedAt: new Date().toISOString(),
    };
    writeJsonFile(APPEARANCE_FILE, next);
    res.json(next);
  });

  // ---------------- ADMIN BACKEND LAYOUT & ELEMENT CUSTOMIZER ----------------
  const ADMIN_LAYOUT_FILE = path.join(PLATFORM_DATA_DIR, 'admin-layout.json');
  const DEFAULT_ADMIN_LAYOUT_SERVER = {
    contentWidthPct: 96,
    sidePaddingPx: 20,
    sectionGapPx: 20,
    navGapPx: 14,
    navFontSizePx: 13,
    cardRadiusPx: 12,
    cardPaddingPx: 20,
    fontScale: 1,
    bgHex: '#0B1120',
    headerBgHex: '#0F172A',
    headerBorderHex: '#1E293B',
    cardBgHex: '#0F172A',
    textHex: '#F1F5F9',
    accentHex: '#10B981',
    elements: {} as Record<string, {
      widthPct?: number;
      paddingPx?: number;
      borderRadiusPx?: number;
      fontScale?: number;
      bgHex?: string;
      borderHex?: string;
      textHex?: string;
    }>,
    updatedAt: new Date().toISOString(),
  };

  const hexColorOpt = z.string().regex(/^#[0-9a-fA-F]{6}$/).optional();
  const elementStyleSchema = z.object({
    widthPct: z.number().min(30).max(100).optional(),
    paddingPx: z.number().min(4).max(64).optional(),
    borderRadiusPx: z.number().min(0).max(40).optional(),
    fontScale: z.number().min(0.75).max(1.45).optional(),
    bgHex: hexColorOpt,
    borderHex: hexColorOpt,
    textHex: hexColorOpt,
  });

  const adminLayoutSchema = z.object({
    contentWidthPct: z.number().min(50).max(100).optional(),
    sidePaddingPx: z.number().min(8).max(64).optional(),
    sectionGapPx: z.number().min(8).max(56).optional(),
    navGapPx: z.number().min(8).max(36).optional(),
    navFontSizePx: z.number().min(11).max(18).optional(),
    cardRadiusPx: z.number().min(0).max(32).optional(),
    cardPaddingPx: z.number().min(8).max(48).optional(),
    fontScale: z.number().min(0.85).max(1.25).optional(),
    bgHex: hexColorOpt,
    headerBgHex: hexColorOpt,
    headerBorderHex: hexColorOpt,
    cardBgHex: hexColorOpt,
    textHex: hexColorOpt,
    accentHex: hexColorOpt,
    elements: z.record(z.string().max(80), elementStyleSchema).optional(),
  });

  app.get('/api/platform/admin-layout', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const saved = readJsonFile(ADMIN_LAYOUT_FILE, DEFAULT_ADMIN_LAYOUT_SERVER);
    res.json({
      ...DEFAULT_ADMIN_LAYOUT_SERVER,
      ...saved,
      elements: saved.elements && typeof saved.elements === 'object' ? saved.elements : {},
    });
  });

  app.post('/api/platform/admin-layout', async (req, res) => {
    const caller = await resolveAuthCaller(req);
    if (!caller) {
      res.status(401).json({ error: 'Admin session expired or missing. Please sign in again with your Admin account.' });
      return;
    }
    if (!callerHasPermission(caller, 'manage_themes')) {
      res.status(403).json({ error: 'Admin authorization required to save backend layout settings.' });
      return;
    }
    const parsed = adminLayoutSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid admin layout configuration values.' });
      return;
    }
    const current = readJsonFile(ADMIN_LAYOUT_FILE, DEFAULT_ADMIN_LAYOUT_SERVER);
    const d = parsed.data;
    const next = {
      ...DEFAULT_ADMIN_LAYOUT_SERVER,
      ...current,
      ...d,
      elements: d.elements !== undefined ? d.elements : current.elements || {},
      updatedAt: new Date().toISOString(),
    };
    writeJsonFile(ADMIN_LAYOUT_FILE, next);
    res.json(next);
  });

  // ---------------- FORMAL GAME, PRIVACY & MERCHANT POLICIES ----------------
  const DEFAULT_PLATFORM_POLICIES = {
    gamePolicyTitle: 'Earning Pool Game Policy',
    gamePolicyBody:
      '1. Fair Draw Integrity: Every 6-seat pool table locks automatically once all seats are filled and uses a verifiable commit-reveal draw mechanism.\n2. Pool & Main Balance Separation: Players transfer funds (minimum $5) from Main Balance to Pool Balance before joining a slab table. Funds may be returned to Main Balance at any time when not locked in an active round.\n3. Account Eligibility: Every Moderator, Editor, and User account must register with a verified email address, valid phone number, and a password of at least 8 characters or digits.\n4. Referral Hierarchy & Audit Protection: Each role displays its direct parent referral code (Admin -> Moderator -> Editor -> User). User-to-user referrals preserve the complete upstream chain in the protected audit log, which only the Admin can delete.\n5. Responsible Participation: Duplicate accounts, collusion, or automated abuse will result in suspension and forfeiture of unverified bonuses.',
    privacyPolicyBody:
      'We collect only essential account details (username, email address, phone number, and optional payment/KYC records for merchants) to operate accounts, process deposits and withdrawals, verify password resets via 6-digit email codes, and maintain auditable referral chains. Personal information is protected server-side, never sold to third parties, and merchant records are retained for compliance and audit integrity even after an account is closed.',
    merchantPolicyTitle: 'Game Merchant Policy',
    merchantPolicyBody:
      '1. Mandatory KYC & Approval: All Payment Merchants must complete identity verification (KYC) and agree to this policy before processing platform liquidity.\n2. Exclusive Admin Oversight: The Payment Merchant Dashboard is strictly operated by the platform Admin, who may add, verify, reject, reward, or remove merchant accounts.\n3. Account Closure & Data Retention: A merchant may request closure of their account at any time. Upon closure, trading privileges stop immediately, while personal and KYC information remains securely stored in the system for financial audit and dispute resolution.\n4. Rewards & Commissions: Merchant bonus percentages and flat rewards are configured solely by the Admin from the backend.',
    updatedAt: new Date().toISOString(),
    updatedBy: 'SYSTEM',
  };

  const policiesPatchSchema = z.object({
    gamePolicyTitle: z.string().trim().min(3).max(120).optional(),
    gamePolicyBody: z.string().trim().min(10).max(12000).optional(),
    privacyPolicyBody: z.string().trim().min(10).max(12000).optional(),
    merchantPolicyTitle: z.string().trim().min(3).max(120).optional(),
    merchantPolicyBody: z.string().trim().min(10).max(12000).optional(),
  });

  app.get('/api/platform/policies', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const saved = readJsonFile(POLICIES_FILE, DEFAULT_PLATFORM_POLICIES);
    res.json({ ...DEFAULT_PLATFORM_POLICIES, ...saved });
  });

  app.post('/api/platform/policies', async (req, res) => {
    const caller = await resolveAuthCaller(req);
    if (!caller) {
      res.status(401).json({ error: 'Admin session expired or missing. Please sign in again with your Admin account.' });
      return;
    }
    if (!callerHasPermission(caller, 'manage_config')) {
      res.status(403).json({ error: 'Admin authorization required to edit policies.' });
      return;
    }
    const parsed = policiesPatchSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid policy content.' });
      return;
    }
    const cur = readJsonFile(POLICIES_FILE, DEFAULT_PLATFORM_POLICIES);
    const next = {
      ...DEFAULT_PLATFORM_POLICIES,
      ...cur,
      ...parsed.data,
      updatedAt: new Date().toISOString(),
      updatedBy: caller.email || caller.uid,
    };
    writeJsonFile(POLICIES_FILE, next);
    res.json(next);
  });

  // ---------------- ANDROID APK DOWNLOAD LINK CONFIG (ADMIN) ----------------
  interface StoredApkConfig {
    downloadUrl: string;
    versionLabel: string;
    updatedAt: string;
    updatedBy: string;
  }

  const DEFAULT_APK_CONFIG: StoredApkConfig = {
    downloadUrl: '',
    versionLabel: '',
    updatedAt: '',
    updatedBy: 'SYSTEM',
  };

  function isValidApkHttpUrl(raw: string): boolean {
    if (!raw) return true;
    try {
      const parsed = new URL(raw);
      return parsed.protocol === 'https:' || parsed.protocol === 'http:';
    } catch {
      return false;
    }
  }

  function resolveActiveApkTarget(): {
    available: boolean;
    mode: 'admin_url' | 'env_url' | 'file' | 'none';
    url: string;
    fileSizeBytes?: number;
    updatedAt?: string;
    versionLabel: string;
    downloadUrl: string;
    updatedBy: string;
  } {
    const saved = readJsonFile<StoredApkConfig>(APK_CONFIG_FILE, DEFAULT_APK_CONFIG);
    const adminUrl = String(saved.downloadUrl || '').trim();
    const versionLabel = String(saved.versionLabel || '').trim();
    if (adminUrl && isValidApkHttpUrl(adminUrl)) {
      return {
        available: true,
        mode: 'admin_url',
        url: adminUrl,
        updatedAt: saved.updatedAt || undefined,
        versionLabel,
        downloadUrl: adminUrl,
        updatedBy: saved.updatedBy || 'ADMIN',
      };
    }

    const envUrl = String(process.env.APK_DOWNLOAD_URL || '').trim();
    if (envUrl && isValidApkHttpUrl(envUrl)) {
      return {
        available: true,
        mode: 'env_url',
        url: envUrl,
        updatedAt: saved.updatedAt || undefined,
        versionLabel,
        downloadUrl: '',
        updatedBy: saved.updatedBy || 'SYSTEM',
      };
    }

    const candidates = [
      path.resolve(__dirname, 'public', 'download', 'EarningPool.apk'),
      path.resolve(__dirname, 'dist', 'download', 'EarningPool.apk'),
    ];
    const apkPath = candidates.find((candidate) => fs.existsSync(candidate));
    if (apkPath) {
      try {
        const stat = fs.statSync(apkPath);
        if (stat.size > 0) {
          return {
            available: true,
            mode: 'file',
            url: '/download/EarningPool.apk',
            fileSizeBytes: stat.size,
            updatedAt: stat.mtime.toISOString(),
            versionLabel,
            downloadUrl: '',
            updatedBy: saved.updatedBy || 'SYSTEM',
          };
        }
      } catch {
        // fall through to unavailable
      }
    }

    return {
      available: false,
      mode: 'none',
      url: '/download/EarningPool.apk',
      updatedAt: saved.updatedAt || undefined,
      versionLabel,
      downloadUrl: '',
      updatedBy: saved.updatedBy || 'SYSTEM',
    };
  }

  const apkConfigPatchSchema = z.object({
    downloadUrl: z.string().trim().max(1000).refine(isValidApkHttpUrl, {
      message: 'APK download link must be a valid https:// or http:// URL.',
    }),
    versionLabel: z.string().trim().max(40).optional(),
  });

  app.get('/api/platform/apk-config', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json(resolveActiveApkTarget());
  });

  app.post('/api/platform/apk-config', async (req, res) => {
    const caller = await resolveAuthCaller(req);
    if (!caller) {
      res.status(401).json({ error: 'Admin session expired or missing. Please sign in again.' });
      return;
    }
    if (!caller.isAdmin && !callerHasPermission(caller, 'manage_config')) {
      res.status(403).json({ error: 'Admin authorization required to update the APK download link.' });
      return;
    }
    const parsed = apkConfigPatchSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid APK download URL.' });
      return;
    }
    const cur = readJsonFile<StoredApkConfig>(APK_CONFIG_FILE, DEFAULT_APK_CONFIG);
    const next: StoredApkConfig = {
      downloadUrl: parsed.data.downloadUrl,
      versionLabel: parsed.data.versionLabel !== undefined ? parsed.data.versionLabel : cur.versionLabel || '',
      updatedAt: new Date().toISOString(),
      updatedBy: caller.email || caller.uid,
    };
    writeJsonFile(APK_CONFIG_FILE, next);
    appendAdminActivityLog({
      actorUid: caller.uid,
      actorEmail: caller.email || caller.uid,
      action: 'APK_CONFIG_UPDATED',
      targetType: 'CONFIG',
      targetId: 'apk-download',
      summary: next.downloadUrl
        ? `Updated Android APK download URL${next.versionLabel ? ` (${next.versionLabel})` : ''}.`
        : 'Cleared custom Android APK download URL (reverted to server/env fallback).',
    });
    res.json(resolveActiveApkTarget());
  });

  // ---------------- HIERARCHICAL MLM REFERRAL CHAIN & AUDIT LOGS ----------------
  type MlmRole = 'ADMIN' | 'MODERATOR' | 'EDITOR' | 'USER';
  interface MlmNode {
    uid: string;
    displayName: string;
    email?: string;
    phone?: string;
    role: MlmRole;
    referralCode: string;
    parentUid: string;
    parentCode: string;
    parentRole: MlmRole | '';
    chainCodes: string[];
    chainUids: string[];
    createdAt: string;
  }
  interface MlmAuditEntry {
    logId: string;
    eventType: 'ACCOUNT_LINKED' | 'USER_REFERRED' | 'BONUS_RATE_UPDATED' | 'ROLE_CREATED';
    actorUid: string;
    actorName: string;
    actorRole: MlmRole;
    targetUid: string;
    targetName: string;
    targetRole: MlmRole;
    directParentCode: string;
    fullChainCodes: string[];
    note: string;
    createdAt: string;
  }
  interface MlmStore {
    rates: {
      adminToModeratorPct: number;
      moderatorToEditorPct: number;
      editorToUserPct: number;
      userToUserPct: number;
      shareRewardUsd: number;
      updatedByRole: 'ADMIN' | 'MODERATOR' | 'EDITOR';
      updatedAt: string;
    };
    nodes: MlmNode[];
    auditLogs: MlmAuditEntry[];
  }

  function makeDefaultMlmStore(): MlmStore {
    const now = new Date().toISOString();
    return {
      rates: {
        adminToModeratorPct: 3,
        moderatorToEditorPct: 2,
        editorToUserPct: 4,
        userToUserPct: 5,
        shareRewardUsd: 20,
        updatedByRole: 'ADMIN',
        updatedAt: now,
      },
      nodes: [
        {
          uid: 'root_admin',
          displayName: 'Platform Admin',
          email: ADMIN_EMAIL,
          role: 'ADMIN',
          referralCode: 'EPADMIN01',
          parentUid: '',
          parentCode: '',
          parentRole: '',
          chainCodes: ['EPADMIN01'],
          chainUids: ['root_admin'],
          createdAt: now,
        },
      ],
      auditLogs: [],
    };
  }

  function loadMlmStore(): MlmStore {
    const def = makeDefaultMlmStore();
    const raw = readJsonFile<Partial<MlmStore>>(REFERRAL_MLM_FILE, def);
    const nodes = Array.isArray(raw.nodes) && raw.nodes.length > 0 ? raw.nodes : def.nodes;
    return {
      rates: { ...def.rates, ...(raw.rates || {}) },
      nodes,
      auditLogs: Array.isArray(raw.auditLogs) ? raw.auditLogs : [],
    };
  }

  function findCallerMlmRole(caller: VerifiedCaller, store: MlmStore): MlmRole {
    if (caller.isAdmin) return 'ADMIN';
    const match = store.nodes.find(
      (n) => n.uid === caller.uid || (caller.email && n.email && n.email.toLowerCase() === caller.email.toLowerCase())
    );
    if (match) return match.role;
    return 'USER';
  }

  app.get('/api/referral/config', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json(loadMlmStore().rates);
  });

  const referralRatesSchema = z.object({
    adminToModeratorPct: z.number().min(0).max(50).optional(),
    moderatorToEditorPct: z.number().min(0).max(50).optional(),
    editorToUserPct: z.number().min(0).max(50).optional(),
    userToUserPct: z.number().min(0).max(50).optional(),
    shareRewardUsd: z.number().min(0).max(10000).optional(),
  });

  app.post('/api/referral/config', async (req, res) => {
    const caller = await resolveAuthCaller(req);
    if (!caller) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const parsed = referralRatesSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid referral configuration values.' });
      return;
    }
    const store = loadMlmStore();
    const role = findCallerMlmRole(caller, store);
    if (role === 'USER') {
      res.status(403).json({ error: 'Only Admin, Moderator, or Editor can update referral bonus rates.' });
      return;
    }
    const d = parsed.data;
    if (role === 'ADMIN') {
      if (d.adminToModeratorPct !== undefined) store.rates.adminToModeratorPct = d.adminToModeratorPct;
      if (d.moderatorToEditorPct !== undefined) store.rates.moderatorToEditorPct = d.moderatorToEditorPct;
      if (d.editorToUserPct !== undefined) store.rates.editorToUserPct = d.editorToUserPct;
      if (d.userToUserPct !== undefined) store.rates.userToUserPct = d.userToUserPct;
      if (d.shareRewardUsd !== undefined) store.rates.shareRewardUsd = Math.round(d.shareRewardUsd * 100) / 100;
      store.rates.updatedByRole = 'ADMIN';
    } else if (role === 'MODERATOR') {
      if (d.moderatorToEditorPct === undefined) {
        res.status(403).json({ error: 'Moderators can only configure Editor bonus rates.' });
        return;
      }
      store.rates.moderatorToEditorPct = d.moderatorToEditorPct;
      store.rates.updatedByRole = 'MODERATOR';
    } else if (role === 'EDITOR') {
      if (d.editorToUserPct === undefined) {
        res.status(403).json({ error: 'Editors can only configure User bonus rates.' });
        return;
      }
      store.rates.editorToUserPct = d.editorToUserPct;
      store.rates.updatedByRole = 'EDITOR';
    }
    const now = new Date().toISOString();
    store.rates.updatedAt = now;
    store.auditLogs.unshift({
      logId: `reflog_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      eventType: 'BONUS_RATE_UPDATED',
      actorUid: caller.uid,
      actorName: caller.email || caller.uid,
      actorRole: role,
      targetUid: 'rates',
      targetName: `${role} Bonus Config`,
      targetRole: role,
      directParentCode: '',
      fullChainCodes: [],
      note: `Updated rates: Admin→Mod ${store.rates.adminToModeratorPct}%, Mod→Ed ${store.rates.moderatorToEditorPct}%, Ed→User ${store.rates.editorToUserPct}%, User→User ${store.rates.userToUserPct}%, Share Reward $${store.rates.shareRewardUsd}`,
      createdAt: now,
    });
    writeJsonFile(REFERRAL_MLM_FILE, store);
    res.json(store.rates);
  });

  app.get('/api/referral/chain', async (req, res) => {
    const caller = await resolveAuthCaller(req);
    if (!caller) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const store = loadMlmStore();
    const role = findCallerMlmRole(caller, store);
    let myNode =
      store.nodes.find(
        (n) =>
          n.uid === caller.uid ||
          (caller.email && n.email && n.email.toLowerCase() === caller.email.toLowerCase())
      ) || null;

    if (!myNode && role === 'ADMIN') {
      myNode = store.nodes.find((n) => n.role === 'ADMIN') || null;
    }

    // Auto-create an MLM node for signed-in users so their profile referral link
    // always belongs to the Hierarchical Referral Chain & Bonus Structure.
    if (!myNode && role === 'USER') {
      const rawDefaultCode = String(req.query.defaultCode || '')
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9_-]/g, '');
      const rawParentCode = String(req.query.parentCode || '')
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9_-]/g, '');
      const chosenCode =
        rawDefaultCode.length >= 3 &&
        rawDefaultCode.length <= 24 &&
        !store.nodes.some((n) => n.referralCode.toUpperCase() === rawDefaultCode)
          ? rawDefaultCode
          : `EP${sha256Hex(caller.uid).slice(0, 6).toUpperCase()}`;
      const displayName =
        (caller.email ? caller.email.split('@')[0] : '')
          .replace(/[^a-zA-Z0-9._ -]/g, '')
          .slice(0, 40) || 'Player';
      myNode = linkNodeIntoMlm(
        store,
        {
          uid: caller.uid,
          displayName,
          ...(caller.email && caller.email.includes('@') ? { email: caller.email } : {}),
          role: 'USER',
          referralCode: chosenCode,
          parentCode:
            rawParentCode.length >= 3 && rawParentCode.length <= 24 && rawParentCode !== chosenCode
              ? rawParentCode
              : undefined,
        },
        {
          uid: caller.uid,
          name: caller.email || displayName,
          role: 'USER',
        }
      );
      writeJsonFile(REFERRAL_MLM_FILE, store);
    }

    if (role === 'ADMIN') {
      res.json({ role, nodes: store.nodes, myNode });
      return;
    }
    // Non-admin callers only see their direct parentCode — never full chain or other users' PII
    const safeMyNode = myNode
      ? {
          ...myNode,
          chainCodes: myNode.parentCode ? [myNode.parentCode, myNode.referralCode] : [myNode.referralCode],
          chainUids: myNode.parentUid ? [myNode.parentUid, myNode.uid] : [myNode.uid],
        }
      : null;
    res.json({ role, nodes: safeMyNode ? [safeMyNode] : [], myNode: safeMyNode });
  });

  const linkReferralSchema = z.object({
    uid: z.string().trim().min(2).max(128),
    displayName: z.string().trim().min(1).max(80),
    email: z.string().trim().toLowerCase().email().max(254).optional(),
    phone: z.string().trim().min(6).max(32).optional(),
    role: z.enum(['ADMIN', 'MODERATOR', 'EDITOR', 'USER']).default('USER'),
    referralCode: z.string().trim().toUpperCase().regex(/^[A-Z0-9_-]{3,24}$/),
    parentCode: z.string().trim().toUpperCase().max(24).optional(),
  });

  function linkNodeIntoMlm(
    store: MlmStore,
    input: {
      uid: string;
      displayName: string;
      email?: string;
      phone?: string;
      role: MlmRole;
      referralCode: string;
      parentCode?: string;
    },
    actor: { uid: string; name: string; role: MlmRole }
  ): MlmNode {
    const now = new Date().toISOString();
    const cleanCode = input.referralCode.toUpperCase();
    const requestedParentCode = (input.parentCode || '').trim().toUpperCase();
    let parent: MlmNode | undefined;

    if (requestedParentCode) {
      parent = store.nodes.find((n) => n.referralCode.toUpperCase() === requestedParentCode);
    }
    if (!parent && input.role !== 'ADMIN') {
      if (input.role === 'MODERATOR') parent = store.nodes.find((n) => n.role === 'ADMIN');
      else if (input.role === 'EDITOR')
        parent = store.nodes.find((n) => n.role === 'MODERATOR') || store.nodes.find((n) => n.role === 'ADMIN');
      else
        parent =
          store.nodes.find((n) => n.role === 'EDITOR') ||
          store.nodes.find((n) => n.role === 'MODERATOR') ||
          store.nodes.find((n) => n.role === 'ADMIN');
    }

    const chainCodes = parent ? [...parent.chainCodes, cleanCode] : [cleanCode];
    const chainUids = parent ? [...parent.chainUids, input.uid] : [input.uid];
    const node: MlmNode = {
      uid: input.uid,
      displayName: input.displayName,
      ...(input.email ? { email: input.email } : {}),
      ...(input.phone ? { phone: input.phone } : {}),
      role: input.role,
      referralCode: cleanCode,
      parentUid: parent?.uid || '',
      parentCode: parent?.referralCode || '',
      parentRole: parent?.role || '',
      chainCodes,
      chainUids,
      createdAt: now,
    };

    const existingIdx = store.nodes.findIndex((n) => n.uid === input.uid);
    if (existingIdx >= 0) store.nodes[existingIdx] = node;
    else store.nodes.unshift(node);

    const eventType: MlmAuditEntry['eventType'] =
      parent?.role === 'USER' && input.role === 'USER'
        ? 'USER_REFERRED'
        : actor.role === 'ADMIN'
        ? 'ROLE_CREATED'
        : 'ACCOUNT_LINKED';
    store.auditLogs.unshift({
      logId: `reflog_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      eventType,
      actorUid: actor.uid,
      actorName: actor.name,
      actorRole: actor.role,
      targetUid: node.uid,
      targetName: node.displayName,
      targetRole: node.role,
      directParentCode: node.parentCode,
      fullChainCodes: node.chainCodes,
      note:
        eventType === 'USER_REFERRED'
          ? `User referred by ${node.parentCode}; original chain preserved in audit log.`
          : `Linked ${node.role} (${node.referralCode}) under ${node.parentCode || 'ROOT'}.`,
      createdAt: now,
    });
    return node;
  }

  app.post('/api/referral/link', async (req, res) => {
    const caller = await resolveAuthCaller(req);
    if (!caller) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const parsed = linkReferralSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid referral link payload.' });
      return;
    }
    const store = loadMlmStore();
    const callerRole = findCallerMlmRole(caller, store);
    if (!caller.isAdmin && (parsed.data.uid !== caller.uid || parsed.data.role !== 'USER')) {
      res.status(403).json({ error: 'Only Admin can assign roles or link other accounts.' });
      return;
    }
    // Prevent non-admin users from reassigning their parent referrer once linked
    if (!caller.isAdmin) {
      const existingNode = store.nodes.find((n) => n.uid === parsed.data.uid);
      if (existingNode) {
        res.json({
          node: {
            ...existingNode,
            chainCodes: existingNode.parentCode
              ? [existingNode.parentCode, existingNode.referralCode]
              : [existingNode.referralCode],
            chainUids: existingNode.parentUid ? [existingNode.parentUid, existingNode.uid] : [existingNode.uid],
          },
        });
        return;
      }
    }
    const node = linkNodeIntoMlm(store, parsed.data, {
      uid: caller.uid,
      name: caller.email || caller.uid,
      role: callerRole,
    });
    writeJsonFile(REFERRAL_MLM_FILE, store);
    if (node.parentCode) {
      emitSystemNotification({
        eventKey: 'referral',
        severity: 'success',
        title: 'New Referral Linked',
        message: `${node.displayName} (${node.referralCode}) joined under referral code ${node.parentCode}.`,
      });
    }
    res.json({ node });
  });

  function resolveReferrerPayoutInfo(
    store: MlmStore,
    depositorUid: string,
    fallbackRefCode?: string
  ): {
    found: boolean;
    referrerUid: string;
    referrerCode: string;
    referrerName: string;
    referrerRole: MlmRole;
    ratePct: number;
    depositorName: string;
  } | null {
    const cleanUid = String(depositorUid || '').trim();
    const cleanFallback = String(fallbackRefCode || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    const depositorNode = store.nodes.find((n) => n.uid === cleanUid);

    let parent: MlmNode | undefined;
    if (depositorNode?.parentUid) {
      parent = store.nodes.find((n) => n.uid === depositorNode.parentUid);
    }
    if (!parent && depositorNode?.parentCode) {
      const pCode = depositorNode.parentCode.toUpperCase();
      parent = store.nodes.find((n) => n.referralCode.toUpperCase() === pCode);
    }
    if (!parent && cleanFallback) {
      parent = store.nodes.find((n) => n.referralCode.toUpperCase() === cleanFallback);
    }
    if (!parent || parent.uid === cleanUid) return null;

    const depRole: MlmRole = depositorNode?.role || 'USER';
    let ratePct = Number(store.rates.userToUserPct) || 5;
    if (parent.role === 'ADMIN' && depRole === 'MODERATOR') {
      ratePct = Number(store.rates.adminToModeratorPct) || ratePct;
    } else if (parent.role === 'MODERATOR' && depRole === 'EDITOR') {
      ratePct = Number(store.rates.moderatorToEditorPct) || ratePct;
    } else if (parent.role === 'EDITOR' && depRole === 'USER') {
      ratePct = Number(store.rates.editorToUserPct) || ratePct;
    } else {
      ratePct = Number(store.rates.userToUserPct) || ratePct;
    }

    return {
      found: true,
      referrerUid: parent.uid,
      referrerCode: parent.referralCode,
      referrerName: parent.displayName,
      referrerRole: parent.role,
      ratePct: Math.max(0, Math.min(20, ratePct)),
      depositorName: depositorNode?.displayName || 'Player',
    };
  }

  app.get('/api/referral/resolve-referrer/:uid', async (req, res) => {
    const caller = await resolveAuthCaller(req);
    if (!caller) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!caller.isAdmin && !callerHasPermission(caller, 'manage_deposits') && !callerHasPermission(caller, 'manage_users')) {
      res.status(403).json({ error: 'Staff permission required.' });
      return;
    }
    const targetUid = String(req.params.uid || '').trim();
    const refCode = String(req.query.refCode || '').trim();
    const store = loadMlmStore();
    const info = resolveReferrerPayoutInfo(store, targetUid, refCode);
    if (!info) {
      res.json({ ok: true, found: false });
      return;
    }
    res.json({ ok: true, ...info });
  });

  app.get('/api/referral/payout-map', async (req, res) => {
    const caller = await resolveAuthCaller(req);
    if (!caller) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!caller.isAdmin && !callerHasPermission(caller, 'manage_deposits') && !callerHasPermission(caller, 'manage_users')) {
      res.status(403).json({ error: 'Staff permission required.' });
      return;
    }
    const store = loadMlmStore();
    const map: Record<
      string,
      {
        referrerUid: string;
        referrerCode: string;
        referrerName: string;
        referrerRole: MlmRole;
        ratePct: number;
        depositorName: string;
      }
    > = {};
    for (const node of store.nodes) {
      const info = resolveReferrerPayoutInfo(store, node.uid);
      if (info) {
        map[node.uid] = {
          referrerUid: info.referrerUid,
          referrerCode: info.referrerCode,
          referrerName: info.referrerName,
          referrerRole: info.referrerRole,
          ratePct: info.ratePct,
          depositorName: info.depositorName,
        };
      }
    }
    res.json({ ok: true, rates: store.rates, map });
  });

  function rebuildMlmChains(store: MlmStore): void {
    const byUid = new Map<string, MlmNode>();
    for (const n of store.nodes) byUid.set(n.uid, n);

    const resolveChain = (node: MlmNode, visited: Set<string>): { codes: string[]; uids: string[] } => {
      if (visited.has(node.uid)) return { codes: [node.referralCode], uids: [node.uid] };
      visited.add(node.uid);
      const parent = node.parentUid ? byUid.get(node.parentUid) : undefined;
      if (!parent || parent.uid === node.uid) {
        return { codes: [node.referralCode], uids: [node.uid] };
      }
      const upstream = resolveChain(parent, visited);
      return {
        codes: [...upstream.codes, node.referralCode],
        uids: [...upstream.uids, node.uid],
      };
    };

    for (const n of store.nodes) {
      const rebuilt = resolveChain(n, new Set<string>());
      n.chainCodes = rebuilt.codes;
      n.chainUids = rebuilt.uids;
    }
  }

  function removeUserFromMlmStore(
    store: MlmStore,
    targetUid: string,
    opts?: { allowSkipRoot?: boolean }
  ): {
    removedNode: MlmNode | null;
    reparentedCount: number;
    purgedLogsCount: number;
    blockedReason?: string;
  } {
    const target = store.nodes.find((n) => n.uid === targetUid);
    if (!target) {
      const beforeLogs = store.auditLogs.length;
      store.auditLogs = store.auditLogs.filter((l) => l.targetUid !== targetUid);
      return {
        removedNode: null,
        reparentedCount: 0,
        purgedLogsCount: beforeLogs - store.auditLogs.length,
      };
    }
    if (target.uid === 'root_admin' || target.role === 'ADMIN') {
      if (opts?.allowSkipRoot) {
        return { removedNode: null, reparentedCount: 0, purgedLogsCount: 0 };
      }
      return {
        removedNode: null,
        reparentedCount: 0,
        purgedLogsCount: 0,
        blockedReason: 'Cannot delete the root Admin node from the referral hierarchy.',
      };
    }

    const fallbackParent =
      (target.parentUid ? store.nodes.find((n) => n.uid === target.parentUid) : undefined) ||
      store.nodes.find((n) => n.uid === 'root_admin' || n.role === 'ADMIN');

    let reparentedCount = 0;
    const targetCodeUpper = target.referralCode.toUpperCase();
    for (const child of store.nodes) {
      if (child.uid === target.uid) continue;
      if (child.parentUid === target.uid || child.parentCode.toUpperCase() === targetCodeUpper) {
        child.parentUid = fallbackParent?.uid || '';
        child.parentCode = fallbackParent?.referralCode || '';
        child.parentRole = fallbackParent?.role || '';
        reparentedCount += 1;
      }
    }

    store.nodes = store.nodes.filter((n) => n.uid !== target.uid);
    rebuildMlmChains(store);

    const beforeLogs = store.auditLogs.length;
    store.auditLogs = store.auditLogs.filter((l) => l.targetUid !== target.uid);
    const purgedLogsCount = beforeLogs - store.auditLogs.length;

    return { removedNode: target, reparentedCount, purgedLogsCount };
  }

  app.delete('/api/referral/nodes/:uid', async (req, res) => {
    const caller = await resolveAuthCaller(req);
    if (!caller) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!caller.isAdmin) {
      res.status(403).json({ error: 'Only Admin can delete users from the referral hierarchy.' });
      return;
    }
    const targetUid = String(req.params.uid || '').trim();
    if (!/^[a-zA-Z0-9_.-]{2,140}$/.test(targetUid)) {
      res.status(400).json({ error: 'Invalid user ID.' });
      return;
    }
    if (targetUid === caller.uid) {
      res.status(400).json({ error: 'You cannot delete the currently signed-in admin node.' });
      return;
    }
    const store = loadMlmStore();
    const result = removeUserFromMlmStore(store, targetUid);
    if (result.blockedReason) {
      res.status(400).json({ error: result.blockedReason });
      return;
    }
    if (!result.removedNode && result.purgedLogsCount === 0) {
      res.status(404).json({ error: 'Referral hierarchy member not found.' });
      return;
    }
    writeJsonFile(REFERRAL_MLM_FILE, store);
    if (result.removedNode) {
      const n = result.removedNode;
      appendAdminActivityLog({
        actorUid: caller.uid,
        actorEmail: caller.email || caller.uid,
        action: 'REFERRAL_NODE_DELETED',
        targetType: 'REFERRAL',
        targetId: n.uid,
        summary: `Removed ${n.displayName}${n.email ? ` (${n.email})` : ''} [${n.role} · ${n.referralCode}] from hierarchy; purged ${result.purgedLogsCount} referral history record(s), re-parented ${result.reparentedCount} child(ren).`,
      });
    }
    res.json({
      ok: true,
      removedUid: targetUid,
      reparentedCount: result.reparentedCount,
      purgedLogsCount: result.purgedLogsCount,
    });
  });

  app.get('/api/referral/audit-logs', async (req, res) => {
    const caller = await resolveAuthCaller(req);
    if (!caller || !caller.isAdmin) {
      res.status(403).json({ error: 'Admin access required to view referral chain audit logs.' });
      return;
    }
    res.json({ logs: loadMlmStore().auditLogs });
  });

  app.delete('/api/referral/audit-logs/:logId', async (req, res) => {
    const caller = await resolveAuthCaller(req);
    if (!caller || !caller.isAdmin) {
      res.status(403).json({ error: 'Only Admin can delete audit log entries.' });
      return;
    }
    const logId = String(req.params.logId || '');
    const store = loadMlmStore();
    const removed = store.auditLogs.find((l) => l.logId === logId);
    const before = store.auditLogs.length;
    store.auditLogs = store.auditLogs.filter((l) => l.logId !== logId);
    if (store.auditLogs.length === before) {
      res.status(404).json({ error: 'Audit log entry not found.' });
      return;
    }
    writeJsonFile(REFERRAL_MLM_FILE, store);
    appendAdminActivityLog({
      actorUid: caller.uid,
      actorEmail: caller.email || caller.uid,
      action: 'REFERRAL_AUDIT_DELETED',
      targetType: 'REFERRAL',
      targetId: logId,
      summary: `Removed referral audit record ${logId} (${removed?.eventType || 'EVENT'} · ${removed?.targetName || 'unknown'}) from server.`,
    });
    res.json({ ok: true });
  });

  app.delete('/api/referral/audit-logs', async (req, res) => {
    const caller = await resolveAuthCaller(req);
    if (!caller || !caller.isAdmin) {
      res.status(403).json({ error: 'Only Admin can clear audit logs.' });
      return;
    }
    const store = loadMlmStore();
    const clearedCount = store.auditLogs.length;
    store.auditLogs = [];
    writeJsonFile(REFERRAL_MLM_FILE, store);
    appendAdminActivityLog({
      actorUid: caller.uid,
      actorEmail: caller.email || caller.uid,
      action: 'REFERRAL_AUDIT_CLEARED',
      targetType: 'REFERRAL',
      targetId: 'all',
      summary: `Cleared ${clearedCount} referral chain audit log record(s) from server.`,
    });
    res.json({ ok: true, clearedCount });
  });

  // ---------------- ADMIN-EXCLUSIVE PAYMENT MERCHANT DASHBOARD ----------------
  interface ServerMerchantRecord {
    merchantId: string;
    fullName: string;
    businessName: string;
    email: string;
    phone: string;
    country: string;
    kycDocType: 'NATIONAL_ID' | 'PASSPORT' | 'DRIVING_LICENSE' | 'BUSINESS_REG';
    kycDocNumber: string;
    kycStatus: 'PENDING' | 'VERIFIED' | 'REJECTED';
    agreedToMerchantPolicy: boolean;
    status: 'ACTIVE' | 'CLOSED' | 'REMOVED';
    commissionBonusPct: number;
    flatRewardMinor: number;
    totalRewardsEarnedMinor: number;
    retainedPersonalData: boolean;
    closedAt?: string;
    closedBy?: string;
    notes?: string;
    createdAt: string;
    updatedAt: string;
  }
  interface MerchantStore {
    config: {
      defaultCommissionPct: number;
      defaultFlatRewardMinor: number;
      kycRequired: boolean;
      updatedAt: string;
    };
    merchants: ServerMerchantRecord[];
  }

  function loadMerchantStore(): MerchantStore {
    const def: MerchantStore = {
      config: {
        defaultCommissionPct: 1.5,
        defaultFlatRewardMinor: 500,
        kycRequired: true,
        updatedAt: new Date().toISOString(),
      },
      merchants: [],
    };
    const raw = readJsonFile<Partial<MerchantStore>>(MERCHANTS_FILE, def);
    return {
      config: { ...def.config, ...(raw.config || {}) },
      merchants: Array.isArray(raw.merchants) ? raw.merchants : [],
    };
  }

  const createMerchantSchema = z.object({
    fullName: z.string().trim().min(2).max(120),
    businessName: z.string().trim().min(2).max(140),
    email: emailSchema,
    phone: z.string().trim().min(6).max(32),
    country: z.string().trim().min(2).max(80),
    kycDocType: z.enum(['NATIONAL_ID', 'PASSPORT', 'DRIVING_LICENSE', 'BUSINESS_REG']),
    kycDocNumber: z.string().trim().min(4).max(80),
    agreedToMerchantPolicy: z.boolean().refine((v) => v === true, 'Merchant must agree to the Game Merchant Policy.'),
    commissionBonusPct: z.number().min(0).max(50).optional(),
    flatRewardMinor: z.number().min(0).max(10_000_000).optional(),
    notes: z.string().trim().max(500).optional(),
  });

  const patchMerchantSchema = z.object({
    kycStatus: z.enum(['PENDING', 'VERIFIED', 'REJECTED']).optional(),
    status: z.enum(['ACTIVE', 'CLOSED', 'REMOVED']).optional(),
    commissionBonusPct: z.number().min(0).max(50).optional(),
    flatRewardMinor: z.number().min(0).max(10_000_000).optional(),
    totalRewardsEarnedMinor: z.number().min(0).max(100_000_000).optional(),
    notes: z.string().trim().max(500).optional(),
  });

  // Public non-PII merchant directory strictly filtered by selected country (for Deposit section)
  app.get('/api/merchants/by-country', (req, res) => {
    const rawCountry = String(req.query?.country || '').trim().toLowerCase().slice(0, 80);
    if (!rawCountry) {
      res.json({ ok: true, merchants: [] });
      return;
    }
    const store = loadMerchantStore();
    const matches = (store.merchants || [])
      .filter((m) => {
        if (m.status !== 'ACTIVE') return false;
        const mc = (m.country || '').trim().toLowerCase();
        if (!mc) return false;
        return mc === rawCountry || mc.includes(rawCountry) || rawCountry.includes(mc);
      })
      .map((m) => ({
        merchantId: m.merchantId,
        businessName: m.businessName,
        country: m.country,
        kycStatus: m.kycStatus,
        status: m.status,
        commissionBonusPct: m.commissionBonusPct,
      }));
    res.json({ ok: true, merchants: matches });
  });

  app.get('/api/merchants', async (req, res) => {
    const caller = await resolveAuthCaller(req);
    if (!caller || !caller.isAdmin) {
      res.status(403).json({ error: 'Payment Merchant Dashboard is accessible to Admin only.' });
      return;
    }
    res.json(loadMerchantStore());
  });

  app.post('/api/merchants', async (req, res) => {
    const caller = await resolveAuthCaller(req);
    if (!caller || !caller.isAdmin) {
      res.status(403).json({ error: 'Only Admin can add payment merchants.' });
      return;
    }
    const parsed = createMerchantSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid merchant KYC data.' });
      return;
    }
    const store = loadMerchantStore();
    const now = new Date().toISOString();
    const d = parsed.data;
    const merchant: ServerMerchantRecord = {
      merchantId: `mrc_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      fullName: d.fullName,
      businessName: d.businessName,
      email: d.email,
      phone: d.phone,
      country: d.country,
      kycDocType: d.kycDocType,
      kycDocNumber: d.kycDocNumber,
      kycStatus: 'PENDING',
      agreedToMerchantPolicy: true,
      status: 'ACTIVE',
      commissionBonusPct: d.commissionBonusPct ?? store.config.defaultCommissionPct,
      flatRewardMinor: d.flatRewardMinor ?? store.config.defaultFlatRewardMinor,
      totalRewardsEarnedMinor: 0,
      retainedPersonalData: true,
      ...(d.notes ? { notes: d.notes } : {}),
      createdAt: now,
      updatedAt: now,
    };
    store.merchants.unshift(merchant);
    writeJsonFile(MERCHANTS_FILE, store);
    emitSystemNotification({
      eventKey: 'merchant_registration',
      title: 'New Merchant Registration',
      message: `${merchant.businessName} (${merchant.fullName}, ${merchant.country}) submitted a merchant application.`,
      severity: 'warning',
      senderUid: caller.uid,
      senderName: caller.email ? caller.email.split('@')[0] : 'Admin',
    });
    broadcastRealtimeEvent('merchants');
    broadcastRealtimeEvent('notifications');
    res.status(201).json({ merchant });
  });

  // Public merchant registration application endpoint (alerts Admin immediately)
  app.post('/api/merchants/apply', async (req, res) => {
    const ip = parseClientIp(req);
    if (hitRateLimit(`merchant_apply:${ip}`, 8, 60_000)) {
      res.status(429).json({ error: 'Too many merchant applications. Please try again later.' });
      return;
    }
    const parsed = createMerchantSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid merchant registration data.' });
      return;
    }
    const caller = await resolveAuthCaller(req);
    const store = loadMerchantStore();
    const now = new Date().toISOString();
    const d = parsed.data;
    const merchant: ServerMerchantRecord = {
      merchantId: `mrc_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      fullName: d.fullName,
      businessName: d.businessName,
      email: d.email,
      phone: d.phone,
      country: d.country,
      kycDocType: d.kycDocType,
      kycDocNumber: d.kycDocNumber,
      kycStatus: 'PENDING',
      agreedToMerchantPolicy: true,
      status: 'ACTIVE',
      commissionBonusPct: store.config.defaultCommissionPct,
      flatRewardMinor: store.config.defaultFlatRewardMinor,
      totalRewardsEarnedMinor: 0,
      retainedPersonalData: true,
      ...(d.notes ? { notes: d.notes } : {}),
      createdAt: now,
      updatedAt: now,
    };
    store.merchants.unshift(merchant);
    writeJsonFile(MERCHANTS_FILE, store);

    emitSystemNotification({
      eventKey: 'merchant_registration',
      title: 'Merchant Application Submitted',
      message: `${merchant.businessName} (${merchant.fullName}, ${merchant.country}) applied for merchant verification.`,
      severity: 'warning',
      senderUid: caller?.uid || merchant.merchantId,
      senderName: merchant.fullName,
    });
    broadcastRealtimeEvent('merchants');
    broadcastRealtimeEvent('notifications');

    res.status(201).json({
      ok: true,
      merchantId: merchant.merchantId,
      kycStatus: merchant.kycStatus,
      createdAt: merchant.createdAt,
    });
  });

  app.post('/api/merchants/config', async (req, res) => {
    const caller = await resolveAuthCaller(req);
    if (!caller || !caller.isAdmin) {
      res.status(403).json({ error: 'Only Admin can configure merchant rewards.' });
      return;
    }
    const parsed = z
      .object({
        defaultCommissionPct: z.number().min(0).max(50).optional(),
        defaultFlatRewardMinor: z.number().min(0).max(10_000_000).optional(),
        kycRequired: z.boolean().optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid merchant reward configuration.' });
      return;
    }
    const store = loadMerchantStore();
    store.config = {
      ...store.config,
      ...parsed.data,
      updatedAt: new Date().toISOString(),
    };
    writeJsonFile(MERCHANTS_FILE, store);
    res.json({ config: store.config });
  });

  app.patch('/api/merchants/:merchantId', async (req, res) => {
    const caller = await resolveAuthCaller(req);
    if (!caller || !caller.isAdmin) {
      res.status(403).json({ error: 'Only Admin can modify merchant accounts.' });
      return;
    }
    const parsed = patchMerchantSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid merchant update payload.' });
      return;
    }
    const store = loadMerchantStore();
    const target = store.merchants.find((m) => m.merchantId === req.params.merchantId);
    if (!target) {
      res.status(404).json({ error: 'Merchant not found.' });
      return;
    }
    Object.assign(target, parsed.data, {
      retainedPersonalData: true,
      updatedAt: new Date().toISOString(),
    });
    if (parsed.data.status === 'CLOSED') {
      target.closedAt = new Date().toISOString();
      target.closedBy = caller.email || caller.uid;
    }
    writeJsonFile(MERCHANTS_FILE, store);
    res.json({ merchant: target });
  });

  app.post('/api/merchants/:merchantId/close', async (req, res) => {
    const caller = await resolveAuthCaller(req);
    if (!caller) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const store = loadMerchantStore();
    const target = store.merchants.find((m) => m.merchantId === req.params.merchantId);
    if (!target) {
      res.status(404).json({ error: 'Merchant not found.' });
      return;
    }
    if (!caller.isAdmin && caller.email.toLowerCase() !== target.email.toLowerCase()) {
      res.status(403).json({ error: 'Not authorized to close this merchant account.' });
      return;
    }
    // Personal & KYC information intentionally retained for compliance and audit integrity
    target.status = 'CLOSED';
    target.retainedPersonalData = true;
    target.closedAt = new Date().toISOString();
    target.closedBy = caller.email || caller.uid;
    target.updatedAt = target.closedAt;
    writeJsonFile(MERCHANTS_FILE, store);
    res.json({ merchant: target });
  });

  app.delete('/api/merchants/:merchantId', async (req, res) => {
    const caller = await resolveAuthCaller(req);
    if (!caller || !caller.isAdmin) {
      res.status(403).json({ error: 'Only Admin can remove merchant accounts.' });
      return;
    }
    const store = loadMerchantStore();
    const removed = store.merchants.find((m) => m.merchantId === req.params.merchantId);
    const before = store.merchants.length;
    store.merchants = store.merchants.filter((m) => m.merchantId !== req.params.merchantId);
    if (store.merchants.length === before) {
      res.status(404).json({ error: 'Merchant not found.' });
      return;
    }
    writeJsonFile(MERCHANTS_FILE, store);
    appendAdminActivityLog({
      actorUid: caller.uid,
      actorEmail: caller.email || caller.uid,
      action: 'MERCHANT_DELETED',
      targetType: 'MERCHANT',
      targetId: req.params.merchantId,
      summary: `Removed merchant ${removed?.businessName || removed?.fullName || req.params.merchantId}${removed?.email ? ` (${removed.email})` : ''} from server.`,
    });
    res.json({ ok: true });
  });

  // ---------------- ACCOUNT REGISTRATION (EMAIL+PHONE+PW>=8) & 6-DIGIT PASSWORD RESET ----------------
  interface StoredAccount {
    uid: string;
    email: string;
    phone: string;
    displayName: string;
    role: 'ADMIN' | 'MODERATOR' | 'EDITOR' | 'USER';
    referralCode: string;
    parentCode: string;
    password: ScryptPasswordRecord;
    createdAt: string;
    updatedAt: string;
  }
  interface ResetChallenge {
    email: string;
    codeHash: string;
    expiresAtMs: number;
    attempts: number;
    resetTokenHash?: string;
    resetExpiresAtMs?: number;
  }
  const passwordResetChallenges = new Map<string, ResetChallenge>();

  function loadAccounts(): StoredAccount[] {
    const raw = readJsonFile<{ accounts?: StoredAccount[] }>(AUTH_ACCOUNTS_FILE, { accounts: [] });
    return Array.isArray(raw.accounts) ? raw.accounts : [];
  }

  function saveAccounts(accounts: StoredAccount[]): void {
    writeJsonFile(AUTH_ACCOUNTS_FILE, { accounts });
  }

  const registerAccountSchema = z.object({
    email: emailSchema,
    phone: z.string().trim().regex(/^\+?[0-9\-\s()]{7,24}$/, 'Enter a valid phone number.'),
    password: z.string().min(8, 'Password must be at least 8 characters or digits.').max(128),
    displayName: z.string().trim().min(1).max(80).optional(),
    role: z.enum(['USER', 'EDITOR', 'MODERATOR']).optional(),
    parentCode: z.string().trim().toUpperCase().max(24).optional(),
  });

  app.post('/api/auth/account/register', async (req, res) => {
    const ip = parseClientIp(req);
    if (hitRateLimit(`acct_reg:${ip}`, 15, 10 * 60_000)) {
      res.status(429).json({ error: 'Too many registration attempts. Please try again later.' });
      return;
    }
    const parsed = registerAccountSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid registration details.' });
      return;
    }
    const caller = await resolveAuthCaller(req);
    const requestedRole = parsed.data.role || 'USER';
    if (requestedRole !== 'USER' && (!caller || !caller.isAdmin)) {
      res.status(403).json({ error: 'Only Admin can create Moderator or Editor accounts.' });
      return;
    }
    const accounts = loadAccounts();
    const existing = accounts.find((a) => a.email === parsed.data.email);
    if (existing && (!caller || !caller.isAdmin)) {
      res.status(409).json({ error: 'An account with this email already exists. Please sign in instead.' });
      return;
    }
    const now = new Date().toISOString();
    const uid = existing?.uid || `usr_${crypto.randomBytes(8).toString('hex')}`;
    const displayName = parsed.data.displayName || parsed.data.email.split('@')[0];
    const referralCode = existing?.referralCode || `EP${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

    const mlmStore = loadMlmStore();
    const node = linkNodeIntoMlm(
      mlmStore,
      {
        uid,
        displayName,
        email: parsed.data.email,
        phone: parsed.data.phone,
        role: requestedRole,
        referralCode,
        parentCode: parsed.data.parentCode,
      },
      {
        uid: caller?.uid || uid,
        name: caller?.email || displayName,
        role: caller?.isAdmin ? 'ADMIN' : requestedRole,
      }
    );
    writeJsonFile(REFERRAL_MLM_FILE, mlmStore);

    const acct: StoredAccount = {
      uid,
      email: parsed.data.email,
      phone: parsed.data.phone,
      displayName,
      role: requestedRole,
      referralCode,
      parentCode: node.parentCode,
      password: hashPasswordScrypt(parsed.data.password),
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    };
    if (existing) {
      const idx = accounts.findIndex((a) => a.email === parsed.data.email);
      accounts[idx] = acct;
    } else {
      accounts.push(acct);
    }
    saveAccounts(accounts);

    if (!existing) {
      emitSystemNotification({
        eventKey: 'user_registration',
        severity: 'info',
        title: 'New User Registered',
        message: `${acct.displayName} (${acct.email}) registered as ${acct.role}${acct.parentCode ? ` via ${acct.parentCode}` : ''}.`,
      });
      if (acct.parentCode) {
        emitSystemNotification({
          eventKey: 'referral',
          severity: 'success',
          title: 'New Referral Signup',
          message: `${acct.displayName} signed up using referral code ${acct.parentCode} (own code: ${acct.referralCode}).`,
        });
      }
    }

    const sealed = sealAuthToken({
      uid: acct.uid,
      email: acct.email,
      displayName: acct.displayName,
      role: 'USER',
    });
    if (!caller?.isAdmin) {
      setSessionCookie(req, res, sealed.token, sealed.expiresAtMs);
    }

    res.status(existing ? 200 : 201).json({
      ok: true,
      uid: acct.uid,
      referralCode: acct.referralCode,
      parentCode: acct.parentCode,
      role: acct.role,
      token: sealed.token,
      expiresAtMs: sealed.expiresAtMs,
      user: {
        uid: acct.uid,
        email: acct.email,
        displayName: acct.displayName,
        role: 'USER' as const,
        provider: 'email' as const,
      },
    });
  });

  app.post('/api/auth/account/login', (req, res) => {
    const ip = parseClientIp(req);
    if (hitRateLimit(`acct_login:${ip}`, 20, 10 * 60_000)) {
      res.status(429).json({ error: 'Too many sign-in attempts. Please wait a few minutes and try again.' });
      return;
    }
    const parsed = z
      .object({
        email: emailSchema,
        password: z.string().min(1, 'Enter your password.').max(128),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Enter a valid email and password.' });
      return;
    }
    const accounts = loadAccounts();
    const acct = accounts.find((a) => a.email === parsed.data.email);
    if (!acct || !verifyPasswordScrypt(parsed.data.password, acct.password)) {
      res.status(401).json({ error: 'Incorrect email or password.' });
      return;
    }
    const sealed = sealAuthToken({
      uid: acct.uid,
      email: acct.email,
      displayName: acct.displayName,
      role: 'USER',
    });
    setSessionCookie(req, res, sealed.token, sealed.expiresAtMs);
    res.json({
      ok: true,
      token: sealed.token,
      expiresAtMs: sealed.expiresAtMs,
      user: {
        uid: acct.uid,
        email: acct.email,
        displayName: acct.displayName,
        role: 'USER' as const,
        provider: 'email' as const,
      },
    });
  });

  app.post('/api/auth/password/forgot', async (req, res) => {
    const ip = parseClientIp(req);
    if (hitRateLimit(`pw_forgot:${ip}`, 8, 15 * 60_000)) {
      res.status(429).json({ error: 'Too many password reset requests. Please wait before retrying.' });
      return;
    }
    const parsed = z.object({ email: emailSchema }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Enter a valid email address.' });
      return;
    }
    const email = parsed.data.email;
    const code = String(crypto.randomInt(100000, 1000000));
    const codeHash = crypto.createHash('sha256').update(`${email}:${code}`).digest('hex');
    passwordResetChallenges.set(email, {
      email,
      codeHash,
      expiresAtMs: Date.now() + 10 * 60_000,
      attempts: 0,
    });

    const resendKey = process.env.RESEND_API_KEY?.trim();
    const fromEmail = formatBrandFromAddress(process.env.AUTH_FROM_EMAIL, 'onboarding@resend.dev');
    if (!resendKey) {
      res.status(503).json({
        ok: false,
        needsConfig: true,
        error: 'Custom email delivery is not configured yet (set RESEND_API_KEY and AUTH_FROM_EMAIL in Secrets).',
      });
      return;
    }

    try {
      const mailRes = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: fromEmail,
          to: [email],
          subject: 'Your Earning Pool Password Reset Code',
          text: `Your Earning Pool 6-digit password reset code is: ${code}. This code expires in 10 minutes. If you did not request this, you can safely ignore this email.`,
          html: `<div style="font-family:Arial,sans-serif;max-width:480px;margin:0 auto;padding:24px;background:#0b1120;color:#f1f5f9;border-radius:12px;border:1px solid #334155;">
  <h2 style="margin:0 0 12px;color:#fde08d;">Earning Pool</h2>
  <p style="margin:0 0 16px;font-size:14px;line-height:1.6;">Use this 6-digit code to reset your Earning Pool password:</p>
  <div style="font-size:28px;font-weight:800;letter-spacing:6px;padding:14px 18px;background:#020617;border:1px solid #eab308;border-radius:10px;text-align:center;color:#fef3c7;">${code}</div>
  <p style="margin:16px 0 0;font-size:12px;color:#94a3b8;">This code expires in 10 minutes. If you did not request a password reset, you can safely ignore this email.</p>
  <p style="margin:12px 0 0;font-size:12px;color:#64748b;">— Earning Pool Team</p>
</div>`,
        }),
      });
      if (!mailRes.ok) {
        res.status(502).json({ ok: false, error: 'Could not send reset email right now. Please try again.' });
        return;
      }
      res.json({
        ok: true,
        emailSent: true,
        message: 'If an account exists for that email, a 6-digit reset code has been sent.',
      });
    } catch {
      res.status(502).json({ ok: false, error: 'Email service error while sending reset code.' });
    }
  });

  app.post('/api/auth/password/verify-code', (req, res) => {
    const parsed = verifyOtpSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Enter the 6-digit code.' });
      return;
    }
    const { email, code } = parsed.data;
    const ch = passwordResetChallenges.get(email);
    if (!ch || Date.now() > ch.expiresAtMs) {
      passwordResetChallenges.delete(email);
      res.status(400).json({ error: 'Reset code expired or not requested. Request a new 6-digit code.' });
      return;
    }
    ch.attempts += 1;
    if (ch.attempts > 5) {
      passwordResetChallenges.delete(email);
      res.status(429).json({ error: 'Too many invalid attempts. Request a new 6-digit code.' });
      return;
    }
    const expectedHash = crypto.createHash('sha256').update(`${email}:${code}`).digest('hex');
    if (!safeEqualHex(expectedHash, ch.codeHash)) {
      res.status(400).json({ error: 'Incorrect 6-digit verification code.' });
      return;
    }
    const resetToken = crypto.randomBytes(24).toString('hex');
    ch.resetTokenHash = crypto.createHash('sha256').update(resetToken).digest('hex');
    ch.resetExpiresAtMs = Date.now() + 10 * 60_000;
    passwordResetChallenges.set(email, ch);
    res.json({ ok: true, resetToken });
  });

  app.post('/api/auth/password/reset', (req, res) => {
    const parsed = z
      .object({
        email: emailSchema,
        resetToken: z.string().min(20).max(128),
        newPassword: z.string().min(8, 'New password must be at least 8 characters or digits.').max(128),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid password reset request.' });
      return;
    }
    const { email, resetToken, newPassword } = parsed.data;
    const ch = passwordResetChallenges.get(email);
    if (!ch || !ch.resetTokenHash || !ch.resetExpiresAtMs || Date.now() > ch.resetExpiresAtMs) {
      passwordResetChallenges.delete(email);
      res.status(400).json({ error: 'Reset session expired. Please verify a new 6-digit code.' });
      return;
    }
    const providedHash = crypto.createHash('sha256').update(resetToken).digest('hex');
    if (!safeEqualHex(providedHash, ch.resetTokenHash)) {
      res.status(403).json({ error: 'Invalid reset token.' });
      return;
    }
    const accounts = loadAccounts();
    const acct = accounts.find((a) => a.email === email);
    if (acct) {
      acct.password = hashPasswordScrypt(newPassword);
      acct.updatedAt = new Date().toISOString();
      saveAccounts(accounts);
    } else {
      const now = new Date().toISOString();
      accounts.push({
        uid: `usr_${crypto.randomBytes(8).toString('hex')}`,
        email,
        phone: '',
        displayName: email.split('@')[0],
        role: 'USER',
        referralCode: `EP${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
        parentCode: '',
        password: hashPasswordScrypt(newPassword),
        createdAt: now,
        updatedAt: now,
      });
      saveAccounts(accounts);
    }
    passwordResetChallenges.delete(email);
    res.json({ ok: true, message: 'Password updated successfully. You can now sign in with your new password.' });
  });

  // Admin-only listing & deletion of backend-registered accounts (auth-accounts.json)
  app.get('/api/auth/admin/accounts', async (req, res) => {
    const caller = await resolveAuthCaller(req);
    if (!caller) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!caller.isAdmin) {
      res.status(403).json({ error: 'Admin access required.' });
      return;
    }
    const accounts = loadAccounts()
      .map((a) => ({
        uid: a.uid,
        email: a.email,
        phone: a.phone,
        displayName: a.displayName,
        role: a.role,
        referralCode: a.referralCode,
        parentCode: a.parentCode,
        createdAt: a.createdAt,
        updatedAt: a.updatedAt,
      }))
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
    res.json({ ok: true, accounts });
  });

  app.delete('/api/auth/admin/accounts/:uid', async (req, res) => {
    const caller = await resolveAuthCaller(req);
    if (!caller) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!caller.isAdmin) {
      res.status(403).json({ error: 'Admin access required.' });
      return;
    }
    const targetUid = String(req.params.uid || '').trim();
    if (!/^[a-zA-Z0-9_-]{3,140}$/.test(targetUid)) {
      res.status(400).json({ error: 'Invalid account ID.' });
      return;
    }
    const accounts = loadAccounts();
    const removedAccount = accounts.find((a) => a.uid === targetUid);
    const next = accounts.filter((a) => a.uid !== targetUid);
    if (next.length !== accounts.length) {
      saveAccounts(next);
    }

    // Cascade-remove user's referral hierarchy node & referral audit history from server
    const mlmStore = loadMlmStore();
    const mlmResult = removeUserFromMlmStore(mlmStore, targetUid, { allowSkipRoot: true });
    if (mlmResult.removedNode || mlmResult.purgedLogsCount > 0) {
      writeJsonFile(REFERRAL_MLM_FILE, mlmStore);
    }

    // Cascade-remove user's telemetry sessions from server
    const sessions = loadStoredTelemetrySessions();
    const nextSessions = sessions.filter((s) => s.uid !== targetUid);
    const purgedSessionsCount = sessions.length - nextSessions.length;
    if (purgedSessionsCount > 0) {
      saveStoredTelemetrySessions(nextSessions);
    }

    if (removedAccount || mlmResult.removedNode || mlmResult.purgedLogsCount > 0 || purgedSessionsCount > 0) {
      const label =
        removedAccount?.displayName ||
        mlmResult.removedNode?.displayName ||
        targetUid;
      const email = removedAccount?.email || mlmResult.removedNode?.email || '';
      appendAdminActivityLog({
        actorUid: caller.uid,
        actorEmail: caller.email || caller.uid,
        action: 'USER_DELETED',
        targetType: 'USER',
        targetId: targetUid,
        summary: `Deleted ${label}${email ? ` (${email})` : ''} from server; purged ${mlmResult.purgedLogsCount} referral history record(s), ${purgedSessionsCount} session(s), re-parented ${mlmResult.reparentedCount} child(ren).`,
      });
    }

    res.json({
      ok: true,
      deleted: accounts.length - next.length,
      purgedReferralLogs: mlmResult.purgedLogsCount,
      purgedSessions: purgedSessionsCount,
      reparentedChildren: mlmResult.reparentedCount,
    });
  });

  // Secure Binance-style P2P Marketplace & Escrow routes
  registerP2PRoutes(app, {
    dataDir: path.resolve(__dirname, 'data'),
    resolveAuthCaller,
    parseClientIp,
    onAdminActivity: appendAdminActivityLog,
  });

  // ---------------- NOTIFICATION SETTINGS, INBOX & ADMIN SENDER ----------------
  type NotifEventKey =
    | 'user_registration'
    | 'referral'
    | 'deposit_request'
    | 'deposit_complete'
    | 'withdrawal_request'
    | 'withdraw_complete'
    | 'live_chat_request'
    | 'live_chat_message'
    | 'merchant_registration'
    | 'system_error_warning';
  type NotifStaffRole = 'ADMIN' | 'MODERATOR' | 'EDITOR';
  type NotifRecipientRole = NotifStaffRole | 'USER';
  type NotifSeverity = 'info' | 'success' | 'warning' | 'error';

  interface NotifRolePrefs {
    events: Record<NotifEventKey, boolean>;
    toastEnabled: boolean;
    soundEnabled: boolean;
  }
  interface NotifSettings {
    roles: Record<NotifStaffRole, NotifRolePrefs>;
    updatedAt: string;
    updatedBy: string;
  }
  interface StoredNotificationItem {
    id: string;
    kind: 'SYSTEM_EVENT' | 'ADMIN_MESSAGE';
    eventKey?: NotifEventKey;
    severity: NotifSeverity;
    title: string;
    message: string;
    targetRoles: NotifRecipientRole[];
    targetUserIds: string[];
    targetSummary: string;
    senderUid: string;
    senderName: string;
    senderRole: NotifRecipientRole | 'SYSTEM';
    readBy: string[];
    createdAt: string;
  }
  interface NotifStore {
    settings: NotifSettings;
    items: StoredNotificationItem[];
  }

  const NOTIF_EVENT_KEYS: NotifEventKey[] = [
    'user_registration',
    'referral',
    'deposit_request',
    'deposit_complete',
    'withdrawal_request',
    'withdraw_complete',
    'live_chat_request',
    'live_chat_message',
    'merchant_registration',
    'system_error_warning',
  ];
  const NOTIF_STAFF_ROLES: NotifStaffRole[] = ['ADMIN', 'MODERATOR', 'EDITOR'];
  const MAX_STORED_NOTIFICATIONS = 400;

  function makeDefaultNotifEvents(allTrue = true): Record<NotifEventKey, boolean> {
    return {
      user_registration: allTrue,
      referral: allTrue,
      deposit_request: allTrue,
      deposit_complete: allTrue,
      withdrawal_request: allTrue,
      withdraw_complete: allTrue,
      live_chat_request: allTrue,
      live_chat_message: allTrue,
      merchant_registration: allTrue,
      system_error_warning: allTrue,
    };
  }

  function makeDefaultNotifSettings(): NotifSettings {
    return {
      roles: {
        ADMIN: { events: makeDefaultNotifEvents(true), toastEnabled: true, soundEnabled: true },
        MODERATOR: {
          events: { ...makeDefaultNotifEvents(true), merchant_registration: false, system_error_warning: false },
          toastEnabled: true,
          soundEnabled: true,
        },
        EDITOR: {
          events: {
            user_registration: false,
            referral: true,
            deposit_request: false,
            deposit_complete: false,
            withdrawal_request: false,
            withdraw_complete: false,
            live_chat_request: true,
            live_chat_message: true,
            merchant_registration: false,
            system_error_warning: false,
          },
          toastEnabled: true,
          soundEnabled: false,
        },
      },
      updatedAt: '',
      updatedBy: 'SYSTEM',
    };
  }

  function normalizeRolePrefs(raw: Partial<NotifRolePrefs> | undefined, fallback: NotifRolePrefs): NotifRolePrefs {
    const ev = makeDefaultNotifEvents(false);
    for (const k of NOTIF_EVENT_KEYS) {
      ev[k] = typeof raw?.events?.[k] === 'boolean' ? raw.events[k] : fallback.events[k];
    }
    return {
      events: ev,
      toastEnabled: typeof raw?.toastEnabled === 'boolean' ? raw.toastEnabled : fallback.toastEnabled,
      soundEnabled: typeof raw?.soundEnabled === 'boolean' ? raw.soundEnabled : fallback.soundEnabled,
    };
  }

  function loadNotifStore(): NotifStore {
    const defSettings = makeDefaultNotifSettings();
    const raw = readJsonFile<Partial<NotifStore>>(NOTIFICATIONS_FILE, {
      settings: defSettings,
      items: [],
    });
    const settings: NotifSettings = {
      roles: {
        ADMIN: normalizeRolePrefs(raw.settings?.roles?.ADMIN, defSettings.roles.ADMIN),
        MODERATOR: normalizeRolePrefs(raw.settings?.roles?.MODERATOR, defSettings.roles.MODERATOR),
        EDITOR: normalizeRolePrefs(raw.settings?.roles?.EDITOR, defSettings.roles.EDITOR),
      },
      updatedAt: typeof raw.settings?.updatedAt === 'string' ? raw.settings.updatedAt : '',
      updatedBy: typeof raw.settings?.updatedBy === 'string' ? raw.settings.updatedBy : 'SYSTEM',
    };
    const items = Array.isArray(raw.items) ? raw.items.slice(0, MAX_STORED_NOTIFICATIONS) : [];
    return { settings, items };
  }

  function saveNotifStore(store: NotifStore): void {
    const trimmed: NotifStore = {
      settings: store.settings,
      items: store.items.slice(0, MAX_STORED_NOTIFICATIONS),
    };
    writeJsonFile(NOTIFICATIONS_FILE, trimmed);
  }

  function resolveCallerNotifRole(caller: VerifiedCaller): NotifRecipientRole {
    if (caller.isAdmin) return 'ADMIN';
    const mlmStore = loadMlmStore();
    const foundRole = findCallerMlmRole(caller, mlmStore);
    if (foundRole === 'ADMIN' || foundRole === 'MODERATOR' || foundRole === 'EDITOR') {
      return foundRole;
    }
    const accounts = loadAccounts();
    const acct = accounts.find(
      (a) => a.uid === caller.uid || (caller.email && a.email === caller.email.toLowerCase())
    );
    if (acct && (acct.role === 'ADMIN' || acct.role === 'MODERATOR' || acct.role === 'EDITOR')) {
      return acct.role;
    }
    if (caller.permissions.includes('manage_users') || caller.permissions.includes('manage_deposits')) {
      return 'MODERATOR';
    }
    if (caller.permissions.includes('manage_support') || caller.permissions.includes('manage_referrals')) {
      return 'EDITOR';
    }
    return 'USER';
  }

  function buildNotifDirectory() {
    const accounts = loadAccounts();
    const mlmStore = loadMlmStore();
    const byUid = new Map<
      string,
      {
        uid: string;
        displayName: string;
        email: string;
        role: NotifRecipientRole;
        referralCode: string;
        parentCode: string;
        chainCodes: string[];
      }
    >();

    for (const a of accounts) {
      byUid.set(a.uid, {
        uid: a.uid,
        displayName: a.displayName || a.email.split('@')[0] || a.uid,
        email: a.email || '',
        role: a.role || 'USER',
        referralCode: (a.referralCode || '').toUpperCase(),
        parentCode: (a.parentCode || '').toUpperCase(),
        chainCodes: [a.parentCode, a.referralCode].filter(Boolean).map((x) => String(x).toUpperCase()),
      });
    }

    for (const n of mlmStore.nodes) {
      const existing = byUid.get(n.uid);
      const chainSet = new Set<string>([
        ...(existing?.chainCodes || []),
        ...(Array.isArray(n.chainCodes) ? n.chainCodes.map((x) => String(x).toUpperCase()) : []),
        ...(n.parentCode ? [n.parentCode.toUpperCase()] : []),
        ...(n.referralCode ? [n.referralCode.toUpperCase()] : []),
      ]);
      byUid.set(n.uid, {
        uid: n.uid,
        displayName: n.displayName || existing?.displayName || n.uid,
        email: n.email || existing?.email || '',
        role: (n.role || existing?.role || 'USER') as NotifRecipientRole,
        referralCode: (n.referralCode || existing?.referralCode || '').toUpperCase(),
        parentCode: (n.parentCode || existing?.parentCode || '').toUpperCase(),
        chainCodes: Array.from(chainSet),
      });
    }

    const users = Array.from(byUid.values()).sort((a, b) => a.displayName.localeCompare(b.displayName));
    const codeMap = new Map<
      string,
      { code: string; ownerUid: string; ownerName: string; ownerRole: NotifRecipientRole; downlineCount: number }
    >();
    for (const u of users) {
      if (!u.referralCode) continue;
      if (!codeMap.has(u.referralCode)) {
        codeMap.set(u.referralCode, {
          code: u.referralCode,
          ownerUid: u.uid,
          ownerName: u.displayName,
          ownerRole: u.role,
          downlineCount: 0,
        });
      }
    }
    for (const u of users) {
      for (const c of u.chainCodes) {
        const entry = codeMap.get(c);
        if (entry && entry.ownerUid !== u.uid) {
          entry.downlineCount += 1;
        }
      }
    }
    return {
      users,
      referralCodes: Array.from(codeMap.values()).sort((a, b) => b.downlineCount - a.downlineCount || a.code.localeCompare(b.code)),
    };
  }

  function emitSystemNotification(input: {
    eventKey: NotifEventKey;
    title: string;
    message: string;
    severity?: NotifSeverity;
    senderUid?: string;
    senderName?: string;
  }): StoredNotificationItem | null {
    const store = loadNotifStore();
    const targetRoles = NOTIF_STAFF_ROLES.filter((role) => Boolean(store.settings.roles[role]?.events?.[input.eventKey]));
    if (targetRoles.length === 0) return null;

    const item: StoredNotificationItem = {
      id: `ntf_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
      kind: 'SYSTEM_EVENT',
      eventKey: input.eventKey,
      severity:
        input.severity ||
        (input.eventKey === 'system_error_warning'
          ? 'error'
          : input.eventKey === 'deposit_request' || input.eventKey === 'withdrawal_request'
            ? 'warning'
            : input.eventKey === 'referral' || input.eventKey === 'deposit_complete' || input.eventKey === 'withdraw_complete'
              ? 'success'
              : 'info'),
      title: String(input.title || '').trim().slice(0, 120) || 'Platform Alert',
      message: String(input.message || '').trim().slice(0, 500),
      targetRoles,
      targetUserIds: [],
      targetSummary: targetRoles.join(', '),
      senderUid: String(input.senderUid || 'SYSTEM').slice(0, 140),
      senderName: String(input.senderName || 'System').slice(0, 80),
      senderRole: 'SYSTEM',
      readBy: [],
      createdAt: new Date().toISOString(),
    };
    store.items.unshift(item);
    saveNotifStore(store);
    return item;
  }

  const notifEventsShape = z.object({
    user_registration: z.boolean(),
    referral: z.boolean(),
    deposit_request: z.boolean(),
    deposit_complete: z.boolean(),
    withdrawal_request: z.boolean(),
    withdraw_complete: z.boolean(),
    live_chat_request: z.boolean(),
    live_chat_message: z.boolean(),
    merchant_registration: z.boolean().optional().default(true),
    system_error_warning: z.boolean(),
  });
  const notifRolePrefsSchema = z.object({
    events: notifEventsShape,
    toastEnabled: z.boolean(),
    soundEnabled: z.boolean(),
  });
  const notifSettingsPatchSchema = z.object({
    roles: z.object({
      ADMIN: notifRolePrefsSchema,
      MODERATOR: notifRolePrefsSchema,
      EDITOR: notifRolePrefsSchema,
    }),
  });

  app.get('/api/notifications/settings', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const caller = await resolveAuthCaller(req);
    if (!caller) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const callerRole = resolveCallerNotifRole(caller);
    if (callerRole === 'USER' && !caller.isAdmin) {
      res.status(403).json({ error: 'Staff access required to view notification settings.' });
      return;
    }
    const store = loadNotifStore();
    res.json({ settings: store.settings, callerRole });
  });

  app.post('/api/notifications/settings', async (req, res) => {
    const caller = await resolveAuthCaller(req);
    if (!caller) {
      res.status(401).json({ error: 'Admin session expired or missing. Please sign in again.' });
      return;
    }
    if (!caller.isAdmin && !callerHasPermission(caller, 'manage_config')) {
      res.status(403).json({ error: 'Only Admin can modify role notification settings.' });
      return;
    }
    const parsed = notifSettingsPatchSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid notification settings payload.' });
      return;
    }
    const store = loadNotifStore();
    store.settings = {
      roles: parsed.data.roles,
      updatedAt: new Date().toISOString(),
      updatedBy: caller.email || caller.uid,
    };
    saveNotifStore(store);
    appendAdminActivityLog({
      actorUid: caller.uid,
      actorEmail: caller.email || caller.uid,
      action: 'NOTIFICATION_SETTINGS_UPDATED',
      targetType: 'CONFIG',
      targetId: 'notifications',
      summary: 'Updated Admin, Moderator, and Editor notification settings.',
    });
    res.json({ ok: true, settings: store.settings });
  });

  app.get('/api/notifications/targets', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const caller = await resolveAuthCaller(req);
    if (!caller) {
      res.status(401).json({ error: 'Admin session expired or missing.' });
      return;
    }
    if (!caller.isAdmin) {
      res.status(403).json({ error: 'Only Admin can query notification recipient targets.' });
      return;
    }
    res.json(buildNotifDirectory());
  });

  app.get('/api/notifications/inbox', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const caller = await resolveAuthCaller(req);
    if (!caller) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const callerRole = resolveCallerNotifRole(caller);
    const scope = req.query.scope === 'all' && caller.isAdmin ? 'all' : 'mine';
    const rawLimit = Number(req.query.limit || 60);
    const limit = Number.isFinite(rawLimit) ? Math.max(10, Math.min(200, Math.round(rawLimit))) : 60;
    const store = loadNotifStore();

    const filtered = store.items.filter((item) => {
      if (scope === 'all') return true;
      const directHit = item.targetUserIds.includes(caller.uid);
      if (directHit) return true;
      const roleHit = item.targetRoles.includes(callerRole);
      if (!roleHit) return false;
      if (item.kind === 'SYSTEM_EVENT' && item.eventKey && callerRole !== 'USER') {
        return Boolean(store.settings.roles[callerRole]?.events?.[item.eventKey]);
      }
      return true;
    });

    const mapped = filtered.slice(0, limit).map((item) => ({
      id: item.id,
      kind: item.kind,
      eventKey: item.eventKey,
      severity: item.severity,
      title: item.title,
      message: item.message,
      targetRoles: item.targetRoles,
      targetUserIds: item.targetUserIds,
      targetSummary: item.targetSummary,
      senderUid: item.senderUid,
      senderName: item.senderName,
      senderRole: item.senderRole,
      isRead: item.readBy.includes(caller.uid),
      createdAt: item.createdAt,
    }));

    const unreadCount = filtered.reduce((acc, item) => acc + (item.readBy.includes(caller.uid) ? 0 : 1), 0);
    const rolePrefs =
      callerRole === 'USER'
        ? { toastEnabled: true, soundEnabled: true }
        : {
            toastEnabled: store.settings.roles[callerRole].toastEnabled,
            soundEnabled: store.settings.roles[callerRole].soundEnabled,
          };

    res.json({
      items: mapped,
      unreadCount,
      callerRole,
      rolePrefs,
    });
  });

  const sendAdminNotifSchema = z.object({
    targetMode: z.enum(['USERNAME', 'USER_ID', 'REFERRAL_CODE', 'ROLE']),
    targetValue: z.string().trim().max(160).optional().default(''),
    broadcastGroup: z.enum(['ALL_USERS', 'ALL_MODERATORS', 'ALL_EDITORS', 'ALL_STAFF', 'EVERYONE']).optional(),
    includeDownline: z.boolean().optional().default(true),
    fallbackTargetUids: z.array(z.string().trim().min(1).max(140)).max(100).optional(),
    fallbackTargetLabel: z.string().trim().max(120).optional(),
    severity: z.enum(['info', 'success', 'warning', 'error']).default('info'),
    title: z.string().trim().min(1, 'Notification title is required.').max(120),
    message: z.string().trim().min(1, 'Notification message is required.').max(600),
  });

  app.post('/api/notifications/send', async (req, res) => {
    const caller = await resolveAuthCaller(req);
    if (!caller) {
      res.status(401).json({ error: 'Admin session expired or missing. Please sign in again.' });
      return;
    }
    if (!caller.isAdmin) {
      res.status(403).json({ error: 'Only Admin can send manual notifications.' });
      return;
    }
    const parsed = sendAdminNotifSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid notification payload.' });
      return;
    }
    const {
      targetMode,
      targetValue,
      broadcastGroup,
      includeDownline,
      fallbackTargetUids,
      fallbackTargetLabel,
      severity,
      title,
      message,
    } = parsed.data;

    const dir = buildNotifDirectory();
    let targetRoles: NotifRecipientRole[] = [];
    let targetUserIds: string[] = [];
    let targetSummary = '';
    let matchedCount = 0;

    if (targetMode === 'ROLE') {
      switch (broadcastGroup) {
        case 'ALL_MODERATORS':
          targetRoles = ['MODERATOR'];
          targetSummary = 'All Moderators';
          matchedCount = dir.users.filter((u) => u.role === 'MODERATOR').length;
          break;
        case 'ALL_EDITORS':
          targetRoles = ['EDITOR'];
          targetSummary = 'All Editors';
          matchedCount = dir.users.filter((u) => u.role === 'EDITOR').length;
          break;
        case 'ALL_STAFF':
          targetRoles = ['ADMIN', 'MODERATOR', 'EDITOR'];
          targetSummary = 'All Staff (Admin, Moderator, Editor)';
          matchedCount = dir.users.filter((u) => u.role !== 'USER').length;
          break;
        case 'EVERYONE':
          targetRoles = ['ADMIN', 'MODERATOR', 'EDITOR', 'USER'];
          targetSummary = 'Everyone (Users & Staff)';
          matchedCount = dir.users.length;
          break;
        default:
          targetRoles = ['USER'];
          targetSummary = 'All Users';
          matchedCount = dir.users.filter((u) => u.role === 'USER').length;
          break;
      }
    } else if (targetMode === 'USER_ID') {
      const cleanId = targetValue.trim();
      if (!cleanId) {
        res.status(400).json({ error: 'Please enter or select a User ID.' });
        return;
      }
      const matched = dir.users.find((u) => u.uid === cleanId);
      if (matched) {
        targetUserIds = [matched.uid];
        targetSummary = `User ID: ${matched.displayName} (${matched.uid})`;
        matchedCount = 1;
      } else if (fallbackTargetUids && fallbackTargetUids.length > 0) {
        targetUserIds = Array.from(new Set(fallbackTargetUids));
        targetSummary = fallbackTargetLabel ? `User ID: ${fallbackTargetLabel}` : `User ID: ${cleanId}`;
        matchedCount = targetUserIds.length;
      } else {
        targetUserIds = [cleanId];
        targetSummary = `User ID: ${cleanId}`;
        matchedCount = 1;
      }
    } else if (targetMode === 'USERNAME') {
      const needle = targetValue.trim().toLowerCase();
      if (!needle) {
        res.status(400).json({ error: 'Please enter or select a username.' });
        return;
      }
      const matches = dir.users.filter(
        (u) =>
          u.displayName.toLowerCase() === needle ||
          u.email.toLowerCase() === needle ||
          u.displayName.toLowerCase().includes(needle)
      );
      const idSet = new Set<string>(matches.map((m) => m.uid));
      if (fallbackTargetUids) {
        for (const fid of fallbackTargetUids) idSet.add(fid);
      }
      if (idSet.size === 0) {
        res.status(404).json({ error: `No user, moderator, or editor found matching "${targetValue}".` });
        return;
      }
      targetUserIds = Array.from(idSet);
      targetSummary =
        fallbackTargetLabel ||
        (matches.length === 1
          ? `${matches[0].displayName} (${matches[0].role})`
          : `Username "${targetValue}" (${targetUserIds.length} recipient${targetUserIds.length === 1 ? '' : 's'})`);
      matchedCount = targetUserIds.length;
    } else if (targetMode === 'REFERRAL_CODE') {
      const cleanCode = targetValue.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
      if (!cleanCode) {
        res.status(400).json({ error: 'Please enter or select a Referral Hierarchy code.' });
        return;
      }
      const matchedUsers = dir.users.filter((u) => {
        if (u.referralCode === cleanCode) return true;
        if (includeDownline && (u.parentCode === cleanCode || u.chainCodes.includes(cleanCode))) return true;
        return false;
      });
      const idSet = new Set<string>(matchedUsers.map((u) => u.uid));
      if (fallbackTargetUids) {
        for (const fid of fallbackTargetUids) idSet.add(fid);
      }
      if (idSet.size === 0) {
        res.status(404).json({ error: `No users found for referral hierarchy code "${cleanCode}".` });
        return;
      }
      targetUserIds = Array.from(idSet);
      targetSummary = `Referral ${cleanCode}${includeDownline ? ' + Downline' : ''} (${targetUserIds.length} recipient${targetUserIds.length === 1 ? '' : 's'})`;
      matchedCount = targetUserIds.length;
    }

    const store = loadNotifStore();
    const record: StoredNotificationItem = {
      id: `ntf_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
      kind: 'ADMIN_MESSAGE',
      severity,
      title,
      message,
      targetRoles,
      targetUserIds,
      targetSummary,
      senderUid: caller.uid,
      senderName: caller.email ? caller.email.split('@')[0] : 'Admin',
      senderRole: 'ADMIN',
      readBy: [],
      createdAt: new Date().toISOString(),
    };
    store.items.unshift(record);
    saveNotifStore(store);

    appendAdminActivityLog({
      actorUid: caller.uid,
      actorEmail: caller.email || caller.uid,
      action: 'NOTIFICATION_SENT',
      targetType: 'NOTIFICATION',
      targetId: record.id,
      summary: `Sent "${title}" to ${targetSummary}.`,
    });

    res.status(201).json({
      ok: true,
      notification: { ...record, isRead: false },
      matchedCount,
    });
  });

  const reportNotifEventSchema = z.object({
    eventKey: z.enum([
      'user_registration',
      'referral',
      'deposit_request',
      'deposit_complete',
      'withdrawal_request',
      'withdraw_complete',
      'live_chat_request',
      'live_chat_message',
      'merchant_registration',
      'system_error_warning',
    ]),
    title: z.string().trim().min(1).max(120),
    message: z.string().trim().min(1).max(500),
    severity: z.enum(['info', 'success', 'warning', 'error']).optional(),
  });

  app.post('/api/notifications/event', async (req, res) => {
    const caller = await resolveAuthCaller(req);
    if (!caller) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (hitRateLimit(`ntf_evt:${caller.uid}`, 40, 60_000)) {
      res.status(429).json({ error: 'Too many notification events.' });
      return;
    }
    const parsed = reportNotifEventSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid notification event.' });
      return;
    }
    const { eventKey, title, message, severity } = parsed.data;
    // Gate staff-only financial completion alerts to verified staff/admin callers
    if (eventKey === 'deposit_complete' && !caller.isAdmin && !callerHasPermission(caller, 'manage_deposits')) {
      res.status(403).json({ error: 'Insufficient permission to emit deposit completion alert.' });
      return;
    }
    if (eventKey === 'withdraw_complete' && !caller.isAdmin && !callerHasPermission(caller, 'manage_withdrawals')) {
      res.status(403).json({ error: 'Insufficient permission to emit withdrawal completion alert.' });
      return;
    }

    const created = emitSystemNotification({
      eventKey,
      title,
      message,
      severity,
      senderUid: caller.uid,
      senderName: caller.email ? caller.email.split('@')[0] : caller.uid.slice(0, 12),
    });
    res.json({ ok: true, delivered: Boolean(created), id: created?.id });
  });

  const markReadSchema = z.object({
    id: z.string().trim().max(120).optional(),
    all: z.boolean().optional(),
  });

  app.post('/api/notifications/mark-read', async (req, res) => {
    const caller = await resolveAuthCaller(req);
    if (!caller) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const parsed = markReadSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid request.' });
      return;
    }
    const store = loadNotifStore();
    const callerRole = resolveCallerNotifRole(caller);
    let changed = false;
    for (const item of store.items) {
      const relevant =
        parsed.data.all &&
        (item.targetUserIds.includes(caller.uid) || item.targetRoles.includes(callerRole) || caller.isAdmin);
      const exact = parsed.data.id && item.id === parsed.data.id;
      if ((relevant || exact) && !item.readBy.includes(caller.uid)) {
        item.readBy.push(caller.uid);
        changed = true;
      }
    }
    if (changed) saveNotifStore(store);
    res.json({ ok: true });
  });

  app.delete('/api/notifications/:id', async (req, res) => {
    const caller = await resolveAuthCaller(req);
    if (!caller || !caller.isAdmin) {
      res.status(403).json({ error: 'Only Admin can delete notifications.' });
      return;
    }
    const id = String(req.params.id || '').trim();
    const store = loadNotifStore();
    const next = store.items.filter((item) => item.id !== id);
    if (next.length !== store.items.length) {
      store.items = next;
      saveNotifStore(store);
    }
    res.json({ ok: true });
  });

  // Report whether the Android APK file, admin URL, or external APK_DOWNLOAD_URL is currently available
  app.get('/api/apk/status', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const info = resolveActiveApkTarget();
    res.json({
      available: info.available,
      mode: info.mode,
      url: info.url,
      fileSizeBytes: info.fileSizeBytes,
      versionLabel: info.versionLabel,
      updatedAt: info.updatedAt,
    });
  });

  // ---------------- ADMIN CACHE & JUNK FILE CLEANER ----------------
  function scanServerJunkFiles(): Array<{ fullPath: string; relName: string; sizeBytes: number }> {
    const found: Array<{ fullPath: string; relName: string; sizeBytes: number }> = [];
    const walk = (dir: string, depth: number) => {
      if (depth > 2 || !fs.existsSync(dir)) return;
      let entries: fs.Dirent[] = [];
      try {
        entries = fs.readdirSync(dir, { withFileTypes: true });
      } catch {
        return;
      }
      for (const entry of entries) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          walk(full, depth + 1);
          continue;
        }
        const lower = entry.name.toLowerCase();
        const isJunkExt =
          lower.endsWith('.tmp') ||
          lower.endsWith('.bak') ||
          lower.endsWith('.old') ||
          lower.endsWith('.cache') ||
          lower.endsWith('.log') ||
          lower === '.ds_store' ||
          lower === 'thumbs.db';
        if (!isJunkExt) continue;
        try {
          const st = fs.statSync(full);
          if (st.isFile()) {
            found.push({
              fullPath: full,
              relName: path.relative(PLATFORM_DATA_DIR, full),
              sizeBytes: st.size,
            });
          }
        } catch {
          // ignore unreadable file
        }
      }
    };
    walk(PLATFORM_DATA_DIR, 0);
    return found;
  }

  function countExpiredCacheState() {
    const now = Date.now();
    let expiredOtps = 0;
    for (const ch of otpStore.values()) {
      if (now > ch.expiresAtMs) expiredOtps += 1;
    }
    let expiredRateBuckets = 0;
    for (const bucket of genericRateBuckets.values()) {
      const alive = bucket.stamps.filter((t) => now - t < bucket.windowMs);
      if (alive.length === 0) expiredRateBuckets += 1;
    }
    let expiredOtpSendBuckets = 0;
    for (const stamps of otpSendHistory.values()) {
      const alive = stamps.filter((t) => now - t < 15 * 60_000);
      if (alive.length === 0) expiredOtpSendBuckets += 1;
    }
    const junkFiles = scanServerJunkFiles();
    const junkBytes = junkFiles.reduce((sum, f) => sum + f.sizeBytes, 0);
    const notifStore = loadNotifStore();
    const thirtyDaysAgoMs = now - 30 * 24 * 60 * 60_000;
    const oldNotifications = notifStore.items.filter((item) => {
      const ts = Date.parse(item.createdAt || '');
      return Number.isFinite(ts) && ts < thirtyDaysAgoMs;
    }).length;
    return {
      expiredOtps,
      expiredRateBuckets: expiredRateBuckets + expiredOtpSendBuckets,
      junkFileCount: junkFiles.length,
      junkBytes,
      oldNotifications,
      junkFiles,
      totalItems: expiredOtps + expiredRateBuckets + expiredOtpSendBuckets + junkFiles.length + oldNotifications,
    };
  }

  app.get('/api/admin/cache/stats', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const caller = await resolveAuthCaller(req);
    if (!caller) {
      res.status(401).json({ error: 'Admin session expired or missing.' });
      return;
    }
    if (!caller.isAdmin && !callerHasPermission(caller, 'manage_config')) {
      res.status(403).json({ error: 'Admin authorization required.' });
      return;
    }
    const stats = countExpiredCacheState();
    res.json({
      expiredOtps: stats.expiredOtps,
      expiredRateBuckets: stats.expiredRateBuckets,
      junkFileCount: stats.junkFileCount,
      junkBytes: stats.junkBytes,
      oldNotifications: stats.oldNotifications,
      totalItems: stats.totalItems,
      sseClients: sseClients.size,
      checkedAt: new Date().toISOString(),
    });
  });

  app.post('/api/admin/cache/clean', async (req, res) => {
    const caller = await resolveAuthCaller(req);
    if (!caller) {
      res.status(401).json({ error: 'Admin session expired or missing.' });
      return;
    }
    if (!caller.isAdmin && !callerHasPermission(caller, 'manage_config')) {
      res.status(403).json({ error: 'Admin authorization required.' });
      return;
    }
    const cleanOldNotifications = req.body?.cleanOldNotifications !== false;
    const now = Date.now();

    let clearedOtps = 0;
    for (const [key, ch] of otpStore.entries()) {
      if (now > ch.expiresAtMs) {
        otpStore.delete(key);
        clearedOtps += 1;
      }
    }

    let clearedRateBuckets = 0;
    for (const [key, bucket] of genericRateBuckets.entries()) {
      const alive = bucket.stamps.filter((t) => now - t < bucket.windowMs);
      if (alive.length === 0) {
        genericRateBuckets.delete(key);
        clearedRateBuckets += 1;
      } else if (alive.length !== bucket.stamps.length) {
        genericRateBuckets.set(key, { stamps: alive, windowMs: bucket.windowMs });
      }
    }
    for (const [key, stamps] of otpSendHistory.entries()) {
      const alive = stamps.filter((t) => now - t < 15 * 60_000);
      if (alive.length === 0) {
        otpSendHistory.delete(key);
        clearedRateBuckets += 1;
      } else if (alive.length !== stamps.length) {
        otpSendHistory.set(key, alive);
      }
    }

    const junkFiles = scanServerJunkFiles();
    let deletedJunkFiles = 0;
    let freedBytes = 0;
    const baseResolved = path.resolve(PLATFORM_DATA_DIR);
    for (const f of junkFiles) {
      const resolvedTarget = path.resolve(f.fullPath);
      if (!resolvedTarget.startsWith(baseResolved + path.sep)) continue;
      try {
        fs.unlinkSync(resolvedTarget);
        deletedJunkFiles += 1;
        freedBytes += f.sizeBytes;
      } catch {
        // ignore locked file
      }
    }

    let clearedNotifications = 0;
    if (cleanOldNotifications) {
      const notifStore = loadNotifStore();
      const thirtyDaysAgoMs = now - 30 * 24 * 60 * 60_000;
      const kept = notifStore.items.filter((item) => {
        const ts = Date.parse(item.createdAt || '');
        return !Number.isFinite(ts) || ts >= thirtyDaysAgoMs;
      });
      clearedNotifications = notifStore.items.length - kept.length;
      if (clearedNotifications > 0) {
        notifStore.items = kept;
        saveNotifStore(notifStore);
      }
    }

    const totalCleaned = clearedOtps + clearedRateBuckets + deletedJunkFiles + clearedNotifications;
    appendAdminActivityLog({
      actorUid: caller.uid,
      actorEmail: caller.email || caller.uid,
      action: 'CACHE_CLEANED',
      targetType: 'SYSTEM',
      targetId: 'cache-cleaner',
      summary: `Cleaned ${totalCleaned} stale cache/junk items (${freedBytes} bytes freed).`,
    });

    res.json({
      ok: true,
      clearedOtps,
      clearedRateBuckets,
      deletedJunkFiles,
      clearedNotifications,
      freedBytes,
      totalCleaned,
      remaining: countExpiredCacheState(),
    });
  });

  // =========================================================================
  // Custom Board Animations, Pop-up Ads/Announcements, Free Mode & Presence
  // =========================================================================
  const ANIMATIONS_FILE = path.join(PLATFORM_DATA_DIR, 'board-animations.json');
  const POPUPS_FILE = path.join(PLATFORM_DATA_DIR, 'platform-popups.json');
  const GAME_MODES_FILE = path.join(PLATFORM_DATA_DIR, 'game-modes.json');
  const DEMO_WALLETS_FILE = path.join(PLATFORM_DATA_DIR, 'demo-wallets.json');

  const safeColorHex = z.string().regex(/^#[0-9a-fA-F]{6}$/);
  const safeOptionalUrl = z
    .string()
    .trim()
    .max(600)
    .optional()
    .default('')
    .refine(
      (v) => v === '' || /^https:\/\//i.test(v) || v.startsWith('/'),
      'URL must start with https:// or /'
    );

  const boardAnimationSchema = z.object({
    id: z.string().trim().min(1).max(80).optional(),
    name: z.string().trim().min(1).max(80),
    type: z.enum([
      'pulse_orb',
      'floating_spark',
      'rotating_ring',
      'glow_wave',
      'neon_frame',
      'star_twinkle',
      'badge_bounce',
      'confetti_burst',
    ]),
    color: safeColorHex,
    secondaryColor: safeColorHex.default('#fde047'),
    sizePx: z.number().min(20).max(360),
    xPct: z.number().min(0).max(100),
    yPct: z.number().min(0).max(100),
    speedSec: z.number().min(0.6).max(20),
    opacity: z.number().min(0.05).max(1),
    label: z.string().trim().max(40).optional().default(''),
    enabled: z.boolean().default(true),
  });

  type ServerBoardAnimation = z.infer<typeof boardAnimationSchema> & {
    id: string;
    createdAt: string;
    updatedAt: string;
  };

  function loadAnimationsStore(): ServerBoardAnimation[] {
    const raw = readJsonFile<{ items?: ServerBoardAnimation[] }>(ANIMATIONS_FILE, { items: [] });
    return Array.isArray(raw.items) ? raw.items : [];
  }

  function saveAnimationsStore(items: ServerBoardAnimation[]): void {
    writeJsonFile(ANIMATIONS_FILE, { items });
    broadcastRealtimeEvent('animations');
  }

  app.get('/api/platform/animations', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ items: loadAnimationsStore() });
  });

  app.post('/api/platform/animations', async (req, res) => {
    const caller = await resolveAuthCaller(req);
    if (!caller || (!caller.isAdmin && !callerHasPermission(caller, 'manage_themes'))) {
      res.status(403).json({ error: 'Admin authorization required to manage board animations.' });
      return;
    }
    const parsed = boardAnimationSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid animation payload.' });
      return;
    }
    const items = loadAnimationsStore();
    const now = new Date().toISOString();
    const d = parsed.data;
    if (d.id) {
      const idx = items.findIndex((it) => it.id === d.id);
      if (idx >= 0) {
        items[idx] = { ...items[idx], ...d, id: d.id, updatedAt: now };
        saveAnimationsStore(items);
        res.json({ item: items[idx], items });
        return;
      }
    }
    const created: ServerBoardAnimation = {
      ...d,
      id: `anim_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      createdAt: now,
      updatedAt: now,
    };
    items.unshift(created);
    saveAnimationsStore(items);
    appendAdminActivityLog({
      actorUid: caller.uid,
      actorEmail: caller.email || caller.uid,
      action: 'BOARD_ANIMATION_SAVED',
      targetType: 'CONFIG',
      targetId: created.id,
      summary: `Saved board animation "${created.name}" (${created.type}).`,
    });
    res.status(201).json({ item: created, items });
  });

  app.delete('/api/platform/animations/:id', async (req, res) => {
    const caller = await resolveAuthCaller(req);
    if (!caller || (!caller.isAdmin && !callerHasPermission(caller, 'manage_themes'))) {
      res.status(403).json({ error: 'Admin authorization required to delete board animations.' });
      return;
    }
    const id = String(req.params.id || '');
    const items = loadAnimationsStore().filter((it) => it.id !== id);
    saveAnimationsStore(items);
    res.json({ ok: true, items });
  });

  // --- Pop-up Ads & Important Announcements ---
  const optionalHexColor = z
    .string()
    .trim()
    .optional()
    .default('')
    .refine((v) => v === '' || /^#[0-9a-fA-F]{6}$/.test(v), 'Color must be a 6-digit hex like #1a1508');

  const popupItemSchema = z.object({
    id: z.string().trim().min(1).max(80).optional(),
    kind: z.enum(['ad', 'announcement']),
    title: z.string().trim().min(1).max(120),
    message: z.string().trim().max(1000).optional().default(''),
    imageUrl: safeOptionalUrl,
    videoUrl: safeOptionalUrl,
    customHtml: z.string().max(15000).optional().default(''),
    ctaLabel: z.string().trim().max(40).optional().default(''),
    ctaUrl: safeOptionalUrl,
    target: z.enum(['board', 'all']).default('all'),
    targetUserIds: z
      .array(z.string().trim().min(1).max(120))
      .max(200)
      .optional()
      .default([]),
    animationStyle: z
      .enum(['none', 'pulse', 'float', 'glow', 'bounce', 'slide', 'zoom'])
      .optional()
      .default('zoom'),
    displaySize: z.enum(['compact', 'medium', 'large']).optional().default('medium'),
    durationSec: z.number().int().min(0).max(300).optional().default(0),
    bgHex: optionalHexColor,
    accentHex: optionalHexColor,
    textHex: optionalHexColor,
    onlyFreeMode: z.boolean().default(false),
    enabled: z.boolean().default(true),
    priority: z.number().int().min(1).max(100).default(10),
  });

  type ServerPopupItem = z.infer<typeof popupItemSchema> & {
    id: string;
    createdAt: string;
    updatedAt: string;
  };

  function loadPopupsStore(): ServerPopupItem[] {
    const raw = readJsonFile<{ items?: ServerPopupItem[] }>(POPUPS_FILE, { items: [] });
    return Array.isArray(raw.items) ? raw.items : [];
  }

  function savePopupsStore(items: ServerPopupItem[]): void {
    const sorted = [...items].sort((a, b) => (b.priority || 0) - (a.priority || 0));
    writeJsonFile(POPUPS_FILE, { items: sorted });
    broadcastRealtimeEvent('popups');
  }

  app.get('/api/platform/popups', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ items: loadPopupsStore() });
  });

  app.post('/api/platform/popups', async (req, res) => {
    const caller = await resolveAuthCaller(req);
    if (!caller || (!caller.isAdmin && !callerHasPermission(caller, 'manage_config'))) {
      res.status(403).json({ error: 'Admin authorization required to manage pop-ups.' });
      return;
    }
    const parsed = popupItemSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid pop-up payload.' });
      return;
    }
    const items = loadPopupsStore();
    const now = new Date().toISOString();
    const d = parsed.data;
    if (d.id) {
      const idx = items.findIndex((it) => it.id === d.id);
      if (idx >= 0) {
        items[idx] = { ...items[idx], ...d, id: d.id, updatedAt: now };
        savePopupsStore(items);
        res.json({ item: items[idx], items: loadPopupsStore() });
        return;
      }
    }
    const created: ServerPopupItem = {
      ...d,
      id: `pop_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      createdAt: now,
      updatedAt: now,
    };
    items.unshift(created);
    savePopupsStore(items);
    appendAdminActivityLog({
      actorUid: caller.uid,
      actorEmail: caller.email || caller.uid,
      action: created.kind === 'ad' ? 'AD_POPUP_SAVED' : 'ANNOUNCEMENT_POPUP_SAVED',
      targetType: 'CONFIG',
      targetId: created.id,
      summary: `Published ${created.kind} pop-up "${created.title}".`,
    });
    res.status(201).json({ item: created, items: loadPopupsStore() });
  });

  app.delete('/api/platform/popups/:id', async (req, res) => {
    const caller = await resolveAuthCaller(req);
    if (!caller || (!caller.isAdmin && !callerHasPermission(caller, 'manage_config'))) {
      res.status(403).json({ error: 'Admin authorization required to delete pop-ups.' });
      return;
    }
    const id = String(req.params.id || '');
    const items = loadPopupsStore().filter((it) => it.id !== id);
    savePopupsStore(items);
    res.json({ ok: true, items: loadPopupsStore() });
  });

  // --- Free Mode (Demo Version) vs Premium (Real-Money) Configuration ---
  const DEFAULT_GAME_MODES = {
    freeModeEnabled: true,
    freeModeAdsEnabled: true,
    defaultDemoCreditsMinor: 100000, // $1,000.00 demo balance
    dailyDemoRefillMinor: 25000, // $250.00 daily refill
    maxDemoStakeMinor: 10000, // $100.00 max demo stake
    demoRefillEnabled: true,
    freeModeLabel: 'Free Play (Demo)',
    premiumModeLabel: 'Premium (Real Money)',
    freeModeNotice: 'Practice free with virtual demo credits. Switch to Premium for real-money tables.',
    updatedAt: '',
    updatedBy: 'SYSTEM',
  };

  const gameModesPatchSchema = z.object({
    freeModeEnabled: z.boolean().optional(),
    freeModeAdsEnabled: z.boolean().optional(),
    defaultDemoCreditsMinor: z.number().int().min(0).max(100_000_000).optional(),
    dailyDemoRefillMinor: z.number().int().min(0).max(50_000_000).optional(),
    maxDemoStakeMinor: z.number().int().min(100).max(50_000_000).optional(),
    demoRefillEnabled: z.boolean().optional(),
    freeModeLabel: z.string().trim().min(2).max(40).optional(),
    premiumModeLabel: z.string().trim().min(2).max(40).optional(),
    freeModeNotice: z.string().trim().max(240).optional(),
  });

  function loadGameModesConfig() {
    const saved = readJsonFile<Partial<typeof DEFAULT_GAME_MODES>>(GAME_MODES_FILE, {});
    return { ...DEFAULT_GAME_MODES, ...saved };
  }

  interface ServerDemoWallet {
    uid: string;
    displayName: string;
    balanceMinor: number;
    lastRefillDate: string;
    totalRefills: number;
    updatedAt: string;
  }

  function loadDemoWallets(): Record<string, ServerDemoWallet> {
    return readJsonFile<Record<string, ServerDemoWallet>>(DEMO_WALLETS_FILE, {});
  }

  function saveDemoWallets(map: Record<string, ServerDemoWallet>): void {
    writeJsonFile(DEMO_WALLETS_FILE, map);
  }

  app.get('/api/platform/game-modes', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ config: loadGameModesConfig() });
  });

  app.post('/api/platform/game-modes', async (req, res) => {
    const caller = await resolveAuthCaller(req);
    if (!caller || (!caller.isAdmin && !callerHasPermission(caller, 'manage_config'))) {
      res.status(403).json({ error: 'Admin authorization required to update game modes.' });
      return;
    }
    const parsed = gameModesPatchSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid game mode configuration.' });
      return;
    }
    const current = loadGameModesConfig();
    const next = {
      ...current,
      ...parsed.data,
      updatedAt: new Date().toISOString(),
      updatedBy: caller.email || caller.uid,
    };
    writeJsonFile(GAME_MODES_FILE, next);
    broadcastRealtimeEvent('game_modes');
    appendAdminActivityLog({
      actorUid: caller.uid,
      actorEmail: caller.email || caller.uid,
      action: 'GAME_MODE_CONFIG_UPDATED',
      targetType: 'CONFIG',
      targetId: 'game-modes',
      summary: `Updated Free Mode (${next.freeModeEnabled ? 'ON' : 'OFF'}), ads=${next.freeModeAdsEnabled ? 'ON' : 'OFF'}, defaultDemo=${next.defaultDemoCreditsMinor}.`,
    });
    res.json({ ok: true, config: next });
  });

  app.get('/api/platform/game-modes/demo-wallets', async (req, res) => {
    const caller = await resolveAuthCaller(req);
    if (!caller || (!caller.isAdmin && !callerHasPermission(caller, 'manage_config'))) {
      res.status(403).json({ error: 'Admin authorization required.' });
      return;
    }
    const wallets = Object.values(loadDemoWallets()).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    res.json({ wallets });
  });

  app.post('/api/platform/game-modes/demo-wallet', async (req, res) => {
    const parsed = z
      .object({
        uid: z.string().trim().min(1).max(120),
        displayName: z.string().trim().max(80).optional(),
        action: z.enum(['get', 'refill', 'set', 'reset_all']),
        amountMinor: z.number().int().min(0).max(100_000_000).optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid demo wallet request.' });
      return;
    }
    const { uid, displayName, action, amountMinor } = parsed.data;
    const cfg = loadGameModesConfig();
    const map = loadDemoWallets();
    const today = new Date().toISOString().slice(0, 10);
    const now = new Date().toISOString();

    if (action === 'set' || action === 'reset_all') {
      const caller = await resolveAuthCaller(req);
      if (!caller || (!caller.isAdmin && !callerHasPermission(caller, 'manage_config'))) {
        res.status(403).json({ error: 'Admin authorization required to adjust demo balances.' });
        return;
      }
      if (action === 'reset_all') {
        const targetBal = typeof amountMinor === 'number' ? amountMinor : cfg.defaultDemoCreditsMinor;
        for (const key of Object.keys(map)) {
          map[key] = { ...map[key], balanceMinor: targetBal, updatedAt: now };
        }
        saveDemoWallets(map);
        broadcastRealtimeEvent('game_modes');
        res.json({ ok: true, count: Object.keys(map).length, balanceMinor: targetBal });
        return;
      }
      const nextBal = typeof amountMinor === 'number' ? amountMinor : cfg.defaultDemoCreditsMinor;
      map[uid] = {
        uid,
        displayName: displayName || map[uid]?.displayName || uid.slice(0, 12),
        balanceMinor: nextBal,
        lastRefillDate: map[uid]?.lastRefillDate || '',
        totalRefills: map[uid]?.totalRefills || 0,
        updatedAt: now,
      };
      saveDemoWallets(map);
      res.json({ ok: true, wallet: map[uid] });
      return;
    }

    if (!map[uid]) {
      map[uid] = {
        uid,
        displayName: displayName || uid.slice(0, 12),
        balanceMinor: cfg.defaultDemoCreditsMinor,
        lastRefillDate: today,
        totalRefills: 1,
        updatedAt: now,
      };
      saveDemoWallets(map);
      res.json({ ok: true, wallet: map[uid] });
      return;
    }

    if (action === 'refill') {
      if (!cfg.freeModeEnabled || !cfg.demoRefillEnabled) {
        res.status(403).json({ error: 'Demo refills are currently disabled by admin.' });
        return;
      }
      if (map[uid].lastRefillDate === today) {
        res.status(400).json({ error: 'Daily demo refill already claimed today.' });
        return;
      }
      map[uid] = {
        ...map[uid],
        displayName: displayName || map[uid].displayName,
        balanceMinor: map[uid].balanceMinor + cfg.dailyDemoRefillMinor,
        lastRefillDate: today,
        totalRefills: (map[uid].totalRefills || 0) + 1,
        updatedAt: now,
      };
      saveDemoWallets(map);
      res.json({ ok: true, wallet: map[uid] });
      return;
    }

    res.json({ ok: true, wallet: map[uid] });
  });

  // --- Player Presence & Offline Round Rejoin Lock ---
  interface ServerPresenceRecord {
    uid: string;
    displayName: string;
    roomId: string;
    roundKey: string;
    status: 'online' | 'offline';
    lastSeenMs: number;
    offlineSinceMs?: number;
    lockedUntilRoundEnds: boolean;
  }
  const presenceByKey = new Map<string, ServerPresenceRecord>();
  const PRESENCE_STALE_MS = 14_000;

  function pruneAndRefreshPresence(roomId?: string): ServerPresenceRecord[] {
    const now = Date.now();
    let changed = false;
    const out: ServerPresenceRecord[] = [];
    for (const [k, rec] of presenceByKey.entries()) {
      if (now - rec.lastSeenMs > 45 * 60_000) {
        presenceByKey.delete(k);
        continue;
      }
      if (rec.status === 'online' && now - rec.lastSeenMs > PRESENCE_STALE_MS) {
        rec.status = 'offline';
        rec.offlineSinceMs = now;
        if (rec.roundKey) rec.lockedUntilRoundEnds = true;
        changed = true;
      }
      if (!roomId || rec.roomId === roomId) {
        out.push({ ...rec });
      }
    }
    if (changed) broadcastRealtimeEvent('presence');
    return out;
  }

  app.get('/api/presence/status', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const roomId = typeof req.query.roomId === 'string' ? req.query.roomId.trim() : '';
    const entries = pruneAndRefreshPresence(roomId || undefined);
    res.json({ ok: true, entries, serverNowMs: Date.now() });
  });

  app.post('/api/presence/heartbeat', (req, res) => {
    const parsed = z
      .object({
        uid: z.string().trim().min(1).max(120),
        displayName: z.string().trim().max(80).optional().default('Player'),
        roomId: z.string().trim().min(1).max(120),
        roundKey: z.string().trim().max(160).optional().default(''),
        isSeated: z.boolean().optional().default(false),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid heartbeat payload.' });
      return;
    }
    const { uid, displayName, roomId, roundKey, isSeated } = parsed.data;
    const key = `${roomId}:${uid}`;
    const existing = presenceByKey.get(key);
    const now = Date.now();
    // If player previously exited unexpectedly in this same active round, keep them locked offline until round ends.
    if (
      existing &&
      existing.lockedUntilRoundEnds &&
      roundKey &&
      existing.roundKey === roundKey
    ) {
      res.json({ ok: true, locked: true, entry: existing });
      return;
    }
    const nextRec: ServerPresenceRecord = {
      uid,
      displayName,
      roomId,
      roundKey: isSeated ? roundKey : '',
      status: 'online',
      lastSeenMs: now,
      lockedUntilRoundEnds: false,
    };
    const statusChanged = !existing || existing.status !== 'online';
    presenceByKey.set(key, nextRec);
    if (statusChanged) broadcastRealtimeEvent('presence');
    res.json({ ok: true, locked: false, entry: nextRec });
  });

  app.post('/api/presence/offline', (req, res) => {
    const body = typeof req.body === 'string' ? (() => { try { return JSON.parse(req.body); } catch { return {}; } })() : (req.body || {});
    const parsed = z
      .object({
        uid: z.string().trim().min(1).max(120),
        roomId: z.string().trim().min(1).max(120),
        roundKey: z.string().trim().max(160).optional().default(''),
        isSeated: z.boolean().optional().default(true),
      })
      .safeParse(body);
    if (!parsed.success) {
      res.status(200).json({ ok: false });
      return;
    }
    const { uid, roomId, roundKey, isSeated } = parsed.data;
    const key = `${roomId}:${uid}`;
    const existing = presenceByKey.get(key);
    const now = Date.now();
    const rec: ServerPresenceRecord = {
      uid,
      displayName: existing?.displayName || 'Player',
      roomId,
      roundKey: roundKey || existing?.roundKey || '',
      status: 'offline',
      lastSeenMs: now,
      offlineSinceMs: now,
      lockedUntilRoundEnds: Boolean(isSeated && (roundKey || existing?.roundKey)),
    };
    presenceByKey.set(key, rec);
    broadcastRealtimeEvent('presence');
    res.json({ ok: true, entry: rec });
  });

  app.post('/api/presence/round-end', (req, res) => {
    const parsed = z
      .object({
        roomId: z.string().trim().min(1).max(120),
        roundKey: z.string().trim().max(160).optional().default(''),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid round-end payload.' });
      return;
    }
    const { roomId, roundKey } = parsed.data;
    let cleared = 0;
    for (const [k, rec] of presenceByKey.entries()) {
      if (rec.roomId === roomId && (!roundKey || !rec.roundKey || rec.roundKey === roundKey)) {
        presenceByKey.delete(k);
        cleared += 1;
      }
    }
    if (cleared > 0) broadcastRealtimeEvent('presence');
    res.json({ ok: true, cleared });
  });

  // =========================================================================
  // System Credit Account (Board Escrow, System Charges & Admin Credit Ledger)
  // =========================================================================
  const SYSTEM_CREDIT_FILE = path.join(PLATFORM_DATA_DIR, 'system-credit.json');

  interface ServerSystemCreditConfig {
    accountName: string;
    accountId: string;
    defaultCurrency: string;
    systemChargeBps: number;
    autoCollectStakes: boolean;
    autoCreditCharges: boolean;
    minReserveMinor: number;
    notes: string;
    updatedAt: string;
    updatedBy: string;
  }

  interface ServerSystemCreditSummary {
    currency: string;
    totalStakesCollectedMinor: number;
    totalChargesEarnedMinor: number;
    totalPrizesDisbursedMinor: number;
    adminNetAdjustmentMinor: number;
    netBalanceMinor: number;
  }

  interface ServerSystemCreditLedgerEntry {
    entryId: string;
    idempotencyKey: string;
    type:
      | 'STAKE_COLLECTED'
      | 'SYSTEM_CHARGE_CREDIT'
      | 'PRIZE_DISBURSED'
      | 'ADMIN_CREDIT'
      | 'ADMIN_DEBIT';
    currency: string;
    amountMinor: number;
    roomId?: string;
    cycle?: number;
    actorUid?: string;
    note: string;
    balanceAfterMinor: number;
    createdAt: string;
  }

  interface ServerSystemCreditStore {
    config: ServerSystemCreditConfig;
    summaries: Record<string, ServerSystemCreditSummary>;
    ledger: ServerSystemCreditLedgerEntry[];
  }

  const DEFAULT_SYSTEM_CREDIT_STORE: ServerSystemCreditStore = {
    config: {
      accountName: 'Earning Pool Master System Credit Account',
      accountId: 'SYS-CREDIT-001',
      defaultCurrency: 'USD',
      systemChargeBps: 1000,
      autoCollectStakes: true,
      autoCreditCharges: true,
      minReserveMinor: 100000,
      notes: 'Collects board stakes during rounds and automatically receives deducted system charges.',
      updatedAt: new Date().toISOString(),
      updatedBy: 'SYSTEM',
    },
    summaries: {
      USD: {
        currency: 'USD',
        totalStakesCollectedMinor: 0,
        totalChargesEarnedMinor: 0,
        totalPrizesDisbursedMinor: 0,
        adminNetAdjustmentMinor: 0,
        netBalanceMinor: 0,
      },
    },
    ledger: [],
  };

  function ensureSystemCreditSummary(
    store: ServerSystemCreditStore,
    currency: string
  ): ServerSystemCreditSummary {
    const code = currency.toUpperCase().slice(0, 10) || 'USD';
    if (!store.summaries[code]) {
      store.summaries[code] = {
        currency: code,
        totalStakesCollectedMinor: 0,
        totalChargesEarnedMinor: 0,
        totalPrizesDisbursedMinor: 0,
        adminNetAdjustmentMinor: 0,
        netBalanceMinor: 0,
      };
    }
    return store.summaries[code];
  }

  function loadSystemCreditStore(): ServerSystemCreditStore {
    const raw = readJsonFile<Partial<ServerSystemCreditStore>>(
      SYSTEM_CREDIT_FILE,
      DEFAULT_SYSTEM_CREDIT_STORE
    );
    return {
      config: {
        ...DEFAULT_SYSTEM_CREDIT_STORE.config,
        ...(raw.config || {}),
      },
      summaries: raw.summaries && typeof raw.summaries === 'object' ? raw.summaries : { ...DEFAULT_SYSTEM_CREDIT_STORE.summaries },
      ledger: Array.isArray(raw.ledger) ? raw.ledger : [],
    };
  }

  function saveSystemCreditStore(store: ServerSystemCreditStore): void {
    // Keep newest 500 ledger entries to keep file compact while preserving all cumulative summaries.
    store.ledger = store.ledger.slice(0, 500);
    writeJsonFile(SYSTEM_CREDIT_FILE, store);
    broadcastRealtimeEvent('system_credit');
  }

  function appendSystemCreditEntry(
    store: ServerSystemCreditStore,
    input: {
      idempotencyKey: string;
      type: ServerSystemCreditLedgerEntry['type'];
      currency: string;
      amountMinor: number;
      roomId?: string;
      cycle?: number;
      actorUid?: string;
      note: string;
    }
  ): { duplicate: boolean; entry: ServerSystemCreditLedgerEntry } {
    const existing = store.ledger.find((e) => e.idempotencyKey === input.idempotencyKey);
    if (existing) {
      return { duplicate: true, entry: existing };
    }
    const currency = input.currency.toUpperCase().slice(0, 10) || 'USD';
    const summary = ensureSystemCreditSummary(store, currency);
    const absAmount = Math.abs(Math.round(input.amountMinor));
    let signedDelta = 0;

    switch (input.type) {
      case 'STAKE_COLLECTED':
        signedDelta = absAmount;
        summary.totalStakesCollectedMinor += absAmount;
        break;
      case 'SYSTEM_CHARGE_CREDIT':
        signedDelta = absAmount;
        summary.totalChargesEarnedMinor += absAmount;
        break;
      case 'PRIZE_DISBURSED':
        signedDelta = -absAmount;
        summary.totalPrizesDisbursedMinor += absAmount;
        break;
      case 'ADMIN_CREDIT':
        signedDelta = absAmount;
        summary.adminNetAdjustmentMinor += absAmount;
        break;
      case 'ADMIN_DEBIT':
        signedDelta = -absAmount;
        summary.adminNetAdjustmentMinor -= absAmount;
        break;
    }

    summary.netBalanceMinor += signedDelta;

    const entry: ServerSystemCreditLedgerEntry = {
      entryId: `sc_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      idempotencyKey: input.idempotencyKey,
      type: input.type,
      currency,
      amountMinor: signedDelta,
      roomId: input.roomId,
      cycle: input.cycle,
      actorUid: input.actorUid,
      note: input.note.slice(0, 240),
      balanceAfterMinor: summary.netBalanceMinor,
      createdAt: new Date().toISOString(),
    };
    store.ledger.unshift(entry);
    return { duplicate: false, entry };
  }

  // Public minimal read for board client (only charge % & account label, no sensitive ledger)
  app.get('/api/platform/system-credit/public', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const store = loadSystemCreditStore();
    res.json({
      accountName: store.config.accountName,
      accountId: store.config.accountId,
      systemChargeBps: store.config.systemChargeBps,
      autoCollectStakes: store.config.autoCollectStakes,
      autoCreditCharges: store.config.autoCreditCharges,
    });
  });

  // Admin full read (config + currency summaries + ledger)
  app.get('/api/platform/system-credit', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const caller = await resolveAuthCaller(req);
    if (!caller || (!caller.isAdmin && !callerHasPermission(caller, 'manage_config'))) {
      res.status(403).json({ error: 'Admin authorization required to view System Credit Account.' });
      return;
    }
    const store = loadSystemCreditStore();
    res.json(store);
  });

  // Admin update config
  app.post('/api/platform/system-credit/config', async (req, res) => {
    const caller = await resolveAuthCaller(req);
    if (!caller || (!caller.isAdmin && !callerHasPermission(caller, 'manage_config'))) {
      res.status(403).json({ error: 'Admin authorization required to configure System Credit Account.' });
      return;
    }
    const parsed = z
      .object({
        accountName: z.string().trim().min(2).max(120).optional(),
        accountId: z.string().trim().min(2).max(60).optional(),
        defaultCurrency: z.string().trim().min(3).max(10).optional(),
        systemChargeBps: z.number().int().min(0).max(5000).optional(),
        autoCollectStakes: z.boolean().optional(),
        autoCreditCharges: z.boolean().optional(),
        minReserveMinor: z.number().int().min(0).max(1_000_000_000).optional(),
        notes: z.string().trim().max(400).optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid System Credit config.' });
      return;
    }
    const store = loadSystemCreditStore();
    const d = parsed.data;
    store.config = {
      ...store.config,
      ...(d.accountName !== undefined ? { accountName: d.accountName } : {}),
      ...(d.accountId !== undefined ? { accountId: d.accountId } : {}),
      ...(d.defaultCurrency !== undefined ? { defaultCurrency: d.defaultCurrency.toUpperCase() } : {}),
      ...(d.systemChargeBps !== undefined ? { systemChargeBps: d.systemChargeBps } : {}),
      ...(d.autoCollectStakes !== undefined ? { autoCollectStakes: d.autoCollectStakes } : {}),
      ...(d.autoCreditCharges !== undefined ? { autoCreditCharges: d.autoCreditCharges } : {}),
      ...(d.minReserveMinor !== undefined ? { minReserveMinor: d.minReserveMinor } : {}),
      ...(d.notes !== undefined ? { notes: d.notes } : {}),
      updatedAt: new Date().toISOString(),
      updatedBy: caller.email || caller.uid,
    };
    ensureSystemCreditSummary(store, store.config.defaultCurrency);
    saveSystemCreditStore(store);
    appendAdminActivityLog({
      actorUid: caller.uid,
      actorEmail: caller.email || caller.uid,
      action: 'SYSTEM_CREDIT_CONFIG_UPDATED',
      targetType: 'CONFIG',
      targetId: store.config.accountId,
      summary: `Updated System Credit Account "${store.config.accountName}" (${(store.config.systemChargeBps / 100).toFixed(2)}% charge).`,
    });
    res.json(store);
  });

  // Admin manual credit / debit adjustment
  app.post('/api/platform/system-credit/adjust', async (req, res) => {
    const caller = await resolveAuthCaller(req);
    if (!caller || (!caller.isAdmin && !callerHasPermission(caller, 'manage_config'))) {
      res.status(403).json({ error: 'Admin authorization required to adjust System Credit Account.' });
      return;
    }
    const parsed = z
      .object({
        direction: z.enum(['credit', 'debit']),
        currency: z.string().trim().min(3).max(10).default('USD'),
        amountMinor: z.number().int().min(1).max(100_000_000_00),
        note: z.string().trim().min(2).max(240),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid adjustment payload.' });
      return;
    }
    const store = loadSystemCreditStore();
    const { direction, currency, amountMinor, note } = parsed.data;
    const type = direction === 'credit' ? 'ADMIN_CREDIT' : 'ADMIN_DEBIT';
    const { entry } = appendSystemCreditEntry(store, {
      idempotencyKey: `admin_adj_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
      type,
      currency,
      amountMinor,
      actorUid: caller.uid,
      note,
    });
    saveSystemCreditStore(store);
    appendAdminActivityLog({
      actorUid: caller.uid,
      actorEmail: caller.email || caller.uid,
      action: direction === 'credit' ? 'SYSTEM_CREDIT_MANUAL_ADD' : 'SYSTEM_CREDIT_MANUAL_DEBIT',
      targetType: 'TREASURY',
      targetId: store.config.accountId,
      summary: `${direction.toUpperCase()} ${amountMinor} ${currency.toUpperCase()} — ${note}`,
    });
    res.json({ ok: true, entry, state: store });
  });

  // Idempotent round event hook (stake collected into system board account, charge credited, prize disbursed)
  app.post('/api/platform/system-credit/record', async (req, res) => {
    const parsed = z
      .object({
        idempotencyKey: z.string().trim().min(6).max(160),
        type: z.enum(['STAKE_COLLECTED', 'SYSTEM_CHARGE_CREDIT', 'PRIZE_DISBURSED']),
        currency: z.string().trim().min(3).max(10).default('USD'),
        amountMinor: z.number().int().min(1).max(50_000_000_00),
        roomId: z.string().trim().max(120).optional(),
        cycle: z.number().int().min(0).max(10_000_000).optional(),
        note: z.string().trim().max(240).optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid system credit record payload.' });
      return;
    }
    const caller = await resolveAuthCaller(req);
    const store = loadSystemCreditStore();
    if (parsed.data.type === 'STAKE_COLLECTED' && !store.config.autoCollectStakes) {
      res.json({ ok: true, skipped: true, reason: 'autoCollectStakes disabled' });
      return;
    }
    if (parsed.data.type === 'SYSTEM_CHARGE_CREDIT' && !store.config.autoCreditCharges) {
      res.json({ ok: true, skipped: true, reason: 'autoCreditCharges disabled' });
      return;
    }
    const { duplicate, entry } = appendSystemCreditEntry(store, {
      idempotencyKey: parsed.data.idempotencyKey,
      type: parsed.data.type,
      currency: parsed.data.currency,
      amountMinor: parsed.data.amountMinor,
      roomId: parsed.data.roomId,
      cycle: parsed.data.cycle,
      actorUid: caller?.uid || 'ROUND_BOT',
      note:
        parsed.data.note ||
        `${parsed.data.type} for room ${parsed.data.roomId || 'unknown'} cycle #${parsed.data.cycle ?? 0}`,
    });
    if (!duplicate) {
      saveSystemCreditStore(store);
    }
    res.json({ ok: true, duplicate, entry });
  });

  // Unknown API route handler
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found' });
  });

  // Android APK download route (prefers Admin URL, then APK_DOWNLOAD_URL env, then local public/download/EarningPool.apk)
  app.get('/download/EarningPool.apk', (req, res) => {
    const rawRef = typeof req.query.ref === 'string' ? req.query.ref : '';
    const cleanRef = rawRef.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 24);
    const targetInfo = resolveActiveApkTarget();
    if (targetInfo.mode === 'admin_url' || targetInfo.mode === 'env_url') {
      try {
        const target = new URL(targetInfo.url);
        if (cleanRef.length >= 3) {
          target.searchParams.set('ref', cleanRef);
        }
        return res.redirect(302, target.toString());
      } catch {
        // ignore invalid configured URL and fall through to local file lookup
      }
    }

    const candidates = [
      path.resolve(__dirname, 'public', 'download', 'EarningPool.apk'),
      path.resolve(__dirname, 'dist', 'download', 'EarningPool.apk'),
    ];
    const apkPath = candidates.find((candidate) => fs.existsSync(candidate));
    if (apkPath) {
      res.setHeader('Content-Type', 'application/vnd.android.package-archive');
      res.setHeader('Content-Disposition', 'attachment; filename="EarningPool.apk"');
      res.setHeader('Cache-Control', 'no-cache');
      return res.sendFile(apkPath);
    }

    const webHref = cleanRef.length >= 3 ? `/?ref=${encodeURIComponent(cleanRef)}` : '/';
    const safeRefText = cleanRef.length >= 3 ? cleanRef : '';
    return res
      .status(404)
      .setHeader('Content-Type', 'text/html; charset=utf-8')
      .send(`<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>Earning Pool — Android APK</title>
  <style>
    body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#07060a;color:#fff7dc;font-family:system-ui,-apple-system,sans-serif;padding:20px}
    .card{max-width:420px;width:100%;background:#0f1014;border:1px solid rgba(197,145,44,.5);border-radius:18px;padding:24px;text-align:center;box-shadow:0 20px 60px rgba(0,0,0,.6)}
    h1{margin:0 0 8px;font-size:20px}
    p{margin:0 0 14px;color:#cbd5e1;font-size:13px;line-height:1.5}
    .code{display:inline-block;margin:0 0 16px;padding:6px 12px;border-radius:10px;background:#07060a;border:1px solid rgba(16,185,129,.45);color:#6ee7b7;font-family:monospace;font-weight:700;font-size:14px}
    a{display:inline-block;padding:10px 18px;border-radius:12px;background:linear-gradient(#34d399,#059669);color:#04100b;text-decoration:none;font-weight:800;font-size:13px}
    small{display:block;margin-top:14px;color:#64748b;font-size:11px}
  </style>
</head>
<body>
  <div class="card">
    <h1>Earning Pool Android APK</h1>
    <p>The APK installer file has not been uploaded to this server yet. You can play right away on the web app.</p>
    ${safeRefText ? `<div class="code">Referral Code: ${safeRefText}</div>` : ''}
    <div><a href="${webHref}">Open Earning Pool Web App</a></div>
    <small>Admin: Set the APK link in <strong>Admin Panel → Config → Android APK Download Link</strong>, or upload <code>public/download/EarningPool.apk</code>.</small>
  </div>
</body>
</html>`);
  });


  const httpServer = http.createServer(app);
  const isProd =
    process.env.NODE_ENV === 'production' ||
    process.env.npm_lifecycle_event === 'start';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const hmrDisabled = process.env.DISABLE_HMR === 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        hmr: hmrDisabled ? false : { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(
        express.static(distDir, {
          maxAge: '7d',
          setHeaders: (res, filePath) => {
            if (filePath.includes(`${path.sep}assets${path.sep}`)) {
              // Vite hashed bundles never change content for the same filename
              res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
            } else if (filePath.endsWith('.html')) {
              res.setHeader('Cache-Control', 'no-cache');
            }
          },
        })
      );
      app.get('*', (_req, res) => {
        res.setHeader('Cache-Control', 'no-cache');
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Earning Pool server listening on port ${PORT} (${isProd ? 'production' : 'development'})`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start Earning Pool server:', err);
  process.exit(1);
});
