import type { CurrencyCode, CurrencyConfig, SlabConfig, SystemFlags, TreasuryReserve } from '../types/platform';

export const BOOTSTRAP_ADMIN_EMAIL = 'hidden25soul@gmail.com';
export const SLAB_NUMBERS = [5, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 200] as const;
export const POOL_SEATS = 6;

export const CURRENCY_ORDER: CurrencyCode[] = ['USD', 'EUR', 'GBP', 'INR', 'BRL', 'BDT', 'RUB', 'USDT'];

export const DEFAULT_USDT_RATES: Record<CurrencyCode, number> = {
  USD: 1,
  USDT: 1,
  EUR: 0.92,
  GBP: 0.79,
  INR: 84.5,
  BRL: 5.8,
  BDT: 120,
  RUB: 98,
};

export function buildDefaultCurrencies(nowIso = new Date().toISOString()): CurrencyConfig[] {
  return [
    {
      code: 'USD',
      symbol: '$',
      name: 'US Dollar',
      minorUnit: 2,
      fxPerUsd: 1,
      depositsEnabled: true,
      withdrawalsEnabled: true,
      minDepositMinor: 1000,
      minWithdrawMinor: 1000,
      networkFeeMinor: 100,
      platformFeeBps: 150,
      updatedAt: nowIso,
    },
    {
      code: 'EUR',
      symbol: '€',
      name: 'Euro',
      minorUnit: 2,
      fxPerUsd: 0.92,
      depositsEnabled: true,
      withdrawalsEnabled: true,
      minDepositMinor: 1000,
      minWithdrawMinor: 1000,
      networkFeeMinor: 90,
      platformFeeBps: 150,
      updatedAt: nowIso,
    },
    {
      code: 'GBP',
      symbol: '£',
      name: 'British Pound',
      minorUnit: 2,
      fxPerUsd: 0.79,
      depositsEnabled: true,
      withdrawalsEnabled: true,
      minDepositMinor: 1000,
      minWithdrawMinor: 1000,
      networkFeeMinor: 80,
      platformFeeBps: 150,
      updatedAt: nowIso,
    },
    {
      code: 'INR',
      symbol: '₹',
      name: 'Indian Rupee',
      minorUnit: 2,
      fxPerUsd: 84.5,
      depositsEnabled: true,
      withdrawalsEnabled: true,
      minDepositMinor: 50000,
      minWithdrawMinor: 50000,
      networkFeeMinor: 2000,
      platformFeeBps: 150,
      updatedAt: nowIso,
    },
    {
      code: 'BRL',
      symbol: 'R$',
      name: 'Brazilian Real',
      minorUnit: 2,
      fxPerUsd: 5.8,
      depositsEnabled: true,
      withdrawalsEnabled: true,
      minDepositMinor: 5000,
      minWithdrawMinor: 5000,
      networkFeeMinor: 500,
      platformFeeBps: 150,
      updatedAt: nowIso,
    },
    {
      code: 'BDT',
      symbol: '৳',
      name: 'Bangladeshi Taka',
      minorUnit: 2,
      fxPerUsd: 120,
      depositsEnabled: true,
      withdrawalsEnabled: true,
      minDepositMinor: 100000,
      minWithdrawMinor: 100000,
      networkFeeMinor: 2500,
      platformFeeBps: 150,
      updatedAt: nowIso,
    },
    {
      code: 'RUB',
      symbol: '₽',
      name: 'Russian Ruble',
      minorUnit: 2,
      fxPerUsd: 98,
      depositsEnabled: true,
      withdrawalsEnabled: true,
      minDepositMinor: 100000,
      minWithdrawMinor: 100000,
      networkFeeMinor: 2500,
      platformFeeBps: 150,
      updatedAt: nowIso,
    },
    {
      code: 'USDT',
      symbol: '₮',
      name: 'Tether USD',
      minorUnit: 2,
      fxPerUsd: 1,
      depositsEnabled: true,
      withdrawalsEnabled: true,
      minDepositMinor: 1000,
      minWithdrawMinor: 1000,
      networkFeeMinor: 100,
      platformFeeBps: 100,
      updatedAt: nowIso,
    },
  ];
}

export function buildDefaultSlabs(
  currencies: CurrencyConfig[] = buildDefaultCurrencies(),
  nowIso = new Date().toISOString()
): SlabConfig[] {
  const slabs: SlabConfig[] = [];
  for (const cur of currencies) {
    const scale = cur.code === 'BDT' || cur.code === 'INR' || cur.code === 'RUB' ? 10 : 1;
    for (const slabNumber of SLAB_NUMBERS) {
      slabs.push({
        slabId: `${cur.code}_SLAB_${slabNumber}`,
        currency: cur.code,
        slabNumber,
        stakeMinor: slabNumber * scale * Math.pow(10, cur.minorUnit),
        rakeBps: 500,
        timerSeconds: 20,
        waitTimeoutSeconds: 300,
        maxPoolSize: POOL_SEATS,
        enabled: true,
        updatedAt: nowIso,
      });
    }
  }
  return slabs;
}

export function buildDefaultSystemFlags(nowIso = new Date().toISOString()): SystemFlags {
  return {
    depositsEnabled: true,
    withdrawalsEnabled: true,
    poolSpawningEnabled: true,
    maintenanceMode: false,
    restrictedCountries: ['KP', 'IR', 'SY'],
    referralBonusBps: 500,
    referralMinPools: 3,
    referralMinTurnoverMinor: 5000,
    defaultRakeBps: 500,
    defaultTimerSeconds: 20,
    binanceUsdtAddress: '',
    binanceUsdtNetwork: 'TRC20',
    updatedAt: nowIso,
  };
}

export function buildDefaultReserves(nowIso = new Date().toISOString()): TreasuryReserve[] {
  return [
    { currency: 'USD', hotWalletMinor: 2500000, coldWalletMinor: 12500000, updatedBy: 'bootstrap', updatedAt: nowIso },
    { currency: 'EUR', hotWalletMinor: 1800000, coldWalletMinor: 9000000, updatedBy: 'bootstrap', updatedAt: nowIso },
    { currency: 'GBP', hotWalletMinor: 1500000, coldWalletMinor: 7500000, updatedBy: 'bootstrap', updatedAt: nowIso },
    { currency: 'INR', hotWalletMinor: 120000000, coldWalletMinor: 600000000, updatedBy: 'bootstrap', updatedAt: nowIso },
    { currency: 'BRL', hotWalletMinor: 10000000, coldWalletMinor: 50000000, updatedBy: 'bootstrap', updatedAt: nowIso },
    { currency: 'BDT', hotWalletMinor: 200000000, coldWalletMinor: 900000000, updatedBy: 'bootstrap', updatedAt: nowIso },
    { currency: 'RUB', hotWalletMinor: 150000000, coldWalletMinor: 750000000, updatedBy: 'bootstrap', updatedAt: nowIso },
    { currency: 'USDT', hotWalletMinor: 3000000, coldWalletMinor: 15000000, updatedBy: 'bootstrap', updatedAt: nowIso },
  ];
}

export function computePoolMath(stakeMinor: number, rakeBps = 500, seatCount = POOL_SEATS) {
  const totalPoolMinor = stakeMinor * seatCount;
  const winnerPayoutMinor = Math.floor((totalPoolMinor * (10000 - rakeBps)) / 10000);
  const houseRakeMinor = totalPoolMinor - winnerPayoutMinor;
  return { totalPoolMinor, winnerPayoutMinor, houseRakeMinor };
}

export function computeWithdrawalFees(grossMinor: number, currency: CurrencyConfig) {
  const platformFeeMinor = Math.floor((grossMinor * currency.platformFeeBps) / 10000);
  const networkFeeMinor = currency.networkFeeMinor;
  const netPayoutMinor = grossMinor - platformFeeMinor - networkFeeMinor;
  return { platformFeeMinor, networkFeeMinor, netPayoutMinor };
}

export function formatMinor(amountMinor: number, currency: CurrencyCode, showCode = true): string {
  const cfg = CURRENCY_SYMBOLS[currency] || { symbol: '$', minorUnit: 2 };
  const divisor = Math.pow(10, cfg.minorUnit);
  const val = (amountMinor / divisor).toLocaleString('en-US', {
    minimumFractionDigits: cfg.minorUnit,
    maximumFractionDigits: cfg.minorUnit,
  });
  return showCode ? `${cfg.symbol}${val} ${currency}` : `${cfg.symbol}${val}`;
}

export const CURRENCY_SYMBOLS: Record<CurrencyCode, { symbol: string; minorUnit: number }> = {
  USD: { symbol: '$', minorUnit: 2 },
  EUR: { symbol: '€', minorUnit: 2 },
  GBP: { symbol: '£', minorUnit: 2 },
  INR: { symbol: '₹', minorUnit: 2 },
  BRL: { symbol: 'R$', minorUnit: 2 },
  BDT: { symbol: '৳', minorUnit: 2 },
  RUB: { symbol: '₽', minorUnit: 2 },
  USDT: { symbol: '₮', minorUnit: 2 },
};

export type PaymentCategory = 'P2P_ESCROW' | 'BANK_RAIL' | 'ON_CHAIN_CRYPTO';

export interface PaymentProviderOption {
  id: string;
  label: string;
  placeholder: string;
  currencies?: CurrencyCode[];
}

export const PAYMENT_METHODS_BY_CATEGORY: Record<PaymentCategory, PaymentProviderOption[]> = {
  P2P_ESCROW: [
    { id: 'bKash', label: 'bKash (Mobile Banking)', placeholder: 'bKash number (e.g. 017XXXXXXXX)', currencies: ['BDT'] },
    { id: 'Nagad', label: 'Nagad (Mobile Banking)', placeholder: 'Nagad number (e.g. 018XXXXXXXX)', currencies: ['BDT'] },
    { id: 'Rocket', label: 'Rocket (DBBL Mobile)', placeholder: 'Rocket account number', currencies: ['BDT'] },
    { id: 'Upay', label: 'Upay', placeholder: 'Upay wallet number', currencies: ['BDT'] },
    { id: 'UPI', label: 'UPI (GPay / PhonePe / Paytm)', placeholder: 'name@upi', currencies: ['INR'] },
    { id: 'Paytm', label: 'Paytm Wallet', placeholder: 'Paytm mobile or UPI ID', currencies: ['INR'] },
    { id: 'PhonePe', label: 'PhonePe', placeholder: 'PhonePe UPI ID or mobile', currencies: ['INR'] },
    { id: 'Pix', label: 'Pix (Instant Brazil)', placeholder: 'CPF, email, phone, or random key', currencies: ['BRL'] },
    { id: 'SBP / Qiwi', label: 'SBP Fast Transfer', placeholder: 'Phone number + Bank name', currencies: ['RUB'] },
    { id: 'YooMoney', label: 'YooMoney Wallet', placeholder: 'YooMoney wallet number', currencies: ['RUB'] },
    { id: 'PayPal', label: 'PayPal', placeholder: 'PayPal email address' },
    { id: 'Wise', label: 'Wise (TransferWise)', placeholder: 'Wise email or @wisetag' },
    { id: 'Revolut', label: 'Revolut', placeholder: '@revtag or phone number' },
    { id: 'CashApp', label: 'Cash App', placeholder: '$cashtag', currencies: ['USD'] },
    { id: 'Venmo', label: 'Venmo', placeholder: '@username', currencies: ['USD'] },
    { id: 'Zelle', label: 'Zelle', placeholder: 'Registered email or phone', currencies: ['USD'] },
    { id: 'GCash', label: 'GCash', placeholder: 'GCash mobile number' },
    { id: 'M-Pesa', label: 'M-Pesa', placeholder: 'M-Pesa mobile number' },
    { id: 'Skrill', label: 'Skrill / Neteller', placeholder: 'Account email address' },
    { id: 'Custom Mobile', label: 'Other Mobile Banking', placeholder: 'Provider name & account/phone' },
  ],
  BANK_RAIL: [
    { id: 'Local Bank', label: 'Local Bank Transfer', placeholder: 'Bank name, Holder name & Account #' },
    { id: 'SEPA / IBAN', label: 'SEPA / IBAN Transfer', placeholder: 'IBAN, BIC/SWIFT & Account Holder' },
    { id: 'SWIFT Wire', label: 'International SWIFT Wire', placeholder: 'SWIFT/BIC, Bank, Account # & Name' },
    { id: 'ACH / Routing', label: 'US ACH / Routing', placeholder: 'Routing #, Account # & Holder Name', currencies: ['USD'] },
    { id: 'UK Faster Payments', label: 'UK Sort Code & Account', placeholder: 'Sort Code (XX-XX-XX), Account # & Name', currencies: ['GBP'] },
    { id: 'IMPS / NEFT', label: 'India IMPS / NEFT / RTGS', placeholder: 'Account #, IFSC Code & Holder Name', currencies: ['INR'] },
    { id: 'TED / Bank BR', label: 'Brazil Bank / TED', placeholder: 'Bank, Agency, Account & CPF', currencies: ['BRL'] },
    { id: 'BD Bank BEFTN', label: 'Bangladesh Bank (BEFTN/NPSB)', placeholder: 'Bank, Branch, Routing, Account # & Name', currencies: ['BDT'] },
    { id: 'Card / Mir / Visa', label: 'Debit / Bank Card Transfer', placeholder: 'Bank name & Card/Account reference' },
  ],
  ON_CHAIN_CRYPTO: [
    { id: 'USDT-TRC20', label: 'USDT (TRC20 — Tron)', placeholder: 'T... TRC20 wallet address' },
    { id: 'USDT-BEP20', label: 'USDT (BEP20 — BNB Chain)', placeholder: '0x... BEP20 wallet address' },
    { id: 'USDT-ERC20', label: 'USDT (ERC20 — Ethereum)', placeholder: '0x... ERC20 wallet address' },
    { id: 'Binance Pay', label: 'Binance Pay ID / Email', placeholder: 'Binance Pay ID or registered email' },
    { id: 'BTC', label: 'Bitcoin (BTC)', placeholder: 'bc1... or BTC wallet address' },
    { id: 'ETH', label: 'Ethereum (ETH)', placeholder: '0x... ETH wallet address' },
    { id: 'LTC', label: 'Litecoin (LTC)', placeholder: 'ltc1... or LTC wallet address' },
  ],
};

export function getProvidersForCategory(
  category: PaymentCategory,
  currency: CurrencyCode
): PaymentProviderOption[] {
  const all = PAYMENT_METHODS_BY_CATEGORY[category];
  const tailored = all.filter((p) => !p.currencies || p.currencies.includes(currency));
  const others = all.filter((p) => p.currencies && !p.currencies.includes(currency));
  return [...tailored, ...others];
}

export function isHighUnitCurrency(code: CurrencyCode): boolean {
  return code === 'BDT' || code === 'INR' || code === 'RUB';
}

export async function fetchAllWorldRates(): Promise<Record<string, number>> {
  const merged: Record<string, number> = { ...DEFAULT_USDT_RATES };
  try {
    const res = await fetch('/api/market/usdt-rates');
    if (!res.ok) return merged;
    const data = (await res.json()) as { rates?: Record<string, unknown> };
    if (data?.rates && typeof data.rates === 'object') {
      for (const [code, raw] of Object.entries(data.rates)) {
        const v = Number(raw);
        if (/^[A-Z]{2,6}$/.test(code) && Number.isFinite(v) && v > 0) {
          merged[code] = v;
        }
      }
    }
    return merged;
  } catch {
    return merged;
  }
}

export async function fetchUsdtMarketRates(): Promise<Record<CurrencyCode, number>> {
  try {
    const all = await fetchAllWorldRates();
    const merged: Record<CurrencyCode, number> = { ...DEFAULT_USDT_RATES };
    for (const code of CURRENCY_ORDER) {
      const v = Number(all[code]);
      if (Number.isFinite(v) && v > 0) merged[code] = v;
    }
    return merged;
  } catch {
    return DEFAULT_USDT_RATES;
  }
}

export function convertMinorToUsdtMinor(
  amountMinor: number,
  currency: CurrencyCode,
  rates: Record<CurrencyCode, number>
): { usdtEquivalentMinor: number; marketRateUsed: number } {
  const rate = rates[currency] > 0 ? rates[currency] : DEFAULT_USDT_RATES[currency] || 1;
  if (currency === 'USDT' || currency === 'USD') {
    return { usdtEquivalentMinor: Math.max(0, Math.round(amountMinor)), marketRateUsed: 1 };
  }
  return {
    usdtEquivalentMinor: Math.max(0, Math.round(amountMinor / rate)),
    marketRateUsed: Number(rate.toFixed(6)),
  };
}

export function safeId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 14)
      : Math.random().toString(36).slice(2, 16);
  return `${prefix}_${rand}`;
}

export function generateReferralCode(uid: string): string {
  return uid.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 8).padEnd(6, 'X');
}

export function walletDocId(uid: string, currency: CurrencyCode): string {
  return `${uid}_${currency}`;
}

const COUNTRY_NAME_FALLBACK: Record<string, string> = {
  US: 'United States',
  BD: 'Bangladesh',
  GB: 'United Kingdom',
  UK: 'United Kingdom',
  IN: 'India',
  DE: 'Germany',
  FR: 'France',
  CA: 'Canada',
  AU: 'Australia',
  SG: 'Singapore',
  AE: 'United Arab Emirates',
  MY: 'Malaysia',
  PK: 'Pakistan',
  JP: 'Japan',
  KR: 'South Korea',
  NL: 'Netherlands',
  BR: 'Brazil',
  ID: 'Indonesia',
  PH: 'Philippines',
  TH: 'Thailand',
  VN: 'Vietnam',
  SA: 'Saudi Arabia',
  QA: 'Qatar',
  KW: 'Kuwait',
  TR: 'Turkey',
  ES: 'Spain',
  IT: 'Italy',
  SE: 'Sweden',
  CH: 'Switzerland',
  KP: 'North Korea',
  IR: 'Iran',
  SY: 'Syria',
};

export function countryCodeToName(code: string | undefined): string {
  const clean = (code || '').trim().toUpperCase();
  if (!clean) return 'Unknown';
  if (clean.length > 2) return code!.trim();
  if (COUNTRY_NAME_FALLBACK[clean]) return COUNTRY_NAME_FALLBACK[clean];
  try {
    if (typeof Intl !== 'undefined' && typeof Intl.DisplayNames === 'function') {
      const display = new Intl.DisplayNames(['en'], { type: 'region' });
      const resolved = display.of(clean);
      if (resolved && resolved !== clean) return resolved;
    }
  } catch {
    // ignore invalid region codes
  }
  return clean;
}

