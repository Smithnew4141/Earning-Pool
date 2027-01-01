// Language-aware, per-user voice announcement routing engine.
// Supports BCP-47 voice matching for all 249 Google Translate languages and
// natural localized announcement templates for major global languages.

export interface AnnouncementPhraseInput {
  langCode: string;
  winnerName?: string;
  isMe?: boolean;
  amountText?: string;
  winnerNamesList?: string[];
}

interface AnnouncementTemplate {
  congrats: string;
  youWord: string;
  andWord: string;
  singleWonAmountMe: (name: string, amount: string) => string;
  singleWonAmountOther: (name: string, amount: string) => string;
  multiWonAmount: (names: string, amount: string) => string;
  singleWon: (name: string) => string;
  multiWon: (names: string) => string;
  amountOnly: (amount: string) => string;
  previewWinner: string;
}

const LEGACY_LANG_ALIAS: Record<string, string> = {
  iw: 'he',
  jw: 'jv',
  tl: 'fil',
  no: 'nb',
  in: 'id',
  zh: 'zh-CN',
};

const PREFERRED_BCP47_CANDIDATES: Record<string, string[]> = {
  en: ['en-US', 'en-GB', 'en-AU', 'en'],
  bn: ['bn-BD', 'bn-IN', 'bn'],
  hi: ['hi-IN', 'hi'],
  ur: ['ur-PK', 'ur-IN', 'ur'],
  ar: ['ar-SA', 'ar-EG', 'ar-AE', 'ar'],
  es: ['es-ES', 'es-US', 'es-MX', 'es'],
  pt: ['pt-BR', 'pt-PT', 'pt'],
  'pt-PT': ['pt-PT', 'pt-BR', 'pt'],
  'pt-BR': ['pt-BR', 'pt-PT', 'pt'],
  fr: ['fr-FR', 'fr-CA', 'fr'],
  'fr-CA': ['fr-CA', 'fr-FR', 'fr'],
  de: ['de-DE', 'de-AT', 'de'],
  ru: ['ru-RU', 'ru'],
  'zh-CN': ['zh-CN', 'zh-SG', 'zh'],
  'zh-TW': ['zh-TW', 'zh-HK', 'zh'],
  ja: ['ja-JP', 'ja'],
  ko: ['ko-KR', 'ko'],
  tr: ['tr-TR', 'tr'],
  id: ['id-ID', 'id'],
  ms: ['ms-MY', 'ms'],
  vi: ['vi-VN', 'vi'],
  th: ['th-TH', 'th'],
  fil: ['fil-PH', 'tl-PH', 'fil', 'tl'],
  it: ['it-IT', 'it'],
  nl: ['nl-NL', 'nl-BE', 'nl'],
  pl: ['pl-PL', 'pl'],
  fa: ['fa-IR', 'fa'],
  'fa-AF': ['fa-AF', 'fa-IR', 'fa'],
  ta: ['ta-IN', 'ta-LK', 'ta'],
  te: ['te-IN', 'te'],
  mr: ['mr-IN', 'mr'],
  gu: ['gu-IN', 'gu'],
  pa: ['pa-IN', 'pa-PK', 'pa'],
  kn: ['kn-IN', 'kn'],
  ml: ['ml-IN', 'ml'],
  ne: ['ne-NP', 'ne'],
  si: ['si-LK', 'si'],
  my: ['my-MM', 'my'],
  km: ['km-KH', 'km'],
  uk: ['uk-UA', 'uk'],
  ro: ['ro-RO', 'ro'],
  el: ['el-GR', 'el'],
  he: ['he-IL', 'iw-IL', 'he'],
  sv: ['sv-SE', 'sv'],
  nb: ['nb-NO', 'no-NO', 'nb', 'no'],
  da: ['da-DK', 'da'],
  fi: ['fi-FI', 'fi'],
  cs: ['cs-CZ', 'cs'],
  hu: ['hu-HU', 'hu'],
  sk: ['sk-SK', 'sk'],
  bg: ['bg-BG', 'bg'],
  hr: ['hr-HR', 'hr'],
  sr: ['sr-RS', 'sr'],
  sw: ['sw-KE', 'sw-TZ', 'sw'],
  af: ['af-ZA', 'af'],
  ca: ['ca-ES', 'ca'],
  az: ['az-AZ', 'az'],
  ka: ['ka-GE', 'ka'],
  kk: ['kk-KZ', 'kk'],
  uz: ['uz-UZ', 'uz'],
};

const TEMPLATES: Record<string, AnnouncementTemplate> = {
  en: {
    congrats: 'Congratulations!',
    youWord: 'You',
    andWord: 'and',
    singleWonAmountMe: (n, a) => `${a} won by ${n}!`,
    singleWonAmountOther: (n, a) => `${a} won by ${n}!`,
    multiWonAmount: (ns, a) => `${a} each won by ${ns}!`,
    singleWon: (n) => `Congratulations ${n}!`,
    multiWon: (ns) => `Congratulations to ${ns}!`,
    amountOnly: (a) => `Win amount ${a}!`,
    previewWinner: 'Winner',
  },
  bn: {
    congrats: 'অভিনন্দন!',
    youWord: 'আপনি',
    andWord: 'এবং',
    singleWonAmountMe: (n, a) => `অভিনন্দন ${n}, ${a} জিতেছেন!`,
    singleWonAmountOther: (n, a) => `${n} জিতেছেন ${a}!`,
    multiWonAmount: (ns, a) => `${ns} প্রত্যেকে ${a} জিতেছেন!`,
    singleWon: (n) => `অভিনন্দন ${n}!`,
    multiWon: (ns) => `অভিনন্দন ${ns}!`,
    amountOnly: (a) => `জেতার পরিমাণ ${a}!`,
    previewWinner: 'বিজয়ী',
  },
  hi: {
    congrats: 'बधाई हो!',
    youWord: 'आपने',
    andWord: 'और',
    singleWonAmountMe: (n, a) => `बधाई हो ${n}, ${a} जीते हैं!`,
    singleWonAmountOther: (n, a) => `${n} ने ${a} जीते हैं!`,
    multiWonAmount: (ns, a) => `${ns} ने प्रत्येक ने ${a} जीते हैं!`,
    singleWon: (n) => `बधाई हो ${n}!`,
    multiWon: (ns) => `${ns} को बधाई!`,
    amountOnly: (a) => `जीत की राशि ${a}!`,
    previewWinner: 'विजेता',
  },
  ur: {
    congrats: 'مبارک ہو!',
    youWord: 'آپ نے',
    andWord: 'اور',
    singleWonAmountMe: (n, a) => `مبارک ہو ${n}، ${a} جیت لیے!`,
    singleWonAmountOther: (n, a) => `${n} نے ${a} جیت لیے!`,
    multiWonAmount: (ns, a) => `${ns} میں سے ہر ایک نے ${a} جیت لیے!`,
    singleWon: (n) => `مبارک ہو ${n}!`,
    multiWon: (ns) => `${ns} کو مبارک ہو!`,
    amountOnly: (a) => `جیت کی رقم ${a}!`,
    previewWinner: 'فاتح',
  },
  ar: {
    congrats: 'مبروك!',
    youWord: 'أنت',
    andWord: 'و',
    singleWonAmountMe: (n, a) => `مبروك ${n}، لقد ربحت ${a}!`,
    singleWonAmountOther: (n, a) => `فاز ${n} بمبلغ ${a}!`,
    multiWonAmount: (ns, a) => `فاز كل من ${ns} بمبلغ ${a}!`,
    singleWon: (n) => `مبروك ${n}!`,
    multiWon: (ns) => `مبروك لـ ${ns}!`,
    amountOnly: (a) => `قيمة الفوز ${a}!`,
    previewWinner: 'الفائز',
  },
  es: {
    congrats: '¡Felicidades!',
    youWord: 'Tú',
    andWord: 'y',
    singleWonAmountMe: (n, a) => `¡Felicidades ${n}, ganaste ${a}!`,
    singleWonAmountOther: (n, a) => `¡${n} ganó ${a}!`,
    multiWonAmount: (ns, a) => `¡${ns} ganaron ${a} cada uno!`,
    singleWon: (n) => `¡Felicidades ${n}!`,
    multiWon: (ns) => `¡Felicidades a ${ns}!`,
    amountOnly: (a) => `¡Premio de ${a}!`,
    previewWinner: 'Ganador',
  },
  pt: {
    congrats: 'Parabéns!',
    youWord: 'Você',
    andWord: 'e',
    singleWonAmountMe: (n, a) => `Parabéns ${n}, você ganhou ${a}!`,
    singleWonAmountOther: (n, a) => `${n} ganhou ${a}!`,
    multiWonAmount: (ns, a) => `${ns} ganharam ${a} cada!`,
    singleWon: (n) => `Parabéns ${n}!`,
    multiWon: (ns) => `Parabéns para ${ns}!`,
    amountOnly: (a) => `Prêmio de ${a}!`,
    previewWinner: 'Vencedor',
  },
  fr: {
    congrats: 'Félicitations !',
    youWord: 'Vous',
    andWord: 'et',
    singleWonAmountMe: (n, a) => `Félicitations ${n}, vous avez gagné ${a} !`,
    singleWonAmountOther: (n, a) => `${n} a gagné ${a} !`,
    multiWonAmount: (ns, a) => `${ns} ont gagné ${a} chacun !`,
    singleWon: (n) => `Félicitations ${n} !`,
    multiWon: (ns) => `Félicitations à ${ns} !`,
    amountOnly: (a) => `Gain de ${a} !`,
    previewWinner: 'Gagnant',
  },
  de: {
    congrats: 'Herzlichen Glückwunsch!',
    youWord: 'Sie',
    andWord: 'und',
    singleWonAmountMe: (n, a) => `Herzlichen Glückwunsch ${n}, Sie haben ${a} gewonnen!`,
    singleWonAmountOther: (n, a) => `${n} hat ${a} gewonnen!`,
    multiWonAmount: (ns, a) => `${ns} haben jeweils ${a} gewonnen!`,
    singleWon: (n) => `Herzlichen Glückwunsch ${n}!`,
    multiWon: (ns) => `Herzlichen Glückwunsch an ${ns}!`,
    amountOnly: (a) => `Gewinnbetrag ${a}!`,
    previewWinner: 'Gewinner',
  },
  ru: {
    congrats: 'Поздравляем!',
    youWord: 'Вы',
    andWord: 'и',
    singleWonAmountMe: (n, a) => `Поздравляем, ${n}! Вы выиграли ${a}!`,
    singleWonAmountOther: (n, a) => `${n} выиграл ${a}!`,
    multiWonAmount: (ns, a) => `${ns} выиграли по ${a}!`,
    singleWon: (n) => `Поздравляем, ${n}!`,
    multiWon: (ns) => `Поздравляем: ${ns}!`,
    amountOnly: (a) => `Выигрыш ${a}!`,
    previewWinner: 'Победитель',
  },
  'zh-CN': {
    congrats: '恭喜！',
    youWord: '您',
    andWord: '和',
    singleWonAmountMe: (n, a) => `恭喜${n}，赢得了${a}！`,
    singleWonAmountOther: (n, a) => `${n}赢得了${a}！`,
    multiWonAmount: (ns, a) => `${ns}每人赢得了${a}！`,
    singleWon: (n) => `恭喜${n}！`,
    multiWon: (ns) => `恭喜${ns}！`,
    amountOnly: (a) => `奖金${a}！`,
    previewWinner: '获胜者',
  },
  'zh-TW': {
    congrats: '恭喜！',
    youWord: '您',
    andWord: '和',
    singleWonAmountMe: (n, a) => `恭喜${n}，贏得了${a}！`,
    singleWonAmountOther: (n, a) => `${n}贏得了${a}！`,
    multiWonAmount: (ns, a) => `${ns}每人贏得了${a}！`,
    singleWon: (n) => `恭喜${n}！`,
    multiWon: (ns) => `恭喜${ns}！`,
    amountOnly: (a) => `獎金${a}！`,
    previewWinner: '獲勝者',
  },
  ja: {
    congrats: 'おめでとうございます！',
    youWord: 'あなた',
    andWord: 'と',
    singleWonAmountMe: (n, a) => `おめでとうございます、${n}。${a}を獲得しました！`,
    singleWonAmountOther: (n, a) => `${n}が${a}を獲得しました！`,
    multiWonAmount: (ns, a) => `${ns}がそれぞれ${a}を獲得しました！`,
    singleWon: (n) => `${n}、おめでとうございます！`,
    multiWon: (ns) => `${ns}、おめでとうございます！`,
    amountOnly: (a) => `賞金${a}！`,
    previewWinner: '勝者',
  },
  ko: {
    congrats: '축하합니다!',
    youWord: '회원님',
    andWord: '및',
    singleWonAmountMe: (n, a) => `축하합니다 ${n}, ${a}에 당첨되셨습니다!`,
    singleWonAmountOther: (n, a) => `${n}님이 ${a}에 당첨되었습니다!`,
    multiWonAmount: (ns, a) => `${ns}님이 각각 ${a}에 당첨되었습니다!`,
    singleWon: (n) => `축하합니다 ${n}!`,
    multiWon: (ns) => `${ns}님 축하합니다!`,
    amountOnly: (a) => `당첨 금액 ${a}!`,
    previewWinner: '우승자',
  },
  tr: {
    congrats: 'Tebrikler!',
    youWord: 'Siz',
    andWord: 've',
    singleWonAmountMe: (n, a) => `Tebrikler ${n}, ${a} kazandınız!`,
    singleWonAmountOther: (n, a) => `${n}, ${a} kazandı!`,
    multiWonAmount: (ns, a) => `${ns} kişi başı ${a} kazandı!`,
    singleWon: (n) => `Tebrikler ${n}!`,
    multiWon: (ns) => `Tebrikler ${ns}!`,
    amountOnly: (a) => `Kazanç tutarı ${a}!`,
    previewWinner: 'Kazanan',
  },
  id: {
    congrats: 'Selamat!',
    youWord: 'Anda',
    andWord: 'dan',
    singleWonAmountMe: (n, a) => `Selamat ${n}, Anda memenangkan ${a}!`,
    singleWonAmountOther: (n, a) => `${n} memenangkan ${a}!`,
    multiWonAmount: (ns, a) => `${ns} masing-masing memenangkan ${a}!`,
    singleWon: (n) => `Selamat ${n}!`,
    multiWon: (ns) => `Selamat kepada ${ns}!`,
    amountOnly: (a) => `Hadiah sebesar ${a}!`,
    previewWinner: 'Pemenang',
  },
  ms: {
    congrats: 'Tahniah!',
    youWord: 'Anda',
    andWord: 'dan',
    singleWonAmountMe: (n, a) => `Tahniah ${n}, anda menang ${a}!`,
    singleWonAmountOther: (n, a) => `${n} menang ${a}!`,
    multiWonAmount: (ns, a) => `${ns} masing-masing menang ${a}!`,
    singleWon: (n) => `Tahniah ${n}!`,
    multiWon: (ns) => `Tahniah kepada ${ns}!`,
    amountOnly: (a) => `Jumlah kemenangan ${a}!`,
    previewWinner: 'Pemenang',
  },
  vi: {
    congrats: 'Chúc mừng!',
    youWord: 'Bạn',
    andWord: 'và',
    singleWonAmountMe: (n, a) => `Chúc mừng ${n}, bạn đã thắng ${a}!`,
    singleWonAmountOther: (n, a) => `${n} đã thắng ${a}!`,
    multiWonAmount: (ns, a) => `${ns} mỗi người đã thắng ${a}!`,
    singleWon: (n) => `Chúc mừng ${n}!`,
    multiWon: (ns) => `Chúc mừng ${ns}!`,
    amountOnly: (a) => `Tiền thưởng ${a}!`,
    previewWinner: 'Người thắng',
  },
  th: {
    congrats: 'ยินดีด้วย!',
    youWord: 'คุณ',
    andWord: 'และ',
    singleWonAmountMe: (n, a) => `ยินดีด้วย ${n} คุณชนะรางวัล ${a}!`,
    singleWonAmountOther: (n, a) => `${n} ชนะรางวัล ${a}!`,
    multiWonAmount: (ns, a) => `${ns} ชนะรางวัลคนละ ${a}!`,
    singleWon: (n) => `ยินดีด้วย ${n}!`,
    multiWon: (ns) => `ยินดีด้วยกับ ${ns}!`,
    amountOnly: (a) => `ยอดรางวัล ${a}!`,
    previewWinner: 'ผู้ชนะ',
  },
  fil: {
    congrats: 'Binabati kita!',
    youWord: 'Ikaw',
    andWord: 'at',
    singleWonAmountMe: (n, a) => `Binabati kita ${n}, nanalo ka ng ${a}!`,
    singleWonAmountOther: (n, a) => `Nanalo si ${n} ng ${a}!`,
    multiWonAmount: (ns, a) => `Nanalo sina ${ns} ng tig-${a}!`,
    singleWon: (n) => `Binabati kita ${n}!`,
    multiWon: (ns) => `Binabati kita ${ns}!`,
    amountOnly: (a) => `Halagang napanalunan ${a}!`,
    previewWinner: 'Nanalo',
  },
  it: {
    congrats: 'Congratulazioni!',
    youWord: 'Tu',
    andWord: 'e',
    singleWonAmountMe: (n, a) => `Congratulazioni ${n}, hai vinto ${a}!`,
    singleWonAmountOther: (n, a) => `${n} ha vinto ${a}!`,
    multiWonAmount: (ns, a) => `${ns} hanno vinto ${a} ciascuno!`,
    singleWon: (n) => `Congratulazioni ${n}!`,
    multiWon: (ns) => `Congratulazioni a ${ns}!`,
    amountOnly: (a) => `Vincita di ${a}!`,
    previewWinner: 'Vincitore',
  },
  nl: {
    congrats: 'Gefeliciteerd!',
    youWord: 'Jij',
    andWord: 'en',
    singleWonAmountMe: (n, a) => `Gefeliciteerd ${n}, je hebt ${a} gewonnen!`,
    singleWonAmountOther: (n, a) => `${n} heeft ${a} gewonnen!`,
    multiWonAmount: (ns, a) => `${ns} hebben elk ${a} gewonnen!`,
    singleWon: (n) => `Gefeliciteerd ${n}!`,
    multiWon: (ns) => `Gefeliciteerd ${ns}!`,
    amountOnly: (a) => `Winstbedrag ${a}!`,
    previewWinner: 'Winnaar',
  },
  pl: {
    congrats: 'Gratulacje!',
    youWord: 'Ty',
    andWord: 'i',
    singleWonAmountMe: (n, a) => `Gratulacje ${n}, wygrałeś ${a}!`,
    singleWonAmountOther: (n, a) => `${n} wygrał ${a}!`,
    multiWonAmount: (ns, a) => `${ns} wygrali po ${a}!`,
    singleWon: (n) => `Gratulacje ${n}!`,
    multiWon: (ns) => `Gratulacje dla ${ns}!`,
    amountOnly: (a) => `Wygrana ${a}!`,
    previewWinner: 'Zwycięzca',
  },
  fa: {
    congrats: 'تبریک!',
    youWord: 'شما',
    andWord: 'و',
    singleWonAmountMe: (n, a) => `تبریک ${n}، شما ${a} برنده شدید!`,
    singleWonAmountOther: (n, a) => `${n} مبلغ ${a} برنده شد!`,
    multiWonAmount: (ns, a) => `${ns} هر کدام ${a} برنده شدند!`,
    singleWon: (n) => `تبریک ${n}!`,
    multiWon: (ns) => `تبریک به ${ns}!`,
    amountOnly: (a) => `مبلغ برد ${a}!`,
    previewWinner: 'برنده',
  },
  ta: {
    congrats: 'வாழ்த்துக்கள்!',
    youWord: 'நீங்கள்',
    andWord: 'மற்றும்',
    singleWonAmountMe: (n, a) => `வாழ்த்துக்கள் ${n}, ${a} வென்றீர்கள்!`,
    singleWonAmountOther: (n, a) => `${n} ${a} வென்றார்!`,
    multiWonAmount: (ns, a) => `${ns} ஒவ்வொருவரும் ${a} வென்றனர்!`,
    singleWon: (n) => `வாழ்த்துக்கள் ${n}!`,
    multiWon: (ns) => `${ns} வாழ்த்துக்கள்!`,
    amountOnly: (a) => `வெற்றித் தொகை ${a}!`,
    previewWinner: 'வெற்றியாளர்',
  },
  te: {
    congrats: 'అభినందనలు!',
    youWord: 'మీరు',
    andWord: 'మరియు',
    singleWonAmountMe: (n, a) => `అభినందనలు ${n}, మీరు ${a} గెలిచారు!`,
    singleWonAmountOther: (n, a) => `${n} ${a} గెలిచారు!`,
    multiWonAmount: (ns, a) => `${ns} ఒక్కొక్కరు ${a} గెలిచారు!`,
    singleWon: (n) => `అభినందనలు ${n}!`,
    multiWon: (ns) => `${ns}కు అభినందనలు!`,
    amountOnly: (a) => `గెలుపు మొత్తం ${a}!`,
    previewWinner: 'విజేత',
  },
  mr: {
    congrats: 'अभिनंदन!',
    youWord: 'तुम्ही',
    andWord: 'आणि',
    singleWonAmountMe: (n, a) => `अभिनंदन ${n}, तुम्ही ${a} जिंकले!`,
    singleWonAmountOther: (n, a) => `${n} यांनी ${a} जिंकले!`,
    multiWonAmount: (ns, a) => `${ns} यांनी प्रत्येकी ${a} जिंकले!`,
    singleWon: (n) => `अभिनंदन ${n}!`,
    multiWon: (ns) => `${ns} यांचे अभिनंदन!`,
    amountOnly: (a) => `जिंकलेली रक्कम ${a}!`,
    previewWinner: 'विजेता',
  },
  ne: {
    congrats: 'बधाई छ!',
    youWord: 'तपाईं',
    andWord: 'र',
    singleWonAmountMe: (n, a) => `बधाई छ ${n}, तपाईंले ${a} जित्नुभयो!`,
    singleWonAmountOther: (n, a) => `${n} ले ${a} जित्नुभयो!`,
    multiWonAmount: (ns, a) => `${ns} ले जनही ${a} जित्नुभयो!`,
    singleWon: (n) => `बधाई छ ${n}!`,
    multiWon: (ns) => `${ns} लाई बधाई छ!`,
    amountOnly: (a) => `जितेको रकम ${a}!`,
    previewWinner: 'विजेता',
  },
  si: {
    congrats: 'සුබ පැතුම්!',
    youWord: 'ඔබ',
    andWord: 'සහ',
    singleWonAmountMe: (n, a) => `සුබ පැතුම් ${n}, ඔබ ${a} දිනාගත්තා!`,
    singleWonAmountOther: (n, a) => `${n} ${a} දිනාගත්තා!`,
    multiWonAmount: (ns, a) => `${ns} එක් එක්කෙනා ${a} දිනාගත්තා!`,
    singleWon: (n) => `සුබ පැතුම් ${n}!`,
    multiWon: (ns) => `${ns} හට සුබ පැතුම්!`,
    amountOnly: (a) => `දිනුම් මුදල ${a}!`,
    previewWinner: 'ජයග්‍රාහකයා',
  },
  uk: {
    congrats: 'Вітаємо!',
    youWord: 'Ви',
    andWord: 'і',
    singleWonAmountMe: (n, a) => `Вітаємо, ${n}! Ви виграли ${a}!`,
    singleWonAmountOther: (n, a) => `${n} виграв ${a}!`,
    multiWonAmount: (ns, a) => `${ns} виграли по ${a}!`,
    singleWon: (n) => `Вітаємо, ${n}!`,
    multiWon: (ns) => `Вітаємо: ${ns}!`,
    amountOnly: (a) => `Сума виграшу ${a}!`,
    previewWinner: 'Переможець',
  },
  ro: {
    congrats: 'Felicitări!',
    youWord: 'Tu',
    andWord: 'și',
    singleWonAmountMe: (n, a) => `Felicitări ${n}, ai câștigat ${a}!`,
    singleWonAmountOther: (n, a) => `${n} a câștigat ${a}!`,
    multiWonAmount: (ns, a) => `${ns} au câștigat câte ${a}!`,
    singleWon: (n) => `Felicitări ${n}!`,
    multiWon: (ns) => `Felicitări ${ns}!`,
    amountOnly: (a) => `Suma câștigată ${a}!`,
    previewWinner: 'Câștigător',
  },
  he: {
    congrats: 'מזל טוב!',
    youWord: 'אתה',
    andWord: 'ו',
    singleWonAmountMe: (n, a) => `מזל טוב ${n}, זכית ב-${a}!`,
    singleWonAmountOther: (n, a) => `${n} זכה ב-${a}!`,
    multiWonAmount: (ns, a) => `${ns} זכו ב-${a} כל אחד!`,
    singleWon: (n) => `מזל טוב ${n}!`,
    multiWon: (ns) => `מזל טוב ל-${ns}!`,
    amountOnly: (a) => `סכום הזכייה ${a}!`,
    previewWinner: 'זוכה',
  },
  sw: {
    congrats: 'Hongera!',
    youWord: 'Wewe',
    andWord: 'na',
    singleWonAmountMe: (n, a) => `Hongera ${n}, umeshinda ${a}!`,
    singleWonAmountOther: (n, a) => `${n} ameshinda ${a}!`,
    multiWonAmount: (ns, a) => `${ns} wameshinda ${a} kila mmoja!`,
    singleWon: (n) => `Hongera ${n}!`,
    multiWon: (ns) => `Hongera ${ns}!`,
    amountOnly: (a) => `Kiasi cha ushindi ${a}!`,
    previewWinner: 'Mshindi',
  },
};

const LOCALIZED_CURRENCY_UNITS: Record<string, Record<string, { main: string; sub: string }>> = {
  bn: {
    USD: { main: 'ডলার', sub: 'সেন্ট' },
    BDT: { main: 'টাকা', sub: 'পয়সা' },
    EUR: { main: 'ইউরো', sub: 'সেন্ট' },
    GBP: { main: 'পাউন্ড', sub: 'পেন্স' },
    INR: { main: 'রুপি', sub: 'পয়সা' },
    BRL: { main: 'রিয়াল', sub: 'সেন্টাভোস' },
    RUB: { main: 'রুবল', sub: 'কোপেক' },
    USDT: { main: 'ইউএসডিটি', sub: 'সেন্ট' },
  },
  hi: {
    USD: { main: 'डॉलर', sub: 'सेंट' },
    BDT: { main: 'टका', sub: 'पैसा' },
    EUR: { main: 'यूरो', sub: 'सेंट' },
    GBP: { main: 'पाउंड', sub: 'पेंस' },
    INR: { main: 'रुपये', sub: 'पैसे' },
    BRL: { main: 'रियाल', sub: 'सेंटावो' },
    RUB: { main: 'रूबल', sub: 'कोपेक' },
    USDT: { main: 'यूएसडीटी', sub: 'सेंट' },
  },
  ur: {
    USD: { main: 'ڈالر', sub: 'سینٹ' },
    BDT: { main: 'ٹکہ', sub: 'پیسے' },
    EUR: { main: 'یورو', sub: 'سینٹ' },
    GBP: { main: 'پاؤنڈ', sub: 'پینس' },
    INR: { main: 'روپے', sub: 'پیسے' },
    USDT: { main: 'یو ایس ڈی ٹی', sub: 'سینٹ' },
  },
  ar: {
    USD: { main: 'دولار', sub: 'سنت' },
    BDT: { main: 'تاكا', sub: 'بيسة' },
    EUR: { main: 'يورو', sub: 'سنت' },
    GBP: { main: 'جنيه', sub: 'بنس' },
    INR: { main: 'روبية', sub: 'بيسة' },
    USDT: { main: 'تيثر', sub: 'سنت' },
  },
  es: {
    USD: { main: 'dólares', sub: 'centavos' },
    BDT: { main: 'takas', sub: 'paisa' },
    EUR: { main: 'euros', sub: 'céntimos' },
    GBP: { main: 'libras', sub: 'peniques' },
    INR: { main: 'rupias', sub: 'paisa' },
    BRL: { main: 'reales', sub: 'centavos' },
    RUB: { main: 'rublos', sub: 'kopeks' },
  },
  pt: {
    USD: { main: 'dólares', sub: 'centavos' },
    BDT: { main: 'takas', sub: 'paisa' },
    EUR: { main: 'euros', sub: 'cêntimos' },
    GBP: { main: 'libras', sub: 'pence' },
    INR: { main: 'rupias', sub: 'paisa' },
    BRL: { main: 'reais', sub: 'centavos' },
    RUB: { main: 'rublos', sub: 'copeques' },
  },
  fr: {
    USD: { main: 'dollars', sub: 'cents' },
    EUR: { main: 'euros', sub: 'centimes' },
    GBP: { main: 'livres', sub: 'pence' },
    INR: { main: 'roupies', sub: 'paisa' },
    BDT: { main: 'takas', sub: 'paisa' },
    BRL: { main: 'réaux', sub: 'centavos' },
    RUB: { main: 'roubles', sub: 'kopecks' },
  },
  de: {
    USD: { main: 'Dollar', sub: 'Cent' },
    EUR: { main: 'Euro', sub: 'Cent' },
    GBP: { main: 'Pfund', sub: 'Pence' },
    INR: { main: 'Rupien', sub: 'Paisa' },
    BDT: { main: 'Taka', sub: 'Paisa' },
    BRL: { main: 'Real', sub: 'Centavos' },
    RUB: { main: 'Rubel', sub: 'Kopeken' },
  },
  ru: {
    USD: { main: 'долларов', sub: 'центов' },
    EUR: { main: 'евро', sub: 'центов' },
    GBP: { main: 'фунтов', sub: 'пенсов' },
    INR: { main: 'рупий', sub: 'пайса' },
    BDT: { main: 'така', sub: 'пайса' },
    BRL: { main: 'реалов', sub: 'сентаво' },
    RUB: { main: 'рублей', sub: 'копеек' },
  },
  'zh-CN': {
    USD: { main: '美元', sub: '美分' },
    EUR: { main: '欧元', sub: '欧分' },
    GBP: { main: '英镑', sub: '便士' },
    INR: { main: '卢比', sub: '派萨' },
    BDT: { main: '塔卡', sub: '派萨' },
  },
  'zh-TW': {
    USD: { main: '美元', sub: '美分' },
    EUR: { main: '歐元', sub: '歐分' },
    GBP: { main: '英鎊', sub: '便士' },
    INR: { main: '盧比', sub: '派薩' },
    BDT: { main: '塔卡', sub: '派薩' },
  },
  ja: {
    USD: { main: 'ドル', sub: 'セント' },
    EUR: { main: 'ユーロ', sub: 'セント' },
    GBP: { main: 'ポンド', sub: 'ペンス' },
    INR: { main: 'ルピー', sub: 'パイサ' },
    BDT: { main: 'タカ', sub: 'パイサ' },
  },
  ko: {
    USD: { main: '달러', sub: '센트' },
    EUR: { main: '유로', sub: '센트' },
    GBP: { main: '파운드', sub: '펜스' },
    INR: { main: '루피', sub: '파이사' },
    BDT: { main: '타카', sub: '파이사' },
  },
  tr: {
    USD: { main: 'dolar', sub: 'sent' },
    EUR: { main: 'avro', sub: 'sent' },
    GBP: { main: 'sterlin', sub: 'peni' },
    INR: { main: 'rupi', sub: 'paisa' },
    BDT: { main: 'taka', sub: 'paisa' },
  },
  id: {
    USD: { main: 'dolar', sub: 'sen' },
    EUR: { main: 'euro', sub: 'sen' },
    GBP: { main: 'pound', sub: 'pence' },
    INR: { main: 'rupee', sub: 'paisa' },
    BDT: { main: 'taka', sub: 'paisa' },
  },
};

export function normalizeAnnouncementLang(langCode?: string): string {
  const clean = (langCode || 'en').trim().replace(/_/g, '-');
  if (!clean) return 'en';
  if (LEGACY_LANG_ALIAS[clean]) return LEGACY_LANG_ALIAS[clean];
  const lower = clean.toLowerCase();
  if (LEGACY_LANG_ALIAS[lower]) return LEGACY_LANG_ALIAS[lower];
  if (lower === 'zh-cn' || lower === 'zh-hans') return 'zh-CN';
  if (lower === 'zh-tw' || lower === 'zh-hant' || lower === 'zh-hk') return 'zh-TW';
  if (lower === 'pt-pt') return 'pt-PT';
  if (lower === 'pt-br') return 'pt-BR';
  if (lower === 'fr-ca') return 'fr-CA';
  if (lower === 'fa-af') return 'fa-AF';
  return clean;
}

export function getBcp47Candidates(langCode?: string): string[] {
  const norm = normalizeAnnouncementLang(langCode);
  const direct = PREFERRED_BCP47_CANDIDATES[norm];
  if (direct) return direct;
  const base = norm.split('-')[0].toLowerCase();
  const baseList = PREFERRED_BCP47_CANDIDATES[base];
  if (baseList) return [norm, ...baseList.filter((c) => c.toLowerCase() !== norm.toLowerCase())];
  if (norm.includes('-')) return [norm, base];
  return [norm];
}

export function getPrimaryBcp47(langCode?: string): string {
  return getBcp47Candidates(langCode)[0] || 'en-US';
}

function getTemplate(langCode: string): AnnouncementTemplate | null {
  const norm = normalizeAnnouncementLang(langCode);
  if (TEMPLATES[norm]) return TEMPLATES[norm];
  const base = norm.split('-')[0].toLowerCase();
  if (TEMPLATES[base]) return TEMPLATES[base];
  return null;
}

export function formatLocalizedSpokenAmount(minor: number, currency: string, langCode?: string): string {
  const safeMinor = Math.max(0, Math.round(minor));
  const whole = Math.floor(safeMinor / 100);
  const cents = safeMinor % 100;
  const curr = (currency || 'USD').toUpperCase();
  const norm = normalizeAnnouncementLang(langCode);
  const base = norm.split('-')[0].toLowerCase();

  const unitMap = LOCALIZED_CURRENCY_UNITS[norm] || LOCALIZED_CURRENCY_UNITS[base];
  const localizedUnit = unitMap?.[curr];
  if (localizedUnit) {
    const andWord = getTemplate(norm)?.andWord || 'and';
    return cents > 0
      ? `${whole} ${localizedUnit.main} ${andWord} ${cents} ${localizedUnit.sub}`
      : `${whole} ${localizedUnit.main}`;
  }

  // Default English unit names when English is active
  if (base === 'en') {
    const enUnits: Record<string, { singular: string; plural: string; sub: string }> = {
      USD: { singular: 'dollar', plural: 'dollars', sub: 'cents' },
      BDT: { singular: 'taka', plural: 'taka', sub: 'paisa' },
      EUR: { singular: 'euro', plural: 'euros', sub: 'cents' },
      GBP: { singular: 'pound', plural: 'pounds', sub: 'pence' },
      INR: { singular: 'rupee', plural: 'rupees', sub: 'paisa' },
      BRL: { singular: 'real', plural: 'reais', sub: 'centavos' },
      RUB: { singular: 'ruble', plural: 'rubles', sub: 'kopeks' },
    };
    const u = enUnits[curr];
    if (u) {
      const mainPart = `${whole} ${whole === 1 ? u.singular : u.plural}`;
      return cents > 0 ? `${mainPart} and ${cents} ${u.sub}` : mainPart;
    }
  }

  // Clean universal numeric + currency code fallback for any other language
  return cents > 0 ? `${whole}.${String(cents).padStart(2, '0')} ${curr}` : `${whole} ${curr}`;
}

export function buildLocalizedAnnouncementPhrase(input: AnnouncementPhraseInput): string {
  const norm = normalizeAnnouncementLang(input.langCode);
  const tpl = getTemplate(norm);
  const cleanAmt = input.amountText ? input.amountText.trim() : '';
  const hasMultiple = Array.isArray(input.winnerNamesList) && input.winnerNamesList.length > 1;
  const andWord = tpl?.andWord || '&';

  const joinNames = (rawNames: string[]): string => {
    const names = rawNames.map((n) => n.trim()).filter(Boolean);
    if (names.length <= 2) return names.join(` ${andWord} `);
    return `${names.slice(0, -1).join(', ')} ${andWord} ${names[names.length - 1]}`;
  };

  if (!tpl) {
    // Universal language-neutral announcement so rare languages never read forced English words
    if (hasMultiple) {
      const spokenNames = joinNames(input.winnerNamesList || []);
      return cleanAmt ? `${spokenNames} — ${cleanAmt}!` : `${spokenNames}!`;
    }
    const target = input.winnerName && input.winnerName !== 'YOU' ? input.winnerName.trim() : '';
    if (target && cleanAmt) return `${target} — ${cleanAmt}!`;
    if (target) return `${target}!`;
    if (cleanAmt) return `${cleanAmt}!`;
    return '!';
  }

  if (hasMultiple) {
    const spokenNames = joinNames(input.winnerNamesList || []);
    return cleanAmt ? tpl.multiWonAmount(spokenNames, cleanAmt) : tpl.multiWon(spokenNames);
  }

  if (input.isMe) {
    const safeMe =
      input.winnerName && input.winnerName !== 'YOU' ? input.winnerName.trim() : tpl.youWord;
    return cleanAmt ? tpl.singleWonAmountMe(safeMe, cleanAmt) : tpl.singleWon(safeMe);
  }

  if (input.winnerName) {
    const spokenWinner = input.winnerName.trim();
    return cleanAmt ? tpl.singleWonAmountOther(spokenWinner, cleanAmt) : tpl.singleWon(spokenWinner);
  }

  if (cleanAmt) return tpl.amountOnly(cleanAmt);
  return tpl.congrats;
}

export function getPreviewWinnerLabel(langCode?: string): string {
  const tpl = getTemplate(normalizeAnnouncementLang(langCode));
  return tpl?.previewWinner || 'Winner';
}

function voiceMatchesLanguage(voice: SpeechSynthesisVoice, langCode: string): number {
  const vLang = (voice.lang || '').replace(/_/g, '-').toLowerCase();
  const candidates = getBcp47Candidates(langCode).map((c) => c.toLowerCase());
  const norm = normalizeAnnouncementLang(langCode).toLowerCase();
  const base = norm.split('-')[0];
  const vBase = vLang.split('-')[0];

  let score = 0;
  const exactIdx = candidates.indexOf(vLang);
  if (exactIdx >= 0) {
    score = 100 - exactIdx * 5;
  } else if (vLang === norm) {
    score = 95;
  } else if (vBase === base) {
    score = 60;
  } else if (base === 'fil' && vBase === 'tl') {
    score = 58;
  } else if (base === 'he' && vBase === 'iw') {
    score = 58;
  } else if (base === 'nb' && vBase === 'no') {
    score = 58;
  } else {
    return 0;
  }

  if (/(google|natural|neural|online|enhanced|premium|samantha|victoria|serena|aria|jenny|nabanita|tanishaa|pradeep|swara|madhur)/i.test(voice.name)) {
    score += 12;
  }
  if (!voice.localService) {
    score += 4;
  }
  return score;
}

export function getVoicesForLanguage(langCode: string): SpeechSynthesisVoice[] {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return [];
  const voices = window.speechSynthesis.getVoices();
  return voices
    .map((voice) => ({ voice, score: voiceMatchesLanguage(voice, langCode) }))
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((item) => item.voice);
}

export function resolveBestVoiceForLanguage(
  langCode: string,
  preferredVoiceURI?: string
): { voice: SpeechSynthesisVoice | null; bcp47: string; exactMatch: boolean } {
  const bcp47 = getPrimaryBcp47(langCode);
  const matching = getVoicesForLanguage(langCode);

  if (preferredVoiceURI) {
    const chosen = matching.find((v) => v.voiceURI === preferredVoiceURI || v.name === preferredVoiceURI);
    if (chosen) {
      return { voice: chosen, bcp47: chosen.lang || bcp47, exactMatch: true };
    }
  }

  if (matching.length > 0) {
    return { voice: matching[0], bcp47: matching[0].lang || bcp47, exactMatch: true };
  }

  // Never fall back to an English voice when the user selected a non-English language.
  // Passing the target BCP-47 lang lets the browser/OS route to its native cloud/system voice.
  return { voice: null, bcp47, exactMatch: false };
}

let voicesWarmListenerAttached = false;
export function ensureSpeechVoicesWarmed(): void {
  if (voicesWarmListenerAttached || typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return;
  }
  voicesWarmListenerAttached = true;
  try {
    window.speechSynthesis.getVoices();
    window.speechSynthesis.addEventListener?.('voiceschanged', () => {
      window.dispatchEvent(new CustomEvent('ep-speech-voices-changed'));
    });
  } catch {
    // ignore speech init issues
  }
}
