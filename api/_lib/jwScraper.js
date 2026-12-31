import * as cheerio from 'cheerio';
import axios from 'axios';
import axiosRetryPkg from 'axios-retry';
import { convert } from 'html-to-text';
import {
  getCachedValue,
  setCachedValue,
  isAuthOrConfigError,
  runCoalesced,
  withTimeout,
  callFastResilient,
} from './geminiClient.js';

const axiosRetry = typeof axiosRetryPkg === 'function' ? axiosRetryPkg : axiosRetryPkg.default;
axiosRetry(axios, { retries: 2, retryDelay: axiosRetry.exponentialDelay });

const scraperAxios = axios.create({
  timeout: 8000,
  validateStatus: (status) => status >= 200 && status < 500,
});

// Clean UA without Chrome/125.0.0.0 token avoids CloudFront 202 challenge on wol.jw.org (returns HTTP 200 OK)
const BROWSER_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
};

const GENERIC_WOL_PATTERNS = [
  /site agréé par les témoins de jéhovah/i,
  /permet d[’']effectuer des recherches dans leurs publications/i,
  /nombreuses langues disponibles/i,
  /authorized website of jehovah[’']s witnesses/i,
  /research in publications of jehovah[’']s witnesses/i,
  /sitio autorizado de los testigos de jehová/i,
  /bibliothèque en ligne watchtower/i,
  /watchtower online library/i,
  /biblioteca en línea watchtower/i,
];

export function isGenericWolDescription(text = '') {
  const clean = String(text || '').trim();
  if (!clean) return true;
  return GENERIC_WOL_PATTERNS.some((re) => re.test(clean));
}

export function cleanArticleTitle(rawTitle = '') {
  return String(rawTitle || '')
    .replace(/\s*[—–|-]\s*(BIBLIOTHÈQUE EN LIGNE Watchtower|Watchtower ONLINE LIBRARY|BIBLIOTECA EN LÍNEA Watchtower)\s*$/i, '')
    .trim();
}

export function getSiteConfig(lang = 'fr') {
  if (lang === 'en') {
    return {
      wolLang: 'en',
      wolRegion: 'r1',
      wolLp: 'lp-e',
      wolHome: 'https://wol.jw.org/en/wol/h/r1/lp-e',
      wolSearchBase: 'https://wol.jw.org/en/wol/s/r1/lp-e',
      jwSearchBase: 'https://www.jw.org/en/search/',
      jwResultsLink: '/results/E/all?q=',
      mediatorLang: 'E',
    };
  }
  if (lang === 'es') {
    return {
      wolLang: 'es',
      wolRegion: 'r4',
      wolLp: 'lp-s',
      wolHome: 'https://wol.jw.org/es/wol/h/r4/lp-s',
      wolSearchBase: 'https://wol.jw.org/es/wol/s/r4/lp-s',
      jwSearchBase: 'https://www.jw.org/es/busquedas/',
      jwResultsLink: '/results/S/all?q=',
      mediatorLang: 'S',
    };
  }
  return {
    wolLang: 'fr',
    wolRegion: 'r30',
    wolLp: 'lp-f',
    wolHome: 'https://wol.jw.org/fr/wol/h/r30/lp-f',
    wolSearchBase: 'https://wol.jw.org/fr/wol/s/r30/lp-f',
    jwSearchBase: 'https://www.jw.org/fr/rechercher/',
    jwResultsLink: '/results/F/all?q=',
    mediatorLang: 'F',
  };
}

export function buildJwSearchUrl(query = '', lang = 'fr') {
  const cfg = getSiteConfig(lang);
  const cleanQ = String(query || '').replace(/https?:\/\/\S+/g, '').trim();
  if (!cleanQ) return cfg.jwSearchBase;
  return `${cfg.jwSearchBase}?q=${encodeURIComponent(cleanQ)}&link=${encodeURIComponent(cfg.jwResultsLink)}`;
}

function isWafOrEmptyHtml(status, html) {
  if (status !== 200 || !html || typeof html !== 'string') return true;
  if (html.length < 600) return true;
  if (/awsWaf|AwsWafIntegration|challenge-platform|cf-browser-verification/i.test(html)) {
    return true;
  }
  return false;
}

function resolveAbsoluteUrl(rawUrl, baseUrl) {
  if (!rawUrl) return '';
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.startsWith('data:') || trimmed.startsWith('javascript:')) return '';
  try {
    return new URL(trimmed, baseUrl).href;
  } catch {
    return '';
  }
}

function isVideoOrBroadcastThumbnail(imgUrl = '', caption = '') {
  const lower = String(imgUrl || '').toLowerCase();
  const capLower = String(caption || '').toLowerCase();
  if (!lower) return false;
  if (
    /(?:^|[/_.-])(?:jwb(?:cov|vod|ai|nws)?|pub-jwb|osg)(?:[/_.-]|$)/i.test(lower) ||
    lower.includes('tv.jw.org') ||
    lower.includes('/mediaitems/') ||
    lower.includes('/thumbnail') ||
    /\/img\/p\/50\d{6,}\//i.test(lower) ||
    /\/50\d{6,}_univ_/i.test(lower)
  ) {
    return true;
  }
  if (
    capLower.includes('vignette officielle') ||
    capLower.includes('aperçu vidéo') ||
    capLower.includes('video thumbnail') ||
    capLower.includes('jw broadcasting') ||
    capLower.includes('jw télédiffusion')
  ) {
    return true;
  }
  return false;
}

function isUsefulContentImage(imgUrl, caption = '') {
  if (!imgUrl) return false;
  const lower = imgUrl.toLowerCase();
  if (lower.endsWith('.svg') || lower.includes('sprite') || lower.includes('favicon')) return false;
  if (lower.includes('pixel') || lower.includes('1x1') || lower.includes('logo')) return false;
  if (lower.includes('blank.') || lower.includes('spinner')) return false;
  if (isVideoOrBroadcastThumbnail(imgUrl, caption)) return false;
  return /^https?:\/\//i.test(imgUrl);
}

export function extractUrlsFromText(text = '') {
  const matches = text.match(/https?:\/\/[^\s"'<>)\]]+/g) || [];
  return matches.map((u) => u.replace(/[.,;:!?]+$/, ''));
}

export function resolveFinderDocToWolUrl(urlStr = '', fallbackLang = 'fr') {
  try {
    const parsed = new URL(urlStr.trim());
    if (!/jw\.org$/i.test(parsed.hostname) || !parsed.pathname.toLowerCase().includes('/finder')) {
      return null;
    }
    let docId = '';
    let wtlocale = '';
    for (const [k, v] of parsed.searchParams.entries()) {
      const lowerK = k.toLowerCase();
      if (lowerK === 'docid' && /^\d+$/.test(v.trim())) {
        docId = v.trim();
      } else if (lowerK === 'wtlocale' && v.trim()) {
        wtlocale = v.trim().toUpperCase();
      }
    }
    if (!docId) return null;

    const resolvedLang =
      wtlocale === 'E' ? 'en' : wtlocale === 'S' ? 'es' : wtlocale === 'F' ? 'fr' : fallbackLang;
    const cfg = getSiteConfig(resolvedLang);
    return `https://wol.jw.org/${cfg.wolLang}/wol/d/${cfg.wolRegion}/${cfg.wolLp}/${docId}`;
  } catch {
    return null;
  }
}

export function normalizeDirectUrls(inputStr = '', extraRefs = []) {
  const candidates = [];
  if (typeof inputStr === 'string') {
    const trimmed = inputStr.trim();
    if (/^(wol\.jw\.org|www\.jw\.org|jw\.org)\//i.test(trimmed)) {
      candidates.push(`https://${trimmed}`);
    }
    candidates.push(...extractUrlsFromText(inputStr));
  }
  if (Array.isArray(extraRefs)) {
    for (const ref of extraRefs) {
      if (typeof ref === 'string' && ref.trim()) {
        const clean = ref.trim();
        if (/^https?:\/\//i.test(clean)) candidates.push(clean);
        else if (/^(wol\.jw\.org|www\.jw\.org|jw\.org)/i.test(clean)) candidates.push(`https://${clean}`);
      }
    }
  }
  return [...new Set(candidates)].filter(Boolean);
}

const MONTH_MAP = {
  janvier: '01', january: '01', enero: '01',
  fevrier: '02', february: '02', febrero: '02',
  mars: '03', march: '03', marzo: '03',
  avril: '04', april: '04', abril: '04',
  mai: '05', may: '05', mayo: '05',
  juin: '06', june: '06', junio: '06',
  juillet: '07', july: '07', julio: '07',
  aout: '08', august: '08', agosto: '08',
  septembre: '09', september: '09', septiembre: '09',
  octobre: '10', october: '10', octubre: '10',
  novembre: '11', november: '11', noviembre: '11',
  decembre: '12', december: '12', diciembre: '12',
};

const MONTH_NAMES_FR = [
  '', 'Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin',
  'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre',
];

function normalizeAscii(str = '') {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function tokenizeNormalized(str = '') {
  return normalizeAscii(str)
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter((t) => t.length >= 2 || /^\d+$/.test(t));
}

function extractMeetingDateCandidate(rawInput = '', meta = null) {
  const norm = normalizeAscii(decodeURIComponentSafe(rawInput)).replace(/[-_]+/g, ' ');
  const monthNamesPattern = Object.keys(MONTH_MAP).join('|');

  // Pattern 1: "du 2 au 8 fevrier 2026" / "2-8 fevrier 2026" / "2 al 8 de febrero de 2026"
  const re1 = new RegExp(
    `(?:\\bdu\\s+)?(\\d{1,2})(?:er)?\\s*(?:au|al|to)?\\s*\\d{1,2}(?:er)?\\s+(?:de\\s+)?(${monthNamesPattern})(?:\\s+(?:de\\s+)?(20\\d{2}))?`,
    'i'
  );
  // Pattern 2: cross-month "26 janvier au 1er fevrier 2026"
  const re2 = new RegExp(
    `(?:\\bdu\\s+)?(\\d{1,2})(?:er)?\\s+(${monthNamesPattern})\\s*(?:au|al|to)?\\s*\\d{1,2}(?:er)?\\s+(?:${monthNamesPattern})(?:\\s+(20\\d{2}))?`,
    'i'
  );
  // Pattern 3: English "February 2-8, 2026"
  const re3 = new RegExp(
    `(${monthNamesPattern})\\s+(\\d{1,2})\\s*(?:to)?\\s*(?:(?:${monthNamesPattern})\\s+)?\\d{1,2}(?:,?\\s*(20\\d{2}))?`,
    'i'
  );

  let day = '';
  let monthName = '';
  let year = '';

  const m2 = norm.match(re2);
  const m1 = !m2 ? norm.match(re1) : null;
  const m3 = !m2 && !m1 ? norm.match(re3) : null;

  if (m2) {
    day = m2[1];
    monthName = m2[2];
    year = m2[3] || '';
  } else if (m1) {
    day = m1[1];
    monthName = m1[2];
    year = m1[3] || '';
  } else if (m3) {
    monthName = m3[1];
    day = m3[2];
    year = m3[3] || '';
  }

  if (!day || !monthName) return null;
  const monthNum = MONTH_MAP[monthName.toLowerCase()];
  if (!monthNum) return null;

  const resolvedYear = year || meta?.year || (norm.match(/\b(20\d{2})\b/)?.[1] || '');
  if (!resolvedYear) return null;

  const dayInt = Number(day);
  if (Number.isNaN(dayInt) || dayInt < 1 || dayInt > 31) return null;

  return {
    year: resolvedYear,
    monthNum,
    dayNum: String(dayInt).padStart(2, '0'),
    startDay: String(dayInt),
    monthName: monthName.toLowerCase(),
  };
}

function decodeURIComponentSafe(str = '') {
  try {
    return decodeURIComponent(str);
  } catch {
    return String(str || '');
  }
}

async function resolveWolMeetingDateUrl(dateInfo, lang = 'fr') {
  if (!dateInfo?.year || !dateInfo?.monthNum || !dateInfo?.dayNum) return [];
  const cfg = getSiteConfig(lang);
  const dtUrl = `https://wol.jw.org/${cfg.wolLang}/wol/dt/${cfg.wolRegion}/${cfg.wolLp}/${dateInfo.year}/${dateInfo.monthNum}/${dateInfo.dayNum}`;
  const cacheKey = `woldate:v1:${dtUrl}`;
  const cached = await getCachedValue(cacheKey);
  if (Array.isArray(cached) && cached.length > 0) return cached;

  try {
    const res = await scraperAxios.get(dtUrl, { headers: BROWSER_HEADERS, timeout: 8000 });
    const html = typeof res.data === 'string' ? res.data : '';
    if (isWafOrEmptyHtml(res.status, html)) return [];

    const $ = cheerio.load(html);
    const candidates = [];
    $('a[href*="/wol/d/"]').each((_, el) => {
      const href = resolveAbsoluteUrl($(el).attr('href'), dtUrl);
      if (!href) return;
      const cleanHref = href.split('#')[0].split('?')[0];
      const text = $(el).text().replace(/\s+/g, ' ').trim();
      const normText = normalizeAscii(text);
      let score = 0;

      // MWB doc IDs on WOL follow 2020YYxxx pattern; prioritize Cahier / Workbook links
      if (/\/wol\/d\/[^/]+\/[^/]+\/2020\d+/i.test(cleanHref)) score += 40;
      if (
        normText.includes('cahier') ||
        normText.includes('meeting workbook') ||
        normText.includes('guia de actividades')
      ) {
        score += 35;
      }
      if (normText.includes(dateInfo.monthName)) score += 15;
      const words = new Set(tokenizeNormalized(text));
      if (words.has(dateInfo.startDay)) score += 25;

      // Deprioritize "Examinons les Ecritures" (110...) & previous Watchtower summaries unless nothing else exists
      if (/\/wol\/d\/[^/]+\/[^/]+\/11020\d+/i.test(cleanHref)) score -= 25;
      if (normText.includes('sommaire')) score -= 15;

      candidates.push({ url: cleanHref, score });
    });

    const uniqueSorted = [];
    const seen = new Set();
    for (const c of candidates.sort((a, b) => b.score - a.score)) {
      if (!seen.has(c.url) && c.score > 0) {
        seen.add(c.url);
        uniqueSorted.push(c.url);
      }
    }

    if (uniqueSorted.length > 0) {
      await setCachedValue(cacheKey, uniqueSorted, 86400 * 7);
    }
    return uniqueSorted;
  } catch {
    return [];
  }
}

/**
 * Extracts structured publication metadata (pub code, issue YYYYMM, human label, article slug)
 * from any www.jw.org Watchtower, Ministry Workbook, or book URL.
 */
export function parseJwOrgUrlMetadata(urlStr = '', lang = 'fr') {
  try {
    const parsed = new URL(urlStr);
    const segments = parsed.pathname.split('/').filter(Boolean);
    const normPath = normalizeAscii(parsed.pathname);

    let pub = '';
    const finderDocMatch = urlStr.match(/[?&]docid=(\d+)/i);
    if (finderDocMatch?.[1]) {
      const idStr = finderDocMatch[1];
      if (/^2020\d{5}$/.test(idStr)) pub = 'mwb';
      else if (/^110\d+$/.test(idStr)) pub = 'book';
      else if (/^202\d{4}$/.test(idStr) || /^4020\d+$/.test(idStr)) pub = 'w';
    }
    if (pub) {
      // keep docid-inferred pub
    } else if (normPath.includes('mwb') || normPath.includes('cahier-vie-et-ministere') || normPath.includes('meeting-workbook') || normPath.includes('guia-de-actividades')) {
      pub = 'mwb';
    } else if (normPath.includes('tour-de-garde-etude') || normPath.includes('watchtower-study') || normPath.includes('atalaya-estudio')) {
      pub = 'w';
    } else if (normPath.includes('tour-de-garde') || normPath.includes('watchtower') || normPath.includes('atalaya')) {
      pub = 'wp';
    } else if (normPath.includes('vivez-pour-toujours') || normPath.includes('enjoy-life-forever') || normPath.includes('disfrute-de-la-vida')) {
      pub = 'lff';
    } else if (normPath.includes('histoires-de-la-bible') || normPath.includes('bible-stories') || normPath.includes('historias-de-la-biblia') || /\blfb\b/.test(normPath)) {
      pub = 'lfb';
    } else if (normPath.includes('rendre-temoignage') || normPath.includes('bearing-witness') || normPath.includes('testimonio-cabal') || /\bbt\b/.test(normPath)) {
      pub = 'bt';
    } else if (normPath.includes('culte-pur') || normPath.includes('pure-worship') || normPath.includes('adoracion-pura') || /\brr\b/.test(normPath)) {
      pub = 'rr';
    } else if (normPath.includes('approchez-vous-de-jehovah') || normPath.includes('draw-close-to-jehovah') || normPath.includes('acerquemonos-a-jehova') || /\bcl\b/.test(normPath)) {
      pub = 'cl';
    } else if (normPath.includes('/livres/') || normPath.includes('/books/') || normPath.includes('/libros/')) {
      pub = 'book';
    }

    const yearMatch = normPath.match(/\b(20\d{2})\b/);
    const year = yearMatch ? yearMatch[1] : '';

    // Find all month occurrences in order so bi-monthly issues (e.g. janvier-fevrier -> 01) resolve cleanly
    const foundMonths = [];
    for (const [mName, mNum] of Object.entries(MONTH_MAP)) {
      const idx = normPath.indexOf(mName);
      if (idx >= 0) {
        foundMonths.push({ idx, mNum, mName });
      }
    }
    foundMonths.sort((a, b) => a.idx - b.idx);
    const firstMonthNum = foundMonths[0]?.mNum || '';
    const secondMonthNum = foundMonths[1]?.mNum || '';
    const issue = year && firstMonthNum ? `${year}${firstMonthNum}` : '';

    // Identify article slug vs issue slug
    const contentSegments = segments.filter(
      (s) => !/^(fr|en|es|bibliotheque|library|biblioteca|revues|magazines|livres|books|libros|cahier-vie-et-ministere|jw-meeting-workbook|guia-actividades-reunion-testigos)$/i.test(s)
    );
    const issueSegmentIdx = contentSegments.findIndex((s) =>
      /(tour-de-garde|watchtower|atalaya|-mwb\b|vivez-pour-toujours|enjoy-life|histoires-de-la-bible|bible-stories|rendre-temoignage|bearing-witness|culte-pur|pure-worship|approchez-vous-de-jehovah|draw-close)/i.test(normalizeAscii(s))
    );
    const tailSegments =
      issueSegmentIdx >= 0 && contentSegments.length > issueSegmentIdx + 1
        ? contentSegments.slice(issueSegmentIdx + 1)
        : [];
    const articleSlug =
      tailSegments.length > 0
        ? decodeURIComponent(tailSegments[tailSegments.length - 1])
        : contentSegments.length > 1
          ? decodeURIComponent(contentSegments[contentSegments.length - 1])
          : '';

    let fallbackLabel = '';
    if (pub === 'w') {
      const mLabel = firstMonthNum ? MONTH_NAMES_FR[Number(firstMonthNum)] : '';
      fallbackLabel = `La Tour de Garde (édition d'étude)${mLabel || year ? ` — ${[mLabel, year].filter(Boolean).join(' ')}` : ''}`;
    } else if (pub === 'wp') {
      const mLabel = firstMonthNum ? MONTH_NAMES_FR[Number(firstMonthNum)] : '';
      fallbackLabel = `La Tour de Garde${mLabel || year ? ` — ${[mLabel, year].filter(Boolean).join(' ')}` : ''}`;
    } else if (pub === 'mwb') {
      const m1 = firstMonthNum ? MONTH_NAMES_FR[Number(firstMonthNum)] : '';
      const m2 = secondMonthNum && secondMonthNum !== firstMonthNum ? MONTH_NAMES_FR[Number(secondMonthNum)] : '';
      const dateStr = [m1 && m2 ? `${m1}-${m2}` : m1, year].filter(Boolean).join(' ');
      fallbackLabel = `Cahier Vie et Ministère${dateStr ? ` — ${dateStr}` : ''}`;
    } else if (pub === 'lff') {
      fallbackLabel = 'Livre « Vivez pour toujours ! »';
    } else if (pub === 'lfb') {
      fallbackLabel = 'Livre « Histoires de la Bible » (lfb)';
    } else if (pub === 'bt') {
      fallbackLabel = 'Livre « Rendre pleinement témoignage » (bt)';
    } else if (pub === 'rr') {
      fallbackLabel = 'Livre « Le culte pur » (rr)';
    } else if (pub === 'cl') {
      fallbackLabel = 'Livre « Approchez-vous de Jéhovah » (cl)';
    } else if (pub === 'book') {
      fallbackLabel = 'Publication biblique JW.ORG';
    }

    return {
      pub,
      issue,
      year,
      firstMonthNum,
      articleSlug,
      fallbackLabel,
      lang,
    };
  } catch {
    return { pub: '', issue: '', year: '', firstMonthNum: '', articleSlug: '', fallbackLabel: '', lang };
  }
}

/**
 * Resolves exact issue metadata, publication name + date, article list, and high-res cover/article image
 * from the official b.jw-cdn.org pub-media JSON API (always HTTP 200 OK, zero WAF, zero Gemini quota).
 */
export async function resolvePubMediaForUrl(urlStr = '', lang = 'fr') {
  const meta = parseJwOrgUrlMetadata(urlStr, lang);
  if (!meta.pub || meta.pub === 'book') return null;

  const { mediatorLang } = getSiteConfig(lang);
  const cacheKey = `pubmedia:v3:${meta.pub}:${meta.issue || 'all'}:${mediatorLang}`;
  let pubData = await getCachedValue(cacheKey);

  if (!pubData) {
    try {
      const issueParam = meta.issue ? `&issue=${meta.issue}` : '';
      const apiUrl = `https://b.jw-cdn.org/apis/pub-media/GETPUBMEDIALINKS?output=json&pub=${encodeURIComponent(meta.pub)}${issueParam}&langwritten=${mediatorLang}&alllangs=0`;
      const res = await scraperAxios.get(apiUrl, { timeout: 8000 });
      if (res.status === 200 && res.data && typeof res.data === 'object') {
        pubData = res.data;
        await setCachedValue(cacheKey, pubData, 86400 * 7);
      }
    } catch (e) {
      console.log('pub-media error:', e?.message || e);
    }
  }

  if (!pubData) {
    return meta.fallbackLabel
      ? {
          pub: meta.pub,
          pubName: meta.fallbackLabel.split(' — ')[0],
          formattedDate: meta.fallbackLabel.split(' — ')[1] || '',
          publicationLabel: meta.fallbackLabel,
          pubImage: '',
          matchedTitle: meta.articleSlug ? meta.articleSlug.replace(/[-_]+/g, ' ').trim() : '',
          matchedImage: '',
          articles: [],
        }
      : null;
  }

  const pubName = pubData.pubName || pubData.parentPubName || meta.fallbackLabel || 'Publication JW.ORG';
  const formattedDate = pubData.formattedDate || '';
  const publicationLabel = formattedDate ? `${pubName} — ${formattedDate}` : pubName;
  const pubImage = pubData.pubImage?.url || '';

  const mp3Tracks = Array.isArray(pubData.files?.[mediatorLang]?.MP3)
    ? pubData.files[mediatorLang].MP3
    : [];
  const articles = mp3Tracks
    .filter((t) => t?.title)
    .map((t) => ({
      title: String(t.title).replace(/\u200B/g, '').trim(),
      track: t.track || 0,
      image: t.trackImage?.url || '',
    }));

  let matchedArticle = null;
  if (meta.articleSlug && articles.length > 0) {
    const slugTokens = tokenizeNormalized(meta.articleSlug).filter(
      (t) => !/^(programme|pour|reunion|vie|et|ministere|du|au|les|des|une|dans|sur|la|le|de)$/.test(t)
    );
    const slugDayNumbers = slugTokens.filter((t) => /^\d{1,2}$/.test(t));

    let bestScore = -999;
    for (const art of articles) {
      const artTokens = new Set(tokenizeNormalized(art.title));
      let score = 0;
      let dayMatches = 0;
      for (const tok of slugTokens) {
        if (artTokens.has(tok)) {
          if (/^\d{1,2}$/.test(tok)) {
            score += 8;
            dayMatches += 1;
          } else {
            score += tok.length >= 4 ? 4 : 2;
          }
        }
      }
      if (slugDayNumbers.length > 0) {
        if (dayMatches === slugDayNumbers.length) {
          score += 20;
        } else if (dayMatches === 0) {
          score -= 10;
        }
      }
      if (score > bestScore) {
        bestScore = score;
        matchedArticle = art;
      }
    }
  }

  // If URL pointed to the issue index (no specific article slug), pick cover image + first article if available
  const cleanMatchedTitle = matchedArticle?.title
    ? matchedArticle.title.replace(/\s*\([^)]*\)\s*$/, '').trim()
    : '';

  return {
    pub: meta.pub,
    pubName,
    formattedDate,
    publicationLabel,
    pubImage,
    matchedTitle: cleanMatchedTitle || (articles.length > 0 && !meta.articleSlug ? articles[0].title : ''),
    matchedImage: matchedArticle?.image || pubImage || articles[0]?.image || '',
    articles,
  };
}

function extractNaturalKeyFromVideoRef(href = '', dataVideo = '') {
  if (href && href.includes('/wol/rslink/')) return '';
  const candidates = [dataVideo, href].filter(Boolean);
  for (const raw of candidates) {
    let decoded = raw;
    try {
      decoded = decodeURIComponent(raw);
    } catch {
      decoded = raw;
    }

    const lankMatch = decoded.match(/[?&]lank=([^&#\s]+)/i);
    if (lankMatch?.[1]) return lankMatch[1];

    const mediaItemMatch = decoded.match(/\/mediaitems\/[^/]+\/([^/?#\s]+)/i);
    if (mediaItemMatch?.[1]) return mediaItemMatch[1];

    const pubTrackMatch = decoded.match(/pub=([a-z0-9_-]+).*?track=(\d+)/i);
    if (pubTrackMatch?.[1] && pubTrackMatch?.[2]) {
      return `pub-${pubTrackMatch[1]}_${pubTrackMatch[2]}_VIDEO`;
    }

    const docTrackMatch = decoded.match(/(?:webpubvid:\/\/|\/finder).*?docid=(\d+).*?(?:track=(\d+))?/i);
    if (docTrackMatch?.[1]) {
      return `docid-${docTrackMatch[1]}_${docTrackMatch[2] || '1'}_VIDEO`;
    }
  }
  return '';
}

async function fetchMediatorMediaItem(langCode, mediaId) {
  if (!mediaId) return null;
  const cacheKey = `mediator:item:${langCode}:${mediaId}`;
  const cached = await getCachedValue(cacheKey);
  if (cached) return cached;

  try {
    const apiUrl = `https://b.jw-cdn.org/apis/mediator/v1/media-items/${langCode}/${encodeURIComponent(mediaId)}`;
    const res = await scraperAxios.get(apiUrl, { timeout: 5000 });
    const item = res?.data?.media?.[0];
    if (!item) return null;

    const thumb =
      item.images?.wss?.lg ||
      item.images?.wsr?.lg ||
      item.images?.lsr?.lg ||
      item.images?.pnr?.lg ||
      item.images?.sqs?.lg ||
      '';
    const files = Array.isArray(item.files)
      ? item.files
          .filter((f) => f?.progressiveDownloadURL)
          .map((f) => ({
            label: f.label || 'MP4',
            format: f.format || 'MP4',
            url: f.progressiveDownloadURL,
          }))
      : [];

    const parsed = {
      id: mediaId,
      title: item.title || 'Média JW.org',
      duration: item.durationFormattedHHMM || '',
      thumbnail: thumb,
      pageUrl: `https://www.jw.org/finder?lank=${mediaId}&wtlocale=${langCode}`,
      files,
    };
    await setCachedValue(cacheKey, parsed, 86400 * 7);
    return parsed;
  } catch (e) {
    console.log('Mediator media item error:', e?.message || e);
    return null;
  }
}

async function fetchMediatorCategoryFlat(langCode, categoryKey) {
  if (!categoryKey) return [];
  try {
    const url = `https://b.jw-cdn.org/apis/mediator/v1/categories/${langCode}/${encodeURIComponent(categoryKey)}?detailed=1`;
    const res = await scraperAxios.get(url, { timeout: 2800 });
    const cat = res?.data?.category;
    if (!cat) return [];

    const collected = [];
    const mediaList = Array.isArray(cat.media) ? cat.media : [];
    for (const m of mediaList) {
      if (m?.title && m?.naturalKey) {
        const files = Array.isArray(m.files) ? m.files.filter((f) => f?.progressiveDownloadURL) : [];
        const bestFile = files[files.length - 1] || files[0];
        collected.push({
          id: m.naturalKey,
          title: m.title,
          description: m.description || '',
          duration: m.durationFormattedHHMM || '',
          thumbnail:
            m.images?.wss?.lg ||
            m.images?.wsr?.lg ||
            m.images?.lsr?.lg ||
            m.images?.pnr?.lg ||
            m.images?.sqs?.lg ||
            '',
          url: `https://www.jw.org/finder?lank=${m.naturalKey}&wtlocale=${langCode}`,
          downloadUrl: bestFile?.progressiveDownloadURL || '',
        });
      }
    }
    return collected;
  } catch {
    return [];
  }
}

export async function searchMediatorVideos(query, lang = 'fr', limit = 6) {
  if (!query || !query.trim()) return [];
  const { mediatorLang } = getSiteConfig(lang);
  const cacheKey = `mediator:catalog:v5:${mediatorLang}`;
  let videos = await getCachedValue(cacheKey);

  if (!videos) {
    try {
      // Single parallel wave of verified leaf categories (~650 real videos in ~1.3s, zero recursion)
      const leafCategories = [
        'LatestVideos',
        'VODBibleAccounts',
        'VODBibleTeachings',
        'VODBibleReadingStudy',
        'VODBiblePrinciples',
        'StudioTalks',
        'StudioMonthlyPrograms',
        'StudioFeatured',
        'TeenSpiritualGrowth',
        'TeenGoals',
        'VODMoviesBibleTimes',
        'VODMoviesModernDay',
        'FamilyWorship',
        'FamilyChallenges',
        'VODMinistryTeachings',
        'VODMinistryTools',
        'SeriesBJFLessons',
      ];
      const catResults = await withTimeout(
        Promise.allSettled(
          leafCategories.map((catKey) => fetchMediatorCategoryFlat(mediatorLang, catKey))
        ),
        3800,
        []
      );

      const dedup = new Map();
      for (const res of Array.isArray(catResults) ? catResults : []) {
        if (res?.status !== 'fulfilled') continue;
        for (const v of res.value) {
          if (v?.id && !dedup.has(v.id)) {
            dedup.set(v.id, v);
          }
        }
      }

      videos = Array.from(dedup.values());
      if (videos.length > 0) {
        await setCachedValue(cacheKey, videos, 43200);
      }
    } catch (e) {
      console.log('Mediator catalog error:', e?.message || e);
      return [];
    }
  }

  if (!Array.isArray(videos) || videos.length === 0) return [];
  const stopWords = new Set([
    'que', 'qui', 'quoi', 'quel', 'quelle', 'quels', 'quelles', 'comment', 'pourquoi',
    'quand', 'est', 'sont', 'dit', 'bible', 'biblique', 'les', 'des', 'une', 'dans',
    'avec', 'pour', 'sur', 'par', 'aux', 'what', 'does', 'the', 'say', 'about',
    'how', 'why', 'dice', 'sobre', 'como', 'donne', 'images', 'videos',
    'avait', 'avaient', 'etait', 'etaient', 'environ', 'lors', 'contre', 'depuis',
    'pendant', 'entre', 'plus', 'faire', 'etre', 'avoir', 'age', 'bataille',
    'article', 'etude', 'was', 'were', 'had', 'have', 'around', 'during', 'against',
    'aproximadamente', 'durante', 'contra', 'era', 'estaba',
  ]);
  const tokens = tokenizeNormalized(String(query).replace(/https?:\/\/\S+/g, '')).filter(
    (t) => t.length >= 3 && !stopWords.has(t)
  );

  if (tokens.length === 0) return [];

  return videos
    .map((v) => {
      const normTitle = normalizeAscii(v.title);
      const normDesc = normalizeAscii(v.description || '');
      let score = 0;
      for (const tok of tokens) {
        if (normTitle.includes(tok)) score += 3;
        if (normDesc.includes(tok)) score += 1;
      }
      return { ...v, score };
    })
    .filter((v) => v.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

function extractFirstMeaningfulParagraph(mainText = '') {
  const lines = String(mainText || '')
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(
      (l) =>
        l.length >= 25 &&
        !l.startsWith('[IMAGE_EXTRAITE') &&
        !l.startsWith('---') &&
        !/^(cantique|song|c[aá]ntico|pri[eè]re|prayer|oraci[oó]n|paroles d['’](introduction|conclusion)|opening comments|concluding comments)\b/i.test(l) &&
        !isGenericWolDescription(l)
    );
  if (lines.length === 0) return '';
  // Prefer a rich descriptive sentence if available, otherwise return the first substantive heading/topic
  const descriptive = lines.find((l) => l.length >= 45);
  return (descriptive || lines[0]).slice(0, 240);
}

function extractHtmlBodyRoot($) {
  const primaryRoot = $('#articleArticle, .syn-body').first();
  if (primaryRoot.length > 0) return primaryRoot;

  const articles = $('article').filter((_, el) => $(el).parents('article').length === 0);
  if (articles.length > 1) {
    const combinedDiv = $('<div></div>');
    articles.each((_, el) => {
      combinedDiv.append($(el).clone());
    });
    return combinedDiv;
  }

  const singleRoot = $('article, main, #article, #content').first();
  return singleRoot.length > 0 ? singleRoot : $('body');
}

function classifySubLinkPriority(href = '', linkText = '', surroundingText = '') {
  const normLink = normalizeAscii(linkText);
  const normCtx = normalizeAscii(surroundingText);
  // Deprioritize songs so they never displace study references or book study stories
  if (/^(cantique|song|cantico)\b/.test(normLink)) {
    return { priority: 5, isBookStudy: false };
  }
  // Top priority: Congregation Bible Study ONLY on its exact line/bullet or explicit book codes (never Watchtower w/wp!)
  const hasBookCode = /\b(lfb|lff|bt|rr|cl|ypq)\b/.test(normLink);
  const hasBookStudyHeading =
    normCtx.includes('etude biblique de l') ||
    normCtx.includes('congregation bible study') ||
    normCtx.includes('estudio biblico');
  const isWatchtowerCitation = /\b(w\d{2}|wp\d{2})\b/.test(normLink);

  if (hasBookCode || (hasBookStudyHeading && !isWatchtowerCitation)) {
    return { priority: 100, isBookStudy: true };
  }
  // High priority: Spiritual Gems & Ministry references (it, w, wp, lmd, th)
  if (/\b(it|lmd|th|w\d{2}|wp\d{2})\b/.test(normLink) || href.includes('/wol/pc/')) {
    return { priority: 85, isBookStudy: false };
  }
  return { priority: 40, isBookStudy: false };
}

export async function scrapeSingleUrl(
  url,
  {
    deepScraping = false,
    skipSubLinks = false,
    prioritizeStudySubLinks = false,
    lang = 'fr',
    requestTimeoutMs = 7000,
  } = {}
) {
  const cleanUrl = url.trim();
  const modeTag = `${prioritizeStudySubLinks ? 'study' : deepScraping ? 'deep' : 'std'}:${skipSubLinks ? 'nosub' : 'withsub'}`;
  const cacheKey = `scrape:v9:${cleanUrl}:${modeTag}`;
  const cached = await getCachedValue(cacheKey);
  if (cached) return cached;

  const { mediatorLang } = getSiteConfig(lang);
  const result = {
    url: cleanUrl,
    scrapedOk: false,
    wafBlocked: false,
    title: '',
    description: '',
    publicationInfo: '',
    text: '',
    images: [],
    videos: [],
    relatedArticles: [],
  };

  try {
    const parsed = new URL(cleanUrl);
    if (parsed.hash && parsed.hash.includes('/mediaitems/')) {
      const parts = parsed.hash.split('/');
      const mLang = (parts[0] || '').replace('#', '') || mediatorLang;
      const mediaId = parts[parts.length - 1];
      if (mediaId) {
        const mediaInfo = await fetchMediatorMediaItem(mLang, mediaId);
        if (mediaInfo) {
          result.scrapedOk = true;
          result.title = mediaInfo.title;
          result.publicationInfo = 'JW Broadcasting / Médiathèque JW.ORG';
          // Do NOT add video preview thumbnail to result.images
          result.videos.push(mediaInfo);
          result.text = `Média JW.org : ${mediaInfo.title} (${mediaInfo.duration})\nPage : ${mediaInfo.pageUrl}\n${mediaInfo.files
            .map((f) => `- [${f.label} (${f.format})](${f.url})`)
            .join('\n')}`;
          await setCachedValue(cacheKey, result, 86400 * 14);
          return result;
        }
      }
    }

    // Resolve jw.org/finder?docid=... directly to its WOL HTTP 200 document URL so AWS WAF is bypassed cleanly
    const resolvedWolDocUrl = resolveFinderDocToWolUrl(cleanUrl, lang);
    const fetchUrl = resolvedWolDocUrl || cleanUrl;

    const response = await scraperAxios.get(fetchUrl, {
      headers: BROWSER_HEADERS,
      timeout: requestTimeoutMs,
    });
    const html = typeof response.data === 'string' ? response.data : '';

    if (isWafOrEmptyHtml(response.status, html)) {
      result.wafBlocked = true;
      return result;
    }

    const $ = cheerio.load(html);
    const ogTitle = cleanArticleTitle($('meta[property="og:title"]').attr('content') || $('title').text() || '');
    const rawOgDesc =
      $('meta[property="og:description"]').attr('content') ||
      $('meta[name="description"]').attr('content') ||
      '';
    const ogDesc = isGenericWolDescription(rawOgDesc) ? '' : rawOgDesc.trim();
    const ogImage = resolveAbsoluteUrl($('meta[property="og:image"]').attr('content'), fetchUrl);

    // Extract clean WOL citation (e.g., "wp20 n° 1 p. 14-15" or "La Tour de Garde — ...")
    const wolCitation = $('a[href*="/wol/library/"]')
      .filter((_, el) => {
        const txt = $(el).text().trim().toUpperCase();
        return txt.length > 1 && txt !== 'PUBLICATIONS' && txt !== 'BIBLE' && txt !== 'PUBLICACIONES';
      })
      .last()
      .text()
      .replace(/\s+/g, ' ')
      .trim();
    if (wolCitation && !isGenericWolDescription(wolCitation)) {
      result.publicationInfo = wolCitation.slice(0, 120);
    }

    let extractedTitle = cleanArticleTitle($('header h1, #articleArticle h1, article h1, #p1, h1').first().text().trim());
    if (!extractedTitle || extractedTitle.toLowerCase().includes('introuvable')) {
      extractedTitle = ogTitle;
    }

    result.title = extractedTitle;

    // Remove chrome before parsing body (keep <aside> as WOL wraps study questions/review boxes inside <aside>)
    $(
      'script, style, nav, footer, aside.sidebar, .navigation, .site-header, .site-footer, .advertisement, .share-options'
    ).remove();

    const rootNode = extractHtmlBodyRoot($);

    const seenImgs = new Set();
    const articleBodyImages = [];
    const videoThumbnailSet = new Set();

    rootNode.find('figure, .media-item, img').each((_, el) => {
      const $el = $(el);
      const isImg = el.tagName?.toLowerCase() === 'img';
      const $img = isImg ? $el : $el.find('img').first();
      if (!$img.length) return;

      // Skip images embedded directly inside video/media player links
      const closestVideoLink = $img.closest('a[href*="/mediaitems/"], a[href*="lank="], [data-video]');
      if (closestVideoLink.length > 0) {
        const vSrc = resolveAbsoluteUrl(
          $img.attr('src') || $img.attr('data-src') || $img.attr('data-img-src') || $img.attr('data-original') || '',
          fetchUrl
        );
        if (vSrc) videoThumbnailSet.add(vSrc);
        return;
      }

      const rawSrc =
        $img.attr('src') ||
        $img.attr('data-src') ||
        $img.attr('data-img-src') ||
        $img.attr('data-original') ||
        '';
      const absUrl = resolveAbsoluteUrl(rawSrc, fetchUrl);
      const caption =
        (!isImg ? $el.find('figcaption, .caption, .figCaption').text().trim() : '') ||
        $img.closest('figure').find('figcaption, .caption').text().trim() ||
        $img.attr('alt')?.trim() ||
        '';

      if (!isUsefulContentImage(absUrl, caption) || videoThumbnailSet.has(absUrl)) return;

      if (!seenImgs.has(absUrl)) {
        seenImgs.add(absUrl);
        articleBodyImages.push({
          url: absUrl,
          caption: caption || extractedTitle || 'Illustration de l’article',
          alt: $img.attr('alt')?.trim() || '',
          source: 'article',
        });
      }

      if (isImg) {
        $img.replaceWith(
          `\n[IMAGE_EXTRAITE: ${absUrl}${caption ? ` | Légende: ${caption}` : ''}]\n`
        );
      }
    });

    // Prioritize real in-article illustrations first; only use og:image as fallback if article has no body images
    result.images.push(...articleBodyImages);
    if (articleBodyImages.length === 0 && isUsefulContentImage(ogImage, extractedTitle) && !videoThumbnailSet.has(ogImage)) {
      seenImgs.add(ogImage);
      result.images.push({
        url: ogImage,
        caption: extractedTitle || 'Illustration de l’article',
        alt: extractedTitle,
        source: 'article-og',
      });
    }

    const pendingVideoKeys = new Map();
    const subLinks = [];
    const seenRelated = new Set();
    rootNode.find('a, [data-video]').each((_, aEl) => {
      const $a = $(aEl);
      const href = resolveAbsoluteUrl($a.attr('href'), fetchUrl);
      const dataVideo = $a.attr('data-video') || '';
      const linkText = $a.text().trim();

      const naturalKey = extractNaturalKeyFromVideoRef(href, dataVideo);
      const isVideoHref =
        Boolean(naturalKey) ||
        Boolean(dataVideo) ||
        (Boolean(href) &&
          !href.includes('/wol/rslink/') &&
          (href.includes('/mediaitems/') || href.includes('lank=') || (href.includes('/finder') && href.includes('docid='))));
      if (isVideoHref) {
        const videoUrl =
          href || `https://www.jw.org/finder?lank=${naturalKey}&wtlocale=${mediatorLang}`;
        if (naturalKey && !pendingVideoKeys.has(naturalKey)) {
          pendingVideoKeys.set(naturalKey, {
            title: linkText && !linkText.startsWith('[IMAGE_EXTRAITE') ? linkText : 'Vidéo JW.org',
            url: videoUrl,
          });
        } else if (!naturalKey) {
          result.videos.push({
            title: linkText && !linkText.startsWith('[IMAGE_EXTRAITE') ? linkText : 'Vidéo JW.org',
            url: videoUrl,
            thumbnail: '',
            files: [],
          });
        }
        return;
      }

      if (!href) return;
      if (
        (href.includes('wol.jw.org/') || href.includes('jw.org/')) &&
        !href.includes('/wol/h/') &&
        !href.includes('/wol/bc/') &&
        !href.includes('/rechercher/') &&
        href.split('#')[0] !== fetchUrl.split('#')[0]
      ) {
        if (!seenRelated.has(href)) {
          seenRelated.add(href);
          if (linkText.length > 3) {
            result.relatedArticles.push({ title: linkText, url: href });
          }
          const surroundingText = $a.closest('p, li').text().replace(/\s+/g, ' ').trim();
          const subMeta = classifySubLinkPriority(href, linkText, surroundingText);
          subLinks.push({
            url: href,
            text: linkText,
            priority: subMeta.priority,
            isBookStudy: subMeta.isBookStudy,
          });
        }
      }
    });

    if (pendingVideoKeys.size > 0) {
      const resolvedVideos = await Promise.all(
        Array.from(pendingVideoKeys.entries())
          .slice(0, 4)
          .map(async ([natKey, fallback]) => {
            const mediaInfo = await fetchMediatorMediaItem(mediatorLang, natKey);
            if (mediaInfo) {
              // Track video thumbnail strictly to exclude it from article images
              if (mediaInfo.thumbnail) {
                videoThumbnailSet.add(mediaInfo.thumbnail);
              }
              return {
                title: mediaInfo.title || fallback.title,
                url: mediaInfo.pageUrl || fallback.url,
                duration: mediaInfo.duration || '',
                thumbnail: '',
                files: mediaInfo.files || [],
              };
            }
            return {
              title: fallback.title,
              url: fallback.url,
              thumbnail: '',
              files: [],
            };
          })
      );
      result.videos.push(...resolvedVideos);
      // Remove any image that turned out to be a video thumbnail
      if (videoThumbnailSet.size > 0) {
        result.images = result.images.filter(
          (img) => img?.url && !videoThumbnailSet.has(img.url) && !isVideoOrBroadcastThumbnail(img.url, img.caption)
        );
      }
    }
    result.videoThumbnails = Array.from(videoThumbnailSet);

    let mainText = convert(rootNode.html() || '', {
      wordwrap: false,
      selectors: [
        { selector: 'a', options: { ignoreHref: true } },
        { selector: 'table', format: 'dataTable' },
      ],
    })
      .replace(/\n{3,}/g, '\n\n')
      .trim();

    if (!mainText) {
      mainText = rootNode.text().replace(/\s+/g, ' ').trim();
    }

    result.description = ogDesc || extractFirstMeaningfulParagraph(mainText);

    const subLimit = skipSubLinks ? 0 : prioritizeStudySubLinks || deepScraping ? 16 : 3;
    const sortedSubLinks = [...subLinks].sort((a, b) => b.priority - a.priority);
    const filteredSubLinks =
      sortedSubLinks.some((s) => s.priority >= 40)
        ? sortedSubLinks.filter((s) => s.priority >= 40)
        : sortedSubLinks;
    const selectedSubLinks = subLimit > 0 ? filteredSubLinks.slice(0, subLimit) : [];

    let subText = '';
    if (selectedSubLinks.length > 0) {
      const subResults = await Promise.all(
        selectedSubLinks.map(async (subEntry) => {
          const subUrl = subEntry.url;
          try {
            let subRes = await scraperAxios.get(subUrl, {
              headers: BROWSER_HEADERS,
              timeout: 12000,
            });
            let subHtml = typeof subRes.data === 'string' ? subRes.data : '';
            if (isWafOrEmptyHtml(subRes.status, subHtml)) {
              // If sub-link pointed to jw.org WAF and has meaningful label, try resolving it on WOL HTTP 200
              if (subUrl.includes('jw.org') && (subEntry.text || subEntry.isBookStudy) && subEntry.priority >= 80) {
                const subExpectedPub = subEntry.isBookStudy ? 'book' : '';
                const subQuery = subEntry.text || extractKeywordsFromUrl(subUrl);
                const wolMatches = await tryDirectHttpSiteSearch(subQuery, lang, 1, { expectedPub: subExpectedPub });
                if (wolMatches[0]) {
                  subRes = await scraperAxios.get(wolMatches[0], {
                    headers: BROWSER_HEADERS,
                    timeout: 12000,
                  });
                  subHtml = typeof subRes.data === 'string' ? subRes.data : '';
                }
              }
            }
            if (isWafOrEmptyHtml(subRes.status, subHtml)) return '';

            const $sub = cheerio.load(subHtml);
            $sub('script, style, nav, footer, body > header, .site-header, .navigation').remove();
            const subNodes = extractHtmlBodyRoot($sub);
            if (!subNodes || subNodes.length === 0) return '';

            subNodes.find('img').each((_, imgEl) => {
              if ($sub(imgEl).closest('a[href*="/mediaitems/"], a[href*="lank="], [data-video]').length > 0) {
                return;
              }
              const sSrc = resolveAbsoluteUrl(
                $sub(imgEl).attr('src') || $sub(imgEl).attr('data-src'),
                subUrl
              );
              const sCap =
                $sub(imgEl).closest('figure').find('figcaption').text().trim() ||
                $sub(imgEl).attr('alt')?.trim() ||
                '';
              if (isUsefulContentImage(sSrc, sCap) && !videoThumbnailSet.has(sSrc)) {
                if (!seenImgs.has(sSrc)) {
                  seenImgs.add(sSrc);
                  result.images.push({ url: sSrc, caption: sCap || 'Illustration associée', alt: sCap, source: 'article-sub' });
                }
                $sub(imgEl).replaceWith(
                  `\n[IMAGE_EXTRAITE: ${sSrc}${sCap ? ` | Légende: ${sCap}` : ''}]\n`
                );
              }
            });

            let sText = convert(subNodes.html() || '', {
              wordwrap: false,
              selectors: [{ selector: 'a', options: { ignoreHref: true } }],
            })
              .replace(/\n{3,}/g, '\n\n')
              .trim();

            // If /wol/pc/ snippet is short (<500 chars) and links to a full /wol/d/ article, follow the full doc once
            if (sText.length < 500 && subEntry.priority >= 80) {
              const fullDocHref = resolveAbsoluteUrl($sub('a[href*="/wol/d/"]').first().attr('href'), subUrl);
              if (fullDocHref) {
                const fullRes = await scraperAxios.get(fullDocHref, { headers: BROWSER_HEADERS, timeout: 10000 });
                const fullHtml = typeof fullRes.data === 'string' ? fullRes.data : '';
                if (!isWafOrEmptyHtml(fullRes.status, fullHtml)) {
                  const $full = cheerio.load(fullHtml);
                  $full('script, style, nav, footer, body > header, .site-header, .navigation').remove();
                  const fullRoot = extractHtmlBodyRoot($full);
                  const fullText = convert(fullRoot.html() || '', {
                    wordwrap: false,
                    selectors: [{ selector: 'a', options: { ignoreHref: true } }],
                  })
                    .replace(/\n{3,}/g, '\n\n')
                    .trim();
                  if (fullText.length > sText.length) {
                    sText = fullText;
                  }
                }
              }
            }

            if (!sText) return '';
            const perSubLimit = subEntry.priority >= 95 ? 22000 : 4500;
            const labelTitle = subEntry.text || cleanArticleTitle($sub('title').text().trim());
            const subTag = subEntry.isBookStudy ? ' [ÉTUDE BIBLIQUE DE L\'ASSEMBLÉE]' : '';
            return `\n\n--- SOUS-ARTICLE${subTag} (${labelTitle}) [${subUrl}] ---\n${sText.substring(0, perSubLimit)}`;
          } catch {
            return '';
          }
        })
      );
      subText = subResults.filter(Boolean).join('');
    }

    const textLimit = prioritizeStudySubLinks || deepScraping ? 55000 : 14000;
    result.text = (mainText + subText).substring(0, textLimit);
    result.scrapedOk = result.text.length > 100;

    if (result.scrapedOk) {
      await setCachedValue(cacheKey, result, 86400 * 7);
    }
    return result;
  } catch (e) {
    console.log(`Scraping failed for ${cleanUrl}:`, e?.message || e);
    result.wafBlocked = true;
    return result;
  }
}

function isBookPublication(pub = '') {
  return ['lfb', 'lff', 'bt', 'rr', 'cl', 'ypq', 'book'].includes(pub);
}

function extractKeywordsFromUrl(urlStr = '') {
  try {
    const parsed = new URL(urlStr);
    const segments = parsed.pathname
      .split('/')
      .filter(Boolean)
      .filter(
        (s) =>
          !/^(fr|en|es|wol|d|h|s|r\d+|lp-[fes]|bibliotheque|library|biblioteca|revues|magazines|livres|books|libros|cahier-vie-et-ministere|jw-meeting-workbook)$/i.test(s)
      );
    const tail =
      segments.length >= 2 && /^\d{1,3}$/.test(segments[segments.length - 1])
        ? segments.slice(-2).join(' ')
        : segments[segments.length - 1] || segments.join(' ');
    return decodeURIComponent(tail)
      .replace(/[-_]+/g, ' ')
      .replace(/\bmwb\b/gi, '')
      .replace(/\b\d{6,}\b/g, '')
      .trim();
  } catch {
    return '';
  }
}

const SEARCH_STOP_WORDS = new Set([
  'que', 'qui', 'quoi', 'quel', 'quelle', 'quels', 'quelles', 'comment', 'pourquoi', 'quand',
  'est', 'sont', 'dit', 'bible', 'biblique', 'signification', 'signifie', 'sens', 'veut',
  'dire', 'explique', 'explication', 'verset', 'versets', 'passage', 'les', 'des', 'une',
  'dans', 'avec', 'pour', 'sur', 'par', 'aux', 'du', 'au', 'tu', 'te', 'toi', 'moi', 'mon',
  'ma', 'mes', 'ton', 'ta', 'tes', 'son', 'sa', 'ses', 'notre', 'votre', 'leur', 'devant',
  'prepares', 'prepare', 'ce', 'cette', 'ces', 'etre', 'avoir', 'fait', 'font',
  'what', 'does', 'the', 'say', 'about', 'how', 'why', 'meaning', 'mean', 'verse', 'explain',
  'for', 'you', 'your', 'before', 'my', 'prepare', 'dice', 'sobre', 'como', 'significado',
  'significa', 'versiculo', 'para', 'delante', 'mis',
  'avait', 'avaient', 'etait', 'etaient', 'environ', 'lors', 'contre', 'depuis', 'pendant',
  'entre', 'was', 'were', 'had', 'have', 'around', 'during', 'against', 'when',
  'aproximadamente', 'durante', 'contra', 'era', 'estaba', 'cuanto', 'cuantos',
]);

function extractScriptureCitations(text = '') {
  const clean = String(text || '').trim();
  const fullMatches =
    clean.match(/\b(?:[1-3]\s+)?[a-zà-ÿ]{2,18}\s+\d{1,3}:\d{1,3}(?:[-–]\d{1,3})?\b/gi) || [];
  const versePairMatches = clean.match(/\b\d{1,3}:\d{1,3}(?:[-–]\d{1,3})?\b/g) || [];
  return {
    fullCitations: [...new Set(fullMatches.map((s) => s.trim()))],
    versePairs: [...new Set(versePairMatches.map((s) => s.trim()))],
  };
}

function buildSmartWolQueries(cleanQ = '', wolSearchBase = '', fcParam = '') {
  const { fullCitations } = extractScriptureCitations(cleanQ);
  const rawWords = cleanQ
    .toLowerCase()
    .replace(/[?!.,;«»"()']/g, ' ')
    .split(/\s+/)
    .map((w) => w.replace(/^:+|:+$/g, ''))
    .filter(Boolean);

  // Preserve chapter:verse tokens intact (e.g., "23:5"), strip only standalone colons
  const meaningfulTokens = [];
  for (const w of rawWords) {
    const isVersePair = /^\d{1,3}:\d{1,3}(?:[-–]\d{1,3})?$/.test(w);
    const normW = normalizeAscii(w);
    if (isVersePair || ((normW.length >= 3 || /^\d{1,2}$/.test(normW)) && !SEARCH_STOP_WORDS.has(normW))) {
      meaningfulTokens.push(w);
    }
  }

  const nonScriptureNouns = meaningfulTokens.filter(
    (w) =>
      !/^\d{1,3}(?::\d{1,3})?$/.test(w) &&
      !fullCitations.some((c) => normalizeAscii(c).split(/\s+/).includes(normalizeAscii(w)))
  );

  const keywordFallback = meaningfulTokens.slice(0, 6).join(' ');
  const corePairFallback = meaningfulTokens.slice(0, 3).join(' ');
  const exactQuoteCandidate =
    nonScriptureNouns.length >= 2 ? nonScriptureNouns.slice(0, 3).join(' ') : '';

  // Extract proper nouns (e.g. "David", "Goliath") so short targeted queries match fc[]=web articles
  const rawCasedWords = cleanQ
    .replace(/[?!.,;«»"()']/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
  const properNouns = [];
  for (let i = 0; i < rawCasedWords.length; i++) {
    const w = rawCasedWords[i];
    const normW = normalizeAscii(w);
    if (
      i > 0 &&
      /^[A-ZÀ-Ÿ][a-zà-ÿ]{2,}$/.test(w) &&
      !SEARCH_STOP_WORDS.has(normW) &&
      !properNouns.some((p) => normalizeAscii(p) === normW)
    ) {
      properNouns.push(w);
    }
  }
  const properNounQuery = properNouns.length >= 2 ? properNouns.slice(0, 3).join(' ') : '';

  const targets = [
    `${wolSearchBase}?q=${encodeURIComponent(cleanQ)}&p=par${fcParam}`,
    `${wolSearchBase}?q=${encodeURIComponent(cleanQ)}&p=par&r=newest${fcParam}`,
  ];

  // If a scripture citation is present (e.g. "psaume 23:5"), prioritize exact verse + core nouns & recent verse hits
  if (fullCitations.length > 0) {
    const primaryCite = fullCitations[0];
    const citeWithNouns = [primaryCite, ...nonScriptureNouns.slice(0, 3)].join(' ').trim();
    if (citeWithNouns && citeWithNouns.toLowerCase() !== cleanQ.toLowerCase()) {
      targets.push(`${wolSearchBase}?q=${encodeURIComponent(citeWithNouns)}&p=par${fcParam}`);
    }
    targets.push(`${wolSearchBase}?q=${encodeURIComponent(primaryCite)}&p=par&r=newest${fcParam}`);
  }

  if (properNounQuery && properNounQuery.toLowerCase() !== cleanQ.toLowerCase()) {
    targets.push(`${wolSearchBase}?q=${encodeURIComponent(properNounQuery)}&p=par${fcParam}`);
  }

  if (keywordFallback && keywordFallback !== cleanQ.toLowerCase()) {
    targets.push(`${wolSearchBase}?q=${encodeURIComponent(keywordFallback)}&p=par${fcParam}`);
    targets.push(`${wolSearchBase}?q=${encodeURIComponent(keywordFallback)}&p=par&r=newest${fcParam}`);
  }

  if (corePairFallback && corePairFallback !== keywordFallback) {
    targets.push(`${wolSearchBase}?q=${encodeURIComponent(corePairFallback)}&p=par${fcParam}`);
  } else if (exactQuoteCandidate && exactQuoteCandidate !== keywordFallback) {
    targets.push(`${wolSearchBase}?q=${encodeURIComponent(exactQuoteCandidate)}&p=par${fcParam}`);
  }

  return {
    searchTargets: [...new Set(targets)].slice(0, 7),
    scoreQuery: keywordFallback || cleanQ,
    fullCitations,
  };
}

function scoreWolCandidate(title = '', href = '', query = '', expectedPub = '', snippet = '') {
  const normTitle = normalizeAscii(title);
  const normSnippet = normalizeAscii(snippet);
  const { versePairs } = extractScriptureCitations(query);

  const queryTokens = tokenizeNormalized(query).filter(
    (t) => !SEARCH_STOP_WORDS.has(t) && (t.length >= 3 || /^\d{1,2}$/.test(t))
  );
  if (queryTokens.length === 0 && versePairs.length === 0) return 1;

  let score = 0;
  let matchedCount = 0;
  const titleWords = new Set(tokenizeNormalized(title));
  const snippetWords = new Set(tokenizeNormalized(snippet));
  const queryDayNums = queryTokens.filter((t) => /^\d{1,2}$/.test(t));
  let dayMatchedCount = 0;

  for (const tok of queryTokens) {
    if (titleWords.has(tok)) {
      if (/^\d{1,2}$/.test(tok)) {
        score += 12;
        dayMatchedCount += 1;
      } else {
        score += tok.length >= 4 ? 12 : 5;
      }
      matchedCount += 1;
    } else if (!/^\d{1,2}$/.test(tok) && normTitle.includes(tok)) {
      score += 6;
      matchedCount += 1;
    } else if (snippetWords.has(tok) || (!/^\d{1,2}$/.test(tok) && normSnippet.includes(tok))) {
      score += tok.length >= 4 ? 6 : 2;
      matchedCount += 1;
    }
  }

  // Strong boost when the exact verse reference (e.g. "23:5") appears directly in title or WOL snippet
  for (const vp of versePairs) {
    if (title.includes(vp) || snippet.includes(vp)) {
      score += 24;
    }
  }

  // Exact week day coverage vs wrong week penalty
  if (queryDayNums.length > 0 && !expectedPub) {
    if (dayMatchedCount === queryDayNums.length) score += 28;
    else if (dayMatchedCount === 0) score -= 18;
  } else if (queryDayNums.length > 0 && expectedPub === 'mwb') {
    if (dayMatchedCount === queryDayNums.length) score += 28;
    else if (dayMatchedCount === 0) score -= 18;
  }

  // Exact or near-exact full title/snippet coverage bonus
  if (queryTokens.length >= 2 && matchedCount >= queryTokens.length) {
    score += 22;
  }

  // Extract WOL numeric doc id to separate MWB (2020YYNNN), Watchtower (7-digit 202x / 4020x), Book (110x), and Insight (12000x)
  const docMatch = href.match(/\/wol\/[dl]\/r\d+\/lp-[fes]\/(\d+)/i);
  if (docMatch?.[1]) {
    const idStr = docMatch[1];
    const isMwbDoc = /^2020\d{5}$/.test(idStr);
    const isWtDoc = (/^202\d{4}$/.test(idStr) && !isMwbDoc) || /^4020\d+$/.test(idStr);
    const isBookDoc = /^110\d+$/.test(idStr);
    const isInsightDoc = /^12000\d*$/.test(idStr);

    if (expectedPub === 'w' || expectedPub === 'wp') {
      if (isMwbDoc) score -= 100;
      if (normTitle.includes('sommaire')) score -= 50;
      if (isWtDoc) score += 45;
    } else if (expectedPub === 'mwb') {
      if (isMwbDoc) score += 35;
      if (normTitle.includes('sommaire')) score -= 20;
    } else if (expectedPub === 'web') {
      if (/^50\d{6,}$/.test(idStr)) score += 45;
    } else if (isBookPublication(expectedPub)) {
      if (isBookDoc) score += 45;
      if (isMwbDoc) score -= 80;
      if (isInsightDoc) score -= 60;
    } else {
      if (/^202[0-9]/.test(idStr)) score += 10;
      else if (/^201[0-9]/.test(idStr)) score += 6;
      else if (/^19[456]/.test(idStr)) score -= 6;
      else if (isInsightDoc && queryTokens.length >= 2 && matchedCount < 2) score -= 6;
    }
  }

  // Deprioritize /wol/dx/ cross-reference index stubs so full articles win search slots
  if (href.includes('/wol/dx/')) {
    score -= 45;
  }

  return score;
}

async function tryDirectHttpSiteSearch(
  query,
  lang = 'fr',
  limit = 6,
  { expectedPub = '', requestTimeoutMs = 4500 } = {}
) {
  const { wolSearchBase } = getSiteConfig(lang);
  const cleanQ = (query || '').trim();
  if (!cleanQ) return [];

  let fcParam = '';
  if (expectedPub === 'w' || expectedPub === 'wp') fcParam = '&fc%5B%5D=w';
  else if (expectedPub === 'mwb') fcParam = '&fc%5B%5D=mwb';
  else if (expectedPub === 'web') fcParam = '&fc%5B%5D=web';
  else if (isBookPublication(expectedPub)) fcParam = '&fc%5B%5D=bk';

  const { searchTargets, scoreQuery } = buildSmartWolQueries(cleanQ, wolSearchBase, fcParam);
  const scoredMap = new Map();

  const responses = await Promise.all(
    searchTargets.map((targetUrl) =>
      scraperAxios
        .get(targetUrl, { headers: BROWSER_HEADERS, timeout: requestTimeoutMs })
        .then((res) => ({ targetUrl, res }))
        .catch(() => null)
    )
  );

  for (const item of responses) {
    if (!item) continue;
    const { targetUrl, res } = item;
    const html = typeof res.data === 'string' ? res.data : '';
    if (isWafOrEmptyHtml(res.status, html)) continue;

    const $ = cheerio.load(html);
    $('a.lnk, .searchResult a, .results a').each((_, el) => {
      const href = resolveAbsoluteUrl($(el).attr('href'), targetUrl);
      if (
        !href ||
        (!href.includes('wol.jw.org/') && !href.includes('jw.org/')) ||
        href.includes('/wol/h/') ||
        href.includes('/wol/s/') ||
        href.includes('/wol/bc/') ||
        href.includes('/rechercher/') ||
        href.includes('/search/') ||
        href.includes('/busquedas/') ||
        href.includes('/thumbnail')
      ) {
        return;
      }
      const cleanHref = href.split('#')[0].split('?')[0];
      const linkText = $(el).text().trim();
      const snippet = $(el)
        .closest('li, .result, .searchResult, .card')
        .text()
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 600);
      const score = scoreWolCandidate(linkText, cleanHref, scoreQuery, expectedPub, snippet);
      const existing = scoredMap.get(cleanHref);
      if (!existing || score > existing.score) {
        scoredMap.set(cleanHref, { url: cleanHref, title: linkText, score });
      }
    });
  }

  return Array.from(scoredMap.values())
    .sort((a, b) => b.score - a.score)
    .map((item) => item.url)
    .slice(0, limit);
}

/**
 * Dual-Source JW.ORG Search (3-Tier Relentless Pipeline):
 * 1) Direct HTTP fetch on the language-specific jw.org search URL (?q=...&link=/results/...).
 * 2) Zero-quota JW.ORG Web-Series mirror (`fc[]=web` articles like ijwbv/ijwbq/ijwyp + official `jw.org/finder?docID=...`
 *    links + Mediator API `b.jw-cdn.org`) — works HTTP 200 even when AWS WAF blocks jw.org HTML and Google Search hits 429.
 * 3) Optional Gemini Google Search grounding (`site:jw.org/<lang>`) for additional direct jw.org pages & summary.
 */
async function tryJwOrgSiteSearch(
  query = '',
  lang = 'fr',
  ai = null,
  { skipMediator = false, requestTimeoutMs = 3500 } = {}
) {
  const cfg = getSiteConfig(lang);
  const cleanQ = String(query || '').trim();
  const jwSearchUrl = buildJwSearchUrl(cleanQ, lang);
  const result = {
    jwSearchUrl,
    jwUrls: [],
    groundedSummary: '',
    relatedArticles: [],
    fatalError: null,
    error: null,
  };
  if (!cleanQ) return result;

  // Tier 1: Fast direct HTTP request on www.jw.org/<lang>/rechercher/?q=...&link=...
  try {
    const directRes = await scraperAxios.get(jwSearchUrl, {
      headers: BROWSER_HEADERS,
      timeout: Math.min(2500, requestTimeoutMs),
    });
    const html = typeof directRes.data === 'string' ? directRes.data : '';
    if (!isWafOrEmptyHtml(directRes.status, html)) {
      const $ = cheerio.load(html);
      const found = [];
      $('a[href]').each((_, el) => {
        const href = resolveAbsoluteUrl($(el).attr('href'), jwSearchUrl);
        if (
          href &&
          href.includes('jw.org/') &&
          !href.includes('/rechercher/') &&
          !href.includes('/search/') &&
          !href.includes('/busquedas/') &&
          !href.includes('/results/') &&
          !href.endsWith('jw.org/')
        ) {
          const clean = href.split('#')[0];
          const title = $(el).text().replace(/\s+/g, ' ').trim();
          if (title.length > 4) {
            found.push(clean);
            result.relatedArticles.push({ title, url: clean });
          }
        }
      });
      result.jwUrls = [...new Set(found)].slice(0, 5);
      if (result.jwUrls.length > 0) return result;
    }
  } catch {
    // Expected when jw.org enforces AWS WAF 202/403 — fall through to Tiers 2 & 3
  }

  // Tier 2 + Tier 3 in parallel with strict timeouts so Vercel Hobby never hangs
  const searchPrompt = `Recherche exclusivement sur le site officiel ${cfg.jwSearchBase} (site:jw.org/${cfg.wolLang} et site:jw.org) en langue "${lang}" pour répondre à cette question : "${cleanQ}".
Identifie les articles, "Questions bibliques", "Tour de Garde", notes d'étude et publications officielles de jw.org qui traitent exactement de ce sujet ou de ce verset.
Fournis une synthèse factuelle détaillée tirée des résultats jw.org (explications bibliques, contexte historique/culturel, versets cités) et mentionne les titres exacts des articles trouvés.`;

  const tier2Promise = Promise.all([
    tryDirectHttpSiteSearch(cleanQ, lang, 4, {
      expectedPub: 'web',
      requestTimeoutMs: Math.min(6500, requestTimeoutMs),
    }).catch(() => []),
    skipMediator ? Promise.resolve([]) : searchMediatorVideos(cleanQ, lang, 4).catch(() => []),
  ]);

  const tier3Promise = ai
    ? runCoalesced(`grounding:jworg:${cleanQ.toLowerCase()}:${lang}`, async () => {
        const isFastBudget = requestTimeoutMs <= 4000;
        const fast = await callFastResilient(ai, searchPrompt, {
          tools: [{ googleSearch: {} }],
          preferFallbackFirst: isFastBudget,
          budgetMs: isFastBudget ? 5500 : 9000,
          primaryTimeoutMs: isFastBudget ? 3200 : 4500,
          fallbackTimeoutMs: isFastBudget ? 3500 : 5000,
        });
        if (fast.fatal && fast.error) {
          result.fatalError = fast.error;
        }
        return fast.response || null;
      }).catch((err) => {
        if (isAuthOrConfigError(err)) {
          const httpCode = Number(err?.status || 0);
          if (httpCode === 401 || httpCode === 403) {
            result.fatalError = err;
          }
        }
        return null;
      })
    : Promise.resolve(null);

  const [[jwWebMirrors, mediatorHits], searchRes] = await Promise.all([tier2Promise, tier3Promise]);

  if (result.fatalError) {
    return result;
  }

  const jwFinderUrls = [];
  const tier2Notes = [];

  for (const wolWebUrl of jwWebMirrors) {
    result.jwUrls.push(wolWebUrl);
    const docMatch = wolWebUrl.match(/\/wol\/[dl]\/r\d+\/lp-[fes]\/(\d+)/i);
    if (docMatch?.[1]) {
      const finderUrl = `https://www.jw.org/finder?docID=${docMatch[1]}&prefer=content&wtlocale=${cfg.mediatorLang}`;
      jwFinderUrls.push(finderUrl);
      result.relatedArticles.push({
        title: `Article biblique (${docMatch[1]})`,
        url: finderUrl,
      });
    }
  }

  for (const mv of mediatorHits) {
    if (mv?.url) {
      result.relatedArticles.push({ title: mv.title, url: mv.url });
      tier2Notes.push(`- Vidéo : "${mv.title}"${mv.duration ? ` (${mv.duration})` : ''} — ${mv.url}${mv.description ? ` : ${mv.description}` : ''}`);
    }
  }

  const groundingUrls = [];
  if (searchRes) {
    const chunks = searchRes?.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
    for (const chunk of chunks) {
      if (chunk?.web?.uri) groundingUrls.push(chunk.web.uri);
      if (chunk?.web?.title && chunk?.web?.uri) {
        result.relatedArticles.push({ title: chunk.web.title, url: chunk.web.uri });
      }
    }
    if (searchRes?.text) {
      tier2Notes.unshift(searchRes.text.trim());
      groundingUrls.push(...extractUrlsFromText(searchRes.text));
    }
  }

  const extraGroundingUrls = groundingUrls.filter(
    (u) =>
      u &&
      (u.includes('jw.org') || u.includes('wol.jw.org')) &&
      !u.endsWith('jw.org') &&
      !u.endsWith('jw.org/') &&
      !u.includes('/wol/h/') &&
      !u.includes('/rechercher/') &&
      !u.includes('/search/') &&
      !u.includes('/busquedas/')
  );

  result.jwUrls = [...new Set([...result.jwUrls, ...extraGroundingUrls])].slice(0, 5);

  if (jwFinderUrls.length > 0) {
    tier2Notes.push(
      `Articles complémentaires (Questions bibliques / Que veulent dire ces versets) :\n${jwFinderUrls
        .map((u) => `- ${u}`)
        .join('\n')}`
    );
  }

  if (tier2Notes.length > 0) {
    result.groundedSummary = tier2Notes.join('\n\n').substring(0, 10000);
  }

  return result;
}

/**
 * Unified Search & Scraping Pipeline:
 * 1) Resolves jw.org issue/article URLs via official b.jw-cdn.org pub-media JSON API (name, date, article title, cover/article image).
 * 2) Direct URLs supplied -> Scrape directly or resolve matched article title on WOL HTTP 200 (never wolHome!).
 * 3) Text query -> Parallel WOL HTTP 200 search (scripture-preserving + snippet-scored) + JW.ORG search (direct ?q=&link= + site:jw.org grounding) + Mediator API.
 */
export async function searchAndScrapeJW({
  ai,
  query = '',
  directUrls = [],
  lang = 'fr',
  contentOptions = {},
  deepScraping = false,
  skipSubLinks = false,
  prioritizeStudySubLinks = false,
  maxScrapePages = 3,
  skipAiGrounding = false,
  skipMediator = false,
  requestTimeoutMs = 7500,
  multiSourceSearch = false,
  expectedPub = '',
}) {
  const siteCfg = getSiteConfig(lang);
  const cleanQuery = (query || '').replace(/https?:\/\/\S+/g, '').trim();

  const bundle = {
    urls: [],
    jwSearchUrl: cleanQuery ? buildJwSearchUrl(cleanQuery, lang) : siteCfg.jwSearchBase,
    primaryUserUrl: '',
    publicationInfo: null,
    publicationLabel: '',
    scrapedPages: [],
    combinedText: '',
    images: [],
    videos: [],
    relatedArticles: [],
    groundedSummary: '',
    hasJwOrgResults: false,
    needsUrlContextInGeneration: false,
    fatalError: null,
    diagnostic: 'Diagnostic : [Recherche]',
  };

  const allDirectUrls = normalizeDirectUrls(query, [
    ...(Array.isArray(directUrls) ? directUrls : []),
    ...(Array.isArray(contentOptions?.articleLinks) ? contentOptions.articleLinks : []),
  ]);

  if (allDirectUrls.length > 0) {
    bundle.primaryUserUrl = allDirectUrls[0];
    const pubInfo = await resolvePubMediaForUrl(allDirectUrls[0], lang);
    if (pubInfo) {
      bundle.publicationInfo = pubInfo;
      bundle.publicationLabel = pubInfo.publicationLabel || '';
      const imgUrl = pubInfo.matchedImage || pubInfo.pubImage;
      if (imgUrl) {
        bundle.images.push({
          url: imgUrl,
          caption: pubInfo.matchedTitle || pubInfo.publicationLabel || 'Illustration officielle',
          alt: pubInfo.matchedTitle || pubInfo.pubName || 'Illustration officielle',
        });
      }
    }
  }

  let discoveredUrls = [...allDirectUrls];
  let usedCache = false;

  const urlMeta = allDirectUrls.length > 0 ? parseJwOrgUrlMetadata(allDirectUrls[0], lang) : null;
  const inferredExpectedPub = expectedPub || urlMeta?.pub || '';
  const allowDateResolve = inferredExpectedPub === 'mwb' || (!inferredExpectedPub && discoveredUrls.length === 0);
  const meetingDateCandidate = allowDateResolve
    ? extractMeetingDateCandidate(`${allDirectUrls[0] || ''} ${cleanQuery}`, urlMeta)
    : null;

  if (meetingDateCandidate && discoveredUrls.length === 0) {
    const dtUrls = await resolveWolMeetingDateUrl(meetingDateCandidate, lang);
    if (dtUrls.length > 0) {
      discoveredUrls = dtUrls.slice(0, Math.max(maxScrapePages, 2));
    }
  }

  const shouldRunSiteSearch =
    cleanQuery && (discoveredUrls.length === 0 || multiSourceSearch);

  let jwPoolUrlSet = new Set();

  if (shouldRunSiteSearch) {
    const searchCacheKey = `jwsearch:v10:${cleanQuery.toLowerCase()}:${lang}:${inferredExpectedPub || 'any'}:${multiSourceSearch ? 'bi' : 'std'}:${maxScrapePages}`;
    const cachedSearch = await getCachedValue(searchCacheKey);
    if (cachedSearch && (cachedSearch.urls?.length > 0 || cachedSearch.groundedSummary)) {
      discoveredUrls = [...new Set([...discoveredUrls, ...(cachedSearch.urls || [])])].slice(
        0,
        Math.max(maxScrapePages, 8)
      );
      if (Array.isArray(cachedSearch.jwPoolUrls)) {
        jwPoolUrlSet = new Set(cachedSearch.jwPoolUrls);
      }
      if (!bundle.groundedSummary && cachedSearch.groundedSummary) {
        bundle.groundedSummary = cachedSearch.groundedSummary;
      }
      if (Array.isArray(cachedSearch.relatedArticles)) {
        bundle.relatedArticles.push(...cachedSearch.relatedArticles);
      }
      if (cachedSearch.hasJwOrgResults) {
        bundle.hasJwOrgResults = true;
      }
      usedCache = true;
    } else {
      // Run WOL HTTP 200 search AND JW.ORG dual-source search in parallel when multiSourceSearch is active
      const [wolFoundUrls, jwSearchOutcome] = await Promise.all([
        tryDirectHttpSiteSearch(cleanQuery, lang, Math.max(maxScrapePages, 8), {
          expectedPub: inferredExpectedPub,
          requestTimeoutMs,
        }),
        multiSourceSearch && !skipAiGrounding
          ? tryJwOrgSiteSearch(cleanQuery, lang, ai, { skipMediator: true, requestTimeoutMs })
          : Promise.resolve(null),
      ]);

      let jwFoundUrls = jwSearchOutcome?.jwUrls || [];
      if (jwSearchOutcome?.fatalError) {
        bundle.fatalError = jwSearchOutcome.fatalError;
        return bundle;
      }
      if (jwSearchOutcome?.groundedSummary) {
        bundle.groundedSummary = jwSearchOutcome.groundedSummary;
        bundle.hasJwOrgResults = true;
      }
      if (Array.isArray(jwSearchOutcome?.relatedArticles) && jwSearchOutcome.relatedArticles.length > 0) {
        bundle.relatedArticles.push(...jwSearchOutcome.relatedArticles);
      }
      if (jwFoundUrls.length > 0) {
        bundle.hasJwOrgResults = true;
      }

      // If WOL + JW.ORG both empty and single-URL search allowed AI grounding fallback
      if (wolFoundUrls.length === 0 && jwFoundUrls.length === 0 && !skipAiGrounding && ai && !multiSourceSearch) {
        const fallbackJw = await tryJwOrgSiteSearch(cleanQuery, lang, ai);
        if (fallbackJw.fatalError) {
          bundle.fatalError = fallbackJw.fatalError;
          return bundle;
        }
        jwFoundUrls = fallbackJw.jwUrls || [];
        if (fallbackJw.groundedSummary) {
          bundle.groundedSummary = fallbackJw.groundedSummary;
          bundle.hasJwOrgResults = true;
        }
        if (fallbackJw.relatedArticles?.length > 0) {
          bundle.relatedArticles.push(...fallbackJw.relatedArticles);
        }
      }

      // Strict 50/50 source balance: reserve distinct Pool A (WOL library articles) and Pool B (JW.ORG articles)
      const isWebSeriesWolUrl = (u = '') => /\/wol\/[dl]\/r\d+\/lp-[fes]\/50\d{6,}/i.test(u);
      const targetCap = Math.max(maxScrapePages, 8);
      const halfCap = Math.max(2, Math.floor(targetCap / 2));

      const pureWolCandidates = wolFoundUrls.filter((u) => !isWebSeriesWolUrl(u));
      const fallbackWolCandidates = wolFoundUrls.filter((u) => isWebSeriesWolUrl(u));
      const orderedWolCandidates = [...pureWolCandidates, ...fallbackWolCandidates];

      const wolSelected = orderedWolCandidates.slice(0, halfCap);
      const wolSelectedSet = new Set(wolSelected);
      const jwUniqueCandidates = jwFoundUrls.filter((u) => !wolSelectedSet.has(u));
      const jwSelected = jwUniqueCandidates.slice(0, halfCap);
      jwPoolUrlSet = new Set(jwSelected);

      // Interleave 1-to-1 and backfill remaining slots equally if one pool had fewer items
      const mergedUrls = [...discoveredUrls];
      const maxLen = Math.max(wolSelected.length, jwSelected.length);
      for (let i = 0; i < maxLen; i++) {
        if (wolSelected[i]) mergedUrls.push(wolSelected[i]);
        if (jwSelected[i]) mergedUrls.push(jwSelected[i]);
      }
      const remainingExtras = [...orderedWolCandidates.slice(halfCap), ...jwUniqueCandidates.slice(halfCap)];
      for (const extra of remainingExtras) {
        if (mergedUrls.length >= targetCap) break;
        if (!mergedUrls.includes(extra)) mergedUrls.push(extra);
      }

      discoveredUrls = [...new Set(mergedUrls)].slice(0, targetCap);

      if (discoveredUrls.length > 0 || bundle.groundedSummary) {
        await setCachedValue(
          searchCacheKey,
          {
            urls: discoveredUrls,
            jwPoolUrls: [...jwPoolUrlSet],
            groundedSummary: bundle.groundedSummary,
            relatedArticles: bundle.relatedArticles.slice(0, 8),
            hasJwOrgResults: bundle.hasJwOrgResults,
          },
          43200
        );
      }
    }
  }

  bundle.urls = discoveredUrls;

  if (discoveredUrls.length > 0) {
    const targetUrls = discoveredUrls.slice(0, maxScrapePages);
    const scrapeResults = await Promise.all(
      targetUrls.map((u) =>
        scrapeSingleUrl(u, {
          deepScraping,
          skipSubLinks,
          prioritizeStudySubLinks,
          lang,
          requestTimeoutMs,
        })
      )
    );

    const slotPages = targetUrls.map(() => []);
    const wafSlots = [];
    scrapeResults.forEach((p, idx) => {
      if (p.scrapedOk) {
        p.sourcePool = jwPoolUrlSet.has(targetUrls[idx]) ? 'jw' : 'wol';
        slotPages[idx].push(p);
      } else if (p.wafBlocked) {
        wafSlots.push({ idx, page: p });
      }
    });

    // Resolve EVERY WAF-blocked jw.org URL (main link AND any secondary extraLinks) onto WOL HTTP 200 in its original slot order
    if (wafSlots.length > 0) {
      const existingWolSet = new Set(slotPages.flat().map((p) => p.url));
      const addedWolUrls = [];

      for (const { idx, page: wafPage } of wafSlots) {
        const isPrimaryWaf = idx === 0;
        let wolFallbackUrls = [];

        const directDocWol = resolveFinderDocToWolUrl(wafPage.url, lang);
        if (directDocWol) {
          wolFallbackUrls = [directDocWol];
        }

        const pageUrlMeta = parseJwOrgUrlMetadata(wafPage.url, lang);
        const pageExpectedPub = pageUrlMeta.pub || (isPrimaryWaf ? inferredExpectedPub : '');
        const pageAllowsDateResolve = pageExpectedPub === 'mwb' || !pageExpectedPub;
        const pageMeta =
          wolFallbackUrls.length === 0 && pageAllowsDateResolve
            ? extractMeetingDateCandidate(`${wafPage.url} ${isPrimaryWaf ? cleanQuery : ''}`, pageUrlMeta)
            : null;
        if (pageMeta) {
          wolFallbackUrls = await resolveWolMeetingDateUrl(pageMeta, lang);
        }
        if (wolFallbackUrls.length === 0) {
          const pagePubInfo =
            isPrimaryWaf && bundle.publicationInfo
              ? bundle.publicationInfo
              : await resolvePubMediaForUrl(wafPage.url, lang);
          const slugQuery =
            pagePubInfo?.matchedTitle ||
            (isPrimaryWaf ? cleanQuery : '') ||
            extractKeywordsFromUrl(wafPage.url);
          if (slugQuery) {
            wolFallbackUrls = await tryDirectHttpSiteSearch(slugQuery, lang, 3, {
              expectedPub: pageExpectedPub,
              requestTimeoutMs,
            });
          }
        }

        const candidateUrls = wolFallbackUrls.filter((u) => !existingWolSet.has(u)).slice(0, isPrimaryWaf ? 2 : 1);
        if (candidateUrls.length > 0) {
          const wolResults = await Promise.all(
            candidateUrls.map((u) =>
              scrapeSingleUrl(u, {
                deepScraping,
                skipSubLinks: pageExpectedPub === 'w' || pageExpectedPub === 'wp' ? true : skipSubLinks,
                prioritizeStudySubLinks,
                lang,
                requestTimeoutMs,
              })
            )
          );
          for (const wr of wolResults) {
            if (wr.scrapedOk && !existingWolSet.has(wr.url)) {
              existingWolSet.add(wr.url);
              wr.sourcePool = jwPoolUrlSet.has(wafPage.url) ? 'jw' : 'wol';
              slotPages[idx].push(wr);
              addedWolUrls.push(wr.url);
            }
          }
        }
      }

      if (addedWolUrls.length > 0) {
        bundle.urls = [...new Set([...discoveredUrls, ...addedWolUrls])].slice(0, Math.max(maxScrapePages, 8));
      }
    }

    const okPages = slotPages.flat();
    bundle.scrapedPages = okPages;
    if (okPages.length > 0) {
      const totalBudget = multiSourceSearch
        ? deepScraping
          ? 24000
          : 20000
        : prioritizeStudySubLinks || deepScraping
          ? 55000
          : 14000;

      if (multiSourceSearch) {
        const wolPages = okPages.filter((p) => p.sourcePool !== 'jw');
        const jwPages = okPages.filter((p) => p.sourcePool === 'jw');
        const halfBudget = Math.floor(totalBudget / 2);
        const wolPerPage = wolPages.length > 0 ? Math.max(2200, Math.floor(halfBudget / wolPages.length)) : 0;
        const jwPerPage = jwPages.length > 0 ? Math.max(2200, Math.floor(halfBudget / jwPages.length)) : 0;

        const wolText = wolPages
          .map((p) => `### PUBLICATION [ENSEMBLE A] : ${p.title || 'Article'} (${p.url})\n${p.text.substring(0, wolPerPage)}`)
          .join('\n\n---\n\n')
          .substring(0, jwPages.length > 0 ? halfBudget : totalBudget);
        const jwText = jwPages
          .map((p) => `### PUBLICATION [ENSEMBLE B] : ${p.title || 'Article'} (${p.url})\n${p.text.substring(0, jwPerPage)}`)
          .join('\n\n---\n\n')
          .substring(0, wolPages.length > 0 ? halfBudget : totalBudget);

        bundle.combinedText = [wolText, jwText].filter(Boolean).join('\n\n===\n\n');
      } else {
        const perPageBudget = Math.max(3500, Math.floor(totalBudget / okPages.length));
        bundle.combinedText = okPages
          .map((p) => `### SOURCE : ${p.title || p.url} (${p.url})\n${p.text.substring(0, perPageBudget)}`)
          .join('\n\n---\n\n')
          .substring(0, totalBudget);
      }

      for (const p of okPages) {
        bundle.images.push(...p.images);
        bundle.videos.push(...p.videos);
        bundle.relatedArticles.push(...p.relatedArticles);
      }

      if (!bundle.publicationLabel && okPages[0]?.publicationInfo) {
        bundle.publicationLabel = okPages[0].publicationInfo;
      }

      bundle.diagnostic = multiSourceSearch
        ? `Diagnostic : [Synthèse Biblique Multi-Sources (${okPages.length} articles)]`
        : allDirectUrls.length > 0
          ? 'Diagnostic : [Lien Direct + Scraping]'
          : usedCache
            ? 'Diagnostic : [Cache + Scraping]'
            : 'Diagnostic : [Recherche & Scraping]';
    } else if (bundle.groundedSummary && multiSourceSearch) {
      bundle.diagnostic = 'Diagnostic : [Synthèse Biblique Ciblée]';
    } else if (bundle.publicationInfo) {
      // Pub-media API already resolved exact issue name, date, image, and article list!
      const artListText = (bundle.publicationInfo.articles || [])
        .map((a, idx) => `${idx + 1}. ${a.title}`)
        .join('\n');
      bundle.groundedSummary = `Publication officielle : ${bundle.publicationInfo.publicationLabel}\n${
        bundle.publicationInfo.matchedTitle ? `Article ciblé : ${bundle.publicationInfo.matchedTitle}\n` : ''
      }${artListText ? `Articles / Semaines du numéro :\n${artListText}` : ''}`.trim();
      bundle.diagnostic = 'Diagnostic : [Lien Direct + Métadonnées]';
    } else if (wafSlots.length > 0) {
      bundle.needsUrlContextInGeneration = true;
      bundle.diagnostic = allDirectUrls.length > 0
        ? 'Diagnostic : [Lien Direct]'
        : 'Diagnostic : [Recherche]';
    }
  }

  const bundleVideoThumbnails = new Set();
  for (const p of bundle.scrapedPages || []) {
    if (Array.isArray(p?.videoThumbnails)) {
      p.videoThumbnails.forEach((t) => t && bundleVideoThumbnails.add(t));
    }
  }

  if (!skipMediator && (contentOptions?.includeVideos || multiSourceSearch)) {
    const mediaQuery =
      cleanQuery ||
      [bundle.publicationInfo?.matchedTitle, bundle.scrapedPages?.[0]?.title]
        .filter(Boolean)
        .join(' ');
    const mediatorVideos = await searchMediatorVideos(
      mediaQuery,
      lang,
      contentOptions?.includeVideos ? 6 : 3
    );
    for (const mv of mediatorVideos) {
      if (mv.thumbnail) {
        bundleVideoThumbnails.add(mv.thumbnail);
      }
      bundle.videos.push({
        title: mv.title,
        url: mv.url,
        duration: mv.duration,
        thumbnail: '',
        files: mv.downloadUrl ? [{ label: 'MP4', format: 'MP4', url: mv.downloadUrl }] : [],
      });
      // Never push video preview thumbnails into bundle.images
    }
  }

  // Strictly filter out any video preview / broadcast thumbnail from bundle.images
  const seenImgUrls = new Set();
  bundle.images = bundle.images.filter((img) => {
    if (!img?.url || seenImgUrls.has(img.url)) return false;
    if (bundleVideoThumbnails.has(img.url)) return false;
    if (!isUsefulContentImage(img.url, img.caption)) return false;
    seenImgUrls.add(img.url);
    return true;
  });

  // Fallback: if images are requested and primary article(s) yielded 0 real article images,
  // scrape related articles (and if still empty, top article search hits) strictly for article illustrations.
  if (contentOptions?.includeImages && bundle.images.length === 0) {
    const alreadyScraped = new Set((bundle.scrapedPages || []).map((p) => (p.url || '').split('#')[0]));
    const relatedCandidates = (bundle.relatedArticles || [])
      .map((a) => a?.url || '')
      .filter(
        (u) =>
          u &&
          (u.includes('wol.jw.org/') || u.includes('jw.org/')) &&
          !u.includes('/mediaitems/') &&
          !u.includes('lank=') &&
          !u.includes('/wol/h/') &&
          !u.includes('/wol/bc/') &&
          !u.includes('/rechercher/') &&
          !alreadyScraped.has(u.split('#')[0])
      );

    const uniqueRelated = [...new Set(relatedCandidates)].slice(0, 4);
    let fallbackUrls = uniqueRelated;

    if (fallbackUrls.length === 0 && cleanQuery) {
      const searchHits = await tryDirectHttpSiteSearch(cleanQuery, lang, 4);
      fallbackUrls = searchHits.filter(
        (u) =>
          u &&
          !u.includes('/mediaitems/') &&
          !u.includes('lank=') &&
          !alreadyScraped.has(u.split('#')[0])
      );
    }

    if (fallbackUrls.length > 0) {
      const extraPages = await Promise.all(
        fallbackUrls.slice(0, 4).map((u) =>
          scrapeSingleUrl(u, { deepScraping: false, skipSubLinks: true, lang }).catch(() => null)
        )
      );
      for (const ep of extraPages) {
        if (!ep || !ep.scrapedOk || !Array.isArray(ep.images)) continue;
        if (Array.isArray(ep.videoThumbnails)) {
          ep.videoThumbnails.forEach((t) => t && bundleVideoThumbnails.add(t));
        }
        for (const img of ep.images) {
          if (bundle.images.length >= 6) break;
          if (!img?.url || seenImgUrls.has(img.url)) continue;
          if (bundleVideoThumbnails.has(img.url)) continue;
          if (!isUsefulContentImage(img.url, img.caption)) continue;
          seenImgUrls.add(img.url);
          bundle.images.push({
            ...img,
            caption: img.caption || ep.title || 'Illustration d’article lié',
            source: 'related-article',
          });
        }
        if (bundle.images.length >= 4) break;
      }
    }
  }

  const seenVidUrls = new Set();
  bundle.videos = bundle.videos.filter((v) => {
    if (!v?.url || seenVidUrls.has(v.url)) return false;
    seenVidUrls.add(v.url);
    return true;
  });

  const seenArtUrls = new Set();
  bundle.relatedArticles = bundle.relatedArticles
    .filter((a) => {
      if (!a?.url || seenArtUrls.has(a.url)) return false;
      seenArtUrls.add(a.url);
      return true;
    })
    .slice(0, 8);

  return bundle;
}

const SONGBOOK_HUB_URLS = {
  fr: 'https://www.jw.org/fr/biblioth%C3%A8que/musique-chansons/chantons-joyeusement/',
  en: 'https://www.jw.org/en/library/music-songs/sing-out-joyfully/',
  es: 'https://www.jw.org/es/biblioteca/musica-canciones/cantemos-con-gozo/',
};

function cleanSongTitle(raw = '', trackNum = 0) {
  let clean = String(raw || '').replace(/\u200B/g, '').trim();
  if (trackNum > 0) {
    clean = clean.replace(new RegExp(`^0*${trackNum}\\s*[.\\-–—:]\\s*`), '').trim();
  }
  return clean.replace(/\s+/g, ' ').trim();
}

/**
 * Fetches the official "Chantons joyeusement pour Jéhovah !" (sjjm) catalog
 * from the b.jw-cdn.org pub-media JSON API (zero WAF, 7-day cached).
 */
export async function fetchSongbookCatalog(lang = 'fr') {
  const cfg = getSiteConfig(lang);
  const { mediatorLang } = cfg;
  const cacheKey = `sjjm:catalog:v1:${mediatorLang}`;
  const cached = await getCachedValue(cacheKey);
  if (Array.isArray(cached) && cached.length > 0) {
    return cached;
  }

  try {
    const apiUrl = `https://b.jw-cdn.org/apis/pub-media/GETPUBMEDIALINKS?output=json&pub=sjjm&langwritten=${mediatorLang}&alllangs=0`;
    const res = await scraperAxios.get(apiUrl, { timeout: 10000 });
    const tracks = Array.isArray(res?.data?.files?.[mediatorLang]?.MP3)
      ? res.data.files[mediatorLang].MP3
      : [];

    const seen = new Set();
    const songs = [];
    for (const t of tracks) {
      const trackNum = Number(t?.track || 0);
      const rawTitle = String(t?.title || '');
      if (
        !trackNum ||
        trackNum < 1 ||
        trackNum > 200 ||
        /audiodescription|audio\s*description|descripci[oó]n\s*de\s*audio/i.test(rawTitle) ||
        seen.has(trackNum)
      ) {
        continue;
      }
      seen.add(trackNum);
      const title = cleanSongTitle(rawTitle, trackNum);
      if (!title) continue;

      const songUrl = `https://www.jw.org/finder?wtlocale=${mediatorLang}&pub=sjjm&track=${trackNum}`;
      const wolUrl =
        lang === 'fr'
          ? `https://wol.jw.org/fr/wol/d/r30/lp-f/${1102016800 + trackNum}`
          : '';

      songs.push({
        number: trackNum,
        title,
        url: songUrl,
        ...(wolUrl ? { wolUrl } : {}),
        audioUrl: t?.file?.url || '',
        hubUrl: SONGBOOK_HUB_URLS[lang] || SONGBOOK_HUB_URLS.fr,
      });
    }

    songs.sort((a, b) => a.number - b.number);
    if (songs.length > 0) {
      await setCachedValue(cacheKey, songs, 86400 * 7);
    }
    return songs;
  } catch (e) {
    console.log('Songbook catalog fetch error:', e?.message || e);
    return [];
  }
}

export function selectCandidateSongsForTheme(theme = '', catalog = [], limit = 24) {
  if (!Array.isArray(catalog) || catalog.length === 0) return [];
  const tokens = tokenizeNormalized(String(theme || '')).filter(
    (t) => t.length >= 3 && !SEARCH_STOP_WORDS.has(t)
  );
  if (tokens.length === 0) {
    return catalog.slice(0, limit);
  }

  const scored = catalog
    .map((song) => {
      const normTitle = normalizeAscii(song.title);
      let score = 0;
      for (const tok of tokens) {
        if (normTitle === tok) score += 6;
        else if (normTitle.includes(tok)) score += 3;
        else if (tok.length >= 5 && normTitle.includes(tok.slice(0, 5))) score += 1;
      }
      return { song, score };
    })
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score || a.song.number - b.song.number)
    .slice(0, limit)
    .map((item) => item.song);

  return scored.length > 0 ? scored : catalog.slice(0, Math.min(limit, 16));
}

