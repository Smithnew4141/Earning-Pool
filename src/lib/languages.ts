export interface LanguageOption {
  code: string;
  name: string;
  nativeName: string;
}

// 249 Google Translate supported languages (synced with Google Cloud Translation v2/v3 global list)
export const GOOGLE_TRANSLATE_LANGUAGES: LanguageOption[] = [
  { code: 'en', name: 'English', nativeName: 'English' },
  { code: 'bn', name: 'Bengali', nativeName: 'বাংলা' },
  { code: 'hi', name: 'Hindi', nativeName: 'हिन्दी' },
  { code: 'ar', name: 'Arabic', nativeName: 'العربية' },
  { code: 'zh-CN', name: 'Chinese (Simplified)', nativeName: '简体中文' },
  { code: 'zh-TW', name: 'Chinese (Traditional)', nativeName: '繁體中文' },
  { code: 'es', name: 'Spanish', nativeName: 'Español' },
  { code: 'fr', name: 'French', nativeName: 'Français' },
  { code: 'ru', name: 'Russian', nativeName: 'Русский' },
  { code: 'pt', name: 'Portuguese (Brazil)', nativeName: 'Português (Brasil)' },
  { code: 'pt-PT', name: 'Portuguese (Portugal)', nativeName: 'Português (Portugal)' },
  { code: 'de', name: 'German', nativeName: 'Deutsch' },
  { code: 'ja', name: 'Japanese', nativeName: '日本語' },
  { code: 'ko', name: 'Korean', nativeName: '한국어' },
  { code: 'ur', name: 'Urdu', nativeName: 'اردو' },
  { code: 'tr', name: 'Turkish', nativeName: 'Türkçe' },
  { code: 'vi', name: 'Vietnamese', nativeName: 'Tiếng Việt' },
  { code: 'th', name: 'Thai', nativeName: 'ไทย' },
  { code: 'id', name: 'Indonesian', nativeName: 'Bahasa Indonesia' },
  { code: 'ms', name: 'Malay', nativeName: 'Bahasa Melayu' },
  { code: 'tl', name: 'Filipino (Tagalog)', nativeName: 'Tagalog' },
  { code: 'fa', name: 'Persian', nativeName: 'فارسی' },
  { code: 'it', name: 'Italian', nativeName: 'Italiano' },
  { code: 'nl', name: 'Dutch', nativeName: 'Nederlands' },
  { code: 'pl', name: 'Polish', nativeName: 'Polski' },
  { code: 'uk', name: 'Ukrainian', nativeName: 'Українська' },
  { code: 'ro', name: 'Romanian', nativeName: 'Română' },
  { code: 'el', name: 'Greek', nativeName: 'Ελληνικά' },
  { code: 'cs', name: 'Czech', nativeName: 'Čeština' },
  { code: 'hu', name: 'Hungarian', nativeName: 'Magyar' },
  { code: 'sv', name: 'Swedish', nativeName: 'Svenska' },
  { code: 'da', name: 'Danish', nativeName: 'Dansk' },
  { code: 'fi', name: 'Finnish', nativeName: 'Suomi' },
  { code: 'no', name: 'Norwegian', nativeName: 'Norsk' },
  { code: 'he', name: 'Hebrew', nativeName: 'עברית' },
  { code: 'ta', name: 'Tamil', nativeName: 'தமிழ்' },
  { code: 'te', name: 'Telugu', nativeName: 'తెలుగు' },
  { code: 'mr', name: 'Marathi', nativeName: 'मराठी' },
  { code: 'gu', name: 'Gujarati', nativeName: 'ગુજરાતી' },
  { code: 'kn', name: 'Kannada', nativeName: 'ಕನ್ನಡ' },
  { code: 'ml', name: 'Malayalam', nativeName: 'മലയാളം' },
  { code: 'pa', name: 'Punjabi (Gurmukhi)', nativeName: 'ਪੰਜਾਬੀ' },
  { code: 'pa-Arab', name: 'Punjabi (Shahmukhi)', nativeName: 'پنجابی' },
  { code: 'ne', name: 'Nepali', nativeName: 'नेपाली' },
  { code: 'si', name: 'Sinhala', nativeName: 'සිංහල' },
  { code: 'my', name: 'Myanmar (Burmese)', nativeName: 'မြန်မာ' },
  { code: 'km', name: 'Khmer', nativeName: 'ខ្មែរ' },
  { code: 'lo', name: 'Lao', nativeName: 'ລາວ' },
  { code: 'sw', name: 'Swahili', nativeName: 'Kiswahili' },
  { code: 'am', name: 'Amharic', nativeName: 'አማርኛ' },
  { code: 'ha', name: 'Hausa', nativeName: 'Hausa' },
  { code: 'yo', name: 'Yoruba', nativeName: 'Yorùbá' },
  { code: 'ig', name: 'Igbo', nativeName: 'Igbo' },
  { code: 'zu', name: 'Zulu', nativeName: 'isiZulu' },
  { code: 'af', name: 'Afrikaans', nativeName: 'Afrikaans' },
  { code: 'ab', name: 'Abkhaz', nativeName: 'Аԥсуа' },
  { code: 'ace', name: 'Acehnese', nativeName: 'Acèh' },
  { code: 'ach', name: 'Acholi', nativeName: 'Lwo' },
  { code: 'aa', name: 'Afar', nativeName: 'Qafar' },
  { code: 'sq', name: 'Albanian', nativeName: 'Shqip' },
  { code: 'alz', name: 'Alur', nativeName: 'Alur' },
  { code: 'hy', name: 'Armenian', nativeName: 'Հայերեն' },
  { code: 'as', name: 'Assamese', nativeName: 'অসমীয়া' },
  { code: 'av', name: 'Avar', nativeName: 'Авар' },
  { code: 'awa', name: 'Awadhi', nativeName: 'अवधी' },
  { code: 'ay', name: 'Aymara', nativeName: 'Aymar aru' },
  { code: 'az', name: 'Azerbaijani', nativeName: 'Azərbaycan' },
  { code: 'ban', name: 'Balinese', nativeName: 'Basa Bali' },
  { code: 'bal', name: 'Baluchi', nativeName: 'بلوچی' },
  { code: 'bm', name: 'Bambara', nativeName: 'Bamanankan' },
  { code: 'bci', name: 'Baoulé', nativeName: 'Baoulé' },
  { code: 'ba', name: 'Bashkir', nativeName: 'Башҡорт' },
  { code: 'eu', name: 'Basque', nativeName: 'Euskara' },
  { code: 'btx', name: 'Batak Karo', nativeName: 'Batak Karo' },
  { code: 'bts', name: 'Batak Simalungun', nativeName: 'Batak Simalungun' },
  { code: 'bbc', name: 'Batak Toba', nativeName: 'Batak Toba' },
  { code: 'be', name: 'Belarusian', nativeName: 'Беларуская' },
  { code: 'bem', name: 'Bemba', nativeName: 'Chibemba' },
  { code: 'bew', name: 'Betawi', nativeName: 'Betawi' },
  { code: 'bho', name: 'Bhojpuri', nativeName: 'भोजपुरी' },
  { code: 'bik', name: 'Bikol', nativeName: 'Bikol' },
  { code: 'bs', name: 'Bosnian', nativeName: 'Bosanski' },
  { code: 'br', name: 'Breton', nativeName: 'Brezhoneg' },
  { code: 'bg', name: 'Bulgarian', nativeName: 'Български' },
  { code: 'bua', name: 'Buryat', nativeName: 'Буряад' },
  { code: 'yue', name: 'Cantonese', nativeName: '粵語' },
  { code: 'ca', name: 'Catalan', nativeName: 'Català' },
  { code: 'ceb', name: 'Cebuano', nativeName: 'Cebuano' },
  { code: 'ch', name: 'Chamorro', nativeName: 'Chamoru' },
  { code: 'ce', name: 'Chechen', nativeName: 'Нохчийн' },
  { code: 'ny', name: 'Chichewa', nativeName: 'Chichewa' },
  { code: 'chk', name: 'Chuukese', nativeName: 'Chuukese' },
  { code: 'cv', name: 'Chuvash', nativeName: 'Чӑвашла' },
  { code: 'co', name: 'Corsican', nativeName: 'Corsu' },
  { code: 'crh', name: 'Crimean Tatar (Cyrillic)', nativeName: 'Къырымтатарджа' },
  { code: 'crh-Latn', name: 'Crimean Tatar (Latin)', nativeName: 'Qırımtatarca' },
  { code: 'hr', name: 'Croatian', nativeName: 'Hrvatski' },
  { code: 'fa-AF', name: 'Dari', nativeName: 'دری' },
  { code: 'dv', name: 'Dhivehi', nativeName: 'ދިވެހި' },
  { code: 'din', name: 'Dinka', nativeName: 'Thuɔŋjäŋ' },
  { code: 'doi', name: 'Dogri', nativeName: 'डोगरी' },
  { code: 'dov', name: 'Dombe', nativeName: 'Dombe' },
  { code: 'dyu', name: 'Dyula', nativeName: 'Dioula' },
  { code: 'dz', name: 'Dzongkha', nativeName: 'རྫོང་ཁ' },
  { code: 'eo', name: 'Esperanto', nativeName: 'Esperanto' },
  { code: 'et', name: 'Estonian', nativeName: 'Eesti' },
  { code: 'ee', name: 'Ewe', nativeName: 'Eʋegbe' },
  { code: 'fo', name: 'Faroese', nativeName: 'Føroyskt' },
  { code: 'fj', name: 'Fijian', nativeName: 'Vosa Vakaviti' },
  { code: 'fon', name: 'Fon', nativeName: 'Fɔngbè' },
  { code: 'fr-CA', name: 'French (Canada)', nativeName: 'Français (Canada)' },
  { code: 'fy', name: 'Frisian', nativeName: 'Frysk' },
  { code: 'fur', name: 'Friulian', nativeName: 'Furlan' },
  { code: 'ff', name: 'Fulani', nativeName: 'Fulfulde' },
  { code: 'gaa', name: 'Ga', nativeName: 'Gã' },
  { code: 'gl', name: 'Galician', nativeName: 'Galego' },
  { code: 'ka', name: 'Georgian', nativeName: 'ქართული' },
  { code: 'kl', name: 'Greenlandic', nativeName: 'Kalaallisut' },
  { code: 'gn', name: 'Guarani', nativeName: 'Avañe’ẽ' },
  { code: 'ht', name: 'Haitian Creole', nativeName: 'Kreyòl ayisyen' },
  { code: 'cnh', name: 'Hakha Chin', nativeName: 'Hakha Chin' },
  { code: 'haw', name: 'Hawaiian', nativeName: 'ʻŌlelo Hawaiʻi' },
  { code: 'hil', name: 'Hiligaynon', nativeName: 'Hiligaynon' },
  { code: 'hmn', name: 'Hmong', nativeName: 'Hmoob' },
  { code: 'hrx', name: 'Hunsrik', nativeName: 'Hunsrik' },
  { code: 'iba', name: 'Iban', nativeName: 'Iban' },
  { code: 'is', name: 'Icelandic', nativeName: 'Íslenska' },
  { code: 'ilo', name: 'Ilocano', nativeName: 'Ilokano' },
  { code: 'iu-Latn', name: 'Inuktut (Latin)', nativeName: 'Inuktut' },
  { code: 'iu', name: 'Inuktut (Syllabics)', nativeName: 'ᐃᓄᒃᑐᑦ' },
  { code: 'ga', name: 'Irish', nativeName: 'Gaeilge' },
  { code: 'jam', name: 'Jamaican Patois', nativeName: 'Patois' },
  { code: 'jw', name: 'Javanese', nativeName: 'Basa Jawa' },
  { code: 'kac', name: 'Jingpo', nativeName: 'Jingpho' },
  { code: 'kr', name: 'Kanuri', nativeName: 'Kanuri' },
  { code: 'pam', name: 'Kapampangan', nativeName: 'Kapampangan' },
  { code: 'kk', name: 'Kazakh', nativeName: 'Қазақ' },
  { code: 'kha', name: 'Khasi', nativeName: 'Khasi' },
  { code: 'cgg', name: 'Kiga', nativeName: 'Rukiga' },
  { code: 'kg', name: 'Kikongo', nativeName: 'Kikongo' },
  { code: 'rw', name: 'Kinyarwanda', nativeName: 'Ikinyarwanda' },
  { code: 'ktu', name: 'Kituba', nativeName: 'Kituba' },
  { code: 'trp', name: 'Kokborok', nativeName: 'Kokborok' },
  { code: 'kv', name: 'Komi', nativeName: 'Коми' },
  { code: 'gom', name: 'Konkani', nativeName: 'कोंकणी' },
  { code: 'kri', name: 'Krio', nativeName: 'Krio' },
  { code: 'ku', name: 'Kurdish (Kurmanji)', nativeName: 'Kurmancî' },
  { code: 'ckb', name: 'Kurdish (Sorani)', nativeName: 'سۆرانی' },
  { code: 'ky', name: 'Kyrgyz', nativeName: 'Кыргызча' },
  { code: 'ltg', name: 'Latgalian', nativeName: 'Latgalīšu' },
  { code: 'la', name: 'Latin', nativeName: 'Latina' },
  { code: 'lv', name: 'Latvian', nativeName: 'Latviešu' },
  { code: 'lij', name: 'Ligurian', nativeName: 'Ligure' },
  { code: 'li', name: 'Limburgish', nativeName: 'Limburgs' },
  { code: 'ln', name: 'Lingala', nativeName: 'Lingála' },
  { code: 'lt', name: 'Lithuanian', nativeName: 'Lietuvių' },
  { code: 'lmo', name: 'Lombard', nativeName: 'Lombard' },
  { code: 'lg', name: 'Luganda', nativeName: 'Luganda' },
  { code: 'luo', name: 'Luo', nativeName: 'Dholuo' },
  { code: 'lb', name: 'Luxembourgish', nativeName: 'Lëtzebuergesch' },
  { code: 'mk', name: 'Macedonian', nativeName: 'Македонски' },
  { code: 'mad', name: 'Madurese', nativeName: 'Madhurâ' },
  { code: 'mai', name: 'Maithili', nativeName: 'मैथिली' },
  { code: 'mak', name: 'Makassar', nativeName: 'Basa Mangkasara' },
  { code: 'mg', name: 'Malagasy', nativeName: 'Malagasy' },
  { code: 'ms-Arab', name: 'Malay (Jawi)', nativeName: 'بهاس ملايو' },
  { code: 'mt', name: 'Maltese', nativeName: 'Malti' },
  { code: 'mam', name: 'Mam', nativeName: 'Qyol Mam' },
  { code: 'gv', name: 'Manx', nativeName: 'Gaelg' },
  { code: 'mi', name: 'Maori', nativeName: 'Māori' },
  { code: 'mh', name: 'Marshallese', nativeName: 'Kajin M̧ajeļ' },
  { code: 'mwr', name: 'Marwadi', nativeName: 'मारवाड़ी' },
  { code: 'mfe', name: 'Mauritian Creole', nativeName: 'Kreol Morisien' },
  { code: 'chm', name: 'Meadow Mari', nativeName: 'Марий йылме' },
  { code: 'mni-Mtei', name: 'Meiteilon (Manipuri)', nativeName: 'ꯃꯩꯇꯩꯂꯣꯟ' },
  { code: 'min', name: 'Minang', nativeName: 'Baso Minangkabau' },
  { code: 'lus', name: 'Mizo', nativeName: 'Mizo ṭawng' },
  { code: 'mn', name: 'Mongolian', nativeName: 'Монгол' },
  { code: 'nhe', name: 'Nahuatl (Eastern Huasteca)', nativeName: 'Nahuatl' },
  { code: 'ndc-ZW', name: 'Ndau', nativeName: 'ChiNdau' },
  { code: 'nr', name: 'Ndebele (South)', nativeName: 'isiNdebele' },
  { code: 'new', name: 'Nepalbhasa (Newari)', nativeName: 'नेपाल भाषा' },
  { code: 'nko', name: 'NKo', nativeName: 'ߒߞߏ' },
  { code: 'nus', name: 'Nuer', nativeName: 'Thok Nath' },
  { code: 'oc', name: 'Occitan', nativeName: 'Occitan' },
  { code: 'or', name: 'Odia (Oriya)', nativeName: 'ଓଡ଼ିଆ' },
  { code: 'om', name: 'Oromo', nativeName: 'Oromoo' },
  { code: 'os', name: 'Ossetian', nativeName: 'Ирон' },
  { code: 'pag', name: 'Pangasinan', nativeName: 'Pangasinan' },
  { code: 'pap', name: 'Papiamento', nativeName: 'Papiamento' },
  { code: 'ps', name: 'Pashto', nativeName: 'پښتو' },
  { code: 'qu', name: 'Quechua', nativeName: 'Runasimi' },
  { code: 'kek', name: "Q'eqchi'", nativeName: "Q'eqchi'" },
  { code: 'rom', name: 'Romani', nativeName: 'Romani' },
  { code: 'rn', name: 'Rundi', nativeName: 'Ikirundi' },
  { code: 'se', name: 'Sami (North)', nativeName: 'Davvisámegiella' },
  { code: 'sm', name: 'Samoan', nativeName: 'Gagana Sāmoa' },
  { code: 'sg', name: 'Sango', nativeName: 'Sängö' },
  { code: 'sa', name: 'Sanskrit', nativeName: 'संस्कृतम्' },
  { code: 'sat-Latn', name: 'Santali (Latin)', nativeName: 'Santali' },
  { code: 'sat', name: 'Santali (Ol Chiki)', nativeName: 'ᱥᱟᱱᱛᱟᱲᱤ' },
  { code: 'gd', name: 'Scots Gaelic', nativeName: 'Gàidhlig' },
  { code: 'nso', name: 'Sepedi', nativeName: 'Sepedi' },
  { code: 'sr', name: 'Serbian', nativeName: 'Српски' },
  { code: 'st', name: 'Sesotho', nativeName: 'Sesotho' },
  { code: 'crs', name: 'Seychellois Creole', nativeName: 'Kreol Seselwa' },
  { code: 'shn', name: 'Shan', nativeName: 'လိၵ်ႈတႆး' },
  { code: 'sn', name: 'Shona', nativeName: 'chiShona' },
  { code: 'scn', name: 'Sicilian', nativeName: 'Sicilianu' },
  { code: 'szl', name: 'Silesian', nativeName: 'Ślůnski' },
  { code: 'sd', name: 'Sindhi', nativeName: 'سنڌي' },
  { code: 'sk', name: 'Slovak', nativeName: 'Slovenčina' },
  { code: 'sl', name: 'Slovenian', nativeName: 'Slovenščina' },
  { code: 'so', name: 'Somali', nativeName: 'Soomaali' },
  { code: 'su', name: 'Sundanese', nativeName: 'Basa Sunda' },
  { code: 'sus', name: 'Susu', nativeName: 'Soxoe' },
  { code: 'ss', name: 'Swati', nativeName: 'siSwati' },
  { code: 'ty', name: 'Tahitian', nativeName: 'Reo Tahiti' },
  { code: 'tg', name: 'Tajik', nativeName: 'Тоҷикӣ' },
  { code: 'ber-Latn', name: 'Tamazight (Latin)', nativeName: 'Tamaziɣt' },
  { code: 'ber', name: 'Tamazight (Tifinagh)', nativeName: 'ⵜⴰⵎⴰⵣⵉⵖⵜ' },
  { code: 'tt', name: 'Tatar', nativeName: 'Татар' },
  { code: 'tet', name: 'Tetum', nativeName: 'Tetun' },
  { code: 'bo', name: 'Tibetan', nativeName: 'བོད་ཡིག' },
  { code: 'ti', name: 'Tigrinya', nativeName: 'ትግርኛ' },
  { code: 'tiv', name: 'Tiv', nativeName: 'Tiv' },
  { code: 'tpi', name: 'Tok Pisin', nativeName: 'Tok Pisin' },
  { code: 'to', name: 'Tongan', nativeName: 'Lea faka-Tonga' },
  { code: 'lua', name: 'Tshiluba', nativeName: 'Tshiluba' },
  { code: 'ts', name: 'Tsonga', nativeName: 'Xitsonga' },
  { code: 'tn', name: 'Tswana', nativeName: 'Setswana' },
  { code: 'tcy', name: 'Tulu', nativeName: 'ತುಳು' },
  { code: 'tum', name: 'Tumbuka', nativeName: 'chiTumbuka' },
  { code: 'tk', name: 'Turkmen', nativeName: 'Türkmen' },
  { code: 'tyv', name: 'Tuvan', nativeName: 'Тыва дыл' },
  { code: 'ak', name: 'Twi', nativeName: 'Twi' },
  { code: 'udm', name: 'Udmurt', nativeName: 'Удмурт' },
  { code: 'ug', name: 'Uyghur', nativeName: 'ئۇيغۇرچە' },
  { code: 'uz', name: 'Uzbek', nativeName: 'Oʻzbekcha' },
  { code: 've', name: 'Venda', nativeName: 'Tshivenḓa' },
  { code: 'vec', name: 'Venetian', nativeName: 'Vèneto' },
  { code: 'war', name: 'Waray', nativeName: 'Waray' },
  { code: 'cy', name: 'Welsh', nativeName: 'Cymraeg' },
  { code: 'wo', name: 'Wolof', nativeName: 'Wolof' },
  { code: 'xh', name: 'Xhosa', nativeName: 'isiXhosa' },
  { code: 'sah', name: 'Yakut', nativeName: 'Саха тыла' },
  { code: 'yi', name: 'Yiddish', nativeName: 'ייִדיש' },
  { code: 'yua', name: 'Yucatec Maya', nativeName: 'Maaya t’aan' },
  { code: 'zap', name: 'Zapotec', nativeName: 'Diidxazá' },
];

const LANG_STORAGE_KEY = 'ep_site_language';
const USER_LANG_KEY_PREFIX = 'ep_site_language:user:';
let activeLanguageUid: string | null = null;

function getUserLangStorageKey(uid: string): string {
  return `${USER_LANG_KEY_PREFIX}${uid}`;
}

declare global {
  interface Window {
    googleTranslateElementInit?: () => void;
    google?: {
      translate?: {
        TranslateElement: new (
          opts: { pageLanguage: string; autoDisplay: boolean; multilanguagePage?: boolean },
          elementId: string
        ) => unknown;
      };
    };
  }
}

export function getSavedSiteLanguage(): string {
  try {
    if (activeLanguageUid) {
      const userLang = localStorage.getItem(getUserLangStorageKey(activeLanguageUid));
      if (userLang) return userLang;
    }
    return localStorage.getItem(LANG_STORAGE_KEY) || 'en';
  } catch {
    return 'en';
  }
}

export function getLanguageLabel(langCode: string): string {
  const clean = (langCode || 'en').trim();
  const found = GOOGLE_TRANSLATE_LANGUAGES.find(
    (l) => l.code.toLowerCase() === clean.toLowerCase()
  );
  if (found) return `${found.name} (${found.nativeName})`;
  return clean.toUpperCase();
}

export function setActiveLanguageUser(uid: string | null): string {
  const cleanUid = (uid || '').trim() || null;
  activeLanguageUid = cleanUid;
  try {
    if (cleanUid) {
      const userLang = localStorage.getItem(getUserLangStorageKey(cleanUid));
      if (userLang) {
        const currentGlobal = localStorage.getItem(LANG_STORAGE_KEY) || 'en';
        if (userLang !== currentGlobal) {
          void applySiteLanguage(userLang);
        } else {
          document.documentElement.lang = userLang;
          document.documentElement.dir = RTL_LANGS.has(userLang) ? 'rtl' : 'ltr';
          notifyLanguageListeners(userLang);
        }
        return userLang;
      }
      // Keep the user's current active language and bind it to this user account
      const current = localStorage.getItem(LANG_STORAGE_KEY) || 'en';
      localStorage.setItem(getUserLangStorageKey(cleanUid), current);
      notifyLanguageListeners(current);
      return current;
    }
  } catch {
    // ignore storage errors
  }
  const fallback = getSavedSiteLanguage();
  notifyLanguageListeners(fallback);
  return fallback;
}

const RTL_LANGS = new Set([
  'ar',
  'ur',
  'fa',
  'fa-AF',
  'he',
  'ps',
  'sd',
  'ckb',
  'ug',
  'yi',
  'dv',
  'pa-Arab',
  'ms-Arab',
  'bal',
]);

const ORIGINAL_TITLE = 'Earning Pool — Multi-Currency Round Pool Platform';

function getDomainVariants(): string[] {
  const host = window.location.hostname;
  const variants = new Set<string>(['', host]);
  if (host.includes('.')) {
    variants.add(`.${host}`);
    const parts = host.split('.');
    for (let i = 1; i < parts.length - 1; i += 1) {
      const parent = parts.slice(i).join('.');
      if (parent.includes('.')) {
        variants.add(parent);
        variants.add(`.${parent}`);
      }
    }
  }
  return Array.from(variants);
}

function clearAllGoogleTranslateCookies() {
  const expiry = 'Thu, 01 Jan 1970 00:00:00 UTC';
  const isHttps = window.location.protocol === 'https:';
  const domains = getDomainVariants();
  const attrSets = isHttps
    ? ['path=/', 'path=/; SameSite=None; Secure', 'path=/; SameSite=Lax']
    : ['path=/', 'path=/; SameSite=Lax'];

  for (const domain of domains) {
    const domPart = domain ? `; domain=${domain}` : '';
    for (const attrs of attrSets) {
      document.cookie = `googtrans=; expires=${expiry}; ${attrs}${domPart}`;
    }
  }
}

function setGoogleTranslateCookie(langCode: string) {
  const safeCode = langCode.replace(/[^a-zA-Z0-9-]/g, '');
  // Always wipe stale cookies first so switching languages never hits a duplicate cookie
  clearAllGoogleTranslateCookies();
  if (!safeCode || safeCode === 'en') {
    return;
  }
  const value = `/en/${safeCode}`;
  const isHttps = window.location.protocol === 'https:';
  const host = window.location.hostname;
  const baseAttrs = isHttps ? 'path=/; SameSite=None; Secure' : 'path=/';
  document.cookie = `googtrans=${value}; ${baseAttrs}`;
  if (isHttps) {
    document.cookie = `googtrans=${value}; path=/`;
  }
  if (host.includes('.')) {
    document.cookie = `googtrans=${value}; domain=.${host}; ${baseAttrs}`;
  }
}

let scriptPromise: Promise<void> | null = null;
let retryTimer: number | null = null;
let restoreCheckTimer: number | null = null;
let titleGuardObserver: MutationObserver | null = null;

function ensureBrandTitleGuard() {
  if (titleGuardObserver || typeof document === 'undefined') return;
  const titleEl = document.querySelector('title');
  if (!titleEl) return;
  titleEl.textContent = ORIGINAL_TITLE;
  titleGuardObserver = new MutationObserver(() => {
    if (document.title !== ORIGINAL_TITLE) {
      document.title = ORIGINAL_TITLE;
    }
  });
  titleGuardObserver.observe(titleEl, { childList: true, characterData: true, subtree: true });
}

function ensureHiddenContainer(): HTMLElement {
  let el = document.getElementById('google_translate_element');
  if (!el) {
    el = document.createElement('div');
    el.id = 'google_translate_element';
    el.className = 'notranslate';
    el.setAttribute('translate', 'no');
    el.style.position = 'fixed';
    el.style.top = '-9999px';
    el.style.left = '-9999px';
    el.style.width = '1px';
    el.style.height = '1px';
    el.style.opacity = '0';
    el.style.pointerEvents = 'none';
    el.style.overflow = 'hidden';
    el.setAttribute('aria-hidden', 'true');
    document.body.appendChild(el);
  }
  return el;
}

export function loadGoogleTranslateScript(): Promise<void> {
  ensureBrandTitleGuard();
  if (scriptPromise) return scriptPromise;
  ensureHiddenContainer();

  scriptPromise = new Promise<void>((resolve) => {
    window.googleTranslateElementInit = () => {
      try {
        if (window.google?.translate?.TranslateElement) {
          new window.google.translate.TranslateElement(
            {
              pageLanguage: 'en',
              autoDisplay: false,
            },
            'google_translate_element'
          );
        }
      } catch {
        // Ignore re-init errors
      }
      resolve();
    };

    const existing = document.getElementById('google-translate-script');
    if (existing) {
      resolve();
      return;
    }

    const script = document.createElement('script');
    script.id = 'google-translate-script';
    script.src = 'https://translate.google.com/translate_a/element.js?cb=googleTranslateElementInit';
    script.async = true;
    script.onerror = () => {
      scriptPromise = null;
      resolve();
    };
    document.head.appendChild(script);
  });

  return scriptPromise;
}

export function preloadGoogleTranslate(): void {
  if (typeof window === 'undefined') return;
  ensureBrandTitleGuard();
  const saved = getSavedSiteLanguage();
  // Only download the heavy external Google Translate script when a non-English
  // language is actively selected (switching languages in Profile loads it on demand).
  if (saved && saved !== 'en') {
    void applySiteLanguage(saved);
  }
}

function isPageCurrentlyTranslated(): boolean {
  const html = document.documentElement;
  if (html.classList.contains('translated-ltr') || html.classList.contains('translated-rtl')) {
    return true;
  }
  return Boolean(document.querySelector('font[style*="vertical-align"]'));
}

function tryClickBannerRestore(): boolean {
  const frames = Array.from(
    document.querySelectorAll<HTMLIFrameElement>(
      'iframe.goog-te-banner-frame, iframe.VIpgJd-ZVi9od-ORHb-OEVmcd, iframe.skiptranslate'
    )
  );
  for (const frame of frames) {
    try {
      const doc = frame.contentDocument || frame.contentWindow?.document;
      if (!doc) continue;
      const restoreBtn = doc.querySelector<HTMLElement>(
        'button[id$=".restore"], a[id$=".restore"], [id=":1.restore"], [id=":0.restore"], button[id*="restore"], a[id*="restore"]'
      );
      if (restoreBtn) {
        restoreBtn.click();
        return true;
      }
      const buttons = Array.from(doc.querySelectorAll<HTMLElement>('button, a'));
      const fallback = buttons.find((el) => /show original|original|restore/i.test(el.textContent || ''));
      if (fallback) {
        fallback.click();
        return true;
      }
    } catch {
      // Cross-origin frame, ignore and use reload fallback
    }
  }
  // Also check top-level restore buttons in case newer widget renders inline
  const topRestore = document.querySelector<HTMLElement>(
    'button[id$=".restore"], a[id$=".restore"], [id=":1.restore"], [id=":0.restore"]'
  );
  if (topRestore) {
    topRestore.click();
    return true;
  }
  return false;
}

function resolveComboOptionValue(combo: HTMLSelectElement, langCode: string): string | null {
  const lower = langCode.toLowerCase();
  const exactOpt = Array.from(combo.options).find((opt) => opt.value.toLowerCase() === lower);
  if (exactOpt) return exactOpt.value;
  const base = lower.split('-')[0];
  const baseOpt = base ? Array.from(combo.options).find((opt) => opt.value.toLowerCase() === base) : null;
  return baseOpt ? baseOpt.value : null;
}

function dispatchComboChange(combo: HTMLSelectElement, value: string) {
  combo.value = value;
  combo.dispatchEvent(new Event('input', { bubbles: true }));
  combo.dispatchEvent(new Event('change', { bubbles: true }));
}

function triggerCombo(langCode: string): boolean {
  const combo = document.querySelector<HTMLSelectElement>('.goog-te-combo');
  if (langCode === 'en') {
    const clickedRestore = tryClickBannerRestore();
    if (combo) {
      dispatchComboChange(combo, '');
    }
    document.documentElement.classList.remove('translated-ltr', 'translated-rtl');
    return clickedRestore || !isPageCurrentlyTranslated();
  }
  if (!combo || combo.options.length <= 1) return false;
  const targetValue = resolveComboOptionValue(combo, langCode);
  if (!targetValue) return false;

  // If combo already holds the same value, bounce through restore/change so widget re-scans immediately
  if (combo.value === targetValue) {
    tryClickBannerRestore();
    dispatchComboChange(combo, '');
    window.setTimeout(() => {
      dispatchComboChange(combo, targetValue);
      ensureBrandTitleGuard();
    }, 30);
  } else {
    dispatchComboChange(combo, targetValue);
  }
  return true;
}

export function syncActiveLanguageForNewView(): void {
  const active = getSavedSiteLanguage();
  if (!active || active === 'en') return;
  const combo = document.querySelector<HTMLSelectElement>('.goog-te-combo');
  if (!combo || combo.options.length <= 1) return;
  const targetValue = resolveComboOptionValue(combo, active);
  if (!targetValue) return;
  // Wait a frame for React to finish committing the new view before nudging Google Translate
  window.requestAnimationFrame(() => {
    window.setTimeout(() => {
      dispatchComboChange(combo, targetValue);
      if (document.title !== ORIGINAL_TITLE) {
        document.title = ORIGINAL_TITLE;
      }
    }, 60);
  });
}

function notifyLanguageListeners(langCode: string) {
  try {
    window.dispatchEvent(new CustomEvent('ep-language-change', { detail: langCode }));
  } catch {
    // ignore
  }
}

export async function applySiteLanguage(langCode: string): Promise<boolean> {
  const clean = (langCode || 'en').replace(/[^a-zA-Z0-9-]/g, '') || 'en';
  try {
    localStorage.setItem(LANG_STORAGE_KEY, clean);
    if (activeLanguageUid) {
      localStorage.setItem(getUserLangStorageKey(activeLanguageUid), clean);
    }
  } catch {
    // ignore storage failures
  }
  document.documentElement.lang = clean;
  document.documentElement.dir = RTL_LANGS.has(clean) ? 'rtl' : 'ltr';
  setGoogleTranslateCookie(clean);
  ensureBrandTitleGuard();
  notifyLanguageListeners(clean);

  if (retryTimer !== null) {
    window.clearInterval(retryTimer);
    retryTimer = null;
  }
  if (restoreCheckTimer !== null) {
    window.clearTimeout(restoreCheckTimer);
    restoreCheckTimer = null;
  }

  // Instant restore to English
  if (clean === 'en') {
    const wasTranslated = isPageCurrentlyTranslated();
    tryClickBannerRestore();
    const combo = document.querySelector<HTMLSelectElement>('.goog-te-combo');
    if (combo) {
      dispatchComboChange(combo, '');
    }
    if (wasTranslated) {
      // Confirm in-place restore actually cleared translated nodes; otherwise reload cleanly
      return new Promise<boolean>((resolve) => {
        restoreCheckTimer = window.setTimeout(() => {
          restoreCheckTimer = null;
          const stillTranslated = isPageCurrentlyTranslated();
          if (stillTranslated) {
            try {
              window.dispatchEvent(new CustomEvent('ep-before-lang-reload'));
            } catch {
              // ignore
            }
            clearAllGoogleTranslateCookies();
            window.location.reload();
            resolve(true);
            return;
          }
          document.title = ORIGINAL_TITLE;
          resolve(true);
        }, 320);
      });
    }
    document.title = ORIGINAL_TITLE;
    return true;
  }

  await loadGoogleTranslateScript();

  if (triggerCombo(clean)) {
    document.title = ORIGINAL_TITLE;
    return true;
  }

  // Retry while Google Translate populates the hidden select options
  return new Promise<boolean>((resolve) => {
    let attempts = 0;
    retryTimer = window.setInterval(() => {
      attempts += 1;
      if (triggerCombo(clean)) {
        if (retryTimer !== null) {
          window.clearInterval(retryTimer);
          retryTimer = null;
        }
        document.title = ORIGINAL_TITLE;
        resolve(true);
      } else if (attempts >= 24) {
        if (retryTimer !== null) {
          window.clearInterval(retryTimer);
          retryTimer = null;
        }
        resolve(false);
      }
    }, 150);
  });
}
