import axios from 'axios';
import * as cheerio from 'cheerio';
import {
  getAiClient,
  PRIMARY_FLASH_MODEL,
  FALLBACK_FLASH_MODEL,
  SECONDARY_FALLBACK_FLASH_MODEL,
  buildModelConfig,
  withRetryAndFallback,
  isQuotaError,
  isTransientError,
  getSafeProxyHttpStatus,
  formatGeminiUserError,
} from './_lib/geminiClient.js';
import {
  normalizeLanguageCode,
  getLanguageMetaServer,
  buildLanguageEnforcementDirective,
} from './_lib/languages.js';

export const maxDuration = 60;

const PLATFORM_CONFIG = {
  whatsapp: {
    name: 'WhatsApp (statut texte)',
    hardLimit: 700,
    targetMin: 360,
    targetMax: 650,
    emojiWeight: 1,
    styleNote:
      'Format statut mobile chaleureux, aéré en 2 à 4 courtes phrases/blocs faciles à lire sur téléphone.',
  },
  facebook: {
    name: 'Facebook (publication)',
    hardLimit: 63206,
    targetMin: 600,
    targetMax: 1250,
    emojiWeight: 1,
    styleNote:
      'Publication structurée et fluide. Les 2 premières phrases doivent accrocher naturellement avant la coupure « Voir plus » (~477 caractères), puis développer l’explication, le verset, la citation célèbre et la synthèse.',
  },
  instagram: {
    name: 'Instagram (légende)',
    hardLimit: 2200,
    targetMin: 500,
    targetMax: 1350,
    emojiWeight: 1,
    maxHashtags: 5,
    styleNote:
      'Accroche forte dès les 120 premiers caractères, paragraphes courts aérés, ton inspirant et respectueux. Maximum 5 hashtags sobres en toute fin (facultatifs, aucun lien).',
  },
  x: {
    name: 'X (post standard)',
    hardLimit: 280,
    targetMin: 180,
    targetMax: 265,
    emojiWeight: 2,
    styleNote:
      'Message percutant, dense et harmonieux (strictement ≤ 265 caractères pondérés, les émojis comptant pour 2). Combine une idée forte, une référence/extrait biblique bref et une pensée finale ouverte.',
  },
  telegram: {
    name: 'Telegram (message)',
    hardLimit: 4096,
    targetMin: 650,
    targetMax: 1650,
    emojiWeight: 1,
    styleNote:
      'Développement harmonieux et bien rythmé : ouverture sur le thème, explication nuancée et logique, versets bibliques expliqués, citation célèbre pertinente, et synthèse apaisante.',
  },
  threads: {
    name: 'Threads (publication)',
    hardLimit: 500,
    targetMin: 260,
    targetMax: 470,
    emojiWeight: 1,
    styleNote:
      'Format conversationnel réfléchi et concis (≤ 470 caractères) : constat parlant, verset biblique éclairant et conclusion ouverte.',
  },
  linkedin: {
    name: 'LinkedIn (publication)',
    hardLimit: 3000,
    targetMin: 600,
    targetMax: 1400,
    emojiWeight: 1,
    styleNote:
      'Ton réfléchi, digne, posé et universel, adapté à un cadre professionnel ou intellectuel. Accroche claire dans les 140 premiers caractères, mise en perspective humaine, citation célèbre, principe biblique universel et conclusion constructive.',
  },
  sms: {
    name: 'SMS (message texte)',
    hardLimit: 160,
    targetMin: 95,
    targetMax: 155,
    emojiWeight: 1,
    isSms: true,
    styleNote:
      'Ultra-concis (≤ 155 caractères, sans émoji). Privilégie une phrase chaleureuse avec un principe/verset biblique bref et une pensée d’espoir. Si la langue utilise peu d’accents, reste en alphabet simple.',
  },
  phone: {
    name: 'Appel téléphonique (texte oral prêt à lire)',
    hardLimit: 2400,
    targetMin: 850,
    targetMax: 1650,
    emojiWeight: 1,
    isPhone: true,
    styleNote:
      'Script oral naturel, chaleureux, posé et fluide (~1 min 30 à 2 min 30 à voix haute), sans aucun émoji ni hashtag. Structure recommandée en paragraphes simples : salutation polie et respectueuse du temps de la personne, entrée en matière naturelle liée au sujet, courte explication bienveillante, lecture et commentaire simple d’un ou deux versets bibliques, brève citation célèbre si pertinente, puis conclusion ouverte laissant le choix de poursuivre ou de rappeler plus tard.',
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

function getLocalizedReferenceUrls(jwLang) {
  if (jwLang === 'en') {
    return {
      home: 'https://www.jw.org/en/',
      moreTopics: 'https://www.jw.org/en/library/article-series/more-topics/',
      questions: 'https://www.jw.org/en/bible-teachings/questions/',
      search: 'https://www.jw.org/en/search/',
      wol: 'https://wol.jw.org/en/wol/h/r1/lp-e',
    };
  }
  if (jwLang === 'es') {
    return {
      home: 'https://www.jw.org/es/',
      moreTopics: 'https://www.jw.org/es/biblioteca/articulos/mas-temas/',
      questions: 'https://www.jw.org/es/ense%C3%B1anzas-biblicas/preguntas/',
      search: 'https://www.jw.org/es/busqueda/',
      wol: 'https://wol.jw.org/es/wol/h/r4/lp-s',
    };
  }
  return {
    home: 'https://www.jw.org/fr/',
    moreTopics: 'https://www.jw.org/fr/biblioth%C3%A8que/rubriques/divers/',
    questions: 'https://www.jw.org/fr/la-bible-et-vous/questions-bibliques/',
    search: 'https://www.jw.org/fr/rechercher/',
    wol: 'https://wol.jw.org/fr/wol/h/r30/lp-f#h=91',
  };
}

async function fetchPageTitles(url, maxItems = 10) {
  try {
    const response = await axios.get(url, {
      timeout: 4500,
      maxRedirects: 3,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml',
      },
    });
    const html = String(response.data || '');
    if (!html) return [];
    const $ = cheerio.load(html);
    const seen = new Set();
    const titles = [];

    $('h1, h2, h3, .synopsis h3, .cardTitle, a.jwac').each((_, el) => {
      if (titles.length >= maxItems) return;
      const text = $(el).text().replace(/\s+/g, ' ').trim();
      if (text.length >= 14 && text.length <= 120 && !seen.has(text)) {
        // Skip boilerplate nav labels
        if (/^(cookies|menu|connexion|rechercher|search|buscar|jw\.org)$/i.test(text)) return;
        seen.add(text);
        titles.push(text);
      }
    });
    return titles;
  } catch {
    return [];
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

  // Build progressive slice respecting unicode code points and emoji weight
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

  // Prefer ending at the last full sentence boundary
  const sentenceEndMatches = [...acc.matchAll(/[.!?。！？](?=\s|$|["»”')])/g)];
  if (sentenceEndMatches.length > 0) {
    const last = sentenceEndMatches[sentenceEndMatches.length - 1];
    const endIdx = (last.index ?? 0) + 1;
    if (endIdx >= Math.floor(acc.length * 0.45)) {
      return acc.slice(0, endIdx).trim();
    }
  }

  // Otherwise cut cleanly at last whitespace without cutting mid-word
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

  // Remove markdown images completely ![alt](url)
  text = text.replace(/!\[[^\]]*\]\([^)]*\)/g, '');

  // Convert markdown links [label](url) to plain label (without URL)
  text = text.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1');

  // Remove raw URLs & official domain references (no links allowed)
  text = text.replace(/https?:\/\/\S+/gi, '');
  text = text.replace(/\bwww\.[a-z0-9.-]+\.[a-z]{2,}(?:\/\S*)?/gi, '');
  text = text.replace(/\b(?:wol\.)?jw\.org(?:\/\S*)?/gi, '');

  // Remove markdown heading markers, bold/italic asterisks, inline backticks
  text = text.replace(/^#{1,6}\s+/gm, '');
  text = text.replace(/\*\*([^*]+)\*\*/g, '$1');
  text = text.replace(/__([^_]+)__/g, '$1');
  text = text.replace(/(^|\s)\*([^*\n]+)\*(?=\s|[.,!?;:]|$)/g, '$1$2');
  text = text.replace(/`([^`]+)`/g, '$1');

  // Clean stray video/image label lines
  text = text.replace(/^\s*(?:vidéo|video|image|illustration|lien|link|source|enlace)\s*:\s*.*$/gim, '');

  // Normalize horizontal spaces & excessive blank lines
  text = text
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/[ \t]+([.,!?;:])/g, '$1')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/\(\s*\)/g, '')
    .trim();

  // Enforce max 5 hashtags on Instagram
  if (cfg.maxHashtags) {
    let seenTags = 0;
    text = text.replace(/#[\p{L}\p{N}_]+/gu, (tag) => {
      seenTags += 1;
      return seenTags <= cfg.maxHashtags ? tag : '';
    });
    text = text.replace(/[ \t]{2,}/g, ' ').trim();
  }

  // Strip trailing hashtags/emojis on SMS or phone scripts if any slipped through
  if (cfg.isSms || cfg.isPhone) {
    text = text.replace(/#[\p{L}\p{N}_]+/gu, '').replace(/\s{2,}/g, ' ').trim();
  }

  // Enforce hard platform character limit cleanly without cutting words
  text = trimToSentenceBoundary(text, cfg.hardLimit, cfg.emojiWeight || 1);

  return text;
}

function buildCriteriaInstruction(criteria, country, topic) {
  switch (criteria) {
    case 'latest_news':
      return 'Base le point de départ sur les dernières actualités générales récentes et pertinentes pour le quotidien des lecteurs.';
    case 'country_news':
      return country
        ? `Base le point de départ sur l’actualité récente concernant ce pays : « ${country} ». Reste factuel, bienveillant et apolitique.`
        : 'Base le point de départ sur des sujets d’actualité locale et quotidienne qui touchent la vie des citoyens, en restant apolitique et bienveillant.';
    case 'world_news':
      return 'Base le point de départ sur les grandes tendances et actualités mondiales actuelles (paix, économie, climat, santé, solidarité), de façon neutre et apolitique.';
    case 'big_questions':
      return 'Traite une grande question existentielle universelle (ex. le sens de la vie, la souffrance, l’avenir de la terre, la paix durable, la mort et l’espoir).';
    case 'events':
      return 'Appuie-toi sur des événements récents ou à venir (saisons, célébrations universelles, grands événements sociaux ou commémorations pertinentes) pour offrir une réflexion positive.';
    case 'custom_topic':
      return topic
        ? `Développe précisément ce sujet demandé par l’utilisateur : « ${topic} ».`
        : 'Choisis librement un thème universel encourageant tiré des ressources bibliques de référence.';
    case 'auto':
    default:
      return 'Sélectionne automatiquement un thème particulièrement pertinent, profond et actuel parmi les thèmes des pages de référence officielles ci-dessous.';
  }
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Method Not Allowed' });
  }

  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');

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
    const platformCfg = PLATFORM_CONFIG[platformId];
    const refs = getLocalizedReferenceUrls(langMeta.jwLang);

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

    // Gather live themes from official pages in parallel (best-effort, fast timeout)
    const [homeThemes, moreTopicsTitles, questionTitles] = await Promise.all([
      fetchPageTitles(refs.home, 8),
      fetchPageTitles(refs.moreTopics, 6),
      fetchPageTitles(refs.questions, 6),
    ]);

    const referenceThemesBlock = [
      homeThemes.length ? `Thèmes page d’accueil : ${homeThemes.join(' | ')}` : '',
      moreTopicsTitles.length ? `Rubriques diverses : ${moreTopicsTitles.join(' | ')}` : '',
      questionTitles.length ? `Questions bibliques : ${questionTitles.join(' | ')}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    const wantsLiveNews =
      criteria === 'latest_news' ||
      criteria === 'country_news' ||
      criteria === 'world_news' ||
      criteria === 'events';

    const criteriaText = buildCriteriaInstruction(criteria, country, topic);
    const langDirective = buildLanguageEnforcementDirective(userLanguage);

    const prompt = `Tu rédiges un message court et harmonieux de prédication et témoignage informels destiné à être publié directement en statut ou post sur **${platformCfg.name}**.

DATE DU JOUR : ${today}
LANGUE CIBLE : ${langMeta.instructionName}
${langDirective}

CRITÈRE CHOISI :
${criteriaText}

THÈMES ET RESSOURCES DE RÉFÉRENCE (pour t’inspirer des sujets — NE CITE JAMAIS les URLs ni les noms de domaine !) :
${referenceThemesBlock || 'Thèmes bibliques universels : espoir, paix, famille, sens de la vie, courage, avenir de la terre, maîtrise des inquiétudes.'}

CONTRAINTES ABSOLUES :
1. **LONGUEUR STRICTEMENT ADAPTÉE** : Vise entre **${platformCfg.targetMin} et ${platformCfg.targetMax} caractères** et ne dépasse JAMAIS **${platformCfg.hardLimit} caractères**${platformCfg.emojiWeight === 2 ? ' (en comptant chaque émoji pour 2 caractères)' : ''}.
   ${platformCfg.styleNote}
2. **TON UNIVERSEL** : Le texte doit parler avec respect, logique, chaleur et conviction à **tous les lecteurs** (non chrétiens, chrétiens et personnes d’autres religions). Aucun ton moralisateur, agressif, polémique ou exclusif. Aucune prise de position politique.
3. **RICHESSE ET STRUCTURE HARMONIEUSE** : Associe naturellement selon la place disponible :
   - une ouverture ancrée dans le sujet ou la vie quotidienne,
   - une explication claire et réfléchie,
   - un ou plusieurs versets bibliques pertinents (cités avec justesse et brièveté),
   - une citation célèbre pertinente et véridique (si la longueur le permet, ex. pour Facebook, Instagram, Telegram, LinkedIn, Threads ou WhatsApp),
   - une synthèse harmonieuse qui élève la pensée et laisse la réflexion ouverte.
4. **INTERDICTIONS STRICTES** :
   - **AUCUN lien, AUCUNE URL, AUCUN nom de site** (n’écris jamais « jw.org », « wol.jw.org », « http », « www », etc.).
   - **AUCUNE image, AUCUNE vidéo, AUCUNE mention de média** ni de « voir cette vidéo ».
   - **AUCUN formatage Markdown** (pas de **, pas de #, pas de listes à astérisques, pas de crochets). Texte brut propre prêt à copier-coller.
   - Ne renvoie QUE le message final, sans guillemets englobants, sans titre méta et sans phrase d’introduction comme « Voici une proposition ».`;

    const ai = getAiClient();
    const tools = wantsLiveNews ? [{ googleSearch: {} }] : undefined;

    let genRes;
    const baseRetryOpts = {
      retries: 2,
      secondaryFallbackFn: () =>
        ai.models.generateContent({
          model: SECONDARY_FALLBACK_FLASH_MODEL,
          contents: prompt,
          config: buildModelConfig(SECONDARY_FALLBACK_FLASH_MODEL),
        }),
    };

    if (tools) {
      try {
        genRes = await ai.models.generateContent({
          model: PRIMARY_FLASH_MODEL,
          contents: prompt,
          config: buildModelConfig(PRIMARY_FLASH_MODEL, { tools }),
        });
      } catch (toolErr) {
        if (!isQuotaError(toolErr) && !isTransientError(toolErr)) {
          // Graceful fallback without grounding tool if tool unsupported/unavailable
          genRes = await withRetryAndFallback(
            () =>
              ai.models.generateContent({
                model: PRIMARY_FLASH_MODEL,
                contents: prompt,
                config: buildModelConfig(PRIMARY_FLASH_MODEL),
              }),
            () =>
              ai.models.generateContent({
                model: FALLBACK_FLASH_MODEL,
                contents: prompt,
                config: buildModelConfig(FALLBACK_FLASH_MODEL),
              }),
            baseRetryOpts
          );
        } else {
          genRes = await withRetryAndFallback(
            () =>
              ai.models.generateContent({
                model: PRIMARY_FLASH_MODEL,
                contents: prompt,
                config: buildModelConfig(PRIMARY_FLASH_MODEL),
              }),
            () =>
              ai.models.generateContent({
                model: FALLBACK_FLASH_MODEL,
                contents: prompt,
                config: buildModelConfig(FALLBACK_FLASH_MODEL),
              }),
            baseRetryOpts
          );
        }
      }
    } else {
      genRes = await withRetryAndFallback(
        () =>
          ai.models.generateContent({
            model: PRIMARY_FLASH_MODEL,
            contents: prompt,
            config: buildModelConfig(PRIMARY_FLASH_MODEL),
          }),
        () =>
          ai.models.generateContent({
            model: FALLBACK_FLASH_MODEL,
            contents: prompt,
            config: buildModelConfig(FALLBACK_FLASH_MODEL),
          }),
        baseRetryOpts
      );
    }

    const sanitized = sanitizeInformalOutput(genRes?.text || '', platformId);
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
    });
  } catch (error) {
    const status = getSafeProxyHttpStatus(error);
    return res.status(status).json({
      ok: false,
      error: formatGeminiUserError(error),
    });
  }
}
