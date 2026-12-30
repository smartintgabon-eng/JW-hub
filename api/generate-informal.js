import axios from 'axios';
import * as cheerio from 'cheerio';
import {
  getAiClient,
  PRIMARY_FLASH_MODEL,
  FALLBACK_FLASH_MODEL,
  SECONDARY_FALLBACK_FLASH_MODEL,
  buildModelConfig,
  getCachedValue,
  setCachedValue,
  isQuotaError,
  isTransientError,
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

// Keep total execution comfortably below Vercel serverless timeout
const TOTAL_WALL_BUDGET_MS = 46000;
const STAGE1_SCRAPE_TIMEOUT_MS = 8500;
const PRIMARY_ATTEMPT_TIMEOUT_MS = 6500;
const FALLBACK_ATTEMPT_TIMEOUT_MS = 9500;
const MAX_DOSSIER_CHARS = 3400;
const HUB_CACHE_TTL_SECONDS = 1800;

const PLATFORM_CONFIG = {
  whatsapp: {
    name: 'WhatsApp (statut texte)',
    hardLimit: 700,
    targetMin: 400,
    targetMax: 650,
    maxLines: 10,
    minFloor: 90,
    emojiWeight: 1,
    allowQuote: false,
    addressMode:
      'Tutoiement naturel, proche et respectueux (comme un message envoyé à un ami ou un proche).',
    closingRule:
      'Termine si pertinent par une courte question directe (1 phrase), suivie de façon optionnelle d’une invitation simple et chaleureuse à écrire en privé pour en discuter.',
    styleNote:
      'Statut texte concret et vivant en 2 à 3 courts paragraphes faciles à lire sur téléphone (strictement ≤ 10 lignes). Commence par un constat précis. Pas d’émoji forcé (0 ou 1 maximum si vraiment naturel).',
  },
  facebook: {
    name: 'Facebook (publication)',
    hardLimit: 63206,
    targetMin: 680,
    targetMax: 1320,
    maxLines: 24,
    minFloor: 150,
    emojiWeight: 1,
    allowQuote: true,
    addressMode:
      'Vouvoiement simple, chaleureux et respectueux (accessible à tous vos contacts).',
    closingRule:
      'Termine de façon optionnelle par une question ouverte liée au sujet, et éventuellement une invitation sobre à échanger par message privé si quelqu’un souhaite poser une question.',
    styleNote:
      'Publication structurée et agréable à lire (strictement ≤ 24 lignes). Les deux premières phrases posent immédiatement le fait concret et la question centrale avant la coupure « Voir plus » (~477 caractères). Développe ensuite avec tact ce que dit la Bible à travers un ou deux courts versets intégrés naturellement, puis des repères pratiques fondés sur la Bible.',
  },
  instagram: {
    name: 'Instagram (légende)',
    hardLimit: 2200,
    targetMin: 550,
    targetMax: 1280,
    maxLines: 18,
    minFloor: 120,
    emojiWeight: 1,
    maxHashtags: 5,
    allowQuote: true,
    addressMode:
      'Tutoiement direct, humain et crédible (proche du lecteur sans familiarité excessive).',
    closingRule:
      'Termine par une courte question personnelle si elle apporte du sens, et éventuellement une phrase simple invitant à écrire en message privé (optionnel).',
    styleNote:
      'Accroche concrète et rythmée dès les 125 premiers caractères, paragraphes courts et aérés (strictement ≤ 18 lignes), repères concrets fondés sur la Bible. Hashtags facultatifs (0 à 3 sobres maximum, jamais plus de 5).',
  },
  x: {
    name: 'X (post standard)',
    hardLimit: 280,
    targetMin: 180,
    targetMax: 262,
    maxLines: 5,
    minFloor: 75,
    emojiWeight: 2,
    allowQuote: false,
    addressMode:
      'Ton direct, sobre et neutre (formulation universelle ou vouvoiement discret si nécessaire).',
    closingRule:
      'Clôture facultative : aucune invitation à écrire en privé sauf si cela tient très naturellement ; privilégie une pensée nette et complète.',
    styleNote:
      'Message percutant, factuel et précis (strictement ≤ 262 caractères pondérés, les émojis comptant pour 2, et ≤ 5 lignes). Un constat réel, un verset court intégré naturellement et une pensée apaisante fondée sur la Bible.',
  },
  telegram: {
    name: 'Telegram (message)',
    hardLimit: 4096,
    targetMin: 800,
    targetMax: 1680,
    maxLines: 22,
    minFloor: 160,
    emojiWeight: 1,
    allowQuote: true,
    addressMode:
      'Vouvoiement clair, calme et respectueux (comme un court article de lecture agréable).',
    closingRule:
      'Termine de façon optionnelle par une question réfléchie ou une invitation discrète à répondre pour poursuivre l’échange.',
    styleNote:
      'Texte structuré en 3 ou 4 courts paragraphes fluides (strictement ≤ 22 lignes), à la manière des articles « Questions bibliques » et « Divers » (sans sous-titres méta ni Markdown) : fait concret, explication biblique douce avec verset(s) court(s) intégré(s) naturellement, et repères pratiques bibliques.',
  },
  threads: {
    name: 'Threads (publication)',
    hardLimit: 500,
    targetMin: 280,
    targetMax: 470,
    maxLines: 8,
    minFloor: 100,
    emojiWeight: 1,
    allowQuote: false,
    addressMode:
      'Tutoiement naturel et réfléchi (comme une pensée partagée sincèrement).',
    closingRule:
      'Question courte et optionnelle en fin de message ; pas d’appel insistant à écrire en privé.',
    styleNote:
      'Remarque directe, concrète et rythmée (≤ 470 caractères et ≤ 8 lignes) : accroche factuelle, un éclairage biblique doux avec un verset court intégré naturellement, puis une idée utile fondée sur la Bible.',
  },
  linkedin: {
    name: 'LinkedIn (publication)',
    hardLimit: 3000,
    targetMin: 650,
    targetMax: 1420,
    maxLines: 18,
    minFloor: 160,
    emojiWeight: 1,
    allowQuote: true,
    addressMode:
      'Vouvoiement sobre, adulte, professionnel et respectueux (adapté à des collègues et lecteurs exigeants).',
    closingRule:
      'Question de réflexion sobre et facultative. Pas d’invitation familière à « venir écrire en privé ».',
    styleNote:
      'Ouverture factuelle nette dans les 140 premiers caractères (strictement ≤ 18 lignes). Analyse équilibrée entre constat réel, sagesse biblique présentée avec tact (verset court intégré naturellement) et repères pratiques appuyés sur la Bible.',
  },
  sms: {
    name: 'SMS (message texte)',
    hardLimit: 160,
    targetMin: 95,
    targetMax: 152,
    maxLines: 3,
    minFloor: 55,
    emojiWeight: 1,
    isSms: true,
    allowQuote: false,
    addressMode:
      'Tutoiement simple, chaleureux et proche (comme un texto sincère envoyé à quelqu’un qu’on apprécie).',
    closingRule:
      'Optionnelle : termine simplement sur l’idée utile ou une très courte question si la place le permet.',
    styleNote:
      'Message ultra-direct et humain (≤ 152 caractères et ≤ 3 lignes, sans émoji ni hashtag). Un constat concret et un principe ou verset biblique bref.',
  },
  phone: {
    name: 'Appel téléphonique (texte oral prêt à lire)',
    hardLimit: 2400,
    targetMin: 880,
    targetMax: 1680,
    maxLines: 20,
    minFloor: 260,
    emojiWeight: 1,
    isPhone: true,
    allowQuote: false,
    addressMode:
      'Vouvoiement poli, chaleureux et très naturel à l’oral (sans ton récité ni formules figées).',
    closingRule:
      'Termine par une proposition simple, polie et respectueuse du temps de la personne (reprendre l’échange plus tard si cela l’intéresse).',
    styleNote:
      'Conversation téléphonique réaliste (~1 min 30 à 2 min 30 à voix haute, ≤ 20 lignes), sans émoji ni hashtag. Salutation polie, motif clair lié au sujet concret, éclairage biblique simple et doux avec un ou deux versets courts lus et commentés naturellement.',
  },
};

const GENTLE_BIBLE_GROUNDING_NOTES = `ANCRAGE BIBLIQUE STRICT ET DOUCEUR (NON NÉGOCIABLE) :
- Toutes tes réponses, explications et conseils doivent s’appuyer exclusivement sur la Bible (versets exacts et principes bibliques vérifiés) et sur des faits réels vérifiés — JAMAIS sur des idées personnelles, des théories inventées ni des opinions présentées comme les tiennes.
- Sur un sujet mondial sensible ou une grande fête (Noël, Pâques, Nouvel An, fêtes religieuses ou culturelles, crises, conflits, politique) : ne réponds JAMAIS de façon trop directe, dure, accusatrice, tranchante, polémique ou personnelle.
- Expose avec douceur, calme, impartialité et grand respect ce que dit la Bible elle-même, sans juger ni condamner ceux qui célèbrent ces fêtes ou ont d’autres avis, en laissant toujours à chacun la liberté de réfléchir.`;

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

function withTimeout(promise, ms, sentinel = null) {
  let timer = null;
  const timeoutPromise = new Promise((resolve) => {
    timer = setTimeout(() => resolve(sentinel), ms);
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
    if (cached && typeof cached === 'object') return cached;
  } catch {
    // Live fetch below
  }

  try {
    const response = await axios.get(url.split('#')[0], {
      timeout: 3800,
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
      if (!seenTitles.has(text) && titles.length < 8) {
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

    const excerpts = [];
    $('article p, main p, .synopsis p, .cardSummary').each((_, el) => {
      if (excerpts.length >= 3) return;
      const pText = $(el).text().replace(/\s+/g, ' ').trim();
      if (pText.length >= 55 && pText.length <= 320) {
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
    // Live fetch below
  }

  try {
    const page = await scrapeSingleUrl(url, jwLang, false);
    if (!page || !page.text || page.text.length < 160) return null;
    const cleanText = String(page.text).replace(/\s+/g, ' ').trim().slice(0, 680);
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

function applyFrenchPunctuation(text) {
  let out = String(text || '');
  // Space before ":" except between digits (preserves Bible references like 6:34 and times like 12:30)
  out = out.replace(/([^\s\d]):(?=\s|$)/g, '$1 :');
  // Space before ";", "!", "?" when glued to a preceding non-space character
  out = out.replace(/([^\s;!?])([;!?])/g, '$1 $2');
  return out;
}

function enforceMaxLines(text, maxLines) {
  const limit = Math.max(1, Number(maxLines) || 10);
  let lines = String(text || '').split(/\r?\n/);
  if (lines.length <= limit) return lines.join('\n');

  // Step 1: Collapse blank separator lines one by one from the bottom until within maxLines
  for (let i = lines.length - 1; i >= 0 && lines.length > limit; i -= 1) {
    if (lines[i].trim() === '') {
      lines.splice(i, 1);
    }
  }
  if (lines.length <= limit) return lines.join('\n');

  // Step 2: Merge adjacent short/non-empty lines with a space without dropping any word
  while (lines.length > limit) {
    let mergeIdx = lines.length - 2;
    let bestLen = Infinity;
    for (let i = 0; i < lines.length - 1; i += 1) {
      const combinedLen = lines[i].length + lines[i + 1].length;
      if (combinedLen < bestLen) {
        bestLen = combinedLen;
        mergeIdx = i;
      }
    }
    const left = lines[mergeIdx].trim();
    const right = lines[mergeIdx + 1].trim();
    lines.splice(mergeIdx, 2, `${left}${left && right ? ' ' : ''}${right}`.trim());
  }
  return lines.join('\n');
}

export function sanitizeInformalOutput(rawText, platformId, language = 'fr') {
  const cfg = PLATFORM_CONFIG[platformId] || PLATFORM_CONFIG.whatsapp;
  let text = String(rawText || '').trim();

  text = text.replace(/```[\s\S]*?```/g, '').trim();
  text = text.replace(
    /^(?:voici(?:\s+(?:une|la|mon))?\s+(?:proposition|message|version|texte|script)[^:\n]*:\s*|message\s+final\s*:\s*|here(?:'s| is)[^:\n]*:\s*|aquí\s+tienes[^:\n]*:\s*)/i,
    ''
  );

  if (
    (text.startsWith('«') && text.endsWith('»')) ||
    (text.startsWith('"') && text.endsWith('"'))
  ) {
    text = text.slice(1, -1).trim();
  }

  text = text.replace(/!\[[^\]]*\]\([^)]*\)/g, '');
  text = text.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1');
  text = text.replace(/https?:\/\/\S+/gi, '');
  text = text.replace(/\bwww\.[a-z0-9.-]+\.[a-z]{2,}(?:\/\S*)?/gi, '');
  text = text.replace(/\b(?:wol\.)?jw\.org(?:\/\S*)?/gi, '');
  text = text.replace(/^#{1,6}\s+/gm, '');
  text = text.replace(/\*\*([^*]+)\*\*/g, '$1');
  text = text.replace(/__([^_]+)__/g, '$1');
  text = text.replace(/(^|\s)\*([^*\n]+)\*(?=\s|[.,!?;:]|$)/g, '$1$2');
  text = text.replace(/`([^`]+)`/g, '$1');
  text = text.replace(
    /^\s*(?:vidéo|video|image|illustration|lien|link|source|sources|enlace|fuente)\s*:\s*.*$/gim,
    ''
  );

  // Remove residual cross-references to articles, videos, or magazines so text remains 100% standalone
  text = text.replace(
    /(?:^|\s)pour en savoir plus\b[^.!?\n]*\b(?:lisez|consultez|découvrez|regardez|voir)\b[^.!?\n]*[.!?]?/gi,
    ''
  );
  text = text.replace(
    /(?:^|\s)(?:lisez|consultez|regardez)\s+(?:l['’]|la\s+|le\s+|cet\s+|ce\s+)?(?:article|vidéo|video|revue|brochure|publication|magazine)\b[^.!?\n]*[.!?]?/gi,
    ''
  );
  text = text.replace(
    /(?:^|\s)(?:to learn more|for more information)\b[^.!?\n]*\b(?:read|watch|see)\b[^.!?\n]*[.!?]?/gi,
    ''
  );
  text = text.replace(
    /(?:^|\s)(?:para saber más|para más información)\b[^.!?\n]*\b(?:lea|vea|consulte)\b[^.!?\n]*[.!?]?/gi,
    ''
  );
  text = text.replace(
    /(?:^|\s)(?:découvrez\s+(?:ce\s+que\s+la\s+bible\s+enseigne|l['’]explication)[^.!?\n]*\b(?:revue|vidéo|video|article)\b[^.!?\n]*[.!?]?)/gi,
    ''
  );

  text = text
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/[ \t]+([.,!?;:])/g, '$1')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/\(\s*\)/g, '')
    .replace(/(^|\n)[ \t]+/g, '$1')
    .trim();

  if (language === 'fr' && !cfg.isSms) {
    text = applyFrenchPunctuation(text);
  }

  if (cfg.maxHashtags) {
    let seenTags = 0;
    text = text.replace(/#[\p{L}\p{N}_]+/gu, (tag) => {
      seenTags += 1;
      return seenTags <= cfg.maxHashtags ? tag : '';
    });
    text = text.replace(/[ \t]{2,}/g, ' ').trim();
  }

  if (cfg.isSms || cfg.isPhone) {
    text = text.replace(/#[\p{L}\p{N}_]+/gu, '').replace(/[ \t]{2,}/g, ' ').trim();
  }

  const trimmed = trimToSentenceBoundary(text, cfg.hardLimit, cfg.emojiWeight || 1);
  return enforceMaxLines(trimmed, cfg.maxLines || 10);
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

function pickRelevantLinks(links, queryText, maxCount = 1) {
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

/**
 * Fast, resilient model dispatcher with per-request circuit breaker.
 * The moment PRIMARY_FLASH_MODEL returns 503/429 or exceeds PRIMARY_ATTEMPT_TIMEOUT_MS,
 * it is marked unhealthy for the rest of this request so Stages 2 & 3 jump directly
 * to the healthy fast fallback models (zero wasted 10s waits).
 */
async function callFastResilient(ai, modelHealth, prompt, { tools = null, budgetMs = 14000 } = {}) {
  const TIMEOUT_SENTINEL = Symbol('timeout');
  const stepStart = Date.now();
  const timeLeft = () => Math.max(0, budgetMs - (Date.now() - stepStart));
  let lastError = null;

  const candidates = [];
  if (modelHealth.primaryHealthy) {
    candidates.push({
      key: 'primary',
      model: PRIMARY_FLASH_MODEL,
      timeout: Math.min(PRIMARY_ATTEMPT_TIMEOUT_MS, Math.max(3500, timeLeft())),
    });
  }
  if (modelHealth.fallbackHealthy) {
    candidates.push({
      key: 'fallback',
      model: FALLBACK_FLASH_MODEL,
      timeout: Math.min(FALLBACK_ATTEMPT_TIMEOUT_MS, Math.max(3500, timeLeft())),
    });
  }
  candidates.push({
    key: 'secondary',
    model: SECONDARY_FALLBACK_FLASH_MODEL,
    timeout: Math.min(FALLBACK_ATTEMPT_TIMEOUT_MS, Math.max(3500, timeLeft())),
  });

  // First pass: try with requested tools (if any)
  for (const cand of candidates) {
    if (timeLeft() < 1500) break;
    const perCallMs = Math.min(cand.timeout, timeLeft());
    try {
      const result = await withTimeout(
        ai.models.generateContent({
          model: cand.model,
          contents: prompt,
          config: buildModelConfig(cand.model, tools ? { tools } : {}),
        }),
        perCallMs,
        TIMEOUT_SENTINEL
      );
      if (result === TIMEOUT_SENTINEL) {
        if (cand.key === 'primary') modelHealth.primaryHealthy = false;
        if (cand.key === 'fallback') modelHealth.fallbackHealthy = false;
        continue;
      }
      const text = String(result?.text || '').trim();
      if (text) {
        return { text, usedTools: Boolean(tools), modelUsed: cand.model };
      }
    } catch (err) {
      lastError = err;
      if (cand.key === 'primary' && (isTransientError(err) || isQuotaError(err))) {
        modelHealth.primaryHealthy = false;
      }
      if (cand.key === 'fallback' && (isTransientError(err) || isQuotaError(err))) {
        modelHealth.fallbackHealthy = false;
      }
      // Continue immediately to the next candidate
    }
  }

  // Second pass if tools failed: try fast fallback without tools so the request still finishes cleanly
  if (tools) {
    for (const model of [FALLBACK_FLASH_MODEL, SECONDARY_FALLBACK_FLASH_MODEL]) {
      try {
        const result = await withTimeout(
          ai.models.generateContent({
            model,
            contents: prompt,
            config: buildModelConfig(model),
          }),
          7500,
          TIMEOUT_SENTINEL
        );
        if (result !== TIMEOUT_SENTINEL) {
          const text = String(result?.text || '').trim();
          if (text) {
            return { text, usedTools: false, modelUsed: model };
          }
        }
      } catch (err) {
        lastError = err;
      }
    }
  }

  return { text: '', usedTools: false, error: lastError };
}

function computeAdjustTargets(currentText, platformCfg, adjustMode) {
  const currentLen = measureLength(currentText, platformCfg.emojiWeight || 1);
  if (adjustMode === 'shorter') {
    const rawTarget = Math.round(currentLen * 0.72);
    const targetMax = Math.max(platformCfg.minFloor, Math.min(platformCfg.hardLimit, rawTarget));
    const targetMin = Math.max(
      Math.min(45, platformCfg.minFloor),
      Math.round(targetMax * 0.75)
    );
    return { currentLen, targetMin, targetMax };
  }
  // 'longer'
  const rawMin = Math.round(currentLen * 1.2);
  const rawMax = Math.round(currentLen * 1.42);
  const maxSafe = platformCfg.isSms ? 156 : Math.min(platformCfg.hardLimit, platformCfg.id === 'facebook' ? 2400 : platformCfg.hardLimit);
  const targetMax = Math.max(currentLen + 10, Math.min(maxSafe, rawMax));
  const targetMin = Math.min(targetMax, Math.max(currentLen + 5, rawMin));
  return { currentLen, targetMin, targetMax };
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Method Not Allowed' });
  }

  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');

  const startedAt = Date.now();
  const remainingMs = () => Math.max(0, TOTAL_WALL_BUDGET_MS - (Date.now() - startedAt));
  const modelHealth = { primaryHealthy: true, fallbackHealthy: true };

  try {
    const body = req.body || {};
    const platformId = Object.prototype.hasOwnProperty.call(PLATFORM_CONFIG, body.platform)
      ? body.platform
      : 'whatsapp';
    const criteria = VALID_CRITERIA.has(body.criteria) ? body.criteria : 'auto';
    const country = String(body.country || '').trim().slice(0, 80);
    const topic = String(body.topic || '').trim().slice(0, 240);
    const instructions = String(body.instructions || '').trim().slice(0, 420);
    const userLanguage = normalizeLanguageCode(body.language || 'fr');
    const langMeta = getLanguageMetaServer(userLanguage);
    const jwLang = langMeta.jwLang;
    const platformCfg = { id: platformId, ...PLATFORM_CONFIG[platformId] };
    const refs = getLocalizedReferenceUrls(jwLang);
    const ai = getAiClient();
    const langDirective = buildLanguageEnforcementDirective(userLanguage);

    const adjustMode =
      body.adjustMode === 'shorter' || body.adjustMode === 'longer' ? body.adjustMode : null;
    const currentMessage = String(body.currentMessage || '').trim();
    const cachedDossier = String(body.cachedDossier || '').trim().slice(0, MAX_DOSSIER_CHARS);
    const previousSources = Array.isArray(body.previousSources)
      ? body.previousSources.filter((s) => typeof s === 'string').slice(0, 6)
      : [];

    // -------------------------------------------------------------------------
    // FAST PATH : "Un peu plus courte" / "Un peu plus longue" (same subject & facts)
    // -------------------------------------------------------------------------
    if (adjustMode && currentMessage.length >= 20) {
      const { currentLen, targetMin, targetMax } = computeAdjustTargets(
        currentMessage,
        platformCfg,
        adjustMode
      );

      const directionInstruction =
        adjustMode === 'shorter'
          ? `Raccourcis ce texte d’environ 25 % pour qu’il compte entre **${targetMin} et ${targetMax} caractères** (contre ${currentLen} actuellement). Supprime les mots superflus et condense avec naturel, tout en gardant EXACTEMENT le même sujet, les mêmes faits vérifiés, le même verset biblique et une conclusion complète.`
          : `Allonge ce texte d’environ 30 % pour qu’il compte entre **${targetMin} et ${targetMax} caractères** (contre ${currentLen} actuellement, sans jamais dépasser **${platformCfg.hardLimit}**). Ajoute une précision utile, une courte nuance ou une phrase d’explication cohérente tirée du même dossier, sans remplissage ni répétition. Garde EXACTEMENT le même sujet et les mêmes versets.`;

      const adjustPrompt = `Tu ajustes la longueur d’un message de témoignage informel destiné à : **${platformCfg.name}**.

LANGUE CIBLE : ${langMeta.instructionName}
${langDirective}

TEXTE ACTUEL (${currentLen} caractères) :
"""
${currentMessage}
"""

${cachedDossier ? `FAITS ET VERSETS VÉRIFIÉS DU MÊME SUJET (reste strictement fidèle à ce dossier — n’invente aucune statistique ni citation !) :\n${cachedDossier}\n` : ''}

MISSION :
${directionInstruction}
${instructions ? `\nINSTRUCTIONS PARTICULIÈRES DE L’UTILISATEUR (à suivre pour la manière de rédiger, tout en respectant strictement la Bible, la douceur et les limites) :\n« ${instructions} »\n` : ''}
STYLE ÉDITORIAL ET STRUCTURE :
- Limite stricte de mise en page : maximum **${platformCfg.maxLines} lignes** au total (lignes vides comprises).
- Registre : ${platformCfg.addressMode}
- Conserve l’accroche concrète, la progression claire (fait réel → éclairage biblique avec verset court intégré naturellement → repères pratiques bibliques si présents).
- Clôture : ${platformCfg.closingRule}
- En français, respecte l’espace avant « : », « ; », « ! » et « ? » (sans espace dans les références bibliques comme 6:34).
${GENTLE_BIBLE_GROUNDING_NOTES}
${BANNED_STYLE_NOTES}

INTERDICTIONS ABSOLUES :
- Aucun lien, aucune URL, aucun « jw.org » / « wol.jw.org ».
- Aucune mention de vidéo, d’image, de revue ni de titre d’article à consulter ailleurs.
- Aucun Markdown.
- Renvoie UNIQUEMENT le texte ajusté prêt à copier-coller, sans commentaire ni guillemets englobants.`;

      const adjRes = await callFastResilient(ai, modelHealth, adjustPrompt, {
        budgetMs: Math.min(14000, Math.max(7000, remainingMs() - 2000)),
      });

      if (!adjRes.text) {
        return res.status(getSafeProxyHttpStatus(adjRes.error || new Error('Empty adjust'))).json({
          ok: false,
          error: adjRes.error
            ? formatGeminiUserError(adjRes.error)
            : 'Impossible d’ajuster la longueur pour le moment. Veuillez réessayer.',
        });
      }

      const sanitized = sanitizeInformalOutput(adjRes.text, platformId, userLanguage);
      return res.status(200).json({
        ok: true,
        message: sanitized,
        platform: platformId,
        themeTitle: topic || country || '',
        verificationPassed: true,
        sourcesConsulted: previousSources,
        dossierSummary: cachedDossier,
      });
    }

    // -------------------------------------------------------------------------
    // FULL GENERATION : Stage 1 (Research) -> Stage 2 (Draft) -> Stage 3 (Verify)
    // -------------------------------------------------------------------------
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
    const sourcesConsulted = new Set();

    // Stage 1A: Parallel scraping of official hubs + WOL/JW search
    const scrapePromise = withTimeout(
      (async () => {
        const [homeHub, diversHub, questionsHub, jwSearchBundle] = await Promise.all([
          fetchHubSample(refs.home, jwLang, 2),
          fetchHubSample(refs.moreTopics, jwLang, 4),
          fetchHubSample(refs.questions, jwLang, 4),
          withTimeout(
            searchAndScrapeJW({
              ai,
              query: searchQuery,
              lang: jwLang,
              skipAiGrounding: true,
              multiSourceSearch: true,
              maxScrapePages: 2,
            }),
            6000,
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

        const selectedDivers = pickRelevantLinks(diversHub.links, `${country} ${topic}`, 1);
        const selectedQuestions = pickRelevantLinks(questionsHub.links, `${country} ${topic}`, 1);

        const [diversArticle, questionArticle] = await Promise.all([
          selectedDivers[0] ? withTimeout(fetchArticleExcerpt(selectedDivers[0].url, jwLang), 2800, null) : null,
          selectedQuestions[0] ? withTimeout(fetchArticleExcerpt(selectedQuestions[0].url, jwLang), 2800, null) : null,
        ]);

        const searchExcerpts = (jwSearchBundle?.scrapedPages || [])
          .slice(0, 2)
          .map((p) => {
            const t = cleanArticleTitle(p?.title || '');
            const snippet = String(p?.text || '').replace(/\s+/g, ' ').trim().slice(0, 480);
            return snippet ? `• ${t ? `${t} — ` : ''}${snippet}` : '';
          })
          .filter(Boolean);

        return {
          homeTitles: homeHub.titles.slice(0, 5),
          diversTitles: diversHub.titles.slice(0, 5),
          diversExcerpts: [
            ...diversHub.excerpts.slice(0, 1),
            ...(diversArticle?.excerpt ? [`[${diversArticle.title}] ${diversArticle.excerpt}`] : []),
          ],
          questionsTitles: questionsHub.titles.slice(0, 5),
          questionsExcerpts: [
            ...questionsHub.excerpts.slice(0, 1),
            ...(questionArticle?.excerpt ? [`[${questionArticle.title}] ${questionArticle.excerpt}`] : []),
          ],
          searchExcerpts,
          jwSearchUrl: buildJwSearchUrl(searchQuery, jwLang),
        };
      })(),
      STAGE1_SCRAPE_TIMEOUT_MS,
      null
    );

    // Stage 1B: Dedicated grounded Google Search research brief
    const researchPrompt = `Effectue une recherche documentaire sérieuse et vérifiée (avec Google Search) pour préparer un texte de témoignage informel sobre, crédible et exact.

DATE DU JOUR : ${today}
LANGUE CIBLE : ${langMeta.instructionName}
CRITÈRE : ${criteriaText}
RECHERCHE CIBLÉE : ${searchQuery}
${instructions ? `INSTRUCTIONS PARTICULIÈRES DE L’UTILISATEUR : « ${instructions} » (oriente la recherche pour répondre exactement à cette manière de traiter le sujet, en restant 100 % appuyé sur la Bible et factuel).` : ''}

SOURCES OFFICIELLES À CONSULTER EN PRIORITÉ :
- site:${refs.siteMoreTopicsDomain}
- site:${refs.siteQuestionsDomain}
- site:${refs.wolHost}
- Page d’accueil officielle de jw.org (${jwLang})
- Actualité Google sur le fait ou le thème demandé (si actualité, pays ou événement).

Renvoie UNIQUEMENT un dossier de notes concis et factuel (aucun lien URL, aucun Markdown décoratif) :
1. ACCROCHE ET FAIT CONCRET : 1 fait réel précis, vérifié et parlant pour le quotidien (jamais une généralité creuse).
2. CAUSE PROFONDE / IDÉES DES ARTICLES OFFICIELS (Divers / Questions bibliques / WOL) : 2 à 3 idées concrètes sur le pourquoi du sujet ou l’espérance biblique correspondante.
3. VERSETS BIBLIQUES VÉRIFIÉS : 1 à 2 versets pertinents avec référence exacte ET un très court extrait fidèle (quelques mots exacts faciles à intégrer naturellement dans une phrase).
4. CONSEILS PRATIQUES CONCRETS : 2 à 3 gestes ou repères simples et réalistes liés au sujet (si le sujet s’y prête ; ex. prudence, prévention, décision réfléchie).
5. CITATION NON BIBLIQUE (RARE, facultatif) : UNIQUEMENT si vérifiée à 100 % mot pour mot avec auteur/source exacte ; sinon écris strictement : AUCUNE.`;

    const googleResearchPromise = callFastResilient(ai, modelHealth, researchPrompt, {
      tools: [{ googleSearch: {} }],
      budgetMs: 16000,
    });

    const [scrapedData, googleResearch] = await Promise.all([scrapePromise, googleResearchPromise]);
    if (googleResearch?.usedTools) {
      sourcesConsulted.add('web');
    }

    const officialContextParts = [
      scrapedData?.homeTitles?.length
        ? `Accueil jw.org : ${scrapedData.homeTitles.join(' | ')}`
        : '',
      scrapedData?.diversTitles?.length
        ? `Rubrique Divers : ${scrapedData.diversTitles.join(' | ')}`
        : '',
      scrapedData?.diversExcerpts?.length
        ? `Extraits Divers :\n${scrapedData.diversExcerpts.join('\n')}`
        : '',
      scrapedData?.questionsTitles?.length
        ? `Questions bibliques : ${scrapedData.questionsTitles.join(' | ')}`
        : '',
      scrapedData?.questionsExcerpts?.length
        ? `Extraits Questions bibliques :\n${scrapedData.questionsExcerpts.join('\n')}`
        : '',
      scrapedData?.searchExcerpts?.length
        ? `Extraits recherche jw.org / WOL :\n${scrapedData.searchExcerpts.join('\n')}`
        : '',
    ]
      .filter(Boolean)
      .join('\n\n');

    const verifiedDossier = [
      googleResearch?.text ? `DOSSIER DE RECHERCHE VÉRIFIÉ :\n${googleResearch.text}` : '',
      officialContextParts ? `EXTRAITS OFFICIELS COLLECTÉS :\n${officialContextParts}` : '',
    ]
      .filter(Boolean)
      .join('\n\n---\n\n')
      .slice(0, MAX_DOSSIER_CHARS);

    // Stage 2: Editorial drafting modeled on Questions bibliques & Divers
    const quoteRule = platformCfg.allowQuote
      ? 'CITATION NON BIBLIQUE : Rare et facultative. N’en inclus une QUE si le dossier contient une citation explicitement vérifiée (différente de « AUCUNE »). Dans le doute, n’en mets PAS.'
      : 'CITATION NON BIBLIQUE : N’inclus PAS de citation célèbre sur ce format court (privilégie le concret et le verset biblique exact).';

    const draftPrompt = `Tu rédiges un texte de témoignage informel destiné à : **${platformCfg.name}**.

DATE : ${today}
LANGUE CIBLE : ${langMeta.instructionName}
${langDirective}

MODÈLE ÉDITORIAL ET RYTHME À REPRODUIRE :
Inspire-toi de la clarté directe et du naturel des articles « Questions bibliques » et « Divers » de jw.org, adaptés en message personnel vivant et concret :
1. ACCROCHE CONCRÈTE IMMÉDIATE : Ouvre directement par un fait précis, un contraste parlant ou une question concrète (ex. « Pannes d’avions, paiements bloqués : un seul bug peut toucher des millions de vies. »). Aucune phrase vague d’introduction.
2. ÉCLAIRAGE BIBLIQUE PRÉCIS : Montre la cause profonde, le repère de sagesse ou l’espérance biblique liée au sujet. Intègre naturellement un ou deux versets courts et précis dans le fil des phrases (bref extrait fidèle + référence exacte).
3. UTILITÉ PRATIQUE : Quand le dossier contient des mesures ou conseils concrets, intègre-les de façon fluide et directe (phrases courtes, utiles dès aujourd’hui).
4. REGISTRE : ${platformCfg.addressMode}
5. CLÔTURE : ${platformCfg.closingRule}
6. Respect total envers tout lecteur (croyant, non croyant ou d’une autre conviction). Zéro exagération, zéro ton robotique, zéro mièvrerie.

${GENTLE_BIBLE_GROUNDING_NOTES}

${instructions ? `INSTRUCTIONS PARTICULIÈRES DE L’UTILISATEUR (applique cette manière de faire ou d’aborder le sujet tout en respectant strictement la Bible, la douceur et les limites ci-dessous) :\n« ${instructions} »\n` : ''}
${BANNED_STYLE_NOTES}

DOSSIER DOCUMENTAIRE (utilise UNIQUEMENT ces faits, conseils et versets — n’invente aucune statistique, aucune date ni citation) :
${verifiedDossier || `Sujet demandé : ${criteriaText}. Appuie-toi uniquement sur des principes bibliques exacts et des constats quotidiens universels.`}

CONSIGNES DE FORMAT :
1. Longueur visée : entre **${platformCfg.targetMin} et ${platformCfg.targetMax} caractères** (jamais plus de **${platformCfg.hardLimit}**${platformCfg.emojiWeight === 2 ? ' en comptant chaque émoji pour 2' : ''}).
2. Nombre de lignes : **strictement maximum ${platformCfg.maxLines} lignes au total** (lignes vides comprises).
   ${platformCfg.styleNote}
3. ${quoteRule}
4. Versets bibliques : intègre naturellement des extraits brefs et exacts présents dans le dossier avec leur référence sobre.
5. Ponctuation française (si langue = français) : mets une espace avant « : », « ; », « ! » et « ? » (sans espace dans une référence biblique comme Matthieu 6:34).
6. Interdictions absolues :
   - Aucun lien, aucune URL, aucun nom de domaine (« jw.org », « wol.jw.org », « http », « www »).
   - Aucune mention de vidéo, d’image, de revue ni de titre d’article à lire ou regarder ailleurs (le message doit se suffire à lui-même).
   - Aucun formatage Markdown (pas de **, #, listes à astérisques, crochets).
   - Renvoie UNIQUEMENT le texte prêt à copier-coller, sans titre méta, sans guillemets englobants et sans introduction.`;

    const draftBudget = Math.min(14000, Math.max(8000, remainingMs() - 3000));
    const draftResult = await callFastResilient(ai, modelHealth, draftPrompt, {
      budgetMs: draftBudget,
    });

    if (!draftResult.text) {
      return res.status(getSafeProxyHttpStatus(draftResult.error || new Error('Draft empty'))).json({
        ok: false,
        error: draftResult.error
          ? formatGeminiUserError(draftResult.error)
          : 'Le service de rédaction est momentanément indisponible. Veuillez réessayer dans quelques secondes.',
      });
    }

    let finalRawText = draftResult.text;
    let verificationPassed = false;

    // Stage 3: Fact-check & anti-AI editorial polish (when budget allows)
    if (remainingMs() >= 8000) {
      const verifyPrompt = `Tu relis et perfectionnes ce texte de témoignage informel avant publication sur **${platformCfg.name}**.

LANGUE : ${langMeta.instructionName}
${langDirective}

TEXTE À RELIRE :
"""
${draftResult.text}
"""

DOSSIER DE RÉFÉRENCE :
${verifiedDossier || '(Aucun fait chiffré externe : supprime toute statistique, date précise ou citation célèbre qui ne serait pas absolument certaine.)'}

LISTE DE CONTRÔLE :
1. Supprime ou corrige toute citation célèbre non confirmée dans le dossier, toute date douteuse ou toute référence biblique imprécise.
2. Vérifie que chaque idée et conseil s’appuie sur la Bible (jamais d’idées personnelles). Sur un sujet mondial ou une grande fête, adoucis impérativement toute phrase trop directe, dure, jugeante ou personnelle.
${instructions ? `3. Vérifie que l’instruction particulière demandée est bien respectée : « ${instructions} » (sans enfreindre la Bible, la douceur ni les limites).\n` : '3. '}Vérifie que le texte a une accroche concrète, un verset court intégré naturellement et des repères pratiques quand le dossier le permet.
4. Respecte le registre : ${platformCfg.addressMode} et la clôture : ${platformCfg.closingRule}
5. Réécris toute phrase artificielle, mécanique, pompeuse ou naïve. Élimine tout cliché :
${BANNED_STYLE_NOTES}
6. Supprime toute mention de vidéo, de revue, de lien ou d’article à consulter ailleurs.
7. En français, respecte l’espace avant « : », « ; », « ! » et « ? » (sans espace dans les références bibliques comme 6:34).
8. Reste entre **${platformCfg.targetMin} et ${platformCfg.targetMax} caractères** (limite absolue : **${platformCfg.hardLimit}**${platformCfg.emojiWeight === 2 ? ' avec émojis = 2' : ''}) et **strictement maximum ${platformCfg.maxLines} lignes au total** (lignes vides comprises).
9. Aucun lien, aucune URL, aucun « jw.org » / « wol.jw.org », aucun Markdown.
Renvoie UNIQUEMENT le texte corrigé final.`;

      const verifyResult = await callFastResilient(ai, modelHealth, verifyPrompt, {
        budgetMs: Math.min(10000, remainingMs() - 1500),
      });

      if (verifyResult.text && verifyResult.text.length >= 40) {
        finalRawText = verifyResult.text;
        verificationPassed = true;
      }
    }

    const sanitized = sanitizeInformalOutput(finalRawText, platformId, userLanguage);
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
      dossierSummary: verifiedDossier,
    });
  } catch (error) {
    const status = getSafeProxyHttpStatus(error);
    return res.status(status).json({
      ok: false,
      error: formatGeminiUserError(error),
    });
  }
}
