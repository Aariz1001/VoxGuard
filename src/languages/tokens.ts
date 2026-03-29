/**
 * Multilingual backchannel token sets.
 *
 * Each language exports its own token list and continuation markers.
 * Use with IntentGateConfig.customBackchannelTokens or
 * RuleBasedClassifier's extraTokens config.
 *
 * These are common acknowledgment/backchannel words that typically
 * don't indicate the speaker wants to take the floor.
 */

export interface LanguageTokenSet {
  /** ISO 639-1 language code */
  code: string;
  /** Language name */
  name: string;
  /** Backchannel tokens */
  tokens: string[];
  /** Continuation markers that signal a turn-take */
  continuationMarkers: string[];
}

// ─── Arabic ───
export const ARABIC: LanguageTokenSet = {
  code: "ar",
  name: "Arabic",
  tokens: [
    "اوكي", "اوك", "تمام", "ماشي",
    "ايوا", "اه", "نعم", "لا",
    "صح", "اكيد", "طبعا",
    "يعني", "هه", "اها",
    "حلو", "زين", "خلاص",
  ],
  continuationMarkers: [
    "بس", "لكن", "هسه", "الحين",
    "شو", "ايش", "ليش", "كيف",
    "استنى", "انتظر", "اسمع",
    "انا", "عندي", "ابي", "اريد",
  ],
};

// ─── Spanish ───
export const SPANISH: LanguageTokenSet = {
  code: "es",
  name: "Spanish",
  tokens: [
    "ok", "vale", "bueno", "bien",
    "sí", "si", "no", "ya",
    "ajá", "aja", "mhm", "mm",
    "claro", "exacto", "correcto",
    "dale", "órale", "orale",
    "perfecto", "genial", "de acuerdo",
    "entiendo", "ya veo",
    "verdad", "ah", "oh",
  ],
  continuationMarkers: [
    "pero", "sin embargo", "aunque",
    "ahora", "entonces", "bueno pero",
    "qué", "cómo", "por qué",
    "espera", "escucha", "mira",
    "yo creo", "yo pienso", "necesito",
    "y", "también", "además",
  ],
};

// ─── French ───
export const FRENCH: LanguageTokenSet = {
  code: "fr",
  name: "French",
  tokens: [
    "ok", "d'accord", "oui", "non",
    "ouais", "mouais", "mm", "mhm",
    "ah", "oh", "bien", "bon",
    "exactement", "voilà", "c'est ça",
    "entendu", "compris", "parfait",
    "super", "génial", "cool",
    "ah oui", "ah bon", "je vois",
  ],
  continuationMarkers: [
    "mais", "cependant", "pourtant",
    "maintenant", "alors", "donc",
    "qu'est-ce", "comment", "pourquoi",
    "attends", "écoute", "regarde",
    "je pense", "je veux", "il faut",
    "et", "aussi", "en fait",
  ],
};

// ─── German ───
export const GERMAN: LanguageTokenSet = {
  code: "de",
  name: "German",
  tokens: [
    "ok", "ja", "nein", "nee",
    "genau", "stimmt", "richtig",
    "mhm", "mm", "aha", "ah so",
    "gut", "alles klar", "klar",
    "super", "toll", "prima",
    "verstehe", "ich verstehe",
    "na ja", "tja",
  ],
  continuationMarkers: [
    "aber", "jedoch", "allerdings",
    "jetzt", "also", "nun",
    "was", "wie", "warum", "wieso",
    "warte", "moment", "hör mal",
    "ich denke", "ich will", "ich brauche",
    "und", "auch", "eigentlich",
  ],
};

// ─── Japanese ───
export const JAPANESE: LanguageTokenSet = {
  code: "ja",
  name: "Japanese",
  tokens: [
    "はい", "うん", "ええ",
    "そう", "そうそう", "そうですね",
    "なるほど", "ふーん", "へえ",
    "あー", "ああ", "おお",
    "分かりました", "了解",
    "いいね", "すごい",
    "マジ", "ほんと",
  ],
  continuationMarkers: [
    "でも", "けど", "しかし",
    "あの", "ちょっと", "待って",
    "それで", "じゃあ", "では",
    "何", "どう", "なぜ",
    "私は", "僕は", "実は",
  ],
};

// ─── Korean ───
export const KOREAN: LanguageTokenSet = {
  code: "ko",
  name: "Korean",
  tokens: [
    "네", "예", "응", "어",
    "아", "오", "음", "흠",
    "맞아", "맞아요", "그래", "그래요",
    "알겠어", "알겠습니다",
    "좋아", "좋아요",
    "진짜", "정말",
  ],
  continuationMarkers: [
    "근데", "그런데", "하지만",
    "지금", "그래서", "그러면",
    "뭐", "어떻게", "왜",
    "잠깐", "잠시만", "들어봐",
    "나는", "제가", "사실",
  ],
};

// ─── Hindi ───
export const HINDI: LanguageTokenSet = {
  code: "hi",
  name: "Hindi",
  tokens: [
    "हां", "हाँ", "जी", "जी हां",
    "नहीं", "ना",
    "ठीक", "ठीक है", "अच्छा",
    "हम्म", "ओके",
    "सही", "बिल्कुल", "पक्का",
    "समझ गया", "समझ गयी",
    "वाह", "बढ़िया",
  ],
  continuationMarkers: [
    "लेकिन", "पर", "मगर",
    "अब", "तो", "फिर",
    "क्या", "कैसे", "क्यों",
    "रुको", "सुनो", "देखो",
    "मुझे", "मैं", "असल में",
  ],
};

// ─── Chinese (Mandarin) ───
export const CHINESE: LanguageTokenSet = {
  code: "zh",
  name: "Chinese (Mandarin)",
  tokens: [
    "嗯", "啊", "哦", "哈",
    "好", "好的", "行", "行吧",
    "是", "是的", "对", "对对",
    "了解", "明白", "知道了",
    "可以", "没问题",
    "真的吗", "哇",
  ],
  continuationMarkers: [
    "但是", "可是", "不过",
    "现在", "那", "所以",
    "什么", "怎么", "为什么",
    "等等", "你听", "你看",
    "我觉得", "我想", "我需要",
    "还有", "而且", "其实",
  ],
};

// ─── Portuguese ───
export const PORTUGUESE: LanguageTokenSet = {
  code: "pt",
  name: "Portuguese",
  tokens: [
    "ok", "tá", "tá bom", "certo",
    "sim", "não", "é",
    "uhum", "mhm", "aham",
    "pois", "pois é", "exato",
    "beleza", "legal", "massa",
    "entendi", "compreendo",
    "verdade", "ah", "nossa",
  ],
  continuationMarkers: [
    "mas", "porém", "entretanto",
    "agora", "então", "bom mas",
    "o que", "como", "por que",
    "espera", "escuta", "olha",
    "eu acho", "eu quero", "preciso",
    "e", "também", "na verdade",
  ],
};

// ─── Urdu ───
export const URDU: LanguageTokenSet = {
  code: "ur",
  name: "Urdu",
  tokens: [
    "جی", "جی ہاں", "ہاں", "نہیں",
    "ٹھیک ہے", "اچھا", "بالکل",
    "ہمم", "اوکے",
    "صحیح", "سمجھ گیا", "سمجھ گئی",
    "واہ", "بہت اچھا",
  ],
  continuationMarkers: [
    "لیکن", "مگر", "پر",
    "اب", "تو", "پھر",
    "کیا", "کیسے", "کیوں",
    "رکو", "سنو", "دیکھو",
    "مجھے", "میں", "اصل میں",
  ],
};

// ─── Aggregate ───

/** All available language token sets */
export const ALL_LANGUAGES: LanguageTokenSet[] = [
  ARABIC,
  SPANISH,
  FRENCH,
  GERMAN,
  JAPANESE,
  KOREAN,
  HINDI,
  CHINESE,
  PORTUGUESE,
  URDU,
];

/**
 * Get a merged set of tokens for multiple languages.
 * Useful for multilingual environments.
 */
export function getMultilingualTokens(languageCodes: string[]): {
  tokens: string[];
  continuationMarkers: string[];
} {
  const codes = new Set(languageCodes.map((c) => c.toLowerCase()));
  const tokens: string[] = [];
  const markers: string[] = [];

  for (const lang of ALL_LANGUAGES) {
    if (codes.has(lang.code)) {
      tokens.push(...lang.tokens);
      markers.push(...lang.continuationMarkers);
    }
  }

  return {
    tokens: [...new Set(tokens)],
    continuationMarkers: [...new Set(markers)],
  };
}

/**
 * Get all tokens from all languages combined.
 */
export function getAllMultilingualTokens(): {
  tokens: string[];
  continuationMarkers: string[];
} {
  return getMultilingualTokens(ALL_LANGUAGES.map((l) => l.code));
}
