import axios from 'axios';
import * as cheerio from 'cheerio';
import {
  getAiClient,
  PRIMARY_FLASH_MODEL,
  FALLBACK_FLASH_MODEL,
  SECONDARY_FALLBACK_FLASH_MODEL,
  buildModelConfig,
  withRetryAndFallback,
  getCachedValue,
  setCachedValue,
  getSafeProxyHttpStatus,
  formatGeminiUserError,
} from './_lib/geminiClient.js';
import {
  getSiteConfig,
  buildJwSearchUrl,
  searchAndScrapeJW,
  scrapeSingleUrl,
  cleanArticleTitle,
} from './_lib/jwScraper.js';
import {
  normalizeLanguageCode,
  getLanguageMetaServer,
  buildLanguageEnforcementDirective,
} from './_lib/languages.js';

export const maxDuration = 60;

// Keep total server execution comfortably below Vercel serverless timeout
const TOTAL_WALL_BUDGET_MS = 46000;
const STAGE1_SCRAPE_TIMEOUT_MS = 9500;
const STAGE1_RESEARCH_TIMEOUT_MS = 18000;
const HUB_CACHE_TTL_SECONDS = 1800; // 30 min cache for official hub samples

const PLATFORM_CONFIG = {
  whatsapp: {
    name: 'WhatsApp (statut texte)',
    hardLimit: 700,
    targetMin: 340,
    targetMax: 630,
    emojiWeight: 1,
    allowQuote: false,
    styleNote:
      'Statut texte clair et sobre, structuré en 2 à 3 courts paragraphes faciles à lire sur téléphone. Pas d’émoji forcé (0 ou 1 maximum si vraiment utile).',
  },
  facebook: {
    name: 'Facebook (publication)',
    hardLimit: 63206,
    targetMin: 550,
    targetMax: 1200,
    emojiWeight: 1,
    allowQuote: true,
    styleNote:
      'Publication posée et agréable à lire. Les deux premières phrases doivent poser clairement le sujet concret avant la coupure « Voir plus » (~477 caractères). Développe ensuite une explication calme et logique avec un ou deux versets bibliques expliqués simplement et une conclusion ouverte.',
  },
  instagram: {
    name: 'Instagram (légende)',
    hardLimit: 2200,
    targetMin: 450,
    targetMax: 1150,
    emojiWeight: 1,
    maxHashtags: 5,
    allowQuote: true,
    styleNote:
      'Première phrase concrète et directe (visible dans les 120 premiers caractères), paragraphes courts et sobres, ton humain et crédible. Hashtags facultatifs (0 à 3 sobres recommandés, jamais plus de 5).',
  },
  x: {
    name: 'X (post standard)',
    hardLimit: 280,
    targetMin: 165,
    targetMax: 262,
    emojiWeight: 2,
    allowQuote: false,
    styleNote:
      'Message net, crédible et précis (strictement ≤ 262 caractères pondérés, les émojis comptant pour 2). Une observation concrète, un verset biblique juste et une conclusion simple. Aucun slogan ni remplissage.',
  },
  telegram: {
    name: 'Telegram (message)',
    hardLimit: 4096,
    targetMin: 650,
    targetMax: 1550,
    emojiWeight: 1,
    allowQuote: true,
    styleNote:
      'Texte structuré à la manière d’un court article de la rubrique « Questions bibliques » ou « Divers » : constat factuel, explication mesurée, verset(s) biblique(s) exacts expliqués simplement, et réflexion finale calme.',
  },
  threads: {
    name: 'Threads (publication)',
    hardLimit: 500,
    targetMin: 250,
    targetMax: 465,
    emojiWeight: 1,
    allowQuote: false,
    styleNote:
      'Remarque simple, réfléchie et naturelle (≤ 465 caractères), comme une pensée partagée posément : un constat réel, un éclairage biblique précis et une phrase de fin mesurée.',
  },
  linkedin: {
    name: 'LinkedIn (publication)',
    hardLimit: 3000,
    targetMin: 550,
    targetMax: 1350,
    emojiWeight: 1,
    allowQuote: true,
    styleNote:
      'Ton sobre, adulte, réfléchi et respectueux, adapté à des collègues ou lecteurs exigeants. Ouverture concrète dans les 140 premiers caractères, analyse équilibrée, référence biblique présentée comme source de sagesse pratique et conclusion mesurée.',
  },
  sms: {
    name: 'SMS (message texte)',
    hardLimit: 160,
    targetMin: 90,
    targetMax: 152,
    emojiWeight: 1,
    isSms: true,
    allowQuote: false,
    styleNote:
      'Message direct, humain et chaleureux (≤ 152 caractères, sans émoji ni hashtag). Une pensée simple appuyée sur un verset bref ou un principe biblique exact.',
  },
  phone: {
    name: 'Appel téléphonique (texte oral prêt à lire)',
    hardLimit: 2400,
    targetMin: 820,
    targetMax: 1620,
    emojiWeight: 1,
    isPhone: true,
    allowQuote: false,
    styleNote:
      'Conversation téléphonique réaliste et naturelle (~1 min 30 à 2 min 30 à voix haute), sans émoji ni hashtag ni formule théâtrale. Salutation simple et polie qui respecte le temps de la personne, raison claire de l’appel, constat concret, un ou deux versets bibliques lus et commentés simplement, puis conclusion ouverte et respectueuse.',
  },
};

const VALID_CRITERIA = new Set([
  'latest_news',
  'country_news',
  'world_news',
  'big_questions',
  'events',
  'custom_topic',
  'auto',
]);

const BANNED_STYLE_NOTES = `TOURNURES INTERDITES (donnent un air artificiel, forcé ou risible) :
- Jamais d’ouvertures toutes faites comme : « Dans un monde en perpétuelle évolution », « À une époque où », « Force est de constater », « Il est fascinant de voir », « Imaginez un instant », « Prenez un moment pour réfléchir », « Chers amis », « Bonjour à tous et à toutes ».
- Jamais de conclusions mécaniques comme : « En somme », « En conclusion », « En définitive », « N’oublions jamais que », « Il est essentiel de », « Au final », « La clé réside dans ».
- Jamais d’adjectifs exagérés ni de métaphores lourdes : « extraordinaire », « incroyable », « révolutionnaire », « phare dans la tempête », « rayon de soleil », « boussole de vie », « océan de paix », « symphonie ».
- Jamais de ton sermonneur, naïf, enfantin ou moralisateur. Pas d’émojis alignés en fin de ligne.
- Équivalents anglais/espagnols également proscrits ("In a world that is constantly changing", "It's worth noting", "At the end of the day", "In conclusion", "En un mundo en constante cambio", "En conclusión", "Cabe destacar").`;

function getLocalizedReferenceUrls(jwLang) {
  const siteCfg = getSiteConfig(jwLang);
  if (jwLang === 'en') {
    return {
      home: 'https://www.jw.org/en/',
      moreTopics: 'https://www.jw.org/en/library/article-series/more-topics/',
      questions: 'https://www.jw.org/en/bible-teachings/questions/',
      search: siteCfg.jwSearchBase,
      wol: siteCfg.wolHome,
      siteMoreTopicsDomain: 'jw.org/en/library/article-series/more-topics',
      siteQuestionsDomain: 'jw.org/en/bible-teachings/questions',
      wolHost: 'wol.jw.org/en',
    };
  }
  if (jwLang === 'es') {
    return {
      home: 'https://www.jw.org/es/',
      moreTopics: 'https://www.jw.org/es/biblioteca/articulos/mas-temas/',
      questions: 'https://www.jw.org/es/ense%C3%B1anzas-biblicas/preguntas/',
      search: siteCfg.jwSearchBase,
      wol: siteCfg.wolHome,
      siteMoreTopicsDomain: 'jw.org/es/biblioteca/articulos/mas-temas',
      siteQuestionsDomain: 'jw.org/es/enseñanzas-biblicas/preguntas',
      wolHost: 'wol.jw.org/es',
    };
  }
  return {
    home: 'https://www.jw.org/fr/',
    moreTopics: 'https://www.jw.org/fr/biblioth%C3%A8que/rubriques/divers/',
    questions: 'https://www.jw.org/fr/la-bible-et-vous/questions-bibliques/',
    search: siteCfg.jwSearchBase,
    wol: 'https://wol.jw.org/fr/wol/h/r30/lp-f#h=91',
    siteMoreTopicsDomain: 'jw.org/fr/bibliothèque/rubriques/divers',
    siteQuestionsDomain: 'jw.org/fr/la-bible-et-vous/questions-bibliques',
    wolHost: 'wol.jw.org/fr',
  };
}

function withTimeout(promise, ms, fallbackValue = null) {
  let timer = null;
  const timeoutPromise = new Promise((resolve) => {
    timer = setTimeout(() => resolve(fallbackValue), ms);
  });
  return Promise.race([
    promise.finally(() => {
      if (timer) clearTimeout(timer);
    }),
    timeoutPromise,
  ]);
}

function isUsefulArticleHref(href, jwLang) {
  if (!href || typeof href !== 'string') return false;
  try {
    const u = new URL(href);
    if (!u.hostname.endsWith('jw.org')) return false;
    const p = u.pathname.toLowerCase();
    if (!p.startsWith(`/${jwLang}/`)) return false;
    if (/(?:\/video|\/audio|\/media|\/jwb|\/donation|\/contact|\/search|\/busquedas|\/rechercher)/i.test(p)) {
      return false;
    }
    const segments = p.split('/').filter(Boolean);
    return segments.length >= 4;
  } catch {
    return false;
  }
}

async function fetchHubSample(url, jwLang, maxLinks = 4) {
  const cacheKey = `informal_hub_v2_${jwLang}_${url}`;
  try {
    const cached = await getCachedValue(cacheKey);
    if (cached && typeof cached === 'object') {
      return cached;
    }
  } catch {
    // Continue live fetch
  }

  try {
    const response = await axios.get(url.split('#')[0], {
      timeout: 4200,
      maxRedirects: 3,
      validateStatus: (s) => s >= 200 && s < 400,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml',
        'Accept-Language': jwLang === 'en' ? 'en-US,en;q=0.9' : jwLang === 'es' ? 'es-ES,es;q=0.9' : 'fr-FR,fr;q=0.9',
      },
    });
    const html = String(response.data || '');
    if (!html || html.length < 600 || /awsWaf|challenge-platform|cf-browser-verification/i.test(html)) {
      return { titles: [], links: [], excerpts: [] };
    }

    const $ = cheerio.load(html);
    const seenTitles = new Set();
    const seenLinks = new Set();
    const titles = [];
    const links = [];

    $('a[href]').each((_, el) => {
      const text = $(el).text().replace(/\s+/g, ' ').trim();
      const rawHref = $(el).attr('href') || '';
      if (text.length < 14 || text.length > 120) return;
      if (/^(cookies|menu|connexion|rechercher|search|buscar|jw\.org|voir plus|read more|leer más)/i.test(text)) {
        return;
      }
      if (!seenTitles.has(text) && titles.length < 10) {
        seenTitles.add(text);
        titles.push(text);
      }
      let abs = '';
      try {
        abs = new URL(rawHref, url).href;
      } catch {
        abs = '';
      }
      if (abs && isUsefulArticleHref(abs, jwLang) && !seenLinks.has(abs) && links.length < maxLinks) {
        seenLinks.add(abs);
        links.push({ title: text, url: abs });
      }
    });

    // Also pull substantive paragraphs visible directly on the hub page
    const excerpts = [];
    $('article p, main p, .synopsis p, .cardSummary').each((_, el) => {
      if (excerpts.length >= 4) return;
      const pText = $(el).text().replace(/\s+/g, ' ').trim();
      if (pText.length >= 55 && pText.length <= 360) {
        excerpts.push(pText);
      }
    });

    const result = { titles, links, excerpts };
    if (titles.length > 0 || excerpts.length > 0) {
      setCachedValue(cacheKey, result, HUB_CACHE_TTL_SECONDS).catch(() => {});
    }
    return result;
  } catch {
    return { titles: [], links: [], excerpts: [] };
  }
}

async function fetchArticleExcerpt(url, jwLang) {
  if (!url) return null;
  const cacheKey = `informal_art_v2_${jwLang}_${url}`;
  try {
    const cached = await getCachedValue(cacheKey);
    if (cached && typeof cached === 'object') return cached;
  } catch {
    // Continue live fetch
  }

  try {
    const page = await scrapeSingleUrl(url, jwLang, false);
    if (!page || !page.text || page.text.length < 160) return null;
    const cleanText = String(page.text)
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 950);
    const result = {
      title: cleanArticleTitle(page.title || ''),
      excerpt: cleanText,
    };
    setCachedValue(cacheKey, result, HUB_CACHE_TTL_SECONDS).catch(() => {});
    return result;
  } catch {
    return null;
  }
}

function measureLength(text, emojiWeight = 1) {
  if (emojiWeight !== 2) return Array.from(text).length;
  let count = 0;
  for (const ch of text) {
    const cp = ch.codePointAt(0) || 0;
    if (
      cp > 0xffff ||
      (cp >= 0x2600 && cp <= 0x27bf) ||
      (cp >= 0x1f000 && cp <= 0x1ffff)
    ) {
      count += 2;
    } else if (cp !== 0xfe0f && cp !== 0x200d) {
      count += 1;
    }
  }
  return count;
}

function trimToSentenceBoundary(text, hardLimit, emojiWeight = 1) {
  const cleaned = String(text || '').trim();
  if (measureLength(cleaned, emojiWeight) <= hardLimit) {
    return cleaned;
  }

  let acc = '';
  let weight = 0;
  for (const ch of cleaned) {
    const cp = ch.codePointAt(0) || 0;
    const chWeight =
      emojiWeight === 2
        ? cp > 0xffff || (cp >= 0x2600 && cp <= 0x27bf) || (cp >= 0x1f000 && cp <= 0x1ffff)
          ? 2
          : cp === 0xfe0f || cp === 0x200d
            ? 0
            : 1
        : 1;
    if (weight + chWeight > hardLimit) break;
    acc += ch;
    weight += chWeight;
  }

  const sentenceEndMatches = [...acc.matchAll(/[.!?。！？](?=\s|$|["»”')])/g)];
  if (sentenceEndMatches.length > 0) {
    const last = sentenceEndMatches[sentenceEndMatches.length - 1];
    const endIdx = (last.index ?? 0) + 1;
    if (endIdx >= Math.floor(acc.length * 0.45)) {
      return acc.slice(0, endIdx).trim();
    }
  }

  const lastSpace = acc.lastIndexOf(' ');
  if (lastSpace > Math.floor(acc.length * 0.5)) {
    return acc.slice(0, lastSpace).trim().replace(/[,;:—–-]+$/, '') + '.';
  }
  return acc.trim();
}

export function sanitizeInformalOutput(rawText, platformId) {
  const cfg = PLATFORM_CONFIG[platformId] || PLATFORM_CONFIG.whatsapp;
  let text = String(rawText || '').trim();

  // Remove code fences
  text = text.replace(/```[\s\S]*?```/g, '').trim();

  // Remove accidental wrapper lead-ins like "Voici une proposition :" or "Message final :"
  text = text.replace(
    /^(?:voici(?:\s+(?:une|la|mon))?\s+(?:proposition|message|version|texte|script)[^:\n]*:\s*|message\s+final\s*:\s*|here(?:'s| is)[^:\n]*:\s*|aquí\s+tienes[^:\n]*:\s*)/i,
    ''
  );

  // Remove surrounding quotes if the entire message was wrapped in quotes
  if (
    (text.startsWith('«') && text.endsWith('»')) ||
    (text.startsWith('"') && text.endsWith('"'))
  ) {
    text = text.slice(1, -1).trim();
  }

  // Remove markdown images ![alt](url)
  text = text.replace(/!\[[^\]]*\]\([^)]*\)/g, '');

  // Convert markdown links [label](url) to plain label without URL
  text = text.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1');

  // Remove raw URLs & official domain references (strictly no links)
  text = text.replace(/https?:\/\/\S+/gi, '');
  text = text.replace(/\bwww\.[a-z0-9.-]+\.[a-z]{2,}(?:\/\S*)?/gi, '');
  text = text.replace(/\b(?:wol\.)?jw\.org(?:\/\S*)?/gi, '');

  // Remove markdown headings, bold/italic markers, inline code
  text = text.replace(/^#{1,6}\s+/gm, '');
  text = text.replace(/\*\*([^*]+)\*\*/g, '$1');
  text = text.replace(/__([^_]+)__/g, '$1');
  text = text.replace(/(^|\s)\*([^*\n]+)\*(?=\s|[.,!?;:]|$)/g, '$1$2');
  text = text.replace(/`([^`]+)`/g, '$1');

  // Remove stray media/source lines
  text = text.replace(
    /^\s*(?:vidéo|video|image|illustration|lien|link|source|sources|enlace|fuente)\s*:\s*.*$/gim,
    ''
  );

  // Normalize whitespace & punctuation
  text = text
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/[ \t]+([.,!?;:])/g, '$1')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/\(\s*\)/g, '')
    .trim();

  // Enforce max hashtags on Instagram
  if (cfg.maxHashtags) {
    let seenTags = 0;
    text = text.replace(/#[\p{L}\p{N}_]+/gu, (tag) => {
      seenTags += 1;
      return seenTags <= cfg.maxHashtags ? tag : '';
    });
    text = text.replace(/[ \t]{2,}/g, ' ').trim();
  }

  // Strip hashtags on SMS and phone scripts
  if (cfg.isSms || cfg.isPhone) {
    text = text.replace(/#[\p{L}\p{N}_]+/gu, '').replace(/\s{2,}/g, ' ').trim();
  }

  return trimToSentenceBoundary(text, cfg.hardLimit, cfg.emojiWeight || 1);
}

function buildCriteriaQuery(criteria, country, topic, jwLang) {
  switch (criteria) {
    case 'latest_news':
      return jwLang === 'en'
        ? 'recent world events daily life hope peace bible'
        : jwLang === 'es'
          ? 'noticias recientes vida diaria paz esperanza biblia'
          : 'actualité récente vie quotidienne paix espoir bible';
    case 'country_news':
      return country
        ? `${country} ${jwLang === 'en' ? 'bible hope' : jwLang === 'es' ? 'biblia esperanza' : 'espoir bible'}`
        : jwLang === 'en'
          ? 'community solidarity peace bible'
          : jwLang === 'es'
            ? 'solidaridad paz esperanza biblia'
            : 'solidarité paix espoir bible';
    case 'world_news':
      return jwLang === 'en'
        ? 'world problems future of the earth bible'
        : jwLang === 'es'
          ? 'problemas mundiales futuro de la tierra biblia'
          : 'problèmes mondiaux avenir de la terre bible';
    case 'big_questions':
      return jwLang === 'en'
        ? 'why suffering meaning of life future bible'
        : jwLang === 'es'
          ? 'por que sufrimiento sentido de la vida futuro biblia'
          : 'pourquoi souffrance sens de la vie avenir bible';
    case 'events':
      return jwLang === 'en'
        ? 'upcoming events anxiety future hope bible'
        : jwLang === 'es'
          ? 'eventos recientes inquietudes futuro esperanza biblia'
          : 'inquiétudes avenir réconfort espoir bible';
    case 'custom_topic':
      return topic || (jwLang === 'en' ? 'bible wisdom daily life' : 'sagesse biblique vie quotidienne');
    case 'auto':
    default:
      return jwLang === 'en'
        ? 'peace of mind anxiety hope future bible'
        : jwLang === 'es'
          ? 'paz mental inquietudes esperanza futuro biblia'
          : 'paix intérieure inquiétudes espoir avenir bible';
  }
}

function buildCriteriaInstruction(criteria, country, topic) {
  switch (criteria) {
    case 'latest_news':
      return 'Choisis un fait d’actualité récent et concret, vraiment pertinent pour le quotidien des lecteurs (sans politique partisane ni sensationnalisme).';
    case 'country_news':
      return country
        ? `Choisis un fait d’actualité récent et vérifiable lié au pays suivant : « ${country} ». Reste factuel, respectueux et totalement apolitique.`
        : 'Traite un sujet concret de la vie quotidienne locale, de façon apolitique et bienveillante.';
    case 'world_news':
      return 'Appuie-toi sur une situation ou tendance mondiale récente et vérifiée (climat, coût de la vie, tensions, santé, entraide), traitée de façon neutre et factuelle.';
    case 'big_questions':
      return 'Aborde une grande question que beaucoup de gens se posent sincèrement (sens de la vie, souffrance, injustice, avenir, deuil, paix durable).';
    case 'events':
      return 'Appuie-toi sur des événements récents ou à venir vérifiés (actualité culturelle, saison, fait de société) pour proposer une réflexion sobre et utile.';
    case 'custom_topic':
      return topic
        ? `Traite précisément le sujet demandé : « ${topic} ».`
        : 'Choisis un thème concret issu des rubriques Divers ou Questions bibliques.';
    case 'auto':
    default:
      return 'Choisis un sujet réellement pertinent et actuel issu de la page d’accueil, de la rubrique Divers ou des Questions bibliques.';
  }
}

function tokenizeKeywords(text) {
  return String(text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 4);
}

function pickRelevantLinks(links, queryText, maxCount = 2) {
  const kw = new Set(tokenizeKeywords(queryText));
  if (!links.length) return [];
  if (kw.size === 0) return links.slice(0, maxCount);

  return [...links]
    .map((item) => {
      const words = tokenizeKeywords(`${item.title} ${item.url}`);
      const score = words.reduce((acc, w) => acc + (kw.has(w) ? 1 : 0), 0);
      return { ...item, score };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, maxCount);
}

async function runModelWithFallback(ai, prompt, { tools, timeoutMs = 15000, retries = 1 } = {}) {
  const callPrimary = () =>
    ai.models.generateContent({
      model: PRIMARY_FLASH_MODEL,
      contents: prompt,
      config: buildModelConfig(PRIMARY_FLASH_MODEL, tools ? { tools } : {}),
    });

  const callFallback = (withTools = false) =>
    ai.models.generateContent({
      model: FALLBACK_FLASH_MODEL,
      contents: prompt,
      config: buildModelConfig(FALLBACK_FLASH_MODEL, withTools && tools ? { tools } : {}),
    });

  if (tools) {
    try {
      const res = await withTimeout(callPrimary(), timeoutMs, null);
      if (res?.text && res.text.trim()) {
        return { text: res.text.trim(), usedTools: true };
      }
    } catch {
      // Retry with fallback model preserving tools once
    }
    try {
      const res2 = await withTimeout(callFallback(true), Math.max(7000, timeoutMs - 3000), null);
      if (res2?.text && res2.text.trim()) {
        return { text: res2.text.trim(), usedTools: true };
      }
    } catch {
      // Continue below without tools only as last resort
    }
  }

  const resPlain = await withTimeout(
    withRetryAndFallback(
      () =>
        ai.models.generateContent({
          model: PRIMARY_FLASH_MODEL,
          contents: prompt,
          config: buildModelConfig(PRIMARY_FLASH_MODEL),
        }),
      () => callFallback(false),
      {
        retries,
        secondaryFallbackFn: () =>
          ai.models.generateContent({
            model: SECONDARY_FALLBACK_FLASH_MODEL,
            contents: prompt,
            config: buildModelConfig(SECONDARY_FALLBACK_FLASH_MODEL),
          }),
      }
    ),
    timeoutMs,
    null
  );

  return { text: (resPlain?.text || '').trim(), usedTools: false };
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Method Not Allowed' });
  }

  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');

  const startedAt = Date.now();
  const remainingMs = () => Math.max(0, TOTAL_WALL_BUDGET_MS - (Date.now() - startedAt));

  try {
    const body = req.body || {};
    const platformId = Object.prototype.hasOwnProperty.call(PLATFORM_CONFIG, body.platform)
      ? body.platform
      : 'whatsapp';
    const criteria = VALID_CRITERIA.has(body.criteria) ? body.criteria : 'auto';
    const country = String(body.country || '').trim().slice(0, 80);
    const topic = String(body.topic || '').trim().slice(0, 240);
    const userLanguage = normalizeLanguageCode(body.language || 'fr');
    const langMeta = getLanguageMetaServer(userLanguage);
    const jwLang = langMeta.jwLang;
    const platformCfg = PLATFORM_CONFIG[platformId];
    const refs = getLocalizedReferenceUrls(jwLang);
    const ai = getAiClient();

    let today = '';
    try {
      today = new Date().toLocaleDateString(userLanguage, {
        weekday: 'long',
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      });
    } catch {
      today = new Date().toISOString().slice(0, 10);
    }

    const searchQuery = buildCriteriaQuery(criteria, country, topic, jwLang);
    const criteriaText = buildCriteriaInstruction(criteria, country, topic);
    const langDirective = buildLanguageEnforcementDirective(userLanguage);

    // -------------------------------------------------------------------------
    // STAGE 1 : Parallel deep research across the 5 official hubs + Google
    // -------------------------------------------------------------------------
    const sourcesConsulted = new Set();

    const scrapePromise = withTimeout(
      (async () => {
        const [homeHub, diversHub, questionsHub, jwSearchBundle] = await Promise.all([
          fetchHubSample(refs.home, jwLang, 3),
          fetchHubSample(refs.moreTopics, jwLang, 5),
          fetchHubSample(refs.questions, jwLang, 5),
          withTimeout(
            searchAndScrapeJW({
              ai,
              query: searchQuery,
              lang: jwLang,
              skipAiGrounding: true,
              multiSourceSearch: true,
              maxScrapePages: 2,
            }),
            7000,
            null
          ),
        ]);

        if (homeHub.titles.length || homeHub.excerpts.length) sourcesConsulted.add('home');
        if (diversHub.titles.length || diversHub.excerpts.length) sourcesConsulted.add('moreTopics');
        if (questionsHub.titles.length || questionsHub.excerpts.length) sourcesConsulted.add('questions');
        if (jwSearchBundle?.scrapedPages?.length) {
          sourcesConsulted.add('search');
          if (jwSearchBundle.scrapedPages.some((p) => String(p?.url || '').includes('wol.jw.org'))) {
            sourcesConsulted.add('wol');
          }
        }

        // Pull 1 real excerpt from Divers and 1 from Questions bibliques for authentic style & content
        const selectedDivers = pickRelevantLinks(diversHub.links, `${country} ${topic}`, 1);
        const selectedQuestions = pickRelevantLinks(questionsHub.links, `${country} ${topic}`, 1);

        const [diversArticle, questionArticle] = await Promise.all([
          selectedDivers[0] ? withTimeout(fetchArticleExcerpt(selectedDivers[0].url, jwLang), 3500, null) : null,
          selectedQuestions[0] ? withTimeout(fetchArticleExcerpt(selectedQuestions[0].url, jwLang), 3500, null) : null,
        ]);

        const searchExcerpts = (jwSearchBundle?.scrapedPages || [])
          .slice(0, 2)
          .map((p) => {
            const t = cleanArticleTitle(p?.title || '');
            const snippet = String(p?.text || '').replace(/\s+/g, ' ').trim().slice(0, 700);
            return snippet ? `• ${t ? `${t} — ` : ''}${snippet}` : '';
          })
          .filter(Boolean);

        return {
          homeTitles: homeHub.titles.slice(0, 6),
          diversTitles: diversHub.titles.slice(0, 6),
          diversExcerpts: [
            ...diversHub.excerpts.slice(0, 2),
            ...(diversArticle?.excerpt ? [`[${diversArticle.title}] ${diversArticle.excerpt}`] : []),
          ],
          questionsTitles: questionsHub.titles.slice(0, 6),
          questionsExcerpts: [
            ...questionsHub.excerpts.slice(0, 2),
            ...(questionArticle?.excerpt ? [`[${questionArticle.title}] ${questionArticle.excerpt}`] : []),
          ],
          searchExcerpts,
          jwSearchUrl: buildJwSearchUrl(searchQuery, jwLang),
        };
      })(),
      STAGE1_SCRAPE_TIMEOUT_MS,
      null
    );

    const researchPrompt = `Effectue une recherche documentaire sérieuse et vérifiée (avec Google Search) pour préparer un texte de témoignage informel sobre, crédible et exact.

DATE DU JOUR : ${today}
LANGUE CIBLE : ${langMeta.instructionName}
CRITÈRE : ${criteriaText}
RECHERCHE CIBLÉE : ${searchQuery}

SOURCES OFFICIELLES À CONSULTER EN PRIORITÉ VIA GOOGLE SEARCH :
- site:${refs.siteMoreTopicsDomain}
- site:${refs.siteQuestionsDomain}
- site:${refs.wolHost}
- Page d’accueil officielle de jw.org (${jwLang})
- Recherche Google générale sur le fait d’actualité ou le thème demandé (si actualité, pays ou événement).

Renvoie UNIQUEMENT un dossier de notes structuré et factuel (aucun message final, aucun lien URL, aucun Markdown décoratif) contenant :
1. ANGLE CONCRET : Le fait précis, la question humaine ou le sujet vérifié à traiter (si actualité : précise le contexte et la date réelle si vérifiée ; n’invente rien).
2. POINTS CLÉS DES ARTICLES OFFICIELS (rubriques Divers / Questions bibliques / WOL) : 2 à 3 idées concrètes, sobres et logiques réellement traitées sur ces pages.
3. VERSETS BIBLIQUES VÉRIFIÉS : 1 à 2 versets directement pertinents, avec leur référence exacte et le texte fidèle (Traduction du monde nouveau si disponible, sinon sens biblique strictement exact). N’invente jamais de citation biblique.
4. CITATION NON BIBLIQUE VÉRIFIÉE (facultatif — RARE) : N’inscris une citation d’auteur/personnalité QUE si tu es certain à 100 % du texte exact et de son auteur grâce à la recherche. Sinon écris strictement : AUCUNE.
5. EXEMPLE DE TON : Note en 1 ligne comment les articles officiels abordent ce sujet (ex. calmement, avec empathie et logique, sans exagération).`;

    const googleResearchPromise = runModelWithFallback(ai, researchPrompt, {
      tools: [{ googleSearch: {} }],
      timeoutMs: STAGE1_RESEARCH_TIMEOUT_MS,
      retries: 1,
    });

    const [scrapedData, googleResearch] = await Promise.all([scrapePromise, googleResearchPromise]);
    if (googleResearch?.usedTools) {
      sourcesConsulted.add('web');
    }

    const officialContextParts = [
      scrapedData?.homeTitles?.length
        ? `Thèmes relevés sur l’accueil jw.org : ${scrapedData.homeTitles.join(' | ')}`
        : '',
      scrapedData?.diversTitles?.length
        ? `Articles rubrique Divers : ${scrapedData.diversTitles.join(' | ')}`
        : '',
      scrapedData?.diversExcerpts?.length
        ? `Extraits réels Divers (référence de contenu et de style) :\n${scrapedData.diversExcerpts.join('\n')}`
        : '',
      scrapedData?.questionsTitles?.length
        ? `Sujets Questions bibliques : ${scrapedData.questionsTitles.join(' | ')}`
        : '',
      scrapedData?.questionsExcerpts?.length
        ? `Extraits réels Questions bibliques (référence de contenu et de style) :\n${scrapedData.questionsExcerpts.join('\n')}`
        : '',
      scrapedData?.searchExcerpts?.length
        ? `Extraits issus de la recherche jw.org / WOL :\n${scrapedData.searchExcerpts.join('\n')}`
        : '',
    ]
      .filter(Boolean)
      .join('\n\n');

    const verifiedDossier = [
      googleResearch?.text ? `DOSSIER DE RECHERCHE VÉRIFIÉ :\n${googleResearch.text}` : '',
      officialContextParts ? `EXTRAITS OFFICIELS COLLECTÉS :\n${officialContextParts}` : '',
    ]
      .filter(Boolean)
      .join('\n\n---\n\n');

    // -------------------------------------------------------------------------
    // STAGE 2 : Editorial drafting faithfully modeled on Questions bibliques & Divers
    // -------------------------------------------------------------------------
    const quoteRule = platformCfg.allowQuote
      ? 'CITATION NON BIBLIQUE : Rare et facultative. N’en inclus une QUE si le dossier ci-dessous contient une citation explicitement vérifiée (différente de « AUCUNE ») et si elle éclaire vraiment le propos. Dans le doute, n’en mets PAS.'
      : 'CITATION NON BIBLIQUE : N’inclus PAS de citation célèbre sur ce format court (privilégie le concret et le verset biblique exact).';

    const draftPrompt = `Tu es un rédacteur expérimenté chargé d’écrire un court texte de témoignage informel destiné à : **${platformCfg.name}**.

DATE : ${today}
LANGUE CIBLE : ${langMeta.instructionName}
${langDirective}

MODÈLE ÉDITORIAL EXACT À REPRODUIRE :
Écris exactement dans le ton des articles des rubriques « La Bible et vous — Questions bibliques » et « Bibliothèque — Divers » de jw.org :
- Phrases claires, simples, naturelles, posées et logiques.
- Entrée en matière concrète liée à la vie réelle ou au fait vérifié.
- Respect total envers tout lecteur (non chrétien, chrétien ou d’une autre religion) : on expose une idée utile et cohérente sans jamais prêcher de haut ni imposer.
- Zéro exagération, zéro humour forcé, zéro mièvrerie, zéro sensationnalisme, zéro style robotique.
- Le texte doit donner envie d’être lu jusqu’au bout par un lecteur exigeant ou sceptique.

${BANNED_STYLE_NOTES}

DOSSIER DOCUMENTAIRE (utilise UNIQUEMENT ces faits, idées et versets — n’invente aucune statistique, aucune date et aucune citation !) :
${verifiedDossier || `Sujet demandé : ${criteriaText}. Appuie-toi uniquement sur des principes bibliques exacts et des constats quotidiens universels.`}

CONSIGNES DE FORMAT :
1. Longueur visée : entre **${platformCfg.targetMin} et ${platformCfg.targetMax} caractères** (jamais plus de **${platformCfg.hardLimit}**${platformCfg.emojiWeight === 2 ? ' en comptant chaque émoji pour 2' : ''}).
   ${platformCfg.styleNote}
2. ${quoteRule}
3. Versets bibliques : reprends uniquement les versets et le sens exact présents dans le dossier. Cite sobrement la référence (ex. Psaume 37:11 ou Proverbes 12:25).
4. Interdictions absolues :
   - Aucun lien, aucune URL, aucun nom de domaine (n’écris jamais « jw.org », « wol.jw.org », « http », « www »).
   - Aucune image, aucune vidéo, aucune mention de média.
   - Aucun formatage Markdown (pas de **, pas de #, pas de listes à astérisques, pas de crochets).
   - Renvoie UNIQUEMENT le texte prêt à copier-coller, sans titre méta, sans guillemets englobants et sans introduction.`;

    const draftTimeout = Math.min(14000, Math.max(8000, remainingMs() - 4000));
    const draftResult = await runModelWithFallback(ai, draftPrompt, {
      timeoutMs: draftTimeout,
      retries: 1,
    });

    if (!draftResult?.text) {
      return res.status(502).json({
        ok: false,
        error: 'Impossible de rédiger une proposition pour le moment. Veuillez réessayer.',
      });
    }

    let finalRawText = draftResult.text;
    let verificationPassed = false;

    // -------------------------------------------------------------------------
    // STAGE 3 : Fact-check & anti-AI editorial polish (when wall budget allows)
    // -------------------------------------------------------------------------
    if (remainingMs() >= 10500) {
      const verifyPrompt = `Tu es rédacteur en chef chargé de relire et corriger ce texte de témoignage informel avant publication sur **${platformCfg.name}**.

LANGUE : ${langMeta.instructionName}
${langDirective}

TEXTE À RELIRE :
"""
${draftResult.text}
"""

DOSSIER DE RÉFÉRENCE (vérité factuelle) :
${verifiedDossier || '(Aucun fait chiffré externe : supprime toute statistique, date précise ou citation célèbre qui ne serait pas absolument certaine.)'}

LISTE DE CONTRÔLE STRICTE :
1. EXACTITUDE : Supprime ou corrige toute citation célèbre non confirmée dans le dossier, toute date douteuse, toute exagération ou toute référence biblique imprécise.
2. CRÉDIBILITÉ & NATUREL : Réécris toute phrase qui sonne artificielle, mécanique, pompeuse, naïve ou susceptible de faire sourire/moquer un lecteur adulte. Le ton final doit être sobre, fluide, concret et humain — exactement comme un article de « Questions bibliques » ou « Divers ».
3. CLICHÉS : Élimine immédiatement toute tournure figurant ci-dessous :
${BANNED_STYLE_NOTES}
4. LONGUEUR & PROPRETÉ :
   - Reste entre **${platformCfg.targetMin} et ${platformCfg.targetMax} caractères** (limite absolue : **${platformCfg.hardLimit}**${platformCfg.emojiWeight === 2 ? ' avec émojis = 2' : ''}).
   - Aucun lien, aucune URL, aucun « jw.org » / « wol.jw.org », aucune image, aucune vidéo, aucun Markdown.
   - Ne renvoie QUE le texte corrigé final, sans commentaire ni explication sur tes modifications.`;

      const verifyResult = await runModelWithFallback(ai, verifyPrompt, {
        timeoutMs: Math.min(11000, remainingMs() - 1500),
        retries: 0,
      });

      if (verifyResult?.text && verifyResult.text.length >= 40) {
        finalRawText = verifyResult.text;
        verificationPassed = true;
      }
    }

    const sanitized = sanitizeInformalOutput(finalRawText, platformId);
    if (!sanitized) {
      return res.status(502).json({
        ok: false,
        error: 'Le message généré est vide. Veuillez réessayer.',
      });
    }

    return res.status(200).json({
      ok: true,
      message: sanitized,
      platform: platformId,
      themeTitle: topic || country || '',
      verificationPassed,
      sourcesConsulted: Array.from(sourcesConsulted),
    });
  } catch (error) {
    const status = getSafeProxyHttpStatus(error);
    return res.status(status).json({
      ok: false,
      error: formatGeminiUserError(error),
    });
  }
}
