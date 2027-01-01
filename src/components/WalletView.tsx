import { useEffect, useMemo, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  ArrowDownLeft,
  ArrowLeft,
  ArrowUpRight,
  Bookmark,
  Building2,
  Check,
  CheckCircle2,
  Coins,
  Copy,
  Download,
  ExternalLink,
  History,
  Link2,
  LocateFixed,
  Lock,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Trash2,
  Wallet as WalletIcon,
  X,
} from 'lucide-react';
import { SearchableSelect, type SearchableOption } from './SearchableSelect';
import {
  computeWithdrawalFees,
  fetchAllWorldRates,
  formatMinor,
  isHighUnitCurrency,
} from '../lib/config';
import { auth } from '../lib/firebase';
import {
  BANK_AND_CARD_METHODS,
  categoryToLegacyMethod,
  convertBetweenCurrencies,
  CRYPTO_NETWORKS,
  CRYPTO_TOKENS,
  detectUserCountry,
  EWALLET_GAMING_METHODS,
  formatLocalCurrency,
  getWalletLedgerCurrencyFor,
  getWorldCurrency,
  GLOBAL_MOBILE_BANKING,
  WORLD_CURRENCIES,
  type CryptoToken,
  type GlobalProviderMeta,
  type PaymentCategoryKey,
} from '../lib/globalPayments';
import {
  createSemiAutoDepositRequest,
  deleteUserPaymentMethod,
  openWithdrawalDispute,
  QR_CODE_URL_PATTERN,
  requestWithdrawal,
  saveUserPaymentMethod,
  settleBlockchainVerifiedDeposit,
} from '../lib/ledgerEngine';
import type {
  CurrencyCode,
  CurrencyConfig,
  DepositRecord,
  DepositRequestRecord,
  LedgerEntry,
  PaymentMethodConfig,
  SavedUserPaymentMethod,
  SystemFlags,
  Wallet,
  WithdrawalRecord,
} from '../types/platform';

interface WalletViewProps {
  uid: string | null;
  currencyConfig: CurrencyConfig;
  currencies: CurrencyConfig[];
  wallets: Wallet[];
  wallet: Wallet | null;
  deposits: DepositRecord[];
  depositRequests?: DepositRequestRecord[];
  withdrawals: WithdrawalRecord[];
  ledgerEntries: LedgerEntry[];
  flags: SystemFlags;
  paymentConfigs: PaymentMethodConfig[];
  savedMethods: SavedUserPaymentMethod[];
  onChangeCurrency: (code: CurrencyCode) => void;
  onBackToProfile: () => void;
  onRequireAuth: () => void;
  onNotify: (kind: 'ok' | 'err', msg: string) => void;
  focusSection?: 'deposit' | 'withdraw' | null;
  selectedCountry?: string;
}

const CATEGORY_TABS: Array<{ key: PaymentCategoryKey; label: string; icon: typeof Smartphone }> = [
  { key: 'MOBILE_BANKING', label: 'Mobile Banking', icon: Smartphone },
  { key: 'BANK_AND_CARD', label: 'Bank & Card', icon: Building2 },
  { key: 'EWALLET', label: 'E-Wallet', icon: WalletIcon },
  { key: 'CRYPTO', label: 'Crypto', icon: Coins },
];

const COUNTRY_ALIASES: Record<string, string[]> = {
  'united arab emirates': ['uae'],
  'united kingdom': ['uk'],
  'united states': ['usa', 'us'],
  'european union': ['europe'],
  'south korea': ['korea'],
  'cote d’ivoire': ['ivory coast', 'ci'],
  'ivory coast': ['cote d’ivoire', 'ci'],
};

function matchesCountryToken(providerCountry: string, countryName: string): boolean {
  const target = countryName.trim().toLowerCase();
  if (!target || target === 'global crypto') return false;
  const accepted = new Set([target, ...(COUNTRY_ALIASES[target] || [])]);
  const segments = providerCountry
    .toLowerCase()
    .split(/[\/,&()]/)
    .map((s) => s.trim())
    .filter(Boolean);
  return segments.some((seg) => accepted.has(seg));
}

function isTrulyGlobalProvider(p: GlobalProviderMeta): boolean {
  const c = (p.country || '').trim().toLowerCase();
  return c === 'global' || c === 'global gaming' || c === 'worldwide';
}

function getCountryProviders(
  category: PaymentCategoryKey,
  isoCurrency: string,
  countryName: string,
  paymentConfigs: PaymentMethodConfig[],
  direction: 'DEPOSIT' | 'WITHDRAW'
): GlobalProviderMeta[] {
  const list =
    category === 'MOBILE_BANKING'
      ? GLOBAL_MOBILE_BANKING
      : category === 'BANK_AND_CARD'
      ? BANK_AND_CARD_METHODS
      : EWALLET_GAMING_METHODS;
  const upper = isoCurrency.toUpperCase();
  const dedup = new Map<string, GlobalProviderMeta>();

  // 1. Country / currency exact matches first
  for (const p of list) {
    if (p.id === 'Custom Mobile') continue;
    const countryMatch = matchesCountryToken(p.country || '', countryName);
    const isUsSelected = countryName.trim().toLowerCase() === 'united states';
    const curMatch =
      Boolean(p.currencies?.includes(upper)) &&
      // Avoid leaking foreign wallets that list USD as a secondary currency when US is selected
      !(upper === 'USD' && isUsSelected && !countryMatch);
    if (countryMatch || curMatch) {
      dedup.set(p.id, p);
    }
  }

  // 2. Include any custom admin-enabled providers explicitly configured for this currency
  for (const cfg of paymentConfigs) {
    if (
      cfg.enabled &&
      cfg.category === category &&
      (cfg.direction === 'BOTH' || cfg.direction === direction) &&
      cfg.currencyCode.toUpperCase() === upper &&
      cfg.providerId &&
      cfg.providerId !== 'DEFAULT' &&
      !dedup.has(cfg.providerId)
    ) {
      dedup.set(cfg.providerId, {
        id: cfg.providerId,
        label: cfg.providerId,
        country: countryName || upper,
        region: 'Local',
        placeholder: cfg.instructions || `${cfg.providerId} account / number`,
        currencies: [upper],
      });
    }
  }

  // 3. For Bank & Card and E-Wallet, keep truly global rails (SWIFT, VISA/Mastercard, PayPal, Wise, etc.)
  //    Never leak other countries' local methods (e.g. ACH, SEPA, BEFTN, IMPS, Pix, bKash, UPI).
  if (category !== 'MOBILE_BANKING') {
    for (const p of list) {
      if (!dedup.has(p.id) && !p.currencies && isTrulyGlobalProvider(p)) {
        dedup.set(p.id, p);
      }
    }
  } else if (dedup.size === 0) {
    // Only if this country has zero listed mobile banking apps in the directory
    dedup.set('Custom Mobile', {
      id: 'Custom Mobile',
      label: `${countryName || upper} Mobile Banking`,
      country: countryName || upper,
      region: 'Local',
      placeholder: 'App name + phone/account ID',
      currencies: [upper],
    });
  }

  return Array.from(dedup.values());
}

function defaultLocalAmount(isoCode: string, isWithdraw: boolean): string {
  const meta = getWorldCurrency(isoCode);
  const baseUsd = isWithdraw ? 25 : 100;
  const est = baseUsd * meta.fallbackRatePerUsd;
  if (est >= 10000) return String(Math.round(est / 500) * 500);
  if (est >= 500) return String(Math.round(est / 50) * 50);
  if (est >= 20) return String(Math.round(est / 5) * 5);
  return String(Math.max(1, Number(est.toFixed(meta.minorUnit > 0 ? 2 : 0))));
}

function resolveAdminPaymentConfig(
  configs: PaymentMethodConfig[],
  direction: 'DEPOSIT' | 'WITHDRAW',
  isoCurrency: string,
  category: PaymentCategoryKey,
  providerId: string
): PaymentMethodConfig | null {
  const matching = configs.filter(
    (c) =>
      c.enabled &&
      (c.direction === 'BOTH' || c.direction === direction) &&
      c.category === category
  );
  const upper = isoCurrency.toUpperCase();
  const providerLower = providerId.toLowerCase();
  return (
    matching.find((c) => c.currencyCode === upper && c.providerId === providerId) ||
    matching.find((c) => c.currencyCode === upper && c.providerId.toLowerCase() === providerLower) ||
    matching.find((c) => c.currencyCode === upper && c.providerId === 'DEFAULT') ||
    matching.find((c) => c.currencyCode === 'GLOBAL' && c.providerId === providerId) ||
    matching.find((c) => c.currencyCode === 'GLOBAL' && c.providerId.toLowerCase() === providerLower) ||
    matching.find((c) => c.currencyCode === 'GLOBAL' && c.providerId === 'DEFAULT') ||
    null
  );
}

export function WalletView({
  uid,
  currencyConfig,
  currencies,
  wallets,
  wallet,
  deposits,
  depositRequests = [],
  withdrawals,
  flags,
  paymentConfigs,
  savedMethods,
  onChangeCurrency,
  onBackToProfile,
  onRequireAuth,
  onNotify,
  focusSection = null,
  selectedCountry = '',
}: WalletViewProps) {
  const cur = currencyConfig.code;
  const divisor = Math.pow(10, currencyConfig.minorUnit);

  const [walletTab, setWalletTab] = useState<'deposit' | 'withdraw' | 'history'>(() =>
    focusSection === 'withdraw' ? 'withdraw' : 'deposit'
  );

  useEffect(() => {
    if (!focusSection) return;
    setWalletTab(focusSection === 'withdraw' ? 'withdraw' : 'deposit');
  }, [focusSection]);

  const [rates, setRates] = useState<Record<string, number>>({});
  const [ratesRefreshing, setRatesRefreshing] = useState(false);

  const refreshLiveRates = () => {
    setRatesRefreshing(true);
    void fetchAllWorldRates()
      .then((r) => {
        setRates(r);
      })
      .finally(() => {
        setRatesRefreshing(false);
      });
  };

  useEffect(() => {
    let active = true;
    void fetchAllWorldRates().then((r) => {
      if (active) setRates(r);
    });
    return () => {
      active = false;
    };
  }, []);

  // Country options (deduplicated, sorted) so Deposit & Withdraw strictly match the selected country
  const countryOptions: SearchableOption[] = useMemo(() => {
    const seen = new Set<string>();
    const out: SearchableOption[] = [];
    for (const c of WORLD_CURRENCIES) {
      if (c.region === 'Crypto') continue;
      if (seen.has(c.country)) continue;
      seen.add(c.country);
      out.push({
        value: c.country,
        badge: c.code,
        label: c.country,
        sublabel: `${c.code} — ${c.name} (${c.symbol})`,
        searchText: `${c.country} ${c.code} ${c.name} ${c.region}`,
      });
    }
    return out.sort((a, b) => a.label.localeCompare(b.label));
  }, []);

  // --- DEPOSIT STATE ---
  const [initialCountryMeta] = useState<{ country: string; isoCur: string }>(() => {
    try {
      const saved = (localStorage.getItem('ep_selected_country_v1') || '').trim();
      if (saved) {
        const match = WORLD_CURRENCIES.find((c) => c.country === saved && c.region !== 'Crypto');
        if (match) return { country: match.country, isoCur: match.code };
      }
    } catch {
      // ignore storage errors
    }
    const profileCountry = (selectedCountry || '').trim();
    if (profileCountry) {
      const match = WORLD_CURRENCIES.find(
        (c) => c.country.toLowerCase() === profileCountry.toLowerCase() && c.region !== 'Crypto'
      );
      if (match) return { country: match.country, isoCur: match.code };
    }
    const fallbackMeta = getWorldCurrency(cur);
    if (fallbackMeta.region !== 'Crypto' && fallbackMeta.country) {
      return { country: fallbackMeta.country, isoCur: fallbackMeta.code };
    }
    return { country: 'United States', isoCur: 'USD' };
  });
  const [depCountry, setDepCountry] = useState<string>(initialCountryMeta.country);
  const [depIsoCur, setDepIsoCur] = useState<string>(initialCountryMeta.isoCur);
  const [countryMerchants, setCountryMerchants] = useState<
    Array<{
      merchantId: string;
      businessName: string;
      country: string;
      kycStatus: string;
      status: string;
    }>
  >([]);
  const [selectedMerchantId, setSelectedMerchantId] = useState<string>('');
  const [countryMerchantsLoading, setCountryMerchantsLoading] = useState(false);
  const [depCategory, setDepCategory] = useState<PaymentCategoryKey>('MOBILE_BANKING');
  const [depProviderId, setDepProviderId] = useState<string>('bKash');
  const [depCryptoToken, setDepCryptoToken] = useState<CryptoToken>('USDT');
  const [depCryptoNet, setDepCryptoNet] = useState<string>('TRC20');
  const [depAmount, setDepAmount] = useState<string>(() => defaultLocalAmount(initialCountryMeta.isoCur, false));
  const [depUserRef, setDepUserRef] = useState<string>('');
  const [depTxRef, setDepTxRef] = useState<string>('');
  const [depScreenshotUrl, setDepScreenshotUrl] = useState<string>('');
  const [copiedDep, setCopiedDep] = useState(false);
  const [qrModalOpen, setQrModalOpen] = useState(false);

  // Locked conversion rate quote & Binance verification state
  const [rateQuote, setRateQuote] = useState<{
    rateSnapshot: number;
    expectedCredit: number;
    rateLockToken: string;
    expiresAt: string;
    updatedAt: string;
    source: 'server' | 'fallback';
  } | null>(null);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [binanceStatus, setBinanceStatus] = useState<{
    spotApiConfigured: boolean;
    binancePayConfigured: boolean;
  }>({ spotApiConfigured: false, binancePayConfigured: false });
  const [binanceVerifiedInfo, setBinanceVerifiedInfo] = useState<{
    txId: string;
    coin: string;
    network: string;
    amount: number;
  } | null>(null);
  const [binancePayOrder, setBinancePayOrder] = useState<{
    merchantTradeNo: string;
    checkoutUrl: string;
    qrcodeLink: string;
    qrContent: string;
    status: string;
  } | null>(null);

  // On-chain auto-watch & instant credit state (Crypto section)
  const [cryptoWatchActive, setCryptoWatchActive] = useState(false);
  const [cryptoWatchSinceMs, setCryptoWatchSinceMs] = useState<number>(() => Date.now() - 10 * 60_000);
  const [cryptoScanStatus, setCryptoScanStatus] = useState<string>('');
  const [cryptoLastCredited, setCryptoLastCredited] = useState<{
    txHash: string;
    token: string;
    network: string;
    cryptoAmount: number;
    creditedMinor: number;
    ledgerCurrency: CurrencyCode;
  } | null>(null);

  // --- WITHDRAWAL STATE ---
  const [wdrIsoCur, setWdrIsoCur] = useState<string>(initialCountryMeta.isoCur);
  const [wdrCategory, setWdrCategory] = useState<PaymentCategoryKey>('MOBILE_BANKING');
  const [wdrProviderId, setWdrProviderId] = useState<string>('bKash');
  const [wdrCryptoToken, setWdrCryptoToken] = useState<CryptoToken>('USDT');
  const [wdrCryptoNet, setWdrCryptoNet] = useState<string>('TRC20');
  const [wdrAmount, setWdrAmount] = useState<string>(() => defaultLocalAmount(initialCountryMeta.isoCur, true));
  const [destination, setDestination] = useState<string>('');

  const [historyTab, setHistoryTab] = useState<'all' | 'deposits' | 'withdrawals'>('all');
  const [historyScope, setHistoryScope] = useState<'all' | 'selected'>('all');
  const [busy, setBusy] = useState<string | null>(null);

  const prevCurRef = useRef<CurrencyCode>(cur);
  useEffect(() => {
    if (prevCurRef.current === cur) return;
    prevCurRef.current = cur;
    // Do not override an explicitly selected country whose local currency maps to this ledger currency
    try {
      const saved = (localStorage.getItem('ep_selected_country_v1') || '').trim();
      if (saved) {
        const savedMatch = WORLD_CURRENCIES.find((c) => c.country === saved && c.region !== 'Crypto');
        if (savedMatch && getWalletLedgerCurrencyFor(savedMatch.code) === cur) {
          return;
        }
      }
    } catch {
      // ignore storage errors
    }
    const meta = getWorldCurrency(cur);
    if (meta && meta.region !== 'Crypto' && meta.country) {
      setDepCountry(meta.country);
      setDepIsoCur(meta.code);
      setWdrIsoCur(meta.code);
      setDepAmount(defaultLocalAmount(meta.code, false));
      setWdrAmount(defaultLocalAmount(meta.code, true));
    }
  }, [cur]);

  const [depCountryDetecting, setDepCountryDetecting] = useState(false);

  const runAutoDetectCountry = (force = false) => {
    setDepCountryDetecting(true);
    void detectUserCountry(force)
      .then((detected) => {
        if (!detected) {
          if (force) onNotify('err', 'Could not detect your location right now.');
          return;
        }
        setDepCountry(detected.country);
        setDepIsoCur(detected.currencyCode);
        setWdrIsoCur(detected.currencyCode);
        setDepAmount(defaultLocalAmount(detected.currencyCode, false));
        setWdrAmount(defaultLocalAmount(detected.currencyCode, true));
        const core = currencies.find((c) => c.code === detected.currencyCode);
        if (core) {
          prevCurRef.current = core.code;
          onChangeCurrency(core.code);
        }
        if (force) {
          onNotify('ok', `Location detected: ${detected.country} (${detected.currencyCode}).`);
        }
      })
      .finally(() => {
        setDepCountryDetecting(false);
      });
  };

  useEffect(() => {
    try {
      const isManual = localStorage.getItem('ep_country_manual_v1') === '1';
      if (isManual) return;
    } catch {
      // ignore storage errors
    }
    runAutoDetectCountry(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const onCountryChange = (e: Event) => {
      const next = (e as CustomEvent<string>).detail;
      if (typeof next !== 'string' || !next.trim()) return;
      const countryName = next.trim();
      setDepCountry(countryName);
      const match = WORLD_CURRENCIES.find((c) => c.country === countryName && c.region !== 'Crypto');
      if (match) {
        setDepIsoCur(match.code);
        setWdrIsoCur(match.code);
        setDepAmount(defaultLocalAmount(match.code, false));
        setWdrAmount(defaultLocalAmount(match.code, true));
      }
    };
    window.addEventListener('ep-country-change', onCountryChange);
    return () => window.removeEventListener('ep-country-change', onCountryChange);
  }, []);

  // Fetch merchants strictly matching the user's selected country
  useEffect(() => {
    let active = true;
    const targetCountry = (depCountry || '').trim();
    if (!targetCountry || targetCountry === 'Global Crypto') {
      setCountryMerchants([]);
      setSelectedMerchantId('');
      return;
    }
    setCountryMerchantsLoading(true);
    fetch(`/api/merchants/by-country?country=${encodeURIComponent(targetCountry)}`)
      .then((r) => (r.ok ? r.json() : { merchants: [] }))
      .then((json: { merchants?: Array<{ merchantId: string; businessName: string; country: string; kycStatus: string; status: string }> }) => {
        if (!active) return;
        const list = Array.isArray(json?.merchants) ? json.merchants : [];
        setCountryMerchants(list);
        setSelectedMerchantId((prev) => (list.some((m) => m.merchantId === prev) ? prev : list[0]?.merchantId || ''));
      })
      .catch(() => {
        if (active) {
          setCountryMerchants([]);
          setSelectedMerchantId('');
        }
      })
      .finally(() => {
        if (active) setCountryMerchantsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [depCountry]);

  // STRICT country filtering on BOTH Deposit and Withdraw payment methods
  const depProviders = useMemo(
    () => getCountryProviders(depCategory, depIsoCur, depCountry, paymentConfigs, 'DEPOSIT'),
    [depCategory, depIsoCur, depCountry, paymentConfigs]
  );
  const wdrProviders = useMemo(
    () => getCountryProviders(wdrCategory, wdrIsoCur, depCountry, paymentConfigs, 'WITHDRAW'),
    [wdrCategory, wdrIsoCur, depCountry, paymentConfigs]
  );

  useEffect(() => {
    if (depCategory !== 'CRYPTO' && !depProviders.some((p) => p.id === depProviderId)) {
      setDepProviderId(depProviders[0]?.id || 'Custom Mobile');
    }
  }, [depCategory, depProviders, depProviderId]);

  useEffect(() => {
    if (wdrCategory !== 'CRYPTO' && !wdrProviders.some((p) => p.id === wdrProviderId)) {
      setWdrProviderId(wdrProviders[0]?.id || 'Custom Mobile');
    }
  }, [wdrCategory, wdrProviders, wdrProviderId]);

  const depProviderMeta = depProviders.find((p) => p.id === depProviderId) || depProviders[0];
  const wdrProviderMeta = wdrProviders.find((p) => p.id === wdrProviderId) || wdrProviders[0];

  const depProviderOptions: SearchableOption[] = useMemo(
    () =>
      depProviders.map((p) => ({
        value: p.id,
        label: p.label,
        sublabel: p.country,
        badge: depIsoCur,
        searchText: `${p.label} ${p.country} ${p.region} ${(p.currencies || []).join(' ')}`,
      })),
    [depProviders, depIsoCur]
  );

  const wdrProviderOptions: SearchableOption[] = useMemo(
    () =>
      wdrProviders.map((p) => ({
        value: p.id,
        label: p.label,
        sublabel: p.country,
        badge: wdrIsoCur,
        searchText: `${p.label} ${p.country} ${p.region} ${(p.currencies || []).join(' ')}`,
      })),
    [wdrProviders, wdrIsoCur]
  );

  const effectiveDepProviderKey = depCategory === 'CRYPTO' ? `${depCryptoToken}-${depCryptoNet}` : depProviderId;
  const effectiveWdrProviderKey = wdrCategory === 'CRYPTO' ? `${wdrCryptoToken}-${wdrCryptoNet}` : wdrProviderId;

  const adminDepConfig = useMemo(
    () =>
      resolveAdminPaymentConfig(paymentConfigs, 'DEPOSIT', depIsoCur, depCategory, effectiveDepProviderKey) ||
      (depCategory === 'CRYPTO'
        ? resolveAdminPaymentConfig(paymentConfigs, 'DEPOSIT', depIsoCur, depCategory, depCryptoToken)
        : null),
    [paymentConfigs, depIsoCur, depCategory, effectiveDepProviderKey, depCryptoToken]
  );

  const adminWdrConfig = useMemo(
    () =>
      resolveAdminPaymentConfig(paymentConfigs, 'WITHDRAW', wdrIsoCur, wdrCategory, effectiveWdrProviderKey) ||
      (wdrCategory === 'CRYPTO'
        ? resolveAdminPaymentConfig(paymentConfigs, 'WITHDRAW', wdrIsoCur, wdrCategory, wdrCryptoToken)
        : null),
    [paymentConfigs, wdrIsoCur, wdrCategory, effectiveWdrProviderKey, wdrCryptoToken]
  );

  const adminBinanceAddr = (flags.binanceUsdtAddress || '').trim();
  const adminBinanceNetwork = flags.binanceUsdtNetwork || 'TRC20';

  const configuredDepositAddress =
    adminDepConfig?.receivingAccount ||
    (depCategory === 'CRYPTO' && adminBinanceAddr ? adminBinanceAddr : '') ||
    '';

  const hasConfiguredCryptoAddr = depCategory === 'CRYPTO' && configuredDepositAddress.length >= 10;

  const depositAddress =
    configuredDepositAddress ||
    (uid
      ? depCategory === 'CRYPTO'
        ? ''
        : `ep_${depIsoCur.toLowerCase()}_${depCategory.slice(0, 3).toLowerCase()}_${uid.slice(0, 8)}`
      : '');

  const safeCustomQrUrl =
    typeof adminDepConfig?.qrCodeUrl === 'string' &&
    adminDepConfig.qrCodeUrl.trim().length > 0 &&
    QR_CODE_URL_PATTERN.test(adminDepConfig.qrCodeUrl.trim())
      ? adminDepConfig.qrCodeUrl.trim()
      : '';

  const isSetupPending = !configuredDepositAddress && !safeCustomQrUrl;

  const depWorldMeta = getWorldCurrency(depIsoCur);
  const wdrWorldMeta = getWorldCurrency(wdrIsoCur);

  // Silent target wallet currency matching (customer never sees raw FX conversion math)
  const targetDepWalletCur: CurrencyCode =
    currencies.some((c) => c.code === getWalletLedgerCurrencyFor(depIsoCur))
      ? getWalletLedgerCurrencyFor(depIsoCur)
      : cur;

  const targetDepWalletCfg = currencies.find((c) => c.code === targetDepWalletCur) || currencyConfig;
  const targetDepDivisor = Math.pow(10, targetDepWalletCfg.minorUnit);

  // Fetch Binance integration readiness booleans (never exposes secrets)
  useEffect(() => {
    let active = true;
    fetch('/api/binance/status')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (active && data) {
          setBinanceStatus({
            spotApiConfigured: Boolean(data.spotApiConfigured),
            binancePayConfigured: Boolean(data.binancePayConfigured),
          });
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  // Reset Binance verification proof if user changes TxID manually
  useEffect(() => {
    if (binanceVerifiedInfo && depTxRef.trim().toLowerCase() !== binanceVerifiedInfo.txId.toLowerCase()) {
      setBinanceVerifiedInfo(null);
    }
  }, [depTxRef, binanceVerifiedInfo]);

  // Fetch locked conversion rate snapshot from server (45s cache + admin spread/override)
  const numericDepLocal = Math.max(0, Number(depAmount) || 0);
  useEffect(() => {
    if (!Number.isFinite(numericDepLocal) || numericDepLocal <= 0) {
      setRateQuote(null);
      return;
    }
    let active = true;
    const timer = setTimeout(() => {
      setQuoteLoading(true);
      const url = `/api/rates/locked?from=${encodeURIComponent(depIsoCur)}&to=${encodeURIComponent(
        targetDepWalletCur
      )}&amount=${encodeURIComponent(String(numericDepLocal))}`;
      fetch(url)
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (!active) return;
          if (d && Number.isFinite(Number(d.rateSnapshot)) && Number.isFinite(Number(d.expectedCredit))) {
            setRateQuote({
              rateSnapshot: Number(d.rateSnapshot),
              expectedCredit: Number(d.expectedCredit),
              rateLockToken: String(d.rateLockToken || ''),
              expiresAt: String(d.expiresAt || ''),
              updatedAt: String(d.updatedAt || ''),
              source: 'server',
            });
          } else {
            const fallbackCredit = convertBetweenCurrencies(numericDepLocal, depIsoCur, targetDepWalletCur, rates);
            const fallbackRate = numericDepLocal > 0 ? fallbackCredit / numericDepLocal : 1;
            setRateQuote({
              rateSnapshot: Number(fallbackRate.toFixed(6)),
              expectedCredit: Number(fallbackCredit.toFixed(2)),
              rateLockToken: '',
              expiresAt: '',
              updatedAt: new Date().toISOString(),
              source: 'fallback',
            });
          }
        })
        .catch(() => {
          if (!active) return;
          const fallbackCredit = convertBetweenCurrencies(numericDepLocal, depIsoCur, targetDepWalletCur, rates);
          const fallbackRate = numericDepLocal > 0 ? fallbackCredit / numericDepLocal : 1;
          setRateQuote({
            rateSnapshot: Number(fallbackRate.toFixed(6)),
            expectedCredit: Number(fallbackCredit.toFixed(2)),
            rateLockToken: '',
            expiresAt: '',
            updatedAt: new Date().toISOString(),
            source: 'fallback',
          });
        })
        .finally(() => {
          if (active) setQuoteLoading(false);
        });
    }, 280);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [depIsoCur, targetDepWalletCur, numericDepLocal, rates]);

  const numericWdrLocal = Math.max(0, Number(wdrAmount) || 0);
  const wdrConvertedToWallet = convertBetweenCurrencies(numericWdrLocal, wdrIsoCur, cur, rates);
  const grossWalletMinor = Math.max(0, Math.round(wdrConvertedToWallet * divisor));
  const fees = computeWithdrawalFees(grossWalletMinor, currencyConfig);
  const netLocalEstimate =
    grossWalletMinor > 0 ? numericWdrLocal * (Math.max(0, fees.netPayoutMinor) / grossWalletMinor) : 0;
  const feeLocalEstimate = Math.max(0, numericWdrLocal - netLocalEstimate);

  const availableMinor = wallet?.availableCashMinor ?? 0;
  const escrowMinor = wallet?.escrowLockedMinor ?? 0;
  const bonusMinor = wallet?.lockedRefBonusMinor ?? 0;
  const totalBalanceMinor = availableMinor + escrowMinor + bonusMinor;

  const savedDepositMethods = useMemo(() => {
    const upper = depIsoCur.toUpperCase();
    return savedMethods.filter((m) => {
      if (m.direction !== 'DEPOSIT' && m.direction !== 'BOTH') return false;
      if (m.category === 'CRYPTO') return depCategory === 'CRYPTO';
      return m.currencyCode.toUpperCase() === upper;
    });
  }, [savedMethods, depIsoCur, depCategory]);
  const savedWithdrawMethods = useMemo(() => {
    const upper = wdrIsoCur.toUpperCase();
    return savedMethods.filter((m) => {
      if (m.direction !== 'WITHDRAW' && m.direction !== 'BOTH') return false;
      if (m.category === 'CRYPTO') return wdrCategory === 'CRYPTO';
      return m.currencyCode.toUpperCase() === upper;
    });
  }, [savedMethods, wdrIsoCur, wdrCategory]);

  const depCryptoNetOptions = useMemo(
    () => CRYPTO_NETWORKS.filter((n) => n.tokens.includes(depCryptoToken)),
    [depCryptoToken]
  );
  const wdrCryptoNetOptions = useMemo(
    () => CRYPTO_NETWORKS.filter((n) => n.tokens.includes(wdrCryptoToken)),
    [wdrCryptoToken]
  );

  useEffect(() => {
    if (!depCryptoNetOptions.some((n) => n.id === depCryptoNet)) {
      setDepCryptoNet(depCryptoNetOptions[0]?.id || 'TRC20');
    }
  }, [depCryptoNetOptions, depCryptoNet]);

  useEffect(() => {
    if (!wdrCryptoNetOptions.some((n) => n.id === wdrCryptoNet)) {
      setWdrCryptoNet(wdrCryptoNetOptions[0]?.id || 'TRC20');
    }
  }, [wdrCryptoNetOptions, wdrCryptoNet]);

  const filteredDeposits = useMemo(() => {
    const base = historyScope === 'all' ? deposits : deposits.filter((d) => d.currency === cur);
    return [...base].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [deposits, cur, historyScope]);

  const filteredWithdrawals = useMemo(() => {
    const base = historyScope === 'all' ? withdrawals : withdrawals.filter((w) => w.currency === cur);
    return [...base].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [withdrawals, cur, historyScope]);

  const filteredDepositRequests = useMemo(() => {
    const base =
      historyScope === 'all' ? depositRequests : depositRequests.filter((r) => r.ledgerCurrency === cur);
    return [...base].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [depositRequests, cur, historyScope]);

  const combinedHistory = useMemo(() => {
    const items = [
      ...filteredDepositRequests.map((r) => ({
        id: r.orderId,
        kind: 'DEPOSIT' as const,
        currency: r.ledgerCurrency,
        displayCur: r.paymentCurrency,
        displayAmt: formatLocalCurrency(r.amountLocal, r.paymentCurrency, true),
        subtitle: `${r.paymentMethod} · TrxID: ${r.trxId}${r.binanceVerified ? ' · Binance Verified' : ''}`,
        status: r.status,
        createdAt: r.createdAt,
        rawWithdrawal: null as WithdrawalRecord | null,
      })),
      ...filteredDeposits.map((d) => ({
        id: d.depositId,
        kind: 'DEPOSIT' as const,
        currency: d.currency,
        displayCur: d.paymentCurrency || d.currency,
        displayAmt:
          typeof d.localAmount === 'number' && d.localAmount > 0 && d.paymentCurrency
            ? formatLocalCurrency(d.localAmount, d.paymentCurrency, true)
            : formatMinor(d.amountMinor, d.currency, true),
        subtitle: `${d.paymentProvider ? `${d.paymentProvider} · ` : ''}${d.txHash.slice(0, 18)}`,
        status: d.status,
        createdAt: d.createdAt,
        rawWithdrawal: null as WithdrawalRecord | null,
      })),
      ...filteredWithdrawals.map((w) => ({
        id: w.withdrawalId,
        kind: 'WITHDRAWAL' as const,
        currency: w.currency,
        displayCur: w.paymentCurrency || w.currency,
        displayAmt:
          typeof w.localAmount === 'number' && w.localAmount > 0 && w.paymentCurrency
            ? formatLocalCurrency(w.localAmount, w.paymentCurrency, true)
            : formatMinor(w.netPayoutMinor, w.currency, true),
        subtitle: `${w.payoutProvider ? `${w.payoutProvider} · ` : ''}${w.destination}`,
        status: w.status,
        createdAt: w.createdAt,
        rawWithdrawal: w,
      })),
    ];
    return items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [filteredDepositRequests, filteredDeposits, filteredWithdrawals]);

  const displayedHistory =
    historyTab === 'deposits'
      ? combinedHistory.filter((x) => x.kind === 'DEPOSIT')
      : historyTab === 'withdrawals'
      ? combinedHistory.filter((x) => x.kind === 'WITHDRAWAL')
      : combinedHistory;

  const persistCountrySelection = (countryName: string) => {
    setDepCountry(countryName);
    try {
      localStorage.setItem('ep_selected_country_v1', countryName);
      window.dispatchEvent(new CustomEvent('ep-country-change', { detail: countryName }));
    } catch {
      // ignore storage errors
    }
  };

  const handleSelectCountry = (countryName: string) => {
    const match = WORLD_CURRENCIES.find((c) => c.country === countryName && c.region !== 'Crypto');
    try {
      localStorage.setItem('ep_country_manual_v1', '1');
    } catch {
      // ignore storage errors
    }
    persistCountrySelection(countryName);
    if (match) {
      setDepIsoCur(match.code);
      setWdrIsoCur(match.code);
      setDepAmount(defaultLocalAmount(match.code, false));
      setWdrAmount(defaultLocalAmount(match.code, true));
      const core = currencies.find((c) => c.code === match.code);
      if (core) {
        prevCurRef.current = core.code;
        onChangeCurrency(core.code);
      }
      onNotify('ok', `Country set to ${countryName} (${match.code}).`);
    }
  };

  const handleSaveMethod = async (direction: 'DEPOSIT' | 'WITHDRAW') => {
    if (!uid) {
      onRequireAuth();
      return;
    }
    const isDep = direction === 'DEPOSIT';
    const ref = (isDep ? depUserRef : destination).trim();
    if (ref.length < 3) {
      onNotify('err', isDep ? 'Enter your sender account / reference before saving.' : 'Enter your receiving account / wallet before saving.');
      return;
    }
    setBusy(isDep ? 'save_dep_pm' : 'save_wdr_pm');
    try {
      await saveUserPaymentMethod({
        uid,
        direction,
        currencyCode: isDep ? depIsoCur : wdrIsoCur,
        category: isDep ? depCategory : wdrCategory,
        providerId: isDep ? (depCategory === 'CRYPTO' ? depCryptoToken : depProviderId) : (wdrCategory === 'CRYPTO' ? wdrCryptoToken : wdrProviderId),
        accountRef: ref,
        cryptoToken: (isDep ? depCategory : wdrCategory) === 'CRYPTO' ? (isDep ? depCryptoToken : wdrCryptoToken) : undefined,
        cryptoNetwork: (isDep ? depCategory : wdrCategory) === 'CRYPTO' ? (isDep ? depCryptoNet : wdrCryptoNet) : undefined,
      });
      onNotify('ok', `Saved ${direction === 'DEPOSIT' ? 'deposit' : 'withdrawal'} payment method.`);
    } catch (e) {
      onNotify('err', e instanceof Error ? e.message : 'Could not save method.');
    } finally {
      setBusy(null);
    }
  };

  const applySavedMethod = (m: SavedUserPaymentMethod, target: 'DEPOSIT' | 'WITHDRAW') => {
    if (target === 'DEPOSIT') {
      setDepCategory(m.category);
      if (m.category === 'CRYPTO') {
        if (m.cryptoToken && (CRYPTO_TOKENS as readonly string[]).includes(m.cryptoToken)) {
          setDepCryptoToken(m.cryptoToken as CryptoToken);
        }
        if (m.cryptoNetwork) setDepCryptoNet(m.cryptoNetwork);
      } else {
        setDepProviderId(m.providerId);
      }
      setDepUserRef(m.accountRef);
    } else {
      setWdrCategory(m.category);
      if (m.category === 'CRYPTO') {
        if (m.cryptoToken && (CRYPTO_TOKENS as readonly string[]).includes(m.cryptoToken)) {
          setWdrCryptoToken(m.cryptoToken as CryptoToken);
        }
        if (m.cryptoNetwork) setWdrCryptoNet(m.cryptoNetwork);
      } else {
        setWdrProviderId(m.providerId);
      }
      setDestination(m.accountRef);
    }
    onNotify('ok', `Loaded saved ${m.providerId} (${m.currencyCode}) method.`);
  };

  const getIdTokenHeader = async (): Promise<Record<string, string>> => {
    const token = await auth.currentUser?.getIdToken().catch(() => '');
    return token ? { Authorization: `Bearer ${token}` } : {};
  };

  const handleVerifyBinanceTx = async () => {
    if (!uid) {
      onRequireAuth();
      return;
    }
    const txId = depTxRef.trim();
    if (txId.length < 6) {
      onNotify('err', 'Enter your Binance Transaction ID (TxID) first.');
      return;
    }
    setBusy('verify_binance');
    try {
      const authHeader = await getIdTokenHeader();
      const res = await fetch('/api/binance/verify-txid', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeader },
        body: JSON.stringify({ txId, coin: depCryptoToken }),
      });
      const json = (await res.json()) as {
        verified?: boolean;
        error?: string;
        deposit?: { txId: string; coin: string; network: string; amount: number };
      };
      if (!res.ok || !json.verified || !json.deposit) {
        onNotify('err', json.error || 'Could not verify transaction on Binance.');
        return;
      }
      setBinanceVerifiedInfo(json.deposit);
      setDepTxRef(json.deposit.txId);
      setDepAmount(String(json.deposit.amount));
      onNotify('ok', `Verified on Binance: ${json.deposit.amount} ${json.deposit.coin} (${json.deposit.network}).`);
    } catch {
      onNotify('err', 'Network error while verifying Binance transaction.');
    } finally {
      setBusy(null);
    }
  };

  const handleCreateBinancePay = async () => {
    if (!uid) {
      onRequireAuth();
      return;
    }
    const localAmt = Number(depAmount) || 0;
    if (!Number.isFinite(localAmt) || localAmt <= 0) {
      onNotify('err', 'Enter a positive deposit amount first.');
      return;
    }
    setBusy('binance_pay_create');
    try {
      const authHeader = await getIdTokenHeader();
      const payCurrency = depCryptoToken === 'USDC' ? 'USDC' : 'USDT';
      const orderAmount = rateQuote ? Math.max(0.01, Number(rateQuote.expectedCredit.toFixed(2))) : localAmt;
      const res = await fetch('/api/binance/pay/create-order', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeader },
        body: JSON.stringify({ orderAmount, currency: payCurrency }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        error?: string;
        merchantTradeNo?: string;
        checkoutUrl?: string;
        qrcodeLink?: string;
        qrContent?: string;
      };
      if (!res.ok || !json.ok || !json.merchantTradeNo) {
        onNotify('err', json.error || 'Could not create Binance Pay order.');
        return;
      }
      setBinancePayOrder({
        merchantTradeNo: json.merchantTradeNo,
        checkoutUrl: json.checkoutUrl?.startsWith('https://') ? json.checkoutUrl : '',
        qrcodeLink: json.qrcodeLink?.startsWith('https://') ? json.qrcodeLink : '',
        qrContent: json.qrContent || '',
        status: 'PENDING',
      });
      onNotify('ok', `Binance Pay order ${json.merchantTradeNo} created.`);
    } catch {
      onNotify('err', 'Network error creating Binance Pay order.');
    } finally {
      setBusy(null);
    }
  };

  const handleQueryBinancePay = async () => {
    if (!binancePayOrder) return;
    setBusy('binance_pay_query');
    try {
      const authHeader = await getIdTokenHeader();
      const res = await fetch('/api/binance/pay/query-order', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeader },
        body: JSON.stringify({ merchantTradeNo: binancePayOrder.merchantTradeNo }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        status?: string;
        transactionId?: string;
        error?: string;
      };
      if (!res.ok || !json.ok) {
        onNotify('err', json.error || 'Could not check Binance Pay status.');
        return;
      }
      const nextStatus = String(json.status || 'PENDING').toUpperCase();
      setBinancePayOrder((prev) => (prev ? { ...prev, status: nextStatus } : prev));
      if (nextStatus === 'PAID' && json.transactionId) {
        setDepTxRef(json.transactionId);
        onNotify('ok', 'Binance Pay payment confirmed! Submit the deposit request to finalize credit.');
      } else {
        onNotify('ok', `Binance Pay status: ${nextStatus}`);
      }
    } catch {
      onNotify('err', 'Network error checking Binance Pay status.');
    } finally {
      setBusy(null);
    }
  };

  const handleCheckOnchainAndCredit = async (silent = false) => {
    if (!uid) {
      if (!silent) onRequireAuth();
      return;
    }
    if (!hasConfiguredCryptoAddr) {
      if (!silent) {
        onNotify('err', 'No crypto receiving address is configured yet. Set it in Admin → Configuration.');
      }
      return;
    }
    if (!silent) setBusy('onchain_check');
    setCryptoScanStatus('Scanning blockchain for incoming transfer...');
    try {
      const idToken = (await auth.currentUser?.getIdToken().catch(() => '')) || '';
      const res = await fetch('/api/crypto/check-onchain-deposit', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
        },
        body: JSON.stringify({
          address: configuredDepositAddress,
          network: depCryptoNet,
          token: depCryptoToken,
          txHash: depTxRef.trim() || undefined,
          sinceMs: cryptoWatchSinceMs,
        }),
      });
      const json = (await res.json()) as {
        found?: boolean;
        status?: 'CONFIRMED' | 'PENDING';
        message?: string;
        error?: string;
        proofToken?: string;
        deposit?: {
          txHash: string;
          token: string;
          network: string;
          amount: number;
          confirmations: number;
          toAddress: string;
          source: string;
        };
      };
      if (!res.ok) {
        const msg = json.error || 'Blockchain check failed.';
        setCryptoScanStatus(msg);
        if (!silent) onNotify('err', msg);
        return;
      }
      if (!json.found || !json.deposit) {
        const msg = json.message || 'No new confirmed transfer detected yet.';
        setCryptoScanStatus(msg);
        if (!silent) onNotify('ok', msg);
        return;
      }
      if (json.status !== 'CONFIRMED' || !json.proofToken) {
        const msg = json.message || 'Transfer found on-chain — waiting for confirmations...';
        setCryptoScanStatus(msg);
        if (!silent) onNotify('ok', msg);
        return;
      }

      // Transfer confirmed on blockchain — credit customer Total Balance atomically
      const settled = await settleBlockchainVerifiedDeposit({
        uid,
        ledgerCurrency: targetDepWalletCur,
        minorUnit: targetDepWalletCfg.minorUnit,
        proofToken: json.proofToken,
        token: json.deposit.token,
        network: json.deposit.network,
        cryptoAmount: json.deposit.amount,
        toAddress: json.deposit.toAddress,
        txHash: json.deposit.txHash,
        confirmations: json.deposit.confirmations,
        source: json.deposit.source,
        idToken,
      });

      setCryptoLastCredited({
        txHash: settled.deposit.txHash,
        token: json.deposit.token,
        network: json.deposit.network,
        cryptoAmount: json.deposit.amount,
        creditedMinor: settled.creditedMinor,
        ledgerCurrency: targetDepWalletCur,
      });
      setCryptoWatchActive(false);
      setCryptoWatchSinceMs(Date.now());
      setDepTxRef('');
      const msg = `Credited ${formatMinor(settled.creditedMinor, targetDepWalletCur)} from ${json.deposit.amount} ${json.deposit.token} (${json.deposit.network})!`;
      setCryptoScanStatus(msg);
      onNotify('ok', msg);
      if (targetDepWalletCur !== cur) onChangeCurrency(targetDepWalletCur);
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Error verifying blockchain transfer.';
      setCryptoScanStatus(msg);
      if (!silent) onNotify('err', msg);
    } finally {
      if (!silent) setBusy(null);
    }
  };

  useEffect(() => {
    if (!cryptoWatchActive || depCategory !== 'CRYPTO' || !hasConfiguredCryptoAddr || !uid) return;
    const id = window.setInterval(() => {
      void handleCheckOnchainAndCredit(true);
    }, 15_000);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cryptoWatchActive, depCategory, hasConfiguredCryptoAddr, uid, configuredDepositAddress, depCryptoNet, depCryptoToken, depTxRef]);

  const handleDeposit = async () => {
    if (!uid) {
      onRequireAuth();
      return;
    }
    const localAmt = Number(depAmount) || 0;
    if (!Number.isFinite(localAmt) || localAmt <= 0) {
      onNotify('err', `Enter a valid ${depIsoCur} deposit amount.`);
      return;
    }
    if (adminDepConfig?.minAmount && localAmt < adminDepConfig.minAmount) {
      onNotify('err', `Minimum for this method is ${formatLocalCurrency(adminDepConfig.minAmount, depIsoCur)}.`);
      return;
    }
    if (!flags.depositsEnabled || !targetDepWalletCfg.depositsEnabled) {
      onNotify('err', 'Deposits are currently paused by risk controls.');
      return;
    }
    const trimmedTrx = depTxRef.trim();
    if (trimmedTrx.length < 4) {
      onNotify('err', 'Please enter the Transaction ID (TrxID) after transferring funds.');
      return;
    }
    const fallbackCredit = convertBetweenCurrencies(localAmt, depIsoCur, targetDepWalletCur, rates);
    const snapshotRate = rateQuote?.rateSnapshot ?? (localAmt > 0 ? fallbackCredit / localAmt : 1);
    const expectedCredit = rateQuote?.expectedCredit ?? Number(fallbackCredit.toFixed(2));
    const amtMinor = Math.round(expectedCredit * targetDepDivisor);

    if (!Number.isInteger(amtMinor) || amtMinor < targetDepWalletCfg.minDepositMinor) {
      onNotify(
        'err',
        `Minimum deposit is equivalent to ${formatMinor(targetDepWalletCfg.minDepositMinor, targetDepWalletCur)}.`
      );
      return;
    }

    setBusy('deposit');
    try {
      const reqRecord = await createSemiAutoDepositRequest({
        userId: uid,
        ledgerCurrency: targetDepWalletCur,
        paymentCurrency: depIsoCur,
        amountLocal: localAmt,
        rateSnapshot: snapshotRate,
        expectedCredit,
        expectedCreditMinor: amtMinor,
        paymentCategory: depCategory,
        paymentMethod: effectiveDepProviderKey,
        senderNumber: depUserRef.trim() || 'Not specified',
        trxId: trimmedTrx,
        screenshotUrl: depScreenshotUrl.trim() || undefined,
        rateLockToken: rateQuote?.rateLockToken || undefined,
        binanceVerified: Boolean(binanceVerifiedInfo),
      });
      setDepTxRef('');
      setDepScreenshotUrl('');
      setBinanceVerifiedInfo(null);
      if (targetDepWalletCur !== cur) onChangeCurrency(targetDepWalletCur);
      onNotify(
        'ok',
        `Deposit request ${reqRecord.orderId} submitted (PENDING). Expected credit: ${formatMinor(
          reqRecord.expectedCreditMinor,
          targetDepWalletCur
        )}.`
      );
    } catch (e) {
      onNotify('err', e instanceof Error ? e.message : 'Deposit request failed.');
    } finally {
      setBusy(null);
    }
  };

  const handleWithdraw = async () => {
    if (!uid) {
      onRequireAuth();
      return;
    }
    if (!flags.withdrawalsEnabled || !currencyConfig.withdrawalsEnabled) {
      onNotify('err', `${cur} withdrawals are currently paused by risk controls.`);
      return;
    }
    if (destination.trim().length < 4) {
      onNotify(
        'err',
        `Enter your ${wdrCategory === 'CRYPTO' ? `${wdrCryptoToken} (${wdrCryptoNet})` : wdrProviderMeta?.label || 'payout'} receiving details.`
      );
      return;
    }
    if (numericWdrLocal <= 0 || grossWalletMinor <= 0) {
      onNotify('err', `Enter a valid ${wdrIsoCur} withdrawal amount.`);
      return;
    }
    if (adminWdrConfig?.minAmount && numericWdrLocal < adminWdrConfig.minAmount) {
      onNotify('err', `Minimum for this payout method is ${formatLocalCurrency(adminWdrConfig.minAmount, wdrIsoCur)}.`);
      return;
    }
    setBusy('withdraw');
    try {
      await requestWithdrawal({
        uid,
        currencyConfig,
        grossAmountMinor: grossWalletMinor,
        destination: destination.trim(),
        payoutMethod: categoryToLegacyMethod(wdrCategory),
        payoutProvider: effectiveWdrProviderKey,
        paymentCategory: wdrCategory,
        paymentCurrency: wdrIsoCur,
        localAmount: numericWdrLocal,
        cryptoToken: wdrCategory === 'CRYPTO' ? wdrCryptoToken : undefined,
        cryptoNetwork: wdrCategory === 'CRYPTO' ? wdrCryptoNet : undefined,
        flags,
      });
      setDestination('');
      onNotify(
        'ok',
        `Withdrawal submitted: ${formatLocalCurrency(netLocalEstimate, wdrIsoCur)} via ${effectiveWdrProviderKey}. Pending admin approval.`
      );
    } catch (e) {
      onNotify('err', e instanceof Error ? e.message : 'Withdrawal request failed.');
    } finally {
      setBusy(null);
    }
  };

  const handleDispute = async (w: WithdrawalRecord) => {
    setBusy(w.withdrawalId);
    try {
      await openWithdrawalDispute(w, 'Counterparty payout not confirmed within SLA window.');
      onNotify('ok', `Dispute opened for ${w.withdrawalId}.`);
    } catch (e) {
      onNotify('err', e instanceof Error ? e.message : 'Could not open dispute.');
    } finally {
      setBusy(null);
    }
  };

  const copyAddr = () => {
    navigator.clipboard?.writeText(depositAddress).catch(() => {});
    setCopiedDep(true);
    setTimeout(() => setCopiedDep(false), 1800);
  };

  const activeDepNetMeta = CRYPTO_NETWORKS.find((n) => n.id === depCryptoNet) || CRYPTO_NETWORKS[0];
  const activeWdrNetMeta = CRYPTO_NETWORKS.find((n) => n.id === wdrCryptoNet) || CRYPTO_NETWORKS[0];

  return (
    <div className="space-y-2 sm:space-y-2.5">
      {/* Slim Top Navigation + Country Picker & Locked Country Currency */}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBackToProfile}
          className="inline-flex items-center gap-1 text-xs sm:text-sm font-semibold text-[#F5D377] hover:text-[#FEF08A] cursor-pointer shrink-0"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back</span>
        </button>
        <div className="flex items-center gap-1.5 min-w-0">
          <button
            type="button"
            onClick={() => runAutoDetectCountry(true)}
            disabled={depCountryDetecting}
            title="Detect my location automatically"
            aria-label="Detect my location automatically"
            className="min-h-[34px] min-w-[34px] px-2 rounded-xl bg-[#0F1014] border border-[#C5912C]/55 hover:border-emerald-400 text-[#FDE08D] hover:text-emerald-300 flex items-center justify-center cursor-pointer disabled:opacity-50 shrink-0 shadow"
          >
            <LocateFixed className={`w-3.5 h-3.5 ${depCountryDetecting ? 'animate-pulse text-emerald-400' : ''}`} />
          </button>
          <div className="w-[132px] sm:w-[180px] shrink-0">
            <SearchableSelect
              value={depCountry}
              options={countryOptions}
              onChange={handleSelectCountry}
              ariaLabel="Select country"
              dropdownTitle="Select Country"
              searchPlaceholder="Search country..."
              align="right"
              noTranslateButton
              buttonClassName="w-full min-h-[34px] px-2.5 py-1 text-[11px] font-extrabold bg-[#0F1014] border border-[#C5912C]/65 hover:border-[#EAB308] text-[#FDE08D] rounded-xl flex items-center justify-between gap-1 cursor-pointer shadow"
            />
          </div>
          <div
            className="min-h-[34px] px-2.5 py-1 rounded-xl bg-emerald-950/60 border border-emerald-500/45 text-[11px] font-mono font-extrabold text-emerald-300 flex items-center gap-1 shrink-0 notranslate"
            translate="no"
            title={`${depCountry} currency: ${depWorldMeta.name}`}
          >
            <span>{depWorldMeta.symbol}</span>
            <span>{depIsoCur}</span>
          </div>
        </div>
      </div>

      {/* COMPACT SIDE-BY-SIDE BALANCE HERO */}
      <section className="grid grid-cols-2 gap-2">
        <div className="bg-gradient-to-br from-[#0F3325] to-[#0B0F12] border border-[#C5912C]/55 rounded-2xl px-3 py-2.5 sm:px-4 sm:py-3 min-w-0">
          <div className="text-[10px] font-semibold text-[#F5D377] uppercase tracking-wider truncate">
            Total Balance ({cur})
          </div>
          <div className="text-lg sm:text-2xl font-extrabold font-mono tabular-nums text-[#FFF7DC] leading-tight mt-0.5 truncate">
            {formatMinor(totalBalanceMinor, cur)}
          </div>
          <div className="text-[10px] text-slate-300/80 mt-0.5 font-mono tabular-nums truncate">
            Esc {formatMinor(escrowMinor, cur, false)} · Bon {formatMinor(bonusMinor, cur, false)}
          </div>
        </div>

        <div className="bg-[#0F1014] border border-emerald-500/45 rounded-2xl px-3 py-2.5 sm:px-4 sm:py-3 min-w-0">
          <div className="text-[10px] font-semibold text-emerald-300 uppercase tracking-wider truncate">
            Withdrawable ({cur})
          </div>
          <div className="text-lg sm:text-2xl font-extrabold font-mono tabular-nums text-emerald-400 leading-tight mt-0.5 truncate">
            {formatMinor(availableMinor, cur)}
          </div>
          <div className="text-[10px] text-slate-400 mt-0.5 truncate">
            Global rails &amp; Crypto
          </div>
        </div>
      </section>

      {/* SLIM BINANCE LIVE RATE BAR */}
      {(() => {
        const localCode = depIsoCur.toUpperCase();
        const localMeta = getWorldCurrency(localCode);
        const walletCode = cur.toUpperCase();
        const localRatePerUsdt =
          localCode === 'USDT'
            ? 1
            : rates[localCode] || localMeta.fallbackRatePerUsd || 1;
        const walletRatePerUsdt =
          walletCode === 'USDT'
            ? 1
            : rates[walletCode] || getWorldCurrency(walletCode).fallbackRatePerUsd || 1;
        const formatRateVal = (val: number) =>
          val >= 100
            ? val.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })
            : val >= 1
            ? val.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 4 })
            : val.toLocaleString(undefined, { minimumFractionDigits: 4, maximumFractionDigits: 6 });

        return (
          <section className="bg-[#0F1014] border border-[#C5912C]/40 rounded-xl px-2.5 sm:px-3.5 py-1.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0 overflow-x-auto no-scrollbar">
              <div className="w-6 h-6 rounded-lg bg-amber-500/15 border border-[#C5912C]/45 flex items-center justify-center shrink-0">
                <Coins className="w-3.5 h-3.5 text-[#FDE047]" />
              </div>
              <div className="flex items-center gap-2.5 text-[11px] sm:text-xs font-mono tabular-nums whitespace-nowrap notranslate" translate="no">
                <span className="font-extrabold text-[#FFF7DC]">
                  1 USDT = {formatRateVal(localRatePerUsdt)} {localCode}
                </span>
                {walletCode !== localCode && (
                  <span className="text-emerald-400 font-bold border-l border-slate-700 pl-2">
                    1 USDT = {formatRateVal(walletRatePerUsdt)} {walletCode}
                  </span>
                )}
                {localCode !== 'USDT' && (
                  <span className="hidden sm:inline text-slate-300 font-semibold border-l border-slate-700 pl-2">
                    1 {localCode} = {formatRateVal(1 / Math.max(0.000001, localRatePerUsdt))} USDT
                  </span>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={refreshLiveRates}
              disabled={ratesRefreshing}
              className="min-h-[28px] px-2 py-1 rounded-lg bg-[#181A22] hover:bg-[#222530] border border-slate-700 text-[10px] font-bold text-[#FDE08D] flex items-center gap-1 cursor-pointer disabled:opacity-50 shrink-0"
            >
              <RefreshCw className={`w-3 h-3 ${ratesRefreshing ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </section>
        );
      })()}

      {/* UNIFIED DEPOSIT / WITHDRAW / HISTORY BAR */}
      <nav
        aria-label="Wallet sections"
        className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#0F1014] border border-[#C5912C]/45"
      >
        <button
          type="button"
          onClick={() => setWalletTab('deposit')}
          className={`min-h-[38px] px-2 py-1.5 rounded-lg text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
            walletTab === 'deposit'
              ? 'bg-gradient-to-b from-emerald-400 to-emerald-600 text-slate-950 shadow'
              : 'text-emerald-300 hover:bg-white/5'
          }`}
        >
          <ArrowDownLeft className="w-3.5 h-3.5 shrink-0" />
          <span>Deposit</span>
        </button>
        <button
          type="button"
          onClick={() => setWalletTab('withdraw')}
          className={`min-h-[38px] px-2 py-1.5 rounded-lg text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
            walletTab === 'withdraw'
              ? 'bg-gradient-to-b from-[#FDE047] to-[#CA8A04] text-slate-950 shadow'
              : 'text-[#FDE08D] hover:bg-white/5'
          }`}
        >
          <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
          <span>Withdraw</span>
        </button>
        <button
          type="button"
          onClick={() => setWalletTab('history')}
          className={`min-h-[38px] px-2 py-1.5 rounded-lg text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
            walletTab === 'history'
              ? 'bg-slate-200 text-slate-950 shadow'
              : 'text-slate-300 hover:bg-white/5'
          }`}
        >
          <History className="w-3.5 h-3.5 shrink-0" />
          <span>History</span>
        </button>
      </nav>

      {/* ACTIVE SECTION: DEPOSIT / WITHDRAW / HISTORY */}
      <section className="space-y-2">
        {/* ================= DEPOSIT CARD ================= */}
        {walletTab === 'deposit' && (
        <div
          id="wallet-deposit-section"
          className="bg-[#0F1014] rounded-2xl p-3 sm:p-4 space-y-2.5 border border-emerald-500/45"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[11px] text-slate-400 truncate">
                <span className="text-white font-semibold">{depCountry}</span> ·{' '}
                <span className="text-[#FDE08D] font-semibold">{depWorldMeta.symbol} {depIsoCur}</span> · Min{' '}
                <span className="notranslate" translate="no">
                  {formatLocalCurrency(
                    convertBetweenCurrencies(
                      targetDepWalletCfg.minDepositMinor / targetDepDivisor,
                      targetDepWalletCur,
                      depIsoCur,
                      rates
                    ),
                    depIsoCur
                  )}
                </span>
              </p>
            </div>
            <span className="text-[10px] font-mono text-emerald-400 shrink-0">
              {countryMerchantsLoading ? 'Checking...' : `${countryMerchants.length} merchant${countryMerchants.length === 1 ? '' : 's'}`}
            </span>
          </div>

          {countryMerchants.length > 0 && (
            <select
              value={selectedMerchantId}
              onChange={(e) => setSelectedMerchantId(e.target.value)}
              className="w-full min-h-[34px] px-2.5 py-1 text-xs font-semibold bg-[#07060A] border border-emerald-500/40 text-white rounded-xl"
            >
              {countryMerchants.map((m) => (
                <option key={m.merchantId} value={m.merchantId}>
                  {m.businessName}{m.kycStatus === 'VERIFIED' ? ' · Verified' : ''}
                </option>
              ))}
            </select>
          )}

          {/* 4-column segmented Payment Method selector */}
          <div className="grid grid-cols-4 divide-x divide-[#C5912C]/25 rounded-xl bg-[#07060A] border border-[#C5912C]/45 overflow-hidden">
            {CATEGORY_TABS.map(({ key, label, icon: Icon }) => {
              const active = depCategory === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setDepCategory(key)}
                  className={`min-h-[36px] px-1 py-1.5 text-[10px] sm:text-[11px] font-bold flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1 cursor-pointer transition-all ${
                    active
                      ? 'bg-gradient-to-b from-emerald-400 to-emerald-600 text-slate-950'
                      : 'text-slate-300 hover:bg-white/5 hover:text-white'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate leading-none">{label}</span>
                </button>
              );
            })}
          </div>

          {/* Saved Deposit Methods quick-pick */}
          {savedDepositMethods.length > 0 && (
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
              <span className="text-[10px] font-semibold text-slate-400 shrink-0">Saved:</span>
              {savedDepositMethods.map((m) => (
                <div
                  key={m.methodId}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#161922] border border-slate-700 text-[10px] text-slate-200 shrink-0"
                >
                  <button
                    type="button"
                    onClick={() => applySavedMethod(m, 'DEPOSIT')}
                    className="font-semibold hover:text-[#FDE08D] cursor-pointer"
                  >
                    {m.providerId} ({m.currencyCode})
                  </button>
                  {uid && (
                    <button
                      type="button"
                      onClick={() => void deleteUserPaymentMethod(uid, m.methodId)}
                      aria-label="Remove saved method"
                      className="text-slate-500 hover:text-red-400 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Method / Provider Selector */}
          {depCategory === 'CRYPTO' ? (
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="text-[11px] text-slate-400 block mb-1">Token</label>
                <select
                  value={depCryptoToken}
                  onChange={(e) => setDepCryptoToken(e.target.value as CryptoToken)}
                  className="w-full min-h-[42px] px-3 py-2 text-xs font-bold bg-[#07060A] border border-slate-700 text-white rounded-xl"
                >
                  {CRYPTO_TOKENS.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-[11px] text-slate-400 block mb-1">Blockchain Network</label>
                <select
                  value={depCryptoNet}
                  onChange={(e) => setDepCryptoNet(e.target.value)}
                  className="w-full min-h-[42px] px-3 py-2 text-xs font-bold bg-[#07060A] border border-slate-700 text-white rounded-xl"
                >
                  {depCryptoNetOptions.map((n) => (
                    <option key={n.id} value={n.id}>
                      {n.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          ) : (
            <div>
              <label className="text-[11px] text-slate-400 block mb-1">
                {depCategory === 'MOBILE_BANKING'
                  ? `${depCountry} Mobile Banking (${depIsoCur})`
                  : depCategory === 'BANK_AND_CARD'
                  ? `${depCountry} Bank Transfer / Card (${depIsoCur})`
                  : `${depCountry} E-Wallet (${depIsoCur})`}
              </label>
              <SearchableSelect
                value={depProviderId}
                options={depProviderOptions}
                onChange={setDepProviderId}
                dropdownTitle={
                  depCategory === 'MOBILE_BANKING'
                    ? `${depCountry} Mobile Banking (${depIsoCur})`
                    : depCategory === 'BANK_AND_CARD'
                    ? `${depCountry} Bank & Card (${depIsoCur})`
                    : `${depCountry} E-Wallets (${depIsoCur})`
                }
                searchPlaceholder={`Search ${depCountry} methods...`}
              />
            </div>
          )}

          {/* Receiving Account / QR + Form Inputs */}
          <div className="flex flex-col sm:flex-row gap-2.5 sm:gap-3.5 items-stretch sm:items-start pt-0.5">
            <div className="flex items-center gap-2.5 sm:block shrink-0">
              {safeCustomQrUrl ? (
                <button
                  type="button"
                  onClick={() => setQrModalOpen(true)}
                  className="group p-1.5 bg-white rounded-xl shrink-0 flex flex-col items-center gap-0.5 cursor-pointer hover:ring-2 hover:ring-emerald-400 transition-all"
                  title="Tap to enlarge payment QR code"
                >
                  <div className="w-[62px] h-[62px] sm:w-[96px] sm:h-[96px] flex items-center justify-center overflow-hidden rounded-md">
                    <img
                      src={safeCustomQrUrl}
                      alt={`${effectiveDepProviderKey} payment QR code`}
                      className="w-full h-full object-contain"
                    />
                  </div>
                  <span className="text-[8px] sm:text-[9px] font-bold text-slate-700 leading-none group-hover:text-emerald-700">
                    Enlarge
                  </span>
                </button>
              ) : depositAddress ? (
                <button
                  type="button"
                  onClick={() => setQrModalOpen(true)}
                  className="group p-1.5 bg-white rounded-xl shrink-0 flex flex-col items-center gap-0.5 cursor-pointer hover:ring-2 hover:ring-emerald-400 transition-all"
                  title="Tap to enlarge QR code"
                >
                  <QRCodeSVG value={depositAddress} size={60} level="M" className="sm:w-[92px] sm:h-[92px]" />
                  <span className="text-[8px] sm:text-[9px] font-bold text-slate-700 leading-none group-hover:text-emerald-700">
                    Enlarge
                  </span>
                </button>
              ) : (
                <div className="w-[74px] h-[74px] sm:w-[104px] sm:h-[104px] rounded-xl border border-dashed border-amber-500/45 bg-[#07060A] flex flex-col items-center justify-center text-center p-1.5 shrink-0 gap-1">
                  <Coins className="w-4 h-4 sm:w-5 sm:h-5 text-amber-400/75" />
                  <span className="text-[9px] text-amber-200/80 leading-tight">
                    {uid ? 'No address' : 'Sign in'}
                  </span>
                </div>
              )}

              {/* Mobile inline receiving address beside QR to save vertical space */}
              <div className="flex-1 min-w-0 sm:hidden">
                <div className="flex items-center justify-between text-[10px] text-slate-400 mb-0.5">
                  <span className="truncate">
                    {depCategory === 'CRYPTO'
                      ? `Send ${depCryptoToken} (${activeDepNetMeta.id})`
                      : `Pay to (${effectiveDepProviderKey})`}
                  </span>
                  {isSetupPending && (
                    <span className="text-[9px] text-amber-300 shrink-0">Pending</span>
                  )}
                </div>
                {!uid ? (
                  <button
                    type="button"
                    onClick={onRequireAuth}
                    className="w-full min-h-[34px] px-2.5 py-1 rounded-lg bg-amber-500/15 border border-amber-400/45 text-[10px] font-bold text-[#FDE08D] cursor-pointer"
                  >
                    Sign In to View QR
                  </button>
                ) : depositAddress ? (
                  <div className="flex items-center gap-1.5">
                    <code className="flex-1 text-[11px] font-mono bg-[#07060A] border border-slate-800 rounded-lg px-2 py-1.5 truncate text-slate-200 notranslate" translate="no">
                      {depositAddress}
                    </code>
                    <button
                      type="button"
                      onClick={copyAddr}
                      className="min-h-[32px] min-w-[32px] flex items-center justify-center border border-slate-700 bg-slate-800/80 rounded-lg text-slate-200 cursor-pointer shrink-0"
                      aria-label="Copy receiving details"
                    >
                      {copiedDep ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                ) : (
                  <div className="text-[10px] text-amber-200/90 bg-amber-950/40 border border-amber-500/35 rounded-lg px-2 py-1.5 leading-snug">
                    Configure {depCryptoToken} ({depCryptoNet}) address in Admin.
                  </div>
                )}
              </div>
            </div>

            <div className="flex-1 w-full space-y-2">
              <div className="hidden sm:block">
                <div className="flex items-center justify-between text-[11px] text-slate-400 mb-0.5">
                  <span className="truncate">
                    {depCategory === 'CRYPTO'
                      ? `Send ${depCryptoToken} (${activeDepNetMeta.id})`
                      : `Pay to (${effectiveDepProviderKey})`}
                  </span>
                  {isSetupPending && (
                    <span className="text-[10px] text-amber-300 shrink-0">Setup pending</span>
                  )}
                </div>
                {!uid ? (
                  <button
                    type="button"
                    onClick={onRequireAuth}
                    className="w-full min-h-[36px] px-3 py-1.5 rounded-xl bg-amber-500/15 border border-amber-400/45 text-xs font-bold text-[#FDE08D] hover:bg-amber-500/25 cursor-pointer"
                  >
                    Sign In to View Receiving Address &amp; QR
                  </button>
                ) : depositAddress ? (
                  <div className="flex items-center gap-1.5">
                    <code className="flex-1 text-xs font-mono bg-[#07060A] border border-slate-800 rounded-xl px-2.5 py-2 truncate text-slate-200 notranslate" translate="no">
                      {depositAddress}
                    </code>
                    <button
                      type="button"
                      onClick={copyAddr}
                      className="min-h-[36px] min-w-[36px] flex items-center justify-center border border-slate-700 bg-slate-800/80 rounded-xl text-slate-200 hover:bg-slate-700 cursor-pointer"
                      aria-label="Copy receiving details"
                    >
                      {copiedDep ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                    </button>
                  </div>
                ) : (
                  <div className="text-[11px] text-amber-200/90 bg-amber-950/40 border border-amber-500/35 rounded-xl px-3 py-2">
                    Configure your {depCryptoToken} ({depCryptoNet}) receiving wallet address in Admin → Configuration → Binance Pay &amp; Crypto Wallet.
                  </div>
                )}
              </div>

              {adminDepConfig?.instructions && (
                <p className="text-[10px] text-amber-200/80 leading-snug">
                  {adminDepConfig.instructions}
                </p>
              )}

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[10px] text-slate-400 block mb-0.5 truncate">
                    Amount ({depIsoCur} {depWorldMeta.symbol})
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={depAmount}
                    onChange={(e) => setDepAmount(e.target.value)}
                    className="w-full min-h-[36px] px-2.5 py-1.5 text-xs font-mono tabular-nums bg-[#07060A] border border-slate-700 text-white rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-400"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-0.5 gap-1">
                    <label className="text-[10px] text-slate-400 truncate">Sender Ref</label>
                    <button
                      type="button"
                      onClick={() => void handleSaveMethod('DEPOSIT')}
                      disabled={busy !== null}
                      className="inline-flex items-center gap-0.5 text-[9px] font-bold text-[#FDE08D] hover:underline cursor-pointer disabled:opacity-50 shrink-0"
                    >
                      <Bookmark className="w-2.5 h-2.5" />
                      Save
                    </button>
                  </div>
                  <input
                    type="text"
                    value={depUserRef}
                    onChange={(e) => setDepUserRef(e.target.value)}
                    placeholder={
                      depCategory === 'CRYPTO'
                        ? activeDepNetMeta.placeholder
                        : depProviderMeta?.placeholder || 'Account / handle'
                    }
                    className="w-full min-h-[36px] px-2.5 py-1.5 text-xs font-mono bg-[#07060A] border border-slate-700 text-white rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-400"
                  />
                </div>
              </div>
              {depCategory === 'BANK_AND_CARD' && (
                <p className="text-[9px] text-slate-500 leading-snug">
                  Enter cardholder name and last 4 digits only — never share full card number or CVV.
                </p>
              )}

              {/* Locked conversion rate & expected credit quote */}
              <div className="bg-[#07060A] border border-emerald-500/30 rounded-xl px-2.5 py-1.5 flex items-center justify-between gap-2 text-[10px] sm:text-[11px]">
                <span className="inline-flex items-center gap-1 text-emerald-300 font-semibold truncate">
                  <Lock className="w-3 h-3 shrink-0" />
                  <span className="font-mono tabular-nums truncate">
                    {quoteLoading
                      ? 'Updating...'
                      : rateQuote
                      ? `1 ${depIsoCur} = ${rateQuote.rateSnapshot} ${targetDepWalletCur}`
                      : '—'}
                  </span>
                </span>
                <span className="font-mono font-extrabold text-emerald-400 tabular-nums shrink-0">
                  Credit {rateQuote
                    ? formatMinor(Math.round(rateQuote.expectedCredit * targetDepDivisor), targetDepWalletCur)
                    : '—'}
                </span>
              </div>

              {/* Crypto Blockchain Auto-Verify & Credit + Binance Pay tools */}
              {depCategory === 'CRYPTO' && (
                <div className="space-y-2.5 rounded-2xl border border-emerald-500/35 bg-[#071210] p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-bold text-emerald-300 inline-flex items-center gap-1.5">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      Blockchain Auto-Credit
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          const next = !cryptoWatchActive;
                          if (next) setCryptoWatchSinceMs(Date.now() - 10 * 60_000);
                          setCryptoWatchActive(next);
                          if (next) void handleCheckOnchainAndCredit(true);
                        }}
                        disabled={!hasConfiguredCryptoAddr || !uid}
                        className={`px-2.5 py-1.5 text-[10px] font-extrabold rounded-lg border cursor-pointer disabled:opacity-40 ${
                          cryptoWatchActive
                            ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                            : 'bg-slate-900 border-slate-700 text-slate-200 hover:border-emerald-500/50'
                        }`}
                      >
                        {cryptoWatchActive ? 'Watching (15s)...' : 'Auto-Watch'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleCheckOnchainAndCredit(false)}
                        disabled={busy !== null || !hasConfiguredCryptoAddr || !uid}
                        className="px-2.5 py-1.5 text-[10px] font-extrabold rounded-lg bg-emerald-400 text-slate-950 hover:bg-emerald-300 cursor-pointer disabled:opacity-40"
                      >
                        {busy === 'onchain_check' ? 'Checking...' : 'Check & Credit'}
                      </button>
                    </div>
                  </div>
                  <p className="text-[10px] text-slate-300/80 leading-relaxed">
                    Scan the QR code or copy the address above and send <span className="font-mono font-bold text-white">{depCryptoToken} ({depCryptoNet})</span>. Our backend verifies incoming blockchain transfers and automatically credits your <span className="font-semibold text-emerald-300">Total Balance</span>.
                  </p>
                  {cryptoScanStatus && (
                    <div className="text-[10px] font-mono text-amber-200 bg-[#07060A] border border-slate-800 rounded-lg px-2.5 py-1.5">
                      {cryptoScanStatus}
                    </div>
                  )}
                  {cryptoLastCredited && (
                    <div className="rounded-xl bg-emerald-950/70 border border-emerald-500/50 px-3 py-2 text-[11px] text-emerald-200 space-y-0.5">
                      <div className="font-bold flex items-center gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                        Credited +{formatMinor(cryptoLastCredited.creditedMinor, cryptoLastCredited.ledgerCurrency)} to Total Balance
                      </div>
                      <div className="font-mono text-[10px] text-emerald-300/90 truncate">
                        {cryptoLastCredited.cryptoAmount} {cryptoLastCredited.token} ({cryptoLastCredited.network}) · Tx: {cryptoLastCredited.txHash}
                      </div>
                    </div>
                  )}
                  <div className="pt-1 border-t border-slate-800/70 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[10px] font-bold text-[#FDE08D]">
                      Optional: Binance Pay Checkout
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleCreateBinancePay()}
                      disabled={busy !== null}
                      className="px-2.5 py-1 text-[10px] font-extrabold rounded-lg bg-[#EAB308] text-slate-950 hover:brightness-105 cursor-pointer disabled:opacity-50"
                    >
                      {busy === 'binance_pay_create' ? 'Creating...' : 'Create Pay Order'}
                    </button>
                  </div>
                  {binancePayOrder && (
                    <div className="rounded-xl bg-[#07060A] border border-slate-800 p-2.5 space-y-2 text-[11px]">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-slate-300 truncate">{binancePayOrder.merchantTradeNo}</span>
                        <span className="font-mono font-bold text-amber-300">{binancePayOrder.status}</span>
                      </div>
                      {binancePayOrder.qrContent && (
                        <div className="flex justify-center p-2 bg-white rounded-xl w-fit mx-auto">
                          <QRCodeSVG value={binancePayOrder.qrContent} size={88} level="M" />
                        </div>
                      )}
                      <div className="flex flex-wrap gap-2">
                        {binancePayOrder.checkoutUrl && (
                          <a
                            href={binancePayOrder.checkoutUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-500 text-slate-950 font-bold"
                          >
                            <ExternalLink className="w-3 h-3" />
                            Open Binance Pay
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => void handleQueryBinancePay()}
                          disabled={busy !== null}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-700 text-slate-200 hover:bg-white/5 cursor-pointer"
                        >
                          <RefreshCw className="w-3 h-3" />
                          {busy === 'binance_pay_query' ? 'Checking...' : 'Check Status'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div>
                  <div className="flex items-center justify-between mb-0.5">
                    <label className="text-[10px] text-slate-400">
                      TrxID <span className="text-emerald-400">*</span>
                    </label>
                    {depCategory === 'CRYPTO' && (
                      <button
                        type="button"
                        onClick={() => void handleVerifyBinanceTx()}
                        disabled={busy !== null}
                        className="inline-flex items-center gap-0.5 text-[9px] font-bold text-emerald-400 hover:underline cursor-pointer disabled:opacity-50"
                      >
                        <ShieldCheck className="w-2.5 h-2.5" />
                        {busy === 'verify_binance' ? 'Checking...' : 'Verify Binance'}
                      </button>
                    )}
                  </div>
                  <input
                    type="text"
                    value={depTxRef}
                    onChange={(e) => setDepTxRef(e.target.value)}
                    placeholder="Payment TrxID / tx hash"
                    className="w-full min-h-[36px] px-2.5 py-1.5 text-xs font-mono bg-[#07060A] border border-slate-700 text-white rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-400"
                  />
                  {binanceVerifiedInfo && (
                    <p className="mt-0.5 inline-flex items-center gap-1 text-[9px] font-bold text-emerald-400">
                      <CheckCircle2 className="w-3 h-3" />
                      Verified: {binanceVerifiedInfo.amount} {binanceVerifiedInfo.coin} ({binanceVerifiedInfo.network})
                    </p>
                  )}
                </div>

                <div>
                  <label className="text-[10px] text-slate-400 inline-flex items-center gap-1 mb-0.5">
                    <Link2 className="w-2.5 h-2.5" />
                    Proof URL (optional)
                  </label>
                  <input
                    type="url"
                    value={depScreenshotUrl}
                    onChange={(e) => setDepScreenshotUrl(e.target.value)}
                    placeholder="https://... (optional)"
                    className="w-full min-h-[36px] px-2.5 py-1.5 text-xs font-mono bg-[#07060A] border border-slate-700 text-white rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-400"
                  />
                </div>
              </div>

              <button
                type="button"
                onClick={handleDeposit}
                disabled={busy !== null}
                className="w-full min-h-[40px] px-4 py-2 text-xs sm:text-sm font-black bg-emerald-400 text-slate-950 rounded-xl hover:bg-emerald-300 active:scale-[0.98] transition-all cursor-pointer disabled:opacity-50"
              >
                {busy === 'deposit' ? 'Submitting Request...' : `Submit Deposit Request (${depIsoCur})`}
              </button>
              <p className="text-[9px] text-slate-500 text-center leading-tight">
                Orders start as PENDING and are credited once verified by SMS auto-match, Binance, or Admin.
              </p>
            </div>
          </div>
        </div>
        )}

        {/* ================= WITHDRAWAL CARD ================= */}
        {walletTab === 'withdraw' && (
        <div
          id="wallet-withdraw-section"
          className="bg-[#0F1014] rounded-2xl p-3 sm:p-4 space-y-2.5 border border-[#FDE047]/45"
        >
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] text-slate-400 truncate">
              Avail <span className="text-emerald-300 font-bold">{formatMinor(availableMinor, cur)}</span> ·{' '}
              <span className="text-white font-semibold">{depCountry}</span> ·{' '}
              <span className="text-[#FDE08D] font-semibold">{wdrWorldMeta.symbol} {wdrIsoCur}</span>
            </p>
          </div>

          {/* 4-column segmented Payment Method selector */}
          <div className="grid grid-cols-4 divide-x divide-[#C5912C]/25 rounded-xl bg-[#07060A] border border-[#C5912C]/45 overflow-hidden">
            {CATEGORY_TABS.map(({ key, label, icon: Icon }) => {
              const active = wdrCategory === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setWdrCategory(key)}
                  className={`min-h-[36px] px-1 py-1.5 text-[10px] sm:text-[11px] font-bold flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1 cursor-pointer transition-all ${
                    active
                      ? 'bg-gradient-to-b from-[#FDE047] to-[#CA8A04] text-slate-950'
                      : 'text-slate-300 hover:bg-white/5 hover:text-white'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate leading-none">{label}</span>
                </button>
              );
            })}
          </div>

          {/* Saved Withdrawal Methods quick-pick */}
          {savedWithdrawMethods.length > 0 && (
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
              <span className="text-[10px] font-semibold text-slate-400 shrink-0">Saved:</span>
              {savedWithdrawMethods.map((m) => (
                <div
                  key={m.methodId}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#161922] border border-slate-700 text-[10px] text-slate-200 shrink-0"
                >
                  <button
                    type="button"
                    onClick={() => applySavedMethod(m, 'WITHDRAW')}
                    className="font-semibold hover:text-[#FDE08D] cursor-pointer"
                  >
                    {m.providerId} ({m.currencyCode})
                  </button>
                  {uid && (
                    <button
                      type="button"
                      onClick={() => void deleteUserPaymentMethod(uid, m.methodId)}
                      aria-label="Remove saved method"
                      className="text-slate-500 hover:text-red-400 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Withdrawal Provider / Crypto Token + Network */}
          {wdrCategory === 'CRYPTO' ? (
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="text-[11px] text-slate-400 block mb-1">Token</label>
                <select
                  value={wdrCryptoToken}
                  onChange={(e) => setWdrCryptoToken(e.target.value as CryptoToken)}
                  className="w-full min-h-[42px] px-3 py-2 text-xs font-bold bg-[#07060A] border border-slate-700 text-white rounded-xl"
                >
                  {CRYPTO_TOKENS.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-[11px] text-slate-400 block mb-1">Blockchain Network</label>
                <select
                  value={wdrCryptoNet}
                  onChange={(e) => setWdrCryptoNet(e.target.value)}
                  className="w-full min-h-[42px] px-3 py-2 text-xs font-bold bg-[#07060A] border border-slate-700 text-white rounded-xl"
                >
                  {wdrCryptoNetOptions.map((n) => (
                    <option key={n.id} value={n.id}>
                      {n.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          ) : (
            <div>
              <label className="text-[11px] text-slate-400 block mb-1">
                {wdrCategory === 'MOBILE_BANKING'
                  ? `${depCountry} Mobile Banking (${wdrIsoCur})`
                  : wdrCategory === 'BANK_AND_CARD'
                  ? `${depCountry} Bank Transfer / Card (${wdrIsoCur})`
                  : `${depCountry} E-Wallet (${wdrIsoCur})`}
              </label>
              <SearchableSelect
                value={wdrProviderId}
                options={wdrProviderOptions}
                onChange={setWdrProviderId}
                dropdownTitle={
                  wdrCategory === 'MOBILE_BANKING'
                    ? `${depCountry} Mobile Banking (${wdrIsoCur})`
                    : wdrCategory === 'BANK_AND_CARD'
                    ? `${depCountry} Bank & Card (${wdrIsoCur})`
                    : `${depCountry} E-Wallets (${wdrIsoCur})`
                }
                searchPlaceholder={`Search ${depCountry} methods...`}
              />
            </div>
          )}

          {adminWdrConfig?.instructions && (
            <div className="rounded-xl bg-[#1A160B] border border-[#C5912C]/40 px-3 py-2 text-[11px] text-amber-200/85">
              {adminWdrConfig.instructions}
            </div>
          )}

          <div className="space-y-2">
            <div>
              <label className="text-[10px] text-slate-400 block mb-0.5">
                Amount ({wdrIsoCur} {wdrWorldMeta.symbol})
              </label>
              <input
                type="number"
                min={0}
                step="any"
                value={wdrAmount}
                onChange={(e) => setWdrAmount(e.target.value)}
                className="w-full min-h-[38px] px-3 py-1.5 text-sm font-mono tabular-nums bg-[#07060A] border border-slate-700 text-white rounded-xl focus:outline-none focus:ring-2 focus:ring-[#EAB308]"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-0.5">
                <label className="text-[10px] text-slate-400 truncate">
                  Receiving Account / Wallet ({effectiveWdrProviderKey})
                </label>
                <button
                  type="button"
                  onClick={() => void handleSaveMethod('WITHDRAW')}
                  disabled={busy !== null}
                  className="inline-flex items-center gap-0.5 text-[10px] font-bold text-[#FDE08D] hover:underline cursor-pointer disabled:opacity-50 shrink-0"
                >
                  <Bookmark className="w-3 h-3" />
                  Save Method
                </button>
              </div>
              <input
                type="text"
                value={destination}
                onChange={(e) => setDestination(e.target.value)}
                placeholder={
                  wdrCategory === 'CRYPTO'
                    ? activeWdrNetMeta.placeholder
                    : wdrProviderMeta?.placeholder || 'Account number, IBAN, or wallet address'
                }
                className="w-full min-h-[38px] px-3 py-1.5 text-xs font-mono bg-[#07060A] border border-slate-700 text-white rounded-xl focus:outline-none focus:ring-2 focus:ring-[#EAB308]"
              />
              {wdrCategory === 'BANK_AND_CARD' && (
                <p className="text-[9px] text-slate-500 mt-0.5">
                  For card payouts, enter cardholder name &amp; last 4 digits only — never share your CVV.
                </p>
              )}
            </div>

            <div className="bg-[#07060A] border border-slate-800 rounded-xl px-3 py-2 text-xs flex items-center justify-between gap-2">
              <span className="text-slate-400 text-[11px]">
                Fee: {formatLocalCurrency(feeLocalEstimate, wdrIsoCur, false)}
              </span>
              <span className="font-mono tabular-nums font-bold text-emerald-400 text-[11px] sm:text-xs">
                You Receive {formatLocalCurrency(Math.max(0, netLocalEstimate), wdrIsoCur)}
              </span>
            </div>

            {isHighUnitCurrency(cur) && wdrIsoCur === cur && (
              <div className="text-[10px] text-slate-500">
                Payouts are reviewed by Admin and delivered in {wdrIsoCur}.
              </div>
            )}

            <button
              type="button"
              onClick={handleWithdraw}
              disabled={busy !== null}
              className="w-full min-h-[40px] px-4 py-2 text-xs sm:text-sm font-black bg-gradient-to-b from-[#FDE047] to-[#CA8A04] text-slate-950 rounded-xl hover:brightness-105 active:scale-[0.98] transition-all cursor-pointer disabled:opacity-50"
            >
              {busy === 'withdraw' ? 'Submitting...' : `Request Withdrawal (${wdrIsoCur})`}
            </button>
          </div>
        </div>
        )}
      </section>

      {/* DEPOSIT & WITHDRAWAL HISTORY */}
      {walletTab === 'history' && (
      <section className="bg-[#0F1014] border border-[#2C2D33] rounded-2xl overflow-hidden">
        <div className="px-3 py-2 sm:px-4 sm:py-2.5 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1 bg-[#07060A] border border-[#2C2D33] rounded-lg p-0.5">
            {([
              ['all', 'All'],
              ['deposits', 'Deposits'],
              ['withdrawals', 'Withdrawals'],
            ] as const).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setHistoryTab(id)}
                className={`px-2.5 py-1 text-[11px] font-bold rounded-md cursor-pointer ${
                  historyTab === id ? 'bg-[#EAB308] text-slate-950' : 'text-slate-400 hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-1 bg-[#07060A] border border-[#2C2D33] rounded-lg p-0.5">
            <button
              type="button"
              onClick={() => setHistoryScope('all')}
              className={`px-2 py-1 text-[11px] font-bold rounded-md cursor-pointer ${
                historyScope === 'all' ? 'bg-emerald-500 text-slate-950' : 'text-slate-400 hover:text-white'
              }`}
            >
              All Cur
            </button>
            <button
              type="button"
              onClick={() => setHistoryScope('selected')}
              className={`px-2 py-1 text-[11px] font-bold rounded-md cursor-pointer ${
                historyScope === 'selected' ? 'bg-emerald-500 text-slate-950' : 'text-slate-400 hover:text-white'
              }`}
            >
              {cur}
            </button>
          </div>
        </div>

        {displayedHistory.length === 0 ? (
          <div className="px-4 py-8 text-center text-xs text-slate-400">
            No deposit or withdrawal transactions yet.
          </div>
        ) : (
          <div className="overflow-x-auto max-h-[calc(100dvh-290px)] overflow-y-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#07060A] text-[10px] text-slate-400 font-medium border-b border-slate-800 sticky top-0">
                <tr>
                  <th className="px-3 py-2">Type</th>
                  <th className="px-2.5 py-2">Cur</th>
                  <th className="px-2.5 py-2 text-right">Amount</th>
                  <th className="px-2.5 py-2">Method / Ref</th>
                  <th className="px-2.5 py-2">Status</th>
                  <th className="px-3 py-2 text-right">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {displayedHistory.map((item) => (
                  <tr key={item.id} className="hover:bg-white/5">
                    <td className="px-3 py-2 font-bold whitespace-nowrap">
                      <span
                        className={item.kind === 'DEPOSIT' ? 'text-emerald-400' : 'text-[#FDE08D]'}
                      >
                        {item.kind}
                      </span>
                    </td>
                    <td className="px-2.5 py-2 font-mono font-bold text-slate-200">{item.displayCur}</td>
                    <td
                      className={`px-2.5 py-2 text-right font-mono tabular-nums font-bold whitespace-nowrap ${
                        item.kind === 'DEPOSIT' ? 'text-emerald-400' : 'text-[#FDE08D]'
                      }`}
                    >
                      {item.kind === 'DEPOSIT' ? '+' : '-'}
                      {item.displayAmt}
                    </td>
                    <td className="px-2.5 py-2 font-mono text-slate-400 max-w-[200px] truncate">
                      {item.subtitle}
                    </td>
                    <td className="px-2.5 py-2 font-mono text-slate-300 whitespace-nowrap">
                      {item.status}
                      {item.rawWithdrawal &&
                        ['PENDING_APPROVAL', 'ON_HOLD', 'APPROVED'].includes(item.status) && (
                          <button
                            type="button"
                            onClick={() => handleDispute(item.rawWithdrawal!)}
                            disabled={busy !== null}
                            className="ml-2 text-amber-300 underline cursor-pointer"
                          >
                            Dispute
                          </button>
                        )}
                    </td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-500 whitespace-nowrap">
                      {new Date(item.createdAt).toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      )}

      {qrModalOpen && (safeCustomQrUrl || depositAddress) && (
        <div
          className="ep-modal-backdrop fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-2 sm:p-4 overflow-y-auto"
          onClick={() => setQrModalOpen(false)}
        >
          <div
            className="ep-modal-panel bg-[#0F1014] border border-[#C5912C]/55 rounded-2xl sm:rounded-3xl p-4 sm:p-5 max-w-sm w-full max-h-full overflow-y-auto space-y-3 sm:space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h4 className="text-sm font-extrabold text-white truncate">
                  {adminDepConfig?.displayName || effectiveDepProviderKey}
                </h4>
                <p className="text-[11px] text-slate-400">
                  {depCategory === 'CRYPTO'
                    ? `${depCryptoToken} · ${activeDepNetMeta.id}`
                    : `${depIsoCur} Deposit QR`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setQrModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
                aria-label="Close QR preview"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="bg-white rounded-2xl p-4 flex items-center justify-center">
              {safeCustomQrUrl ? (
                <img
                  src={safeCustomQrUrl}
                  alt={`${effectiveDepProviderKey} payment QR code`}
                  className="max-h-72 max-w-full object-contain"
                />
              ) : (
                <QRCodeSVG value={depositAddress} size={220} level="M" />
              )}
            </div>

            {uid && depositAddress && (
              <div className="flex items-center gap-2">
                <code
                  className="flex-1 text-xs font-mono bg-[#07060A] border border-slate-800 rounded-xl px-3 py-2 truncate text-slate-200 notranslate"
                  translate="no"
                >
                  {depositAddress}
                </code>
                <button
                  type="button"
                  onClick={copyAddr}
                  className="min-h-[38px] min-w-[38px] flex items-center justify-center border border-slate-700 bg-slate-800/80 rounded-xl text-slate-200 hover:bg-slate-700 cursor-pointer"
                  aria-label="Copy receiving details"
                >
                  {copiedDep ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                </button>
              </div>
            )}

            {adminDepConfig?.instructions && (
              <p className="text-[11px] text-amber-200/85 bg-[#1A160B] border border-[#C5912C]/35 rounded-xl px-3 py-2 leading-relaxed">
                {adminDepConfig.instructions}
              </p>
            )}

            <div className="flex items-center gap-2">
              {safeCustomQrUrl && (
                <a
                  href={safeCustomQrUrl}
                  download={`${(adminDepConfig?.displayName || effectiveDepProviderKey).replace(/[^a-zA-Z0-9_-]/g, '_')}_QR.png`}
                  className="flex-1 min-h-[40px] px-3 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-extrabold flex items-center justify-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Save QR Image</span>
                </a>
              )}
              <button
                type="button"
                onClick={() => setQrModalOpen(false)}
                className={`${safeCustomQrUrl ? 'px-4' : 'w-full'} min-h-[40px] py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold cursor-pointer`}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
