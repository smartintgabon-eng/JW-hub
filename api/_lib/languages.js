export const SUPPORTED_LANGUAGES = [
  // 15 most spoken / widely known world languages
  { code: 'fr', nativeName: 'Français', labelFr: 'Français', region: 'Monde', group: 'world', dir: 'ltr', instructionName: 'Français (French)', jwLang: 'fr' },
  { code: 'en', nativeName: 'English', labelFr: 'Anglais', region: 'Monde', group: 'world', dir: 'ltr', instructionName: 'English (Anglais)', jwLang: 'en' },
  { code: 'es', nativeName: 'Español', labelFr: 'Espagnol', region: 'Monde', group: 'world', dir: 'ltr', instructionName: 'Español (Espagnol / Spanish)', jwLang: 'es' },
  { code: 'zh', nativeName: '中文', labelFr: 'Chinois mandarin', region: 'Asie', group: 'world', dir: 'ltr', instructionName: '中文 (Mandarin Chinese / Chinois mandarin)', jwLang: 'en' },
  { code: 'hi', nativeName: 'हिन्दी', labelFr: 'Hindi', region: 'Asie du Sud', group: 'world', dir: 'ltr', instructionName: 'हिन्दी (Hindi)', jwLang: 'en' },
  { code: 'ar', nativeName: 'العربية', labelFr: 'Arabe', region: 'MENA', group: 'world', dir: 'rtl', instructionName: 'العربية (Arabic / Arabe standard moderne)', jwLang: 'en' },
  { code: 'bn', nativeName: 'বাংলা', labelFr: 'Bengali', region: 'Asie du Sud', group: 'world', dir: 'ltr', instructionName: 'বাংলা (Bengali)', jwLang: 'en' },
  { code: 'pt', nativeName: 'Português', labelFr: 'Portugais', region: 'Monde', group: 'world', dir: 'ltr', instructionName: 'Português (Portugais / Portuguese)', jwLang: 'en' },
  { code: 'ru', nativeName: 'Русский', labelFr: 'Russe', region: 'Europe / Asie', group: 'world', dir: 'ltr', instructionName: 'Русский (Russian / Russe)', jwLang: 'en' },
  { code: 'ja', nativeName: '日本語', labelFr: 'Japonais', region: 'Asie de l’Est', group: 'world', dir: 'ltr', instructionName: '日本語 (Japanese / Japonais)', jwLang: 'en' },
  { code: 'de', nativeName: 'Deutsch', labelFr: 'Allemand', region: 'Europe', group: 'world', dir: 'ltr', instructionName: 'Deutsch (German / Allemand)', jwLang: 'en' },
  { code: 'ko', nativeName: '한국어', labelFr: 'Coréen', region: 'Asie de l’Est', group: 'world', dir: 'ltr', instructionName: '한국어 (Korean / Coréen)', jwLang: 'en' },
  { code: 'tr', nativeName: 'Türkçe', labelFr: 'Turc', region: 'Turquie', group: 'world', dir: 'ltr', instructionName: 'Türkçe (Turkish / Turc)', jwLang: 'en' },
  { code: 'it', nativeName: 'Italiano', labelFr: 'Italien', region: 'Europe', group: 'world', dir: 'ltr', instructionName: 'Italiano (Italian / Italien)', jwLang: 'en' },
  { code: 'ur', nativeName: 'اردو', labelFr: 'Ourdou', region: 'Asie du Sud', group: 'world', dir: 'rtl', instructionName: 'اردو (Urdu / Ourdou)', jwLang: 'en' },

  // 8 African traditional languages (Gabon, Nigeria & Central/East Africa)
  { code: 'ig', nativeName: 'Igbo', labelFr: 'Igbo', region: 'Nigeria', group: 'african', dir: 'ltr', instructionName: 'Igbo (Nigeria)', jwLang: 'en' },
  { code: 'yo', nativeName: 'Yorùbá', labelFr: 'Yoruba', region: 'Nigeria', group: 'african', dir: 'ltr', instructionName: 'Yorùbá (Yoruba / Nigeria)', jwLang: 'en' },
  { code: 'ha', nativeName: 'Hausa', labelFr: 'Haoussa', region: 'Nigeria / Niger', group: 'african', dir: 'ltr', instructionName: 'Hausa (Haoussa / Nigeria)', jwLang: 'en' },
  { code: 'sw', nativeName: 'Kiswahili', labelFr: 'Swahili', region: 'Afrique de l’Est & centrale', group: 'african', dir: 'ltr', instructionName: 'Kiswahili (Swahili)', jwLang: 'en' },
  { code: 'ln', nativeName: 'Lingála', labelFr: 'Lingala', region: 'Congo / RDC / Gabon', group: 'african', dir: 'ltr', instructionName: 'Lingála (Lingala)', jwLang: 'fr' },
  { code: 'fan', nativeName: 'Fang', labelFr: 'Fang', region: 'Gabon / Cameroun / Guinée éq.', group: 'african', dir: 'ltr', instructionName: 'Fang (langue traditionnelle du Gabon / Cameroun / Guinée équatoriale)', jwLang: 'fr' },
  { code: 'mye', nativeName: 'Myènè', labelFr: 'Myènè', region: 'Gabon', group: 'african', dir: 'ltr', instructionName: 'Myènè (Myene, langue traditionnelle du Gabon)', jwLang: 'fr' },
  { code: 'puu', nativeName: 'Punu', labelFr: 'Punu', region: 'Gabon', group: 'african', dir: 'ltr', instructionName: 'Punu (Yipunu, langue traditionnelle du Gabon)', jwLang: 'fr' },
];

export const VALID_LANGUAGE_CODES = new Set(SUPPORTED_LANGUAGES.map((l) => l.code));

export function normalizeLanguageCode(input = 'fr') {
  const code = String(input || 'fr').trim().toLowerCase();
  if (VALID_LANGUAGE_CODES.has(code)) return code;
  const base = code.split(/[-_]/)[0];
  if (VALID_LANGUAGE_CODES.has(base)) return base;
  return 'fr';
}

export function getLanguageMetaServer(input = 'fr') {
  const code = normalizeLanguageCode(input);
  return SUPPORTED_LANGUAGES.find((l) => l.code === code) || SUPPORTED_LANGUAGES[0];
}

export function buildLanguageEnforcementDirective(input = 'fr') {
  const meta = getLanguageMetaServer(input);
  return `IMPORTANT — LANGUE DE SORTIE OBLIGATOIRE : Rédige 100 % de ta réponse (tous les titres, sous-titres, questions, réponses, extraits expliqués, commentaires, tableaux, introductions et conclusions de discours, formules de cantiques, boutons/étiquettes éventuelles) exclusivement en **${meta.instructionName}**. Si les sources sont dans une autre langue, traduis fidèlement leur sens et les citations dans **${meta.instructionName}** tout en conservant intacts les URLs, liens Markdown, images \`![alt](url)\` et numéros de cantiques/versets.`;
}
