export type AppLanguage =
  | 'fr' | 'en' | 'es' | 'zh' | 'hi' | 'ar' | 'bn' | 'pt' | 'ru' | 'ja' | 'de' | 'ko' | 'tr' | 'it' | 'ur'
  | 'ig' | 'yo' | 'ha' | 'sw' | 'ln' | 'fan' | 'mye' | 'puu';

export interface LanguageMeta {
  code: AppLanguage;
  nativeName: string;
  labelFr: string;
  region: string;
  group: 'world' | 'african';
  dir: 'ltr' | 'rtl';
  instructionName: string;
  jwLang: 'fr' | 'en' | 'es';
}

export const SUPPORTED_LANGUAGES: LanguageMeta[] = [
  // 15 langues les plus parlées et connues au monde
  { code: 'fr', nativeName: 'Français', labelFr: 'Français', region: 'Monde', group: 'world', dir: 'ltr', instructionName: 'Français (French)', jwLang: 'fr' },
  { code: 'en', nativeName: 'English', labelFr: 'Anglais', region: 'Monde', group: 'world', dir: 'ltr', instructionName: 'English (Anglais)', jwLang: 'en' },
  { code: 'es', nativeName: 'Español', labelFr: 'Espagnol', region: 'Monde', group: 'world', dir: 'ltr', instructionName: 'Español (Espagnol)', jwLang: 'es' },
  { code: 'zh', nativeName: '中文', labelFr: 'Chinois mandarin', region: 'Asie', group: 'world', dir: 'ltr', instructionName: '中文 (Mandarin Chinese)', jwLang: 'en' },
  { code: 'hi', nativeName: 'हिन्दी', labelFr: 'Hindi', region: 'Asie du Sud', group: 'world', dir: 'ltr', instructionName: 'हिन्दी (Hindi)', jwLang: 'en' },
  { code: 'ar', nativeName: 'العربية', labelFr: 'Arabe', region: 'Moyen-Orient / Afrique du Nord', group: 'world', dir: 'rtl', instructionName: 'العربية (Arabic)', jwLang: 'en' },
  { code: 'bn', nativeName: 'বাংলা', labelFr: 'Bengali', region: 'Asie du Sud', group: 'world', dir: 'ltr', instructionName: 'বাংলা (Bengali)', jwLang: 'en' },
  { code: 'pt', nativeName: 'Português', labelFr: 'Portugais', region: 'Monde', group: 'world', dir: 'ltr', instructionName: 'Português (Portuguese)', jwLang: 'en' },
  { code: 'ru', nativeName: 'Русский', labelFr: 'Russe', region: 'Europe / Asie', group: 'world', dir: 'ltr', instructionName: 'Русский (Russian)', jwLang: 'en' },
  { code: 'ja', nativeName: '日本語', labelFr: 'Japonais', region: 'Asie de l’Est', group: 'world', dir: 'ltr', instructionName: '日本語 (Japanese)', jwLang: 'en' },
  { code: 'de', nativeName: 'Deutsch', labelFr: 'Allemand', region: 'Europe', group: 'world', dir: 'ltr', instructionName: 'Deutsch (German)', jwLang: 'en' },
  { code: 'ko', nativeName: '한국어', labelFr: 'Coréen', region: 'Asie de l’Est', group: 'world', dir: 'ltr', instructionName: '한국어 (Korean)', jwLang: 'en' },
  { code: 'tr', nativeName: 'Türkçe', labelFr: 'Turc', region: 'Turquie', group: 'world', dir: 'ltr', instructionName: 'Türkçe (Turkish)', jwLang: 'en' },
  { code: 'it', nativeName: 'Italiano', labelFr: 'Italien', region: 'Europe', group: 'world', dir: 'ltr', instructionName: 'Italiano (Italian)', jwLang: 'en' },
  { code: 'ur', nativeName: 'اردو', labelFr: 'Ourdou', region: 'Asie du Sud', group: 'world', dir: 'rtl', instructionName: 'اردو (Urdu)', jwLang: 'en' },

  // 8 langues africaines traditionnelles (Gabon, Nigeria & région)
  { code: 'ig', nativeName: 'Igbo', labelFr: 'Igbo', region: 'Nigeria', group: 'african', dir: 'ltr', instructionName: 'Igbo (Nigeria)', jwLang: 'en' },
  { code: 'yo', nativeName: 'Yorùbá', labelFr: 'Yoruba', region: 'Nigeria', group: 'african', dir: 'ltr', instructionName: 'Yorùbá (Yoruba)', jwLang: 'en' },
  { code: 'ha', nativeName: 'Hausa', labelFr: 'Haoussa', region: 'Nigeria / Niger', group: 'african', dir: 'ltr', instructionName: 'Hausa (Haoussa)', jwLang: 'en' },
  { code: 'sw', nativeName: 'Kiswahili', labelFr: 'Swahili', region: 'Afrique de l’Est & centrale', group: 'african', dir: 'ltr', instructionName: 'Kiswahili (Swahili)', jwLang: 'en' },
  { code: 'ln', nativeName: 'Lingála', labelFr: 'Lingala', region: 'Congo / RDC / Gabon', group: 'african', dir: 'ltr', instructionName: 'Lingála (Lingala)', jwLang: 'fr' },
  { code: 'fan', nativeName: 'Fang', labelFr: 'Fang', region: 'Gabon / Cameroun / Guinée éq.', group: 'african', dir: 'ltr', instructionName: 'Fang (Gabon)', jwLang: 'fr' },
  { code: 'mye', nativeName: 'Myènè', labelFr: 'Myènè', region: 'Gabon', group: 'african', dir: 'ltr', instructionName: 'Myènè (Gabon)', jwLang: 'fr' },
  { code: 'puu', nativeName: 'Punu', labelFr: 'Punu', region: 'Gabon', group: 'african', dir: 'ltr', instructionName: 'Punu (Yipunu, Gabon)', jwLang: 'fr' },
];

export const VALID_LANGUAGE_CODES = new Set<string>(SUPPORTED_LANGUAGES.map((l) => l.code));

export function isSupportedLanguage(code: unknown): code is AppLanguage {
  return typeof code === 'string' && VALID_LANGUAGE_CODES.has(code);
}

export function normalizeLanguageCode(input: unknown): AppLanguage {
  const raw = String(input || '').trim().toLowerCase();
  if (VALID_LANGUAGE_CODES.has(raw)) return raw as AppLanguage;
  const base = raw.split(/[-_]/)[0];
  if (VALID_LANGUAGE_CODES.has(base)) return base as AppLanguage;
  return 'fr';
}

export function getLanguageMeta(code: unknown): LanguageMeta {
  const norm = normalizeLanguageCode(code);
  return SUPPORTED_LANGUAGES.find((l) => l.code === norm) || SUPPORTED_LANGUAGES[0];
}

export function detectUserLanguage(): AppLanguage {
  if (typeof navigator === 'undefined') return 'fr';
  try {
    const candidates = [
      ...(Array.isArray(navigator.languages) ? navigator.languages : []),
      navigator.language,
    ].filter(Boolean);

    for (const cand of candidates) {
      const lower = String(cand).trim().toLowerCase();
      if (VALID_LANGUAGE_CODES.has(lower)) return lower as AppLanguage;
      const base = lower.split(/[-_]/)[0];
      if (VALID_LANGUAGE_CODES.has(base)) return base as AppLanguage;
    }
  } catch {
    // Ignore browser API errors
  }
  return 'fr';
}
