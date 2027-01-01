export type PaymentCategoryKey = 'MOBILE_BANKING' | 'BANK_AND_CARD' | 'EWALLET' | 'CRYPTO';

export type LegacyPayoutMethod = 'P2P_ESCROW' | 'BANK_RAIL' | 'ON_CHAIN_CRYPTO';

export function categoryToLegacyMethod(cat: PaymentCategoryKey): LegacyPayoutMethod {
  if (cat === 'MOBILE_BANKING' || cat === 'EWALLET') return 'P2P_ESCROW';
  if (cat === 'BANK_AND_CARD') return 'BANK_RAIL';
  return 'ON_CHAIN_CRYPTO';
}

export interface WorldCurrency {
  code: string;
  symbol: string;
  name: string;
  country: string;
  region:
    | 'Global'
    | 'Americas'
    | 'Europe'
    | 'Asia'
    | 'Middle East'
    | 'Africa'
    | 'Oceania'
    | 'Crypto';
  minorUnit: number;
  fallbackRatePerUsd: number;
}

// 180 ISO 4217 world currencies + major stablecoins for worldwide deposits & withdrawals
export const WORLD_CURRENCIES: WorldCurrency[] = [
  { code: 'USD', symbol: '$', name: 'US Dollar', country: 'United States', region: 'Americas', minorUnit: 2, fallbackRatePerUsd: 1 },
  { code: 'EUR', symbol: '€', name: 'Euro', country: 'European Union', region: 'Europe', minorUnit: 2, fallbackRatePerUsd: 0.92 },
  { code: 'GBP', symbol: '£', name: 'British Pound', country: 'United Kingdom', region: 'Europe', minorUnit: 2, fallbackRatePerUsd: 0.79 },
  { code: 'USDT', symbol: '₮', name: 'Tether USD', country: 'Global Crypto', region: 'Crypto', minorUnit: 2, fallbackRatePerUsd: 1 },
  { code: 'USDC', symbol: '$', name: 'USD Coin', country: 'Global Crypto', region: 'Crypto', minorUnit: 2, fallbackRatePerUsd: 1 },
  { code: 'INR', symbol: '₹', name: 'Indian Rupee', country: 'India', region: 'Asia', minorUnit: 2, fallbackRatePerUsd: 84.5 },
  { code: 'BDT', symbol: '৳', name: 'Bangladeshi Taka', country: 'Bangladesh', region: 'Asia', minorUnit: 2, fallbackRatePerUsd: 120 },
  { code: 'RUB', symbol: '₽', name: 'Russian Ruble', country: 'Russia', region: 'Europe', minorUnit: 2, fallbackRatePerUsd: 98 },
  { code: 'CNY', symbol: '¥', name: 'Chinese Yuan', country: 'China', region: 'Asia', minorUnit: 2, fallbackRatePerUsd: 7.25 },
  { code: 'CAD', symbol: 'C$', name: 'Canadian Dollar', country: 'Canada', region: 'Americas', minorUnit: 2, fallbackRatePerUsd: 1.4 },
  { code: 'AUD', symbol: 'A$', name: 'Australian Dollar', country: 'Australia', region: 'Oceania', minorUnit: 2, fallbackRatePerUsd: 1.54 },
  { code: 'BRL', symbol: 'R$', name: 'Brazilian Real', country: 'Brazil', region: 'Americas', minorUnit: 2, fallbackRatePerUsd: 5.8 },
  { code: 'JPY', symbol: '¥', name: 'Japanese Yen', country: 'Japan', region: 'Asia', minorUnit: 0, fallbackRatePerUsd: 154 },
  { code: 'KRW', symbol: '₩', name: 'South Korean Won', country: 'South Korea', region: 'Asia', minorUnit: 0, fallbackRatePerUsd: 1400 },
  { code: 'AED', symbol: 'د.إ', name: 'UAE Dirham', country: 'United Arab Emirates', region: 'Middle East', minorUnit: 2, fallbackRatePerUsd: 3.67 },
  { code: 'SAR', symbol: '﷼', name: 'Saudi Riyal', country: 'Saudi Arabia', region: 'Middle East', minorUnit: 2, fallbackRatePerUsd: 3.75 },
  { code: 'TRY', symbol: '₺', name: 'Turkish Lira', country: 'Turkey', region: 'Middle East', minorUnit: 2, fallbackRatePerUsd: 34.8 },
  { code: 'PKR', symbol: '₨', name: 'Pakistani Rupee', country: 'Pakistan', region: 'Asia', minorUnit: 2, fallbackRatePerUsd: 278 },
  { code: 'IDR', symbol: 'Rp', name: 'Indonesian Rupiah', country: 'Indonesia', region: 'Asia', minorUnit: 0, fallbackRatePerUsd: 15900 },
  { code: 'MYR', symbol: 'RM', name: 'Malaysian Ringgit', country: 'Malaysia', region: 'Asia', minorUnit: 2, fallbackRatePerUsd: 4.45 },
  { code: 'PHP', symbol: '₱', name: 'Philippine Peso', country: 'Philippines', region: 'Asia', minorUnit: 2, fallbackRatePerUsd: 58.5 },
  { code: 'THB', symbol: '฿', name: 'Thai Baht', country: 'Thailand', region: 'Asia', minorUnit: 2, fallbackRatePerUsd: 34.5 },
  { code: 'VND', symbol: '₫', name: 'Vietnamese Dong', country: 'Vietnam', region: 'Asia', minorUnit: 0, fallbackRatePerUsd: 25400 },
  { code: 'SGD', symbol: 'S$', name: 'Singapore Dollar', country: 'Singapore', region: 'Asia', minorUnit: 2, fallbackRatePerUsd: 1.34 },
  { code: 'HKD', symbol: 'HK$', name: 'Hong Kong Dollar', country: 'Hong Kong', region: 'Asia', minorUnit: 2, fallbackRatePerUsd: 7.78 },
  { code: 'TWD', symbol: 'NT$', name: 'New Taiwan Dollar', country: 'Taiwan', region: 'Asia', minorUnit: 2, fallbackRatePerUsd: 32.5 },
  { code: 'CHF', symbol: 'CHF', name: 'Swiss Franc', country: 'Switzerland', region: 'Europe', minorUnit: 2, fallbackRatePerUsd: 0.88 },
  { code: 'SEK', symbol: 'kr', name: 'Swedish Krona', country: 'Sweden', region: 'Europe', minorUnit: 2, fallbackRatePerUsd: 10.9 },
  { code: 'NOK', symbol: 'kr', name: 'Norwegian Krone', country: 'Norway', region: 'Europe', minorUnit: 2, fallbackRatePerUsd: 11.1 },
  { code: 'DKK', symbol: 'kr', name: 'Danish Krone', country: 'Denmark', region: 'Europe', minorUnit: 2, fallbackRatePerUsd: 6.86 },
  { code: 'PLN', symbol: 'zł', name: 'Polish Zloty', country: 'Poland', region: 'Europe', minorUnit: 2, fallbackRatePerUsd: 4.05 },
  { code: 'CZK', symbol: 'Kč', name: 'Czech Koruna', country: 'Czechia', region: 'Europe', minorUnit: 2, fallbackRatePerUsd: 23.6 },
  { code: 'HUF', symbol: 'Ft', name: 'Hungarian Forint', country: 'Hungary', region: 'Europe', minorUnit: 0, fallbackRatePerUsd: 382 },
  { code: 'RON', symbol: 'lei', name: 'Romanian Leu', country: 'Romania', region: 'Europe', minorUnit: 2, fallbackRatePerUsd: 4.58 },
  { code: 'BGN', symbol: 'лв', name: 'Bulgarian Lev', country: 'Bulgaria', region: 'Europe', minorUnit: 2, fallbackRatePerUsd: 1.8 },
  { code: 'UAH', symbol: '₴', name: 'Ukrainian Hryvnia', country: 'Ukraine', region: 'Europe', minorUnit: 2, fallbackRatePerUsd: 41.5 },
  { code: 'KZT', symbol: '₸', name: 'Kazakhstani Tenge', country: 'Kazakhstan', region: 'Asia', minorUnit: 2, fallbackRatePerUsd: 495 },
  { code: 'UZS', symbol: 'soʻm', name: 'Uzbekistani Som', country: 'Uzbekistan', region: 'Asia', minorUnit: 2, fallbackRatePerUsd: 12800 },
  { code: 'BYN', symbol: 'Br', name: 'Belarusian Ruble', country: 'Belarus', region: 'Europe', minorUnit: 2, fallbackRatePerUsd: 3.3 },
  { code: 'GEL', symbol: '₾', name: 'Georgian Lari', country: 'Georgia', region: 'Europe', minorUnit: 2, fallbackRatePerUsd: 2.73 },
  { code: 'AZN', symbol: '₼', name: 'Azerbaijani Manat', country: 'Azerbaijan', region: 'Asia', minorUnit: 2, fallbackRatePerUsd: 1.7 },
  { code: 'AMD', symbol: '֏', name: 'Armenian Dram', country: 'Armenia', region: 'Asia', minorUnit: 2, fallbackRatePerUsd: 388 },
  { code: 'KGS', symbol: 'с', name: 'Kyrgystani Som', country: 'Kyrgyzstan', region: 'Asia', minorUnit: 2, fallbackRatePerUsd: 86.5 },
  { code: 'TJS', symbol: 'ЅМ', name: 'Tajikistani Somoni', country: 'Tajikistan', region: 'Asia', minorUnit: 2, fallbackRatePerUsd: 10.7 },
  { code: 'TMT', symbol: 'm', name: 'Turkmenistani Manat', country: 'Turkmenistan', region: 'Asia', minorUnit: 2, fallbackRatePerUsd: 3.5 },
  { code: 'MDL', symbol: 'L', name: 'Moldovan Leu', country: 'Moldova', region: 'Europe', minorUnit: 2, fallbackRatePerUsd: 18.1 },
  { code: 'RSD', symbol: 'din', name: 'Serbian Dinar', country: 'Serbia', region: 'Europe', minorUnit: 2, fallbackRatePerUsd: 108 },
  { code: 'ALL', symbol: 'L', name: 'Albanian Lek', country: 'Albania', region: 'Europe', minorUnit: 2, fallbackRatePerUsd: 92 },
  { code: 'MKD', symbol: 'ден', name: 'Macedonian Denar', country: 'North Macedonia', region: 'Europe', minorUnit: 2, fallbackRatePerUsd: 56.5 },
  { code: 'BAM', symbol: 'KM', name: 'Bosnia-Herzegovina Mark', country: 'Bosnia and Herzegovina', region: 'Europe', minorUnit: 2, fallbackRatePerUsd: 1.8 },
  { code: 'ISK', symbol: 'kr', name: 'Icelandic Krona', country: 'Iceland', region: 'Europe', minorUnit: 0, fallbackRatePerUsd: 138 },
  { code: 'HRK', symbol: 'kn', name: 'Croatian Kuna (Legacy)', country: 'Croatia', region: 'Europe', minorUnit: 2, fallbackRatePerUsd: 6.95 },
  { code: 'GIP', symbol: '£', name: 'Gibraltar Pound', country: 'Gibraltar', region: 'Europe', minorUnit: 2, fallbackRatePerUsd: 0.79 },
  { code: 'IMP', symbol: '£', name: 'Manx Pound', country: 'Isle of Man', region: 'Europe', minorUnit: 2, fallbackRatePerUsd: 0.79 },
  { code: 'JEP', symbol: '£', name: 'Jersey Pound', country: 'Jersey', region: 'Europe', minorUnit: 2, fallbackRatePerUsd: 0.79 },
  { code: 'GGP', symbol: '£', name: 'Guernsey Pound', country: 'Guernsey', region: 'Europe', minorUnit: 2, fallbackRatePerUsd: 0.79 },
  { code: 'FKP', symbol: '£', name: 'Falkland Islands Pound', country: 'Falkland Islands', region: 'Americas', minorUnit: 2, fallbackRatePerUsd: 0.79 },
  { code: 'SHP', symbol: '£', name: 'Saint Helena Pound', country: 'Saint Helena', region: 'Africa', minorUnit: 2, fallbackRatePerUsd: 0.79 },
  { code: 'MXN', symbol: '$', name: 'Mexican Peso', country: 'Mexico', region: 'Americas', minorUnit: 2, fallbackRatePerUsd: 20.2 },
  { code: 'ARS', symbol: '$', name: 'Argentine Peso', country: 'Argentina', region: 'Americas', minorUnit: 2, fallbackRatePerUsd: 1010 },
  { code: 'CLP', symbol: '$', name: 'Chilean Peso', country: 'Chile', region: 'Americas', minorUnit: 0, fallbackRatePerUsd: 970 },
  { code: 'COP', symbol: '$', name: 'Colombian Peso', country: 'Colombia', region: 'Americas', minorUnit: 2, fallbackRatePerUsd: 4380 },
  { code: 'PEN', symbol: 'S/', name: 'Peruvian Sol', country: 'Peru', region: 'Americas', minorUnit: 2, fallbackRatePerUsd: 3.76 },
  { code: 'UYU', symbol: '$U', name: 'Uruguayan Peso', country: 'Uruguay', region: 'Americas', minorUnit: 2, fallbackRatePerUsd: 43.2 },
  { code: 'PYG', symbol: '₲', name: 'Paraguayan Guarani', country: 'Paraguay', region: 'Americas', minorUnit: 0, fallbackRatePerUsd: 7800 },
  { code: 'BOB', symbol: 'Bs.', name: 'Bolivian Boliviano', country: 'Bolivia', region: 'Americas', minorUnit: 2, fallbackRatePerUsd: 6.91 },
  { code: 'VES', symbol: 'Bs.', name: 'Venezuelan Bolivar', country: 'Venezuela', region: 'Americas', minorUnit: 2, fallbackRatePerUsd: 48 },
  { code: 'CRC', symbol: '₡', name: 'Costa Rican Colon', country: 'Costa Rica', region: 'Americas', minorUnit: 2, fallbackRatePerUsd: 510 },
  { code: 'GTQ', symbol: 'Q', name: 'Guatemalan Quetzal', country: 'Guatemala', region: 'Americas', minorUnit: 2, fallbackRatePerUsd: 7.72 },
  { code: 'HNL', symbol: 'L', name: 'Honduran Lempira', country: 'Honduras', region: 'Americas', minorUnit: 2, fallbackRatePerUsd: 25.3 },
  { code: 'NIO', symbol: 'C$', name: 'Nicaraguan Cordoba', country: 'Nicaragua', region: 'Americas', minorUnit: 2, fallbackRatePerUsd: 36.8 },
  { code: 'PAB', symbol: 'B/.', name: 'Panamanian Balboa', country: 'Panama', region: 'Americas', minorUnit: 2, fallbackRatePerUsd: 1 },
  { code: 'DOP', symbol: 'RD$', name: 'Dominican Peso', country: 'Dominican Republic', region: 'Americas', minorUnit: 2, fallbackRatePerUsd: 60.4 },
  { code: 'CUP', symbol: '$', name: 'Cuban Peso', country: 'Cuba', region: 'Americas', minorUnit: 2, fallbackRatePerUsd: 24 },
  { code: 'HTG', symbol: 'G', name: 'Haitian Gourde', country: 'Haiti', region: 'Americas', minorUnit: 2, fallbackRatePerUsd: 131 },
  { code: 'JMD', symbol: 'J$', name: 'Jamaican Dollar', country: 'Jamaica', region: 'Americas', minorUnit: 2, fallbackRatePerUsd: 157 },
  { code: 'TTD', symbol: 'TT$', name: 'Trinidad & Tobago Dollar', country: 'Trinidad and Tobago', region: 'Americas', minorUnit: 2, fallbackRatePerUsd: 6.78 },
  { code: 'BBD', symbol: 'Bds$', name: 'Barbadian Dollar', country: 'Barbados', region: 'Americas', minorUnit: 2, fallbackRatePerUsd: 2 },
  { code: 'BSD', symbol: 'B$', name: 'Bahamian Dollar', country: 'Bahamas', region: 'Americas', minorUnit: 2, fallbackRatePerUsd: 1 },
  { code: 'BZD', symbol: 'BZ$', name: 'Belize Dollar', country: 'Belize', region: 'Americas', minorUnit: 2, fallbackRatePerUsd: 2.01 },
  { code: 'BMD', symbol: 'BD$', name: 'Bermudian Dollar', country: 'Bermuda', region: 'Americas', minorUnit: 2, fallbackRatePerUsd: 1 },
  { code: 'KYD', symbol: 'CI$', name: 'Cayman Islands Dollar', country: 'Cayman Islands', region: 'Americas', minorUnit: 2, fallbackRatePerUsd: 0.83 },
  { code: 'XCD', symbol: 'EC$', name: 'East Caribbean Dollar', country: 'Eastern Caribbean', region: 'Americas', minorUnit: 2, fallbackRatePerUsd: 2.7 },
  { code: 'AWG', symbol: 'ƒ', name: 'Aruban Florin', country: 'Aruba', region: 'Americas', minorUnit: 2, fallbackRatePerUsd: 1.79 },
  { code: 'ANG', symbol: 'ƒ', name: 'Netherlands Antillean Guilder', country: 'Curacao / Sint Maarten', region: 'Americas', minorUnit: 2, fallbackRatePerUsd: 1.79 },
  { code: 'GYD', symbol: 'G$', name: 'Guyanese Dollar', country: 'Guyana', region: 'Americas', minorUnit: 2, fallbackRatePerUsd: 209 },
  { code: 'SRD', symbol: '$', name: 'Surinamese Dollar', country: 'Suriname', region: 'Americas', minorUnit: 2, fallbackRatePerUsd: 35.5 },
  { code: 'QAR', symbol: '﷼', name: 'Qatari Riyal', country: 'Qatar', region: 'Middle East', minorUnit: 2, fallbackRatePerUsd: 3.64 },
  { code: 'KWD', symbol: 'د.ك', name: 'Kuwaiti Dinar', country: 'Kuwait', region: 'Middle East', minorUnit: 3, fallbackRatePerUsd: 0.31 },
  { code: 'BHD', symbol: '.د.ب', name: 'Bahraini Dinar', country: 'Bahrain', region: 'Middle East', minorUnit: 3, fallbackRatePerUsd: 0.38 },
  { code: 'OMR', symbol: '﷼', name: 'Omani Rial', country: 'Oman', region: 'Middle East', minorUnit: 3, fallbackRatePerUsd: 0.38 },
  { code: 'JOD', symbol: 'د.ا', name: 'Jordanian Dinar', country: 'Jordan', region: 'Middle East', minorUnit: 3, fallbackRatePerUsd: 0.71 },
  { code: 'ILS', symbol: '₪', name: 'Israeli New Shekel', country: 'Israel', region: 'Middle East', minorUnit: 2, fallbackRatePerUsd: 3.66 },
  { code: 'IQD', symbol: 'ع.د', name: 'Iraqi Dinar', country: 'Iraq', region: 'Middle East', minorUnit: 0, fallbackRatePerUsd: 1310 },
  { code: 'IRR', symbol: '﷼', name: 'Iranian Rial', country: 'Iran', region: 'Middle East', minorUnit: 0, fallbackRatePerUsd: 42000 },
  { code: 'LBP', symbol: 'ل.ل', name: 'Lebanese Pound', country: 'Lebanon', region: 'Middle East', minorUnit: 0, fallbackRatePerUsd: 89500 },
  { code: 'SYP', symbol: '£', name: 'Syrian Pound', country: 'Syria', region: 'Middle East', minorUnit: 0, fallbackRatePerUsd: 13000 },
  { code: 'YER', symbol: '﷼', name: 'Yemeni Rial', country: 'Yemen', region: 'Middle East', minorUnit: 0, fallbackRatePerUsd: 250 },
  { code: 'EGP', symbol: 'E£', name: 'Egyptian Pound', country: 'Egypt', region: 'Africa', minorUnit: 2, fallbackRatePerUsd: 49.5 },
  { code: 'MAD', symbol: 'د.م.', name: 'Moroccan Dirham', country: 'Morocco', region: 'Africa', minorUnit: 2, fallbackRatePerUsd: 10 },
  { code: 'DZD', symbol: 'دج', name: 'Algerian Dinar', country: 'Algeria', region: 'Africa', minorUnit: 2, fallbackRatePerUsd: 134 },
  { code: 'TND', symbol: 'د.ت', name: 'Tunisian Dinar', country: 'Tunisia', region: 'Africa', minorUnit: 3, fallbackRatePerUsd: 3.14 },
  { code: 'LYD', symbol: 'ل.د', name: 'Libyan Dinar', country: 'Libya', region: 'Africa', minorUnit: 3, fallbackRatePerUsd: 4.88 },
  { code: 'SDG', symbol: 'ج.س.', name: 'Sudanese Pound', country: 'Sudan', region: 'Africa', minorUnit: 2, fallbackRatePerUsd: 601 },
  { code: 'SSP', symbol: '£', name: 'South Sudanese Pound', country: 'South Sudan', region: 'Africa', minorUnit: 2, fallbackRatePerUsd: 3500 },
  { code: 'MRU', symbol: 'UM', name: 'Mauritanian Ouguiya', country: 'Mauritania', region: 'Africa', minorUnit: 2, fallbackRatePerUsd: 39.8 },
  { code: 'NGN', symbol: '₦', name: 'Nigerian Naira', country: 'Nigeria', region: 'Africa', minorUnit: 2, fallbackRatePerUsd: 1650 },
  { code: 'GHS', symbol: '₵', name: 'Ghanaian Cedi', country: 'Ghana', region: 'Africa', minorUnit: 2, fallbackRatePerUsd: 15.8 },
  { code: 'KES', symbol: 'KSh', name: 'Kenyan Shilling', country: 'Kenya', region: 'Africa', minorUnit: 2, fallbackRatePerUsd: 129 },
  { code: 'ZAR', symbol: 'R', name: 'South African Rand', country: 'South Africa', region: 'Africa', minorUnit: 2, fallbackRatePerUsd: 18.1 },
  { code: 'TZS', symbol: 'TSh', name: 'Tanzanian Shilling', country: 'Tanzania', region: 'Africa', minorUnit: 2, fallbackRatePerUsd: 2630 },
  { code: 'UGX', symbol: 'USh', name: 'Ugandan Shilling', country: 'Uganda', region: 'Africa', minorUnit: 0, fallbackRatePerUsd: 3680 },
  { code: 'ETB', symbol: 'Br', name: 'Ethiopian Birr', country: 'Ethiopia', region: 'Africa', minorUnit: 2, fallbackRatePerUsd: 125 },
  { code: 'RWF', symbol: 'RF', name: 'Rwandan Franc', country: 'Rwanda', region: 'Africa', minorUnit: 0, fallbackRatePerUsd: 1380 },
  { code: 'BIF', symbol: 'FBu', name: 'Burundian Franc', country: 'Burundi', region: 'Africa', minorUnit: 0, fallbackRatePerUsd: 2950 },
  { code: 'XOF', symbol: 'CFA', name: 'West African CFA Franc', country: 'WAEMU (Senegal/CI)', region: 'Africa', minorUnit: 0, fallbackRatePerUsd: 604 },
  { code: 'XAF', symbol: 'FCFA', name: 'Central African CFA Franc', country: 'CEMAC (Cameroon)', region: 'Africa', minorUnit: 0, fallbackRatePerUsd: 604 },
  { code: 'AOA', symbol: 'Kz', name: 'Angolan Kwanza', country: 'Angola', region: 'Africa', minorUnit: 2, fallbackRatePerUsd: 912 },
  { code: 'MZN', symbol: 'MT', name: 'Mozambican Metical', country: 'Mozambique', region: 'Africa', minorUnit: 2, fallbackRatePerUsd: 63.9 },
  { code: 'ZMW', symbol: 'ZK', name: 'Zambian Kwacha', country: 'Zambia', region: 'Africa', minorUnit: 2, fallbackRatePerUsd: 27.6 },
  { code: 'ZWL', symbol: 'Z$', name: 'Zimbabwean Dollar', country: 'Zimbabwe', region: 'Africa', minorUnit: 2, fallbackRatePerUsd: 26 },
  { code: 'ZWG', symbol: 'ZiG', name: 'Zimbabwe Gold', country: 'Zimbabwe', region: 'Africa', minorUnit: 2, fallbackRatePerUsd: 25.5 },
  { code: 'BWP', symbol: 'P', name: 'Botswana Pula', country: 'Botswana', region: 'Africa', minorUnit: 2, fallbackRatePerUsd: 13.7 },
  { code: 'NAD', symbol: 'N$', name: 'Namibian Dollar', country: 'Namibia', region: 'Africa', minorUnit: 2, fallbackRatePerUsd: 18.1 },
  { code: 'LSL', symbol: 'L', name: 'Lesotho Loti', country: 'Lesotho', region: 'Africa', minorUnit: 2, fallbackRatePerUsd: 18.1 },
  { code: 'SZL', symbol: 'E', name: 'Eswatini Lilangeni', country: 'Eswatini', region: 'Africa', minorUnit: 2, fallbackRatePerUsd: 18.1 },
  { code: 'MWK', symbol: 'MK', name: 'Malawian Kwacha', country: 'Malawi', region: 'Africa', minorUnit: 2, fallbackRatePerUsd: 1735 },
  { code: 'MGA', symbol: 'Ar', name: 'Malagasy Ariary', country: 'Madagascar', region: 'Africa', minorUnit: 0, fallbackRatePerUsd: 4680 },
  { code: 'MUR', symbol: '₨', name: 'Mauritian Rupee', country: 'Mauritius', region: 'Africa', minorUnit: 2, fallbackRatePerUsd: 46.5 },
  { code: 'SCR', symbol: '₨', name: 'Seychellois Rupee', country: 'Seychelles', region: 'Africa', minorUnit: 2, fallbackRatePerUsd: 14.3 },
  { code: 'CDF', symbol: 'FC', name: 'Congolese Franc', country: 'DR Congo', region: 'Africa', minorUnit: 2, fallbackRatePerUsd: 2850 },
  { code: 'DJF', symbol: 'Fdj', name: 'Djiboutian Franc', country: 'Djibouti', region: 'Africa', minorUnit: 0, fallbackRatePerUsd: 178 },
  { code: 'ERN', symbol: 'Nfk', name: 'Eritrean Nakfa', country: 'Eritrea', region: 'Africa', minorUnit: 2, fallbackRatePerUsd: 15 },
  { code: 'SOS', symbol: 'Sh', name: 'Somali Shilling', country: 'Somalia', region: 'Africa', minorUnit: 0, fallbackRatePerUsd: 571 },
  { code: 'KMF', symbol: 'CF', name: 'Comorian Franc', country: 'Comoros', region: 'Africa', minorUnit: 0, fallbackRatePerUsd: 453 },
  { code: 'CVE', symbol: '$', name: 'Cape Verdean Escudo', country: 'Cabo Verde', region: 'Africa', minorUnit: 2, fallbackRatePerUsd: 101 },
  { code: 'GMD', symbol: 'D', name: 'Gambian Dalasi', country: 'Gambia', region: 'Africa', minorUnit: 2, fallbackRatePerUsd: 71 },
  { code: 'GNF', symbol: 'FG', name: 'Guinean Franc', country: 'Guinea', region: 'Africa', minorUnit: 0, fallbackRatePerUsd: 8620 },
  { code: 'LRD', symbol: 'L$', name: 'Liberian Dollar', country: 'Liberia', region: 'Africa', minorUnit: 2, fallbackRatePerUsd: 185 },
  { code: 'SLE', symbol: 'Le', name: 'Sierra Leonean Leone', country: 'Sierra Leone', region: 'Africa', minorUnit: 2, fallbackRatePerUsd: 22.8 },
  { code: 'STN', symbol: 'Db', name: 'Sao Tome Dobra', country: 'Sao Tome and Principe', region: 'Africa', minorUnit: 2, fallbackRatePerUsd: 22.6 },
  { code: 'NPR', symbol: '₨', name: 'Nepalese Rupee', country: 'Nepal', region: 'Asia', minorUnit: 2, fallbackRatePerUsd: 135 },
  { code: 'LKR', symbol: 'Rs', name: 'Sri Lankan Rupee', country: 'Sri Lanka', region: 'Asia', minorUnit: 2, fallbackRatePerUsd: 292 },
  { code: 'MVR', symbol: 'Rf', name: 'Maldivian Rufiyaa', country: 'Maldives', region: 'Asia', minorUnit: 2, fallbackRatePerUsd: 15.4 },
  { code: 'BTN', symbol: 'Nu.', name: 'Bhutanese Ngultrum', country: 'Bhutan', region: 'Asia', minorUnit: 2, fallbackRatePerUsd: 84.5 },
  { code: 'AFN', symbol: '؋', name: 'Afghan Afghani', country: 'Afghanistan', region: 'Asia', minorUnit: 2, fallbackRatePerUsd: 68 },
  { code: 'MMK', symbol: 'K', name: 'Myanmar Kyat', country: 'Myanmar', region: 'Asia', minorUnit: 0, fallbackRatePerUsd: 2100 },
  { code: 'KHR', symbol: '៛', name: 'Cambodian Riel', country: 'Cambodia', region: 'Asia', minorUnit: 0, fallbackRatePerUsd: 4050 },
  { code: 'LAK', symbol: '₭', name: 'Lao Kip', country: 'Laos', region: 'Asia', minorUnit: 0, fallbackRatePerUsd: 21900 },
  { code: 'BND', symbol: 'B$', name: 'Brunei Dollar', country: 'Brunei', region: 'Asia', minorUnit: 2, fallbackRatePerUsd: 1.34 },
  { code: 'MNT', symbol: '₮', name: 'Mongolian Tugrik', country: 'Mongolia', region: 'Asia', minorUnit: 2, fallbackRatePerUsd: 3420 },
  { code: 'MOP', symbol: 'MOP$', name: 'Macanese Pataca', country: 'Macao', region: 'Asia', minorUnit: 2, fallbackRatePerUsd: 8.01 },
  { code: 'KPW', symbol: '₩', name: 'North Korean Won', country: 'North Korea', region: 'Asia', minorUnit: 0, fallbackRatePerUsd: 900 },
  { code: 'CNH', symbol: '¥', name: 'Chinese Yuan Offshore', country: 'China (Offshore)', region: 'Asia', minorUnit: 2, fallbackRatePerUsd: 7.26 },
  { code: 'NZD', symbol: 'NZ$', name: 'New Zealand Dollar', country: 'New Zealand', region: 'Oceania', minorUnit: 2, fallbackRatePerUsd: 1.7 },
  { code: 'FJD', symbol: 'FJ$', name: 'Fijian Dollar', country: 'Fiji', region: 'Oceania', minorUnit: 2, fallbackRatePerUsd: 2.26 },
  { code: 'PGK', symbol: 'K', name: 'Papua New Guinean Kina', country: 'Papua New Guinea', region: 'Oceania', minorUnit: 2, fallbackRatePerUsd: 4.02 },
  { code: 'SBD', symbol: 'SI$', name: 'Solomon Islands Dollar', country: 'Solomon Islands', region: 'Oceania', minorUnit: 2, fallbackRatePerUsd: 8.45 },
  { code: 'TOP', symbol: 'T$', name: 'Tongan Paʻanga', country: 'Tonga', region: 'Oceania', minorUnit: 2, fallbackRatePerUsd: 2.38 },
  { code: 'VUV', symbol: 'VT', name: 'Vanuatu Vatu', country: 'Vanuatu', region: 'Oceania', minorUnit: 0, fallbackRatePerUsd: 120 },
  { code: 'WST', symbol: 'WS$', name: 'Samoan Tala', country: 'Samoa', region: 'Oceania', minorUnit: 2, fallbackRatePerUsd: 2.78 },
  { code: 'XPF', symbol: '₣', name: 'CFP Franc', country: 'French Polynesia', region: 'Oceania', minorUnit: 0, fallbackRatePerUsd: 110 },
  { code: 'KID', symbol: '$', name: 'Kiribati Dollar', country: 'Kiribati', region: 'Oceania', minorUnit: 2, fallbackRatePerUsd: 1.54 },
  { code: 'TVD', symbol: '$', name: 'Tuvaluan Dollar', country: 'Tuvalu', region: 'Oceania', minorUnit: 2, fallbackRatePerUsd: 1.54 },
  { code: 'CKD', symbol: '$', name: 'Cook Islands Dollar', country: 'Cook Islands', region: 'Oceania', minorUnit: 2, fallbackRatePerUsd: 1.7 },
  { code: 'FOK', symbol: 'kr', name: 'Faroese Krona', country: 'Faroe Islands', region: 'Europe', minorUnit: 2, fallbackRatePerUsd: 6.86 },
  { code: 'SVC', symbol: '$', name: 'Salvadoran Colon', country: 'El Salvador', region: 'Americas', minorUnit: 2, fallbackRatePerUsd: 8.75 },
  { code: 'CLF', symbol: 'UF', name: 'Chilean Unit of Account', country: 'Chile', region: 'Americas', minorUnit: 4, fallbackRatePerUsd: 0.025 },
  { code: 'BOV', symbol: 'Mvdol', name: 'Bolivian Mvdol', country: 'Bolivia', region: 'Americas', minorUnit: 2, fallbackRatePerUsd: 6.91 },
  { code: 'COU', symbol: 'UVR', name: 'Colombian Real Value Unit', country: 'Colombia', region: 'Americas', minorUnit: 2, fallbackRatePerUsd: 4380 },
  { code: 'UYI', symbol: '$U', name: 'Uruguay Indexed Units', country: 'Uruguay', region: 'Americas', minorUnit: 0, fallbackRatePerUsd: 43.2 },
  { code: 'XDR', symbol: 'SDR', name: 'IMF Special Drawing Rights', country: 'International', region: 'Global', minorUnit: 2, fallbackRatePerUsd: 0.76 },
  { code: 'XAU', symbol: 'Au', name: 'Gold (Troy Ounce)', country: 'Global Commodity', region: 'Global', minorUnit: 4, fallbackRatePerUsd: 0.00038 },
  { code: 'XAG', symbol: 'Ag', name: 'Silver (Troy Ounce)', country: 'Global Commodity', region: 'Global', minorUnit: 2, fallbackRatePerUsd: 0.033 },
  { code: 'XPT', symbol: 'Pt', name: 'Platinum (Troy Ounce)', country: 'Global Commodity', region: 'Global', minorUnit: 4, fallbackRatePerUsd: 0.00105 },
  { code: 'XPD', symbol: 'Pd', name: 'Palladium (Troy Ounce)', country: 'Global Commodity', region: 'Global', minorUnit: 4, fallbackRatePerUsd: 0.001 },
  { code: 'BTC', symbol: '₿', name: 'Bitcoin', country: 'Global Crypto', region: 'Crypto', minorUnit: 6, fallbackRatePerUsd: 0.000011 },
  { code: 'ETH', symbol: 'Ξ', name: 'Ethereum', country: 'Global Crypto', region: 'Crypto', minorUnit: 6, fallbackRatePerUsd: 0.0003 },
  { code: 'BNB', symbol: 'BNB', name: 'BNB Coin', country: 'BNB Chain', region: 'Crypto', minorUnit: 4, fallbackRatePerUsd: 0.0016 },
  { code: 'SOL', symbol: '◎', name: 'Solana', country: 'Solana', region: 'Crypto', minorUnit: 4, fallbackRatePerUsd: 0.005 },
  { code: 'LTC', symbol: 'Ł', name: 'Litecoin', country: 'Litecoin', region: 'Crypto', minorUnit: 4, fallbackRatePerUsd: 0.01 },
  { code: 'TRX', symbol: 'TRX', name: 'TRON', country: 'TRON Network', region: 'Crypto', minorUnit: 2, fallbackRatePerUsd: 4.5 },
  { code: 'DAI', symbol: '◈', name: 'Dai Stablecoin', country: 'Global Crypto', region: 'Crypto', minorUnit: 2, fallbackRatePerUsd: 1 },
  { code: 'BUSD', symbol: '$', name: 'Binance USD (Legacy)', country: 'Global Crypto', region: 'Crypto', minorUnit: 2, fallbackRatePerUsd: 1 },
];

export interface GlobalProviderMeta {
  id: string;
  label: string;
  country: string;
  region: string;
  placeholder: string;
  currencies?: string[];
  tag?: string;
}

export const GLOBAL_MOBILE_BANKING: GlobalProviderMeta[] = [
  // Bangladesh & South Asia
  { id: 'bKash', label: 'bKash', country: 'Bangladesh', region: 'Asia', placeholder: 'bKash number (e.g. 017XXXXXXXX)', currencies: ['BDT'] },
  { id: 'Nagad', label: 'Nagad', country: 'Bangladesh', region: 'Asia', placeholder: 'Nagad number (e.g. 018XXXXXXXX)', currencies: ['BDT'] },
  { id: 'Rocket', label: 'Rocket (DBBL)', country: 'Bangladesh', region: 'Asia', placeholder: 'Rocket 12-digit number', currencies: ['BDT'] },
  { id: 'Upay', label: 'Upay', country: 'Bangladesh', region: 'Asia', placeholder: 'Upay mobile number', currencies: ['BDT'] },
  { id: 'Tap BD', label: 'Tap (Trust Axiata)', country: 'Bangladesh', region: 'Asia', placeholder: 'Tap wallet number', currencies: ['BDT'] },
  { id: 'CellFin', label: 'CellFin (IBBL)', country: 'Bangladesh', region: 'Asia', placeholder: 'CellFin mobile / account', currencies: ['BDT'] },
  { id: 'OK Wallet', label: 'OK Wallet', country: 'Bangladesh', region: 'Asia', placeholder: 'OK Wallet number', currencies: ['BDT'] },
  { id: 'MCash', label: 'mCash (Islami Bank)', country: 'Bangladesh', region: 'Asia', placeholder: 'mCash mobile number', currencies: ['BDT'] },
  { id: 'UPI', label: 'UPI (Instant India)', country: 'India', region: 'India', placeholder: 'name@upi', currencies: ['INR'] },
  { id: 'PhonePe', label: 'PhonePe', country: 'India', region: 'India', placeholder: 'PhonePe UPI ID or mobile', currencies: ['INR'] },
  { id: 'Google Pay IN', label: 'Google Pay (GPay India)', country: 'India', region: 'India', placeholder: 'GPay UPI ID (name@okaxis)', currencies: ['INR'] },
  { id: 'Paytm', label: 'Paytm Wallet / UPI', country: 'India', region: 'India', placeholder: 'Paytm mobile or UPI ID', currencies: ['INR'] },
  { id: 'BHIM', label: 'BHIM UPI', country: 'India', region: 'India', placeholder: 'BHIM UPI ID', currencies: ['INR'] },
  { id: 'Amazon Pay IN', label: 'Amazon Pay India', country: 'India', region: 'India', placeholder: 'Amazon Pay UPI ID', currencies: ['INR'] },
  { id: 'MobiKwik', label: 'MobiKwik', country: 'India', region: 'India', placeholder: 'MobiKwik mobile / UPI', currencies: ['INR'] },
  { id: 'CRED Pay', label: 'CRED Pay', country: 'India', region: 'India', placeholder: 'CRED UPI ID', currencies: ['INR'] },
  { id: 'Freecharge', label: 'Freecharge', country: 'India', region: 'India', placeholder: 'Freecharge mobile / UPI', currencies: ['INR'] },
  { id: 'EasyPaisa', label: 'EasyPaisa', country: 'Pakistan', region: 'Asia', placeholder: 'EasyPaisa mobile number', currencies: ['PKR'] },
  { id: 'JazzCash', label: 'JazzCash', country: 'Pakistan', region: 'Asia', placeholder: 'JazzCash mobile number', currencies: ['PKR'] },
  { id: 'SadaPay', label: 'SadaPay', country: 'Pakistan', region: 'Asia', placeholder: 'SadaPay IBAN or mobile', currencies: ['PKR'] },
  { id: 'NayaPay', label: 'NayaPay', country: 'Pakistan', region: 'Asia', placeholder: 'NayaPay tag or mobile', currencies: ['PKR'] },
  { id: 'eSewa', label: 'eSewa', country: 'Nepal', region: 'Asia', placeholder: 'eSewa ID / mobile number', currencies: ['NPR'] },
  { id: 'Khalti', label: 'Khalti', country: 'Nepal', region: 'Asia', placeholder: 'Khalti mobile number', currencies: ['NPR'] },
  { id: 'IME Pay', label: 'IME Pay', country: 'Nepal', region: 'Asia', placeholder: 'IME Pay mobile number', currencies: ['NPR'] },
  { id: 'Fonepay', label: 'Fonepay', country: 'Nepal', region: 'Asia', placeholder: 'Fonepay registered number', currencies: ['NPR'] },
  { id: 'FriMi', label: 'FriMi', country: 'Sri Lanka', region: 'Asia', placeholder: 'FriMi ID / mobile number', currencies: ['LKR'] },
  { id: 'Genie', label: 'Dialog Genie / eZ Cash', country: 'Sri Lanka', region: 'Asia', placeholder: 'Genie / eZ Cash number', currencies: ['LKR'] },

  // Russia & CIS
  { id: 'SBP', label: 'SBP (Faster Payments RU)', country: 'Russia', region: 'Russia', placeholder: 'Phone number + Bank name', currencies: ['RUB'] },
  { id: 'Sberbank Online', label: 'Sberbank Online (SberPay)', country: 'Russia', region: 'Russia', placeholder: 'Phone number linked to Sber', currencies: ['RUB'] },
  { id: 'T-Bank', label: 'T-Bank (Tinkoff)', country: 'Russia', region: 'Russia', placeholder: 'Phone or T-Bank account', currencies: ['RUB'] },
  { id: 'Alfa-Bank RU', label: 'Alfa-Bank Mobile', country: 'Russia', region: 'Russia', placeholder: 'Phone linked to Alfa-Bank', currencies: ['RUB'] },
  { id: 'VTB Online', label: 'VTB Online', country: 'Russia', region: 'Russia', placeholder: 'Phone linked to VTB', currencies: ['RUB'] },
  { id: 'YooMoney', label: 'YooMoney (Yandex)', country: 'Russia', region: 'Russia', placeholder: 'YooMoney wallet number', currencies: ['RUB'] },
  { id: 'Mir Pay', label: 'Mir Pay', country: 'Russia', region: 'Russia', placeholder: 'Mir Pay phone / bank ref', currencies: ['RUB'] },
  { id: 'QIWI', label: 'QIWI Wallet', country: 'Russia / CIS', region: 'Russia', placeholder: 'QIWI phone (+7...)', currencies: ['RUB', 'KZT'] },
  { id: 'Gazprombank', label: 'Gazprombank Pay', country: 'Russia', region: 'Russia', placeholder: 'Phone linked to GPB', currencies: ['RUB'] },
  { id: 'Raiffeisen RU', label: 'Raiffeisen Mobile RU', country: 'Russia', region: 'Russia', placeholder: 'Phone linked to Raiffeisen', currencies: ['RUB'] },
  { id: 'MTS Pay', label: 'MTS Pay / MTS Bank', country: 'Russia', region: 'Russia', placeholder: 'Phone linked to MTS', currencies: ['RUB'] },
  { id: 'Kaspi.kz', label: 'Kaspi.kz (Kaspi Gold)', country: 'Kazakhstan', region: 'Russia', placeholder: 'Phone linked to Kaspi', currencies: ['KZT'] },
  { id: 'Halyk', label: 'Halyk Bank (Homebank)', country: 'Kazakhstan', region: 'Russia', placeholder: 'Phone linked to Halyk', currencies: ['KZT'] },
  { id: 'Click UZ', label: 'Click Uzbekistan', country: 'Uzbekistan', region: 'Asia', placeholder: 'Click phone / reference', currencies: ['UZS'] },
  { id: 'Payme UZ', label: 'Payme Uzbekistan', country: 'Uzbekistan', region: 'Asia', placeholder: 'Payme phone / reference', currencies: ['UZS'] },
  { id: 'Idram', label: 'Idram', country: 'Armenia', region: 'Asia', placeholder: 'Idram ID / phone', currencies: ['AMD'] },
  { id: 'm10', label: 'm10 / Kapital Bank', country: 'Azerbaijan', region: 'Asia', placeholder: 'm10 mobile number', currencies: ['AZN'] },

  // China & East Asia
  { id: 'Alipay', label: 'Alipay (支付宝)', country: 'China', region: 'China', placeholder: 'Alipay email or phone (+86...)', currencies: ['CNY', 'CNH', 'HKD'] },
  { id: 'WeChat Pay', label: 'WeChat Pay (微信支付)', country: 'China', region: 'China', placeholder: 'WeChat ID or linked phone', currencies: ['CNY', 'CNH', 'HKD'] },
  { id: 'UnionPay QuickPass', label: 'UnionPay QuickPass (云闪付)', country: 'China', region: 'China', placeholder: 'QuickPass registered phone / ID', currencies: ['CNY', 'CNH'] },
  { id: 'e-CNY', label: 'e-CNY Digital Yuan', country: 'China', region: 'China', placeholder: 'e-CNY wallet ID', currencies: ['CNY'] },
  { id: 'PayPay', label: 'PayPay', country: 'Japan', region: 'Asia', placeholder: 'PayPay ID or mobile', currencies: ['JPY'] },
  { id: 'LINE Pay', label: 'LINE Pay', country: 'Japan / Taiwan', region: 'Asia', placeholder: 'LINE Pay ID / mobile', currencies: ['JPY', 'TWD', 'THB'] },
  { id: 'Rakuten Pay', label: 'Rakuten Pay', country: 'Japan', region: 'Asia', placeholder: 'Rakuten Pay registered email', currencies: ['JPY'] },
  { id: 'd-Barai', label: 'd-Barai (Docomo)', country: 'Japan', region: 'Asia', placeholder: 'd-Account mobile / ID', currencies: ['JPY'] },
  { id: 'KakaoPay', label: 'KakaoPay (카카오페이)', country: 'South Korea', region: 'Asia', placeholder: 'KakaoPay phone / account', currencies: ['KRW'] },
  { id: 'Naver Pay', label: 'Naver Pay (네이버페이)', country: 'South Korea', region: 'Asia', placeholder: 'Naver ID / phone', currencies: ['KRW'] },
  { id: 'Toss', label: 'Toss Pay', country: 'South Korea', region: 'Asia', placeholder: 'Toss ID / Korean phone', currencies: ['KRW'] },
  { id: 'PayMe HK', label: 'PayMe (HSBC)', country: 'Hong Kong', region: 'China', placeholder: 'PayMe mobile / PayLink', currencies: ['HKD'] },
  { id: 'FPS HK', label: 'FPS (Faster Payment System)', country: 'Hong Kong', region: 'China', placeholder: 'FPS ID, phone, or email', currencies: ['HKD', 'CNY'] },
  { id: 'Octopus', label: 'Octopus Wallet', country: 'Hong Kong', region: 'China', placeholder: 'Octopus wallet mobile', currencies: ['HKD'] },
  { id: 'JKOPay', label: 'JKOPay (街口支付)', country: 'Taiwan', region: 'Asia', placeholder: 'JKOPay account ID', currencies: ['TWD'] },

  // USA & Canada
  { id: 'Cash App', label: 'Cash App', country: 'United States', region: 'USA', placeholder: '$cashtag', currencies: ['USD'] },
  { id: 'Venmo', label: 'Venmo', country: 'United States', region: 'USA', placeholder: '@venmo-username', currencies: ['USD'] },
  { id: 'Zelle', label: 'Zelle', country: 'United States', region: 'USA', placeholder: 'Zelle email or US phone', currencies: ['USD'] },
  { id: 'Apple Cash', label: 'Apple Cash', country: 'United States', region: 'USA', placeholder: 'Phone number or Apple ID email', currencies: ['USD'] },
  { id: 'Chime', label: 'Chime Pay Anyone', country: 'United States', region: 'USA', placeholder: '$chime-sign or email', currencies: ['USD'] },
  { id: 'Interac e-Transfer', label: 'Interac e-Transfer', country: 'Canada', region: 'Canada', placeholder: 'Registered email or CA phone', currencies: ['CAD'] },
  { id: 'Wealthsimple Cash', label: 'Wealthsimple Cash', country: 'Canada', region: 'Canada', placeholder: '$ws-tag or email', currencies: ['CAD'] },
  { id: 'KOHO', label: 'KOHO', country: 'Canada', region: 'Canada', placeholder: 'KOHO email / phone', currencies: ['CAD'] },

  // Europe
  { id: 'Revolut', label: 'Revolut', country: 'Europe / UK', region: 'Europe', placeholder: '@revtag or phone number', currencies: ['EUR', 'GBP', 'USD', 'PLN', 'CHF', 'RON'] },
  { id: 'N26', label: 'N26 MoneyBeam', country: 'Europe', region: 'Europe', placeholder: 'Email, phone, or IBAN', currencies: ['EUR'] },
  { id: 'Monzo', label: 'Monzo', country: 'United Kingdom', region: 'Europe', placeholder: 'monzo.me/tag or sort code', currencies: ['GBP'] },
  { id: 'Starling', label: 'Starling Settle Up', country: 'United Kingdom', region: 'Europe', placeholder: 'Pay link or account ref', currencies: ['GBP'] },
  { id: 'Bizum', label: 'Bizum', country: 'Spain', region: 'Europe', placeholder: 'Spanish phone (+34...)', currencies: ['EUR'] },
  { id: 'BLIK', label: 'BLIK', country: 'Poland', region: 'Europe', placeholder: 'BLIK 6-digit code or phone', currencies: ['PLN'] },
  { id: 'iDEAL', label: 'iDEAL / Tikkie', country: 'Netherlands', region: 'Europe', placeholder: 'Bank name / Dutch IBAN', currencies: ['EUR'] },
  { id: 'Bancontact', label: 'Bancontact / Payconiq', country: 'Belgium', region: 'Europe', placeholder: 'Mobile / Belgian IBAN', currencies: ['EUR'] },
  { id: 'TWINT', label: 'TWINT', country: 'Switzerland', region: 'Europe', placeholder: 'Swiss mobile (+41...)', currencies: ['CHF'] },
  { id: 'Swish', label: 'Swish', country: 'Sweden', region: 'Europe', placeholder: 'Swedish mobile (+46...)', currencies: ['SEK'] },
  { id: 'Vipps', label: 'Vipps', country: 'Norway', region: 'Europe', placeholder: 'Norwegian mobile (+47...)', currencies: ['NOK'] },
  { id: 'MobilePay', label: 'MobilePay', country: 'Denmark / Finland', region: 'Europe', placeholder: 'Phone (+45 / +358...)', currencies: ['DKK', 'EUR'] },
  { id: 'MB WAY', label: 'MB WAY', country: 'Portugal', region: 'Europe', placeholder: 'Portuguese phone (+351...)', currencies: ['EUR'] },
  { id: 'Satispay', label: 'Satispay', country: 'Italy', region: 'Europe', placeholder: 'Phone number linked to Satispay', currencies: ['EUR'] },
  { id: 'PostePay', label: 'PostePay', country: 'Italy', region: 'Europe', placeholder: 'PostePay tag / holder reference', currencies: ['EUR'] },
  { id: 'Lydia', label: 'Lydia / Sumeria', country: 'France', region: 'Europe', placeholder: 'Phone or Lydia tag', currencies: ['EUR'] },
  { id: 'Wero', label: 'Wero / Paylib', country: 'France / Germany', region: 'Europe', placeholder: 'Email or phone number', currencies: ['EUR'] },
  { id: 'Klarna', label: 'Klarna', country: 'Europe / Global', region: 'Europe', placeholder: 'Klarna email / reference', currencies: ['EUR', 'SEK', 'GBP', 'USD'] },
  { id: 'Papara', label: 'Papara', country: 'Turkey', region: 'Middle East', placeholder: 'Papara number (10 digits)', currencies: ['TRY'] },
  { id: 'FAST TR', label: 'FAST Instant Transfer', country: 'Turkey', region: 'Middle East', placeholder: 'Kolay Adres / TR IBAN', currencies: ['TRY'] },
  { id: 'Privat24', label: 'Privat24', country: 'Ukraine', region: 'Europe', placeholder: 'Phone / IBAN reference', currencies: ['UAH'] },
  { id: 'Monobank UA', label: 'Monobank', country: 'Ukraine', region: 'Europe', placeholder: 'Phone / send.monobank link', currencies: ['UAH'] },

  // Australia & Oceania
  { id: 'PayID', label: 'PayID / Osko', country: 'Australia', region: 'Australia', placeholder: 'PayID email, phone, or ABN', currencies: ['AUD'] },
  { id: 'Beem', label: 'Beem', country: 'Australia', region: 'Australia', placeholder: '@beemhandle', currencies: ['AUD'] },
  { id: 'POLi', label: 'POLi Payments', country: 'Australia / NZ', region: 'Australia', placeholder: 'Bank name & reference', currencies: ['AUD', 'NZD'] },
  { id: 'Up Bank', label: 'Up Bank', country: 'Australia', region: 'Australia', placeholder: 'Upname or PayID', currencies: ['AUD'] },
  { id: 'M-PAiSA', label: 'M-PAiSA (Vodafone)', country: 'Fiji', region: 'Australia', placeholder: 'M-PAiSA phone number', currencies: ['FJD'] },

  // Southeast Asia
  { id: 'GCash', label: 'GCash', country: 'Philippines', region: 'Asia', placeholder: 'GCash mobile (09XXXXXXXXX)', currencies: ['PHP'] },
  { id: 'Maya', label: 'Maya (PayMaya)', country: 'Philippines', region: 'Asia', placeholder: 'Maya mobile number', currencies: ['PHP'] },
  { id: 'GrabPay', label: 'GrabPay', country: 'Singapore / SEA', region: 'Asia', placeholder: 'GrabPay mobile number', currencies: ['SGD', 'MYR', 'PHP', 'THB', 'IDR', 'VND'] },
  { id: 'PayNow', label: 'PayNow', country: 'Singapore', region: 'Asia', placeholder: 'Mobile (+65...) or NRIC/UEN', currencies: ['SGD'] },
  { id: 'OVO', label: 'OVO', country: 'Indonesia', region: 'Asia', placeholder: 'OVO mobile number', currencies: ['IDR'] },
  { id: 'GoPay', label: 'GoPay', country: 'Indonesia', region: 'Asia', placeholder: 'GoPay mobile number', currencies: ['IDR'] },
  { id: 'DANA', label: 'DANA', country: 'Indonesia', region: 'Asia', placeholder: 'DANA mobile number', currencies: ['IDR'] },
  { id: 'ShopeePay', label: 'ShopeePay', country: 'Southeast Asia', region: 'Asia', placeholder: 'ShopeePay registered phone', currencies: ['IDR', 'MYR', 'PHP', 'THB', 'SGD', 'VND'] },
  { id: 'LinkAja', label: 'LinkAja', country: 'Indonesia', region: 'Asia', placeholder: 'LinkAja mobile number', currencies: ['IDR'] },
  { id: 'PromptPay', label: 'PromptPay', country: 'Thailand', region: 'Asia', placeholder: 'Phone number or Citizen ID', currencies: ['THB'] },
  { id: 'TrueMoney', label: 'TrueMoney Wallet', country: 'Thailand', region: 'Asia', placeholder: 'TrueMoney phone number', currencies: ['THB'] },
  { id: 'MoMo VN', label: 'MoMo Wallet', country: 'Vietnam', region: 'Asia', placeholder: 'MoMo phone number', currencies: ['VND'] },
  { id: 'ZaloPay', label: 'ZaloPay', country: 'Vietnam', region: 'Asia', placeholder: 'ZaloPay phone number', currencies: ['VND'] },
  { id: 'Viettel Money', label: 'Viettel Money', country: 'Vietnam', region: 'Asia', placeholder: 'Viettel Money phone', currencies: ['VND'] },
  { id: 'Touch n Go', label: "Touch 'n Go eWallet", country: 'Malaysia', region: 'Asia', placeholder: "TNG mobile (+60...)", currencies: ['MYR'] },
  { id: 'DuitNow', label: 'DuitNow', country: 'Malaysia', region: 'Asia', placeholder: 'DuitNow ID / mobile', currencies: ['MYR'] },
  { id: 'Boost MY', label: 'Boost eWallet', country: 'Malaysia', region: 'Asia', placeholder: 'Boost mobile number', currencies: ['MYR'] },
  { id: 'KBZPay', label: 'KBZPay', country: 'Myanmar', region: 'Asia', placeholder: 'KBZPay phone number', currencies: ['MMK'] },
  { id: 'WavePay', label: 'WavePay', country: 'Myanmar', region: 'Asia', placeholder: 'WavePay phone number', currencies: ['MMK'] },
  { id: 'ABA Pay', label: 'ABA Pay / Bakong', country: 'Cambodia', region: 'Asia', placeholder: 'ABA account / Bakong ID', currencies: ['KHR', 'USD'] },

  // Middle East & North Africa
  { id: 'STC Pay', label: 'STC Pay', country: 'Saudi Arabia', region: 'Middle East', placeholder: 'STC Pay phone (+966...)', currencies: ['SAR'] },
  { id: 'UrPay', label: 'UrPay', country: 'Saudi Arabia', region: 'Middle East', placeholder: 'UrPay mobile number', currencies: ['SAR'] },
  { id: 'Mada Pay', label: 'Mada Pay', country: 'Saudi Arabia', region: 'Middle East', placeholder: 'Mada registered ref / phone', currencies: ['SAR'] },
  { id: 'Careem Pay', label: 'Careem Pay', country: 'UAE', region: 'Middle East', placeholder: 'Careem phone (+971...)', currencies: ['AED'] },
  { id: 'e& money', label: 'e& money (Etisalat)', country: 'UAE', region: 'Middle East', placeholder: 'e& money mobile', currencies: ['AED'] },
  { id: 'Botim Pay', label: 'Botim Pay', country: 'UAE', region: 'Middle East', placeholder: 'Botim phone (+971...)', currencies: ['AED'] },
  { id: 'BenefitPay', label: 'BenefitPay', country: 'Bahrain', region: 'Middle East', placeholder: 'BenefitPay mobile / IBAN', currencies: ['BHD'] },
  { id: 'KNET', label: 'KNET / WAMD', country: 'Kuwait', region: 'Middle East', placeholder: 'Kuwait phone (+965...)', currencies: ['KWD'] },
  { id: 'Ooredoo Money', label: 'Ooredoo Money / QMP', country: 'Qatar', region: 'Middle East', placeholder: 'Qatar phone (+974...)', currencies: ['QAR'] },
  { id: 'CliQ JO', label: 'CliQ Instant', country: 'Jordan', region: 'Middle East', placeholder: 'CliQ alias or phone', currencies: ['JOD'] },
  { id: 'Zain Cash', label: 'Zain Cash', country: 'Iraq / Jordan', region: 'Middle East', placeholder: 'Zain Cash wallet number', currencies: ['IQD', 'JOD'] },
  { id: 'InstaPay EG', label: 'InstaPay Egypt', country: 'Egypt', region: 'Middle East', placeholder: 'IPA address (name@instapay)', currencies: ['EGP'] },
  { id: 'Vodafone Cash', label: 'Vodafone Cash', country: 'Egypt', region: 'Middle East', placeholder: 'Vodafone Cash phone (010...)', currencies: ['EGP'] },
  { id: 'Fawry', label: 'Fawry / Orange Cash', country: 'Egypt', region: 'Middle East', placeholder: 'Registered mobile number', currencies: ['EGP'] },
  { id: 'Whish Money', label: 'Whish Money', country: 'Lebanon', region: 'Middle East', placeholder: 'Whish mobile number', currencies: ['LBP', 'USD'] },
  { id: 'D17 TN', label: 'D17', country: 'Tunisia', region: 'Africa', placeholder: 'D17 phone / wallet', currencies: ['TND'] },
  { id: 'BaridiMob', label: 'BaridiMob (CCP)', country: 'Algeria', region: 'Africa', placeholder: 'RIP / BaridiMob phone', currencies: ['DZD'] },

  // Africa
  { id: 'M-Pesa', label: 'M-Pesa', country: 'Kenya / Tanzania / Africa', region: 'Africa', placeholder: 'M-Pesa phone (+254...)', currencies: ['KES', 'TZS', 'MZN', 'GHS', 'EGP'] },
  { id: 'MTN MoMo', label: 'MTN MoMo (Mobile Money)', country: 'Pan-Africa', region: 'Africa', placeholder: 'MTN MoMo phone number', currencies: ['GHS', 'UGX', 'XOF', 'XAF', 'RWF', 'ZMW', 'NGN'] },
  { id: 'Airtel Money', label: 'Airtel Money', country: 'Pan-Africa', region: 'Africa', placeholder: 'Airtel Money phone number', currencies: ['KES', 'UGX', 'TZS', 'ZMW', 'RWF', 'MWK', 'NGN'] },
  { id: 'Orange Money', label: 'Orange Money', country: 'West & Central Africa', region: 'Africa', placeholder: 'Orange Money phone number', currencies: ['XOF', 'XAF', 'MAD', 'EGP'] },
  { id: 'Wave Africa', label: 'Wave Mobile Money', country: 'Senegal / Cote d’Ivoire', region: 'Africa', placeholder: 'Wave phone number', currencies: ['XOF', 'GMD', 'UGX'] },
  { id: 'OPay', label: 'OPay', country: 'Nigeria', region: 'Africa', placeholder: 'OPay account / phone (10 digits)', currencies: ['NGN'] },
  { id: 'PalmPay', label: 'PalmPay', country: 'Nigeria / Ghana', region: 'Africa', placeholder: 'PalmPay phone / account', currencies: ['NGN', 'GHS'] },
  { id: 'Kuda', label: 'Kuda Bank', country: 'Nigeria', region: 'Africa', placeholder: 'Kuda @tag or account number', currencies: ['NGN'] },
  { id: 'Chipper Cash', label: 'Chipper Cash', country: 'Pan-Africa', region: 'Africa', placeholder: '$chippertag', currencies: ['NGN', 'GHS', 'KES', 'UGX', 'ZAR', 'USD'] },
  { id: 'Flutterwave', label: 'Flutterwave / Barter', country: 'Pan-Africa', region: 'Africa', placeholder: 'Account email or mobile', currencies: ['NGN', 'GHS', 'KES', 'ZAR', 'USD'] },
  { id: 'Telebirr', label: 'Telebirr', country: 'Ethiopia', region: 'Africa', placeholder: 'Telebirr phone (+251...)', currencies: ['ETB'] },
  { id: 'EcoCash', label: 'EcoCash', country: 'Zimbabwe', region: 'Africa', placeholder: 'EcoCash mobile number', currencies: ['ZWG', 'ZWL', 'USD'] },
  { id: 'Capitec Pay', label: 'Capitec Pay / SnapScan', country: 'South Africa', region: 'Africa', placeholder: 'Mobile / Capitec ID', currencies: ['ZAR'] },
  { id: 'Tigo Pesa', label: 'Tigo Pesa / Mixx', country: 'Tanzania', region: 'Africa', placeholder: 'Tigo Pesa phone', currencies: ['TZS'] },

  // Latin America
  { id: 'Pix', label: 'Pix (Instant Brazil)', country: 'Brazil', region: 'LatAm', placeholder: 'CPF, email, phone, or Pix key', currencies: ['BRL'] },
  { id: 'Mercado Pago', label: 'Mercado Pago', country: 'Latin America', region: 'LatAm', placeholder: 'CVU, alias, or email', currencies: ['BRL', 'ARS', 'MXN', 'CLP', 'COP', 'PEN', 'UYU'] },
  { id: 'PicPay', label: 'PicPay', country: 'Brazil', region: 'LatAm', placeholder: '@picpay-user', currencies: ['BRL'] },
  { id: 'Nubank', label: 'Nubank (NuPay)', country: 'Brazil / Mexico / Colombia', region: 'LatAm', placeholder: 'Pix key / Nu account ref', currencies: ['BRL', 'MXN', 'COP'] },
  { id: 'Nequi', label: 'Nequi', country: 'Colombia', region: 'LatAm', placeholder: 'Nequi phone (3XXXXXXXXX)', currencies: ['COP'] },
  { id: 'Daviplata', label: 'Daviplata', country: 'Colombia', region: 'LatAm', placeholder: 'Daviplata phone number', currencies: ['COP'] },
  { id: 'Yape', label: 'Yape', country: 'Peru', region: 'LatAm', placeholder: 'Yape mobile (+51...)', currencies: ['PEN'] },
  { id: 'Plin', label: 'Plin', country: 'Peru', region: 'LatAm', placeholder: 'Plin mobile number', currencies: ['PEN'] },
  { id: 'CoDi', label: 'CoDi / SPEI Mobile', country: 'Mexico', region: 'LatAm', placeholder: 'CLABE (18 digits) or phone', currencies: ['MXN'] },
  { id: 'MODO AR', label: 'MODO / Ualá', country: 'Argentina', region: 'LatAm', placeholder: 'CVU/CBU or Alias', currencies: ['ARS'] },
  { id: 'SINPE Movil', label: 'SINPE Móvil', country: 'Costa Rica', region: 'LatAm', placeholder: 'Phone number (8 digits)', currencies: ['CRC'] },
  { id: 'Custom Mobile', label: 'Other Country Mobile Banking', country: 'Worldwide', region: 'Global', placeholder: 'App name + phone/account ID' },
];

export const MOBILE_REGIONS = [
  'All',
  'Russia',
  'China',
  'USA',
  'Europe',
  'Canada',
  'India',
  'Australia',
  'Middle East',
  'Africa',
  'Asia',
  'LatAm',
] as const;

export const BANK_AND_CARD_METHODS: GlobalProviderMeta[] = [
  { id: 'Wire Transfer (SWIFT)', label: 'Wire Transfer (SWIFT International)', country: 'Worldwide', region: 'Global', placeholder: 'Bank Name, SWIFT/BIC, Account/IBAN & Holder Name' },
  { id: 'BEFTN', label: 'BEFTN (Bangladesh Bank Transfer)', country: 'Bangladesh', region: 'Asia', placeholder: 'Bank, Branch, Routing #, Account # & Holder Name', currencies: ['BDT'] },
  { id: 'NPSB / RTGS', label: 'NPSB / RTGS Instant Bank', country: 'Bangladesh / South Asia', region: 'Asia', placeholder: 'Bank Name, Routing/IFSC, Account # & Holder Name', currencies: ['BDT', 'INR', 'PKR'] },
  { id: 'Local Bank Transfer', label: 'Local Bank Transfer (Any Country)', country: 'Worldwide', region: 'Global', placeholder: 'Bank Name, Branch, Account # & Holder Name' },
  { id: 'ACH Transfer', label: 'US ACH / Routing Transfer', country: 'United States', region: 'USA', placeholder: 'Routing #, Account # & Holder Name', currencies: ['USD'] },
  { id: 'SEPA / IBAN', label: 'SEPA / IBAN Instant', country: 'Europe', region: 'Europe', placeholder: 'IBAN, BIC/SWIFT & Account Holder', currencies: ['EUR'] },
  { id: 'UK Faster Payments', label: 'UK Faster Payments (Sort Code)', country: 'United Kingdom', region: 'Europe', placeholder: 'Sort Code (XX-XX-XX), Account # & Name', currencies: ['GBP'] },
  { id: 'Canada EFT', label: 'Canada EFT / Direct Bank', country: 'Canada', region: 'Canada', placeholder: 'Institution #, Transit #, Account # & Name', currencies: ['CAD'] },
  { id: 'IMPS / NEFT', label: 'India IMPS / NEFT / RTGS', country: 'India', region: 'India', placeholder: 'Account #, IFSC Code & Holder Name', currencies: ['INR'] },
  { id: 'Australia BSB', label: 'Australia BSB & Account Transfer', country: 'Australia', region: 'Australia', placeholder: 'BSB (XXX-XXX), Account # & Holder Name', currencies: ['AUD'] },
  { id: 'TED / Boleto', label: 'Brazil TED / Bank Transfer', country: 'Brazil', region: 'LatAm', placeholder: 'Bank, Agency, Account # & CPF', currencies: ['BRL'] },
  { id: 'VISA Debit Card', label: 'Debit Card — VISA (Last 4 / Ref)', country: 'Worldwide', region: 'Global', placeholder: 'Cardholder Name + Last 4 digits (e.g. John Doe · 4242)' },
  { id: 'Mastercard Debit Card', label: 'Debit Card — Mastercard (Last 4 / Ref)', country: 'Worldwide', region: 'Global', placeholder: 'Cardholder Name + Last 4 digits (e.g. John Doe · 5100)' },
  { id: 'VISA Credit Card', label: 'Credit Card — VISA (Last 4 / Ref)', country: 'Worldwide', region: 'Global', placeholder: 'Cardholder Name + Last 4 digits (never enter CVV)' },
  { id: 'Mastercard Credit Card', label: 'Credit Card — Mastercard (Last 4 / Ref)', country: 'Worldwide', region: 'Global', placeholder: 'Cardholder Name + Last 4 digits (never enter CVV)' },
  { id: 'Amex / UnionPay / Mir Card', label: 'Card — Amex / UnionPay / JCB / Mir', country: 'Worldwide', region: 'Global', placeholder: 'Card Brand, Holder Name & Last 4 digits' },
];

export const EWALLET_GAMING_METHODS: GlobalProviderMeta[] = [
  { id: 'Google Pay', label: 'Google Pay', country: 'Global', region: 'Global', placeholder: 'Google Pay email or mobile number' },
  { id: 'Apple Pay', label: 'Apple Pay', country: 'Global', region: 'Global', placeholder: 'Apple ID email or phone number' },
  { id: 'PayPal', label: 'PayPal', country: 'Global', region: 'Global', placeholder: 'PayPal email address' },
  { id: 'Wise', label: 'Wise (TransferWise)', country: 'Global', region: 'Global', placeholder: 'Wise email or @wisetag' },
  { id: 'Skrill', label: 'Skrill (Moneybookers)', country: 'Global Gaming', region: 'Global', placeholder: 'Skrill registered email' },
  { id: 'Neteller', label: 'Neteller', country: 'Global Gaming', region: 'Global', placeholder: 'Neteller email or 12-digit ID' },
  { id: 'AstroPay', label: 'AstroPay', country: 'Global Gaming', region: 'Global', placeholder: 'AstroPay phone or account ID' },
  { id: 'MuchBetter', label: 'MuchBetter', country: 'Global Gaming', region: 'Global', placeholder: 'MuchBetter registered phone' },
  { id: 'Payz (ecoPayz)', label: 'Payz (ecoPayz)', country: 'Global Gaming', region: 'Global', placeholder: 'Payz account number or email' },
  { id: 'Jeton', label: 'Jeton Wallet', country: 'Global Gaming', region: 'Global', placeholder: 'Jeton user ID or email' },
  { id: 'MiFinity', label: 'MiFinity', country: 'Global Gaming', region: 'Global', placeholder: 'MiFinity email / account number' },
  { id: 'Perfect Money', label: 'Perfect Money', country: 'Global Gaming', region: 'Global', placeholder: 'U.../E... Perfect Money account' },
  { id: 'WebMoney', label: 'WebMoney (WMZ/WME)', country: 'Global / CIS', region: 'Global', placeholder: 'WMID or Z-purse number' },
  { id: 'Payeer', label: 'Payeer', country: 'Global', region: 'Global', placeholder: 'P... Payeer account number' },
  { id: 'Sticpay', label: 'Sticpay', country: 'Global', region: 'Global', placeholder: 'Sticpay registered email' },
  { id: 'Revolut Pay', label: 'Revolut Pay', country: 'Europe / Global', region: 'Europe', placeholder: '@revtag or email' },
  { id: 'Neosurf', label: 'Neosurf Voucher', country: 'Global Gaming', region: 'Global', placeholder: 'Neosurf account email / ref' },
  { id: 'Paysafecard', label: 'Paysafecard', country: 'Europe / Global', region: 'Global', placeholder: 'MyPaysafecard email / ref' },
  { id: 'Luxon Pay', label: 'Luxon Pay', country: 'Global Gaming', region: 'Global', placeholder: 'Luxon Pay email or phone' },
  { id: 'Volet (Advcash)', label: 'Volet (Advcash)', country: 'Global', region: 'Global', placeholder: 'Wallet ID or registered email' },
  { id: 'AirTM', label: 'AirTM', country: 'Global / LatAm', region: 'Global', placeholder: '@airtm-username or email' },
  { id: 'CashToCode', label: 'CashToCode', country: 'Global Gaming', region: 'Global', placeholder: 'CashToCode eVoucher ref' },
];

export const CRYPTO_TOKENS = ['USDT', 'USDC', 'BTC', 'ETH', 'LTC', 'TRX', 'BNB', 'SOL'] as const;
export type CryptoToken = (typeof CRYPTO_TOKENS)[number];

export interface CryptoNetworkOption {
  id: string;
  label: string;
  placeholder: string;
  tokens: CryptoToken[];
}

export const CRYPTO_NETWORKS: CryptoNetworkOption[] = [
  { id: 'TRC20', label: 'TRC20 (Tron)', placeholder: 'T... Tron address', tokens: ['USDT', 'USDC', 'TRX'] },
  { id: 'ERC20', label: 'ERC20 (Ethereum)', placeholder: '0x... Ethereum address', tokens: ['USDT', 'USDC', 'ETH'] },
  { id: 'BEP20', label: 'BEP20 (BNB Smart Chain)', placeholder: '0x... BSC address', tokens: ['USDT', 'USDC', 'BNB'] },
  { id: 'BTC', label: 'BTC (Bitcoin Network)', placeholder: 'bc1... or 1.../3... BTC address', tokens: ['BTC'] },
  { id: 'SOL', label: 'SOL (Solana)', placeholder: 'Solana base58 address', tokens: ['USDT', 'USDC', 'SOL'] },
  { id: 'POLYGON', label: 'Polygon (PoS)', placeholder: '0x... Polygon address', tokens: ['USDT', 'USDC'] },
  { id: 'ARBITRUM', label: 'Arbitrum One', placeholder: '0x... Arbitrum address', tokens: ['USDT', 'USDC', 'ETH'] },
  { id: 'OPTIMISM', label: 'Optimism', placeholder: '0x... Optimism address', tokens: ['USDT', 'USDC', 'ETH'] },
  { id: 'TON', label: 'TON Network', placeholder: 'UQ.../EQ... TON address', tokens: ['USDT'] },
  { id: 'LTC', label: 'LTC (Litecoin)', placeholder: 'ltc1... Litecoin address', tokens: ['LTC'] },
];

export function getWorldCurrency(code: string): WorldCurrency {
  const upper = (code || 'USD').toUpperCase();
  return WORLD_CURRENCIES.find((c) => c.code === upper) || WORLD_CURRENCIES[0];
}

export function getWalletLedgerCurrencyFor(isoCode: string): 'USD' | 'EUR' | 'GBP' | 'INR' | 'BRL' | 'BDT' | 'RUB' | 'USDT' {
  const upper = isoCode.toUpperCase();
  if (
    upper === 'USD' ||
    upper === 'EUR' ||
    upper === 'GBP' ||
    upper === 'INR' ||
    upper === 'BRL' ||
    upper === 'BDT' ||
    upper === 'RUB' ||
    upper === 'USDT'
  ) {
    return upper;
  }
  if (upper === 'USDC' || upper === 'DAI' || upper === 'BUSD') return 'USDT';
  return 'USD';
}

export function convertBetweenCurrencies(
  amount: number,
  fromCode: string,
  toCode: string,
  ratesPerUsd: Record<string, number>
): number {
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  if (fromCode.toUpperCase() === toCode.toUpperCase()) return amount;
  const fromFallback = getWorldCurrency(fromCode).fallbackRatePerUsd;
  const toFallback = getWorldCurrency(toCode).fallbackRatePerUsd;
  const fromRate = ratesPerUsd[fromCode.toUpperCase()] > 0 ? ratesPerUsd[fromCode.toUpperCase()] : fromFallback;
  const toRate = ratesPerUsd[toCode.toUpperCase()] > 0 ? ratesPerUsd[toCode.toUpperCase()] : toFallback;
  const inUsd = amount / fromRate;
  return inUsd * toRate;
}

const CURRENCY_LOCALES: Record<string, string> = {
  USD: 'en-US',
  EUR: 'de-DE',
  GBP: 'en-GB',
  INR: 'en-IN',
  BDT: 'en-BD',
  PKR: 'en-PK',
  NPR: 'en-NP',
  LKR: 'en-LK',
  BRL: 'pt-BR',
  RUB: 'ru-RU',
  CNY: 'zh-CN',
  JPY: 'ja-JP',
  KRW: 'ko-KR',
  CAD: 'en-CA',
  AUD: 'en-AU',
  NZD: 'en-NZ',
  SGD: 'en-SG',
  HKD: 'zh-HK',
  TWD: 'zh-TW',
  MYR: 'ms-MY',
  IDR: 'id-ID',
  PHP: 'en-PH',
  THB: 'th-TH',
  VND: 'vi-VN',
  AED: 'en-AE',
  SAR: 'en-SA',
  QAR: 'en-QA',
  KWD: 'en-KW',
  BHD: 'en-BH',
  OMR: 'en-OM',
  TRY: 'tr-TR',
  CHF: 'de-CH',
  SEK: 'sv-SE',
  NOK: 'nb-NO',
  DKK: 'da-DK',
  PLN: 'pl-PL',
  CZK: 'cs-CZ',
  HUF: 'hu-HU',
  RON: 'ro-RO',
  UAH: 'uk-UA',
  KZT: 'ru-KZ',
  MXN: 'es-MX',
  ARS: 'es-AR',
  CLP: 'es-CL',
  COP: 'es-CO',
  PEN: 'es-PE',
  UYU: 'es-UY',
  ZAR: 'en-ZA',
  NGN: 'en-NG',
  GHS: 'en-GH',
  KES: 'en-KE',
  EGP: 'en-EG',
  MAD: 'fr-MA',
  TZS: 'en-TZ',
  UGX: 'en-UG',
  ETB: 'en-ET',
};

export function formatLocalCurrency(amount: number, isoCode: string, showCode = true): string {
  const meta = getWorldCurrency(isoCode);
  const decimals = Math.min(2, meta.minorUnit);
  const locale = CURRENCY_LOCALES[meta.code] || 'en-US';
  let formatted: string;
  try {
    formatted = amount.toLocaleString(locale, {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    });
  } catch {
    formatted = amount.toLocaleString('en-US', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    });
  }
  return showCode ? `${meta.symbol}${formatted} ${meta.code}` : `${meta.symbol}${formatted}`;
}

const EUROZONE_CODES = new Set([
  'DE', 'FR', 'ES', 'IT', 'NL', 'BE', 'PT', 'AT', 'IE', 'FI',
  'GR', 'SK', 'SI', 'EE', 'LV', 'LT', 'CY', 'MT', 'LU', 'HR',
]);

const COUNTRY_CODE_TO_CURRENCY: Record<string, string> = {
  US: 'USD', CA: 'CAD', GB: 'GBP', AU: 'AUD', NZ: 'NZD',
  BD: 'BDT', IN: 'INR', PK: 'PKR', NP: 'NPR', LK: 'LKR', MV: 'MVR', BT: 'BTN', AF: 'AFN',
  CN: 'CNY', HK: 'HKD', TW: 'TWD', MO: 'MOP', JP: 'JPY', KR: 'KRW', MN: 'MNT',
  SG: 'SGD', MY: 'MYR', ID: 'IDR', PH: 'PHP', TH: 'THB', VN: 'VND', MM: 'MMK', KH: 'KHR', LA: 'LAK', BN: 'BND',
  RU: 'RUB', KZ: 'KZT', UZ: 'UZS', BY: 'BYN', UA: 'UAH', GE: 'GEL', AZ: 'AZN', AM: 'AMD', KG: 'KGS', TJ: 'TJS', MD: 'MDL',
  CH: 'CHF', SE: 'SEK', NO: 'NOK', DK: 'DKK', PL: 'PLN', CZ: 'CZK', HU: 'HUF', RO: 'RON', BG: 'BGN', RS: 'RSD', IS: 'ISK', AL: 'ALL',
  AE: 'AED', SA: 'SAR', QA: 'QAR', KW: 'KWD', BH: 'BHD', OM: 'OMR', JO: 'JOD', IL: 'ILS', TR: 'TRY', IQ: 'IQD', LB: 'LBP',
  EG: 'EGP', MA: 'MAD', DZ: 'DZD', TN: 'TND', NG: 'NGN', GH: 'GHS', KE: 'KES', ZA: 'ZAR', TZ: 'TZS', UG: 'UGX', ET: 'ETB', RW: 'RWF', ZM: 'ZMW', ZW: 'ZWG',
  SN: 'XOF', CI: 'XOF', CM: 'XAF',
  BR: 'BRL', MX: 'MXN', AR: 'ARS', CL: 'CLP', CO: 'COP', PE: 'PEN', UY: 'UYU', PY: 'PYG', BO: 'BOB', CR: 'CRC', GT: 'GTQ', DO: 'DOP', JM: 'JMD', TT: 'TTD', PA: 'PAB',
};

const TIMEZONE_TO_COUNTRY_CODE: Record<string, string> = {
  'Asia/Dhaka': 'BD',
  'Asia/Kolkata': 'IN',
  'Asia/Calcutta': 'IN',
  'Asia/Karachi': 'PK',
  'Asia/Kathmandu': 'NP',
  'Asia/Colombo': 'LK',
  'Asia/Dubai': 'AE',
  'Asia/Riyadh': 'SA',
  'Asia/Qatar': 'QA',
  'Asia/Kuwait': 'KW',
  'Asia/Bahrain': 'BH',
  'Asia/Muscat': 'OM',
  'Asia/Jerusalem': 'IL',
  'Europe/Istanbul': 'TR',
  'Asia/Istanbul': 'TR',
  'Asia/Shanghai': 'CN',
  'Asia/Hong_Kong': 'HK',
  'Asia/Taipei': 'TW',
  'Asia/Tokyo': 'JP',
  'Asia/Seoul': 'KR',
  'Asia/Singapore': 'SG',
  'Asia/Kuala_Lumpur': 'MY',
  'Asia/Jakarta': 'ID',
  'Asia/Manila': 'PH',
  'Asia/Bangkok': 'TH',
  'Asia/Ho_Chi_Minh': 'VN',
  'Asia/Saigon': 'VN',
  'Asia/Yangon': 'MM',
  'Asia/Phnom_Penh': 'KH',
  'Asia/Almaty': 'KZ',
  'Asia/Tashkent': 'UZ',
  'Europe/London': 'GB',
  'Europe/Dublin': 'IE',
  'Europe/Moscow': 'RU',
  'Europe/Kyiv': 'UA',
  'Europe/Kiev': 'UA',
  'Europe/Berlin': 'DE',
  'Europe/Paris': 'FR',
  'Europe/Madrid': 'ES',
  'Europe/Rome': 'IT',
  'Europe/Amsterdam': 'NL',
  'Europe/Brussels': 'BE',
  'Europe/Lisbon': 'PT',
  'Europe/Vienna': 'AT',
  'Europe/Zurich': 'CH',
  'Europe/Stockholm': 'SE',
  'Europe/Oslo': 'NO',
  'Europe/Copenhagen': 'DK',
  'Europe/Warsaw': 'PL',
  'Europe/Prague': 'CZ',
  'Europe/Budapest': 'HU',
  'Europe/Bucharest': 'RO',
  'Europe/Athens': 'GR',
  'Europe/Helsinki': 'FI',
  'America/Sao_Paulo': 'BR',
  'America/Argentina/Buenos_Aires': 'AR',
  'America/Mexico_City': 'MX',
  'America/Bogota': 'CO',
  'America/Lima': 'PE',
  'America/Santiago': 'CL',
  'America/Toronto': 'CA',
  'America/Vancouver': 'CA',
  'America/New_York': 'US',
  'America/Chicago': 'US',
  'America/Denver': 'US',
  'America/Los_Angeles': 'US',
  'Australia/Sydney': 'AU',
  'Australia/Melbourne': 'AU',
  'Australia/Brisbane': 'AU',
  'Australia/Perth': 'AU',
  'Pacific/Auckland': 'NZ',
  'Africa/Cairo': 'EG',
  'Africa/Lagos': 'NG',
  'Africa/Accra': 'GH',
  'Africa/Nairobi': 'KE',
  'Africa/Johannesburg': 'ZA',
  'Africa/Casablanca': 'MA',
  'Africa/Addis_Ababa': 'ET',
  'Africa/Dar_es_Salaam': 'TZ',
  'Africa/Kampala': 'UG',
};

export function resolveCountryFromGeo(geoCountryCode?: string, countryName?: string): WorldCurrency | null {
  const cleanName = (countryName || '').trim();
  const isInvalidName =
    !cleanName ||
    cleanName.toLowerCase() === 'unknown' ||
    cleanName.toLowerCase().includes('local / private') ||
    cleanName.toLowerCase() === 'global crypto';

  if (!isInvalidName) {
    const exact = WORLD_CURRENCIES.find(
      (c) => c.region !== 'Crypto' && c.country.toLowerCase() === cleanName.toLowerCase()
    );
    if (exact) return exact;
  }

  const cc = (geoCountryCode || '').trim().toUpperCase().slice(0, 2);
  if (!cc || cc === 'ZZ' || cc === 'LO') return null;

  if (EUROZONE_CODES.has(cc)) {
    return WORLD_CURRENCIES.find((c) => c.code === 'EUR') || null;
  }

  const curCode = COUNTRY_CODE_TO_CURRENCY[cc];
  if (curCode) {
    return WORLD_CURRENCIES.find((c) => c.code === curCode && c.region !== 'Crypto') || null;
  }

  return null;
}

function detectCountryFromBrowserLocale(): WorldCurrency | null {
  if (typeof window === 'undefined') return null;
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    const tzCc = TIMEZONE_TO_COUNTRY_CODE[tz];
    if (tzCc) {
      const fromTz = resolveCountryFromGeo(tzCc, '');
      if (fromTz) return fromTz;
    }
  } catch {
    // ignore Intl errors
  }

  const langs = Array.isArray(navigator.languages) && navigator.languages.length > 0
    ? navigator.languages
    : [navigator.language || ''];
  for (const lang of langs) {
    const parts = String(lang || '').split(/[-_]/);
    if (parts.length >= 2) {
      const region = parts[1].toUpperCase();
      if (/^[A-Z]{2}$/.test(region)) {
        const fromLang = resolveCountryFromGeo(region, '');
        if (fromLang) return fromLang;
      }
    }
  }
  return null;
}

export interface DetectedCountryResult {
  country: string;
  currencyCode: string;
  source: 'ip' | 'locale' | 'saved';
}

let inFlightCountryDetect: Promise<DetectedCountryResult | null> | null = null;

export async function detectUserCountry(force = false): Promise<DetectedCountryResult | null> {
  if (typeof window === 'undefined') return null;

  if (!force) {
    try {
      const isManual = localStorage.getItem('ep_country_manual_v1') === '1';
      const saved = (localStorage.getItem('ep_selected_country_v1') || '').trim();
      if (isManual && saved) {
        const match = WORLD_CURRENCIES.find((c) => c.country === saved && c.region !== 'Crypto');
        if (match) return { country: match.country, currencyCode: match.code, source: 'saved' };
      }
    } catch {
      // ignore storage errors
    }
  }

  if (inFlightCountryDetect && !force) return inFlightCountryDetect;

  const task = (async (): Promise<DetectedCountryResult | null> => {
    let resolved: WorldCurrency | null = null;
    let source: 'ip' | 'locale' = 'ip';

    try {
      const resp = await fetch('/api/telemetry/context', { method: 'GET', cache: 'no-store' });
      if (resp.ok) {
        const data = (await resp.json()) as { geoCountry?: string; countryName?: string };
        const rawName = (data?.countryName || '').trim().toLowerCase();
        const isLocalFallback = !rawName || rawName === 'unknown' || rawName.includes('local / private');
        if (!isLocalFallback) {
          resolved = resolveCountryFromGeo(data?.geoCountry, data?.countryName);
        }
      }
    } catch {
      // fall through to browser timezone / locale detection
    }

    if (!resolved) {
      resolved = detectCountryFromBrowserLocale();
      source = 'locale';
    }

    if (!resolved) return null;

    try {
      localStorage.setItem('ep_selected_country_v1', resolved.country);
      if (force) {
        localStorage.removeItem('ep_country_manual_v1');
      }
      window.dispatchEvent(new CustomEvent('ep-country-change', { detail: resolved.country }));
    } catch {
      // ignore storage errors
    }

    return { country: resolved.country, currencyCode: resolved.code, source };
  })();

  if (!force) {
    inFlightCountryDetect = task.finally(() => {
      inFlightCountryDetect = null;
    });
    return inFlightCountryDetect;
  }
  return task;
}
