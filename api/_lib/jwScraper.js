import * as cheerio from 'cheerio';
import axios from 'axios';
import axiosRetryPkg from 'axios-retry';
import { convert } from 'html-to-text';
import {
  PRIMARY_FLASH_MODEL,
  FALLBACK_FLASH_MODEL,
  buildModelConfig,
  getCachedValue,
  setCachedValue,
  withRetryAndFallback,
  isQuotaError,
  isTransientError,
  runCoalesced,
} from './geminiClient.js';

const axiosRetry = typeof axiosRetryPkg === 'function' ? axiosRetryPkg : axiosRetryPkg.default;
axiosRetry(axios, { retries: 2, retryDelay: axiosRetry.exponentialDelay });

const scraperAxios = axios.create({
  timeout: 20000,
  validateStatus: (status) => status >= 200 && status < 500,
});

const BROWSER_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36',
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
  'Accept-Language': 'fr-FR,fr;q=0.9,en-US;q=0.8,en;q=0.7',
  'Cache-Control': 'no-cache',
  Referer: 'https://www.jw.org/fr/',
};

export function getSiteConfig(lang = 'fr') {
  if (lang === 'en') {
    return {
      wolHome: 'https://wol.jw.org/en/wol/h/r1/lp-e',
      wolSearchBase: 'https://wol.jw.org/en/wol/s/r1/lp-e',
      jwSearchBase: 'https://www.jw.org/en/search/',
      mediatorLang: 'E',
    };
  }
  if (lang === 'es') {
    return {
      wolHome: 'https://wol.jw.org/es/wol/h/r4/lp-s',
      wolSearchBase: 'https://wol.jw.org/es/wol/s/r4/lp-s',
      jwSearchBase: 'https://www.jw.org/es/busquedas/',
      mediatorLang: 'S',
    };
  }
  return {
    wolHome: 'https://wol.jw.org/fr/wol/h/r30/lp-f',
    wolSearchBase: 'https://wol.jw.org/fr/wol/s/r30/lp-f',
    jwSearchBase: 'https://www.jw.org/fr/rechercher/',
    mediatorLang: 'F',
  };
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

function isUsefulContentImage(imgUrl) {
  if (!imgUrl) return false;
  const lower = imgUrl.toLowerCase();
  if (lower.endsWith('.svg') || lower.includes('sprite') || lower.includes('favicon')) return false;
  if (lower.includes('pixel') || lower.includes('1x1') || lower.includes('logo')) return false;
  return /^https?:\/\//i.test(imgUrl);
}

export function extractUrlsFromText(text = '') {
  const matches = text.match(/https?:\/\/[^\s"'<>)\]]+/g) || [];
  return matches.map((u) => u.replace(/[.,;:!?]+$/, ''));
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

async function fetchMediatorMediaItem(langCode, mediaId) {
  const cacheKey = `mediator:item:${langCode}:${mediaId}`;
  const cached = await getCachedValue(cacheKey);
  if (cached) return cached;

  try {
    const apiUrl = `https://b.jw-cdn.org/apis/mediator/v1/media-items/${langCode}/${mediaId}`;
    const res = await scraperAxios.get(apiUrl, { timeout: 6000 });
    const item = res?.data?.media?.[0];
    if (!item) return null;

    const thumb =
      item.images?.wss?.lg ||
      item.images?.wsr?.lg ||
      item.images?.lsr?.lg ||
      item.images?.pnr?.lg ||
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

export async function searchMediatorVideos(query, lang = 'fr', limit = 4) {
  if (!query || !query.trim()) return [];
  const { mediatorLang } = getSiteConfig(lang);
  const cacheKey = `mediator:latest:${mediatorLang}`;
  let videos = await getCachedValue(cacheKey);

  if (!videos) {
    try {
      const catUrls = [
        `https://b.jw-cdn.org/apis/mediator/v1/categories/${mediatorLang}/LatestVideos?detailed=1`,
        `https://b.jw-cdn.org/apis/mediator/v1/categories/${mediatorLang}/VODBible?detailed=1`,
      ];
      const collected = [];
      for (const u of catUrls) {
        try {
          const res = await scraperAxios.get(u, { timeout: 6000 });
          const mediaList = res?.data?.category?.media || [];
          for (const m of mediaList) {
            if (m?.title && m?.naturalKey) {
              collected.push({
                id: m.naturalKey,
                title: m.title,
                description: m.description || '',
                duration: m.durationFormattedHHMM || '',
                thumbnail:
                  m.images?.wss?.lg || m.images?.wsr?.lg || m.images?.lsr?.lg || '',
                url: `https://www.jw.org/finder?lank=${m.naturalKey}&wtlocale=${mediatorLang}`,
                downloadUrl: m.files?.[0]?.progressiveDownloadURL || '',
              });
            }
          }
        } catch {
          // Ignore secondary category failure
        }
      }
      videos = collected;
      if (videos.length > 0) {
        await setCachedValue(cacheKey, videos, 21600); // 6h
      }
    } catch (e) {
      console.log('Mediator catalog error:', e?.message || e);
      return [];
    }
  }

  if (!Array.isArray(videos) || videos.length === 0) return [];
  const tokens = query
    .toLowerCase()
    .replace(/https?:\/\/\S+/g, '')
    .split(/[^a-zàâäéèêëïîôöùûüç0-9]+/i)
    .filter((t) => t.length >= 3);

  if (tokens.length === 0) return [];

  const scored = videos
    .map((v) => {
      const hay = `${v.title} ${v.description}`.toLowerCase();
      let score = 0;
      for (const tok of tokens) {
        if (hay.includes(tok)) score += 1;
      }
      return { ...v, score };
    })
    .filter((v) => v.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);

  return scored;
}

export async function scrapeSingleUrl(url, { deepScraping = false, lang = 'fr' } = {}) {
  const cleanUrl = url.trim();
  const cacheKey = `scrape:v2:${cleanUrl}:${deepScraping ? 'deep' : 'std'}`;
  const cached = await getCachedValue(cacheKey);
  if (cached) return cached;

  const { mediatorLang } = getSiteConfig(lang);
  const result = {
    url: cleanUrl,
    scrapedOk: false,
    wafBlocked: false,
    title: '',
    description: '',
    text: '',
    images: [],
    videos: [],
    relatedArticles: [],
  };

  try {
    // Check if URL itself is a direct JW media item URL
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
          if (mediaInfo.thumbnail) {
            result.images.push({
              url: mediaInfo.thumbnail,
              caption: mediaInfo.title,
              alt: mediaInfo.title,
            });
          }
          result.videos.push(mediaInfo);
          result.text = `Média JW.org : ${mediaInfo.title} (${mediaInfo.duration})\nPage : ${mediaInfo.pageUrl}\n${mediaInfo.files
            .map((f) => `- [${f.label} (${f.format})](${f.url})`)
            .join('\n')}`;
          await setCachedValue(cacheKey, result, 86400 * 14);
          return result;
        }
      }
    }

    const response = await scraperAxios.get(cleanUrl, { headers: BROWSER_HEADERS });
    const html = typeof response.data === 'string' ? response.data : '';

    if (isWafOrEmptyHtml(response.status, html)) {
      result.wafBlocked = true;
      return result;
    }

    const $ = cheerio.load(html);
    const ogTitle = $('meta[property="og:title"]').attr('content') || $('title').text() || '';
    const ogDesc =
      $('meta[property="og:description"]').attr('content') ||
      $('meta[name="description"]').attr('content') ||
      '';
    const ogImage = resolveAbsoluteUrl($('meta[property="og:image"]').attr('content'), cleanUrl);

    let extractedTitle = $('header h1, #articleArticle h1, article h1').first().text().trim();
    if (!extractedTitle || extractedTitle.toLowerCase().includes('introuvable')) {
      extractedTitle = ogTitle.trim();
    }

    result.title = extractedTitle;
    result.description = ogDesc.trim();

    // Remove chrome before parsing body
    $(
      'script, style, nav, footer, aside, .navigation, .site-header, .site-footer, .advertisement, .share-options'
    ).remove();

    const contentRoot = $('#articleArticle, .syn-body, article, main, #article').first();
    const rootNode = contentRoot.length > 0 ? contentRoot : $('body');

    // 1. Extract real images + captions and replace <img> with readable inline marker
    const seenImgs = new Set();
    if (isUsefulContentImage(ogImage)) {
      seenImgs.add(ogImage);
      result.images.push({ url: ogImage, caption: extractedTitle || 'Image principale', alt: extractedTitle });
    }

    rootNode.find('figure, .media-item, img').each((_, el) => {
      const $el = $(el);
      const isImg = el.tagName?.toLowerCase() === 'img';
      const $img = isImg ? $el : $el.find('img').first();
      if (!$img.length) return;

      const rawSrc =
        $img.attr('src') ||
        $img.attr('data-src') ||
        $img.attr('data-img-src') ||
        $img.attr('data-original') ||
        '';
      const absUrl = resolveAbsoluteUrl(rawSrc, cleanUrl);
      if (!isUsefulContentImage(absUrl)) return;

      const caption =
        (!isImg ? $el.find('figcaption, .caption, .figCaption').text().trim() : '') ||
        $img.closest('figure').find('figcaption, .caption').text().trim() ||
        $img.attr('alt')?.trim() ||
        '';

      if (!seenImgs.has(absUrl)) {
        seenImgs.add(absUrl);
        result.images.push({
          url: absUrl,
          caption: caption || extractedTitle || 'Illustration de l’article',
          alt: $img.attr('alt')?.trim() || '',
        });
      }

      if (isImg) {
        $img.replaceWith(
          `\n[IMAGE_EXTRAITE: ${absUrl}${caption ? ` | Légende: ${caption}` : ''}]\n`
        );
      }
    });

    // 2. Extract video/media links & related article sub-links
    const subLinks = [];
    const seenRelated = new Set();
    rootNode.find('a').each((_, aEl) => {
      const $a = $(aEl);
      const href = resolveAbsoluteUrl($a.attr('href'), cleanUrl);
      const linkText = $a.text().trim();
      if (!href) return;

      if (href.includes('/mediaitems/') || href.includes('lank=')) {
        result.videos.push({
          title: linkText || 'Vidéo JW.org',
          url: href,
          thumbnail: '',
          files: [],
        });
      } else if (
        (href.includes('wol.jw.org/') || href.includes('jw.org/')) &&
        !href.includes('/wol/h/') &&
        !href.includes('/rechercher/') &&
        href.split('#')[0] !== cleanUrl.split('#')[0]
      ) {
        if (!seenRelated.has(href)) {
          seenRelated.add(href);
          if (linkText.length > 3) {
            result.relatedArticles.push({ title: linkText, url: href });
          }
          subLinks.push(href);
        }
      }
    });

    // Convert main HTML to structured plain text keeping image markers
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

    // 3. Optional deep sub-link scraping
    const subLimit = deepScraping ? 15 : 4;
    const uniqueSubLinks = [...new Set(subLinks)].slice(0, subLimit);
    let subText = '';
    if (uniqueSubLinks.length > 0) {
      const subParts = [];
      for (const subUrl of uniqueSubLinks) {
        try {
          const subRes = await scraperAxios.get(subUrl, {
            headers: BROWSER_HEADERS,
            timeout: 12000,
          });
          const subHtml = typeof subRes.data === 'string' ? subRes.data : '';
          if (!isWafOrEmptyHtml(subRes.status, subHtml)) {
            const $sub = cheerio.load(subHtml);
            $sub('script, style, nav, footer, header, aside, .navigation').remove();
            const subNodes = $sub('#articleArticle, .syn-body, article, main').first();
            if (subNodes.length > 0) {
              subNodes.find('img').each((_, imgEl) => {
                const sSrc = resolveAbsoluteUrl(
                  $sub(imgEl).attr('src') || $sub(imgEl).attr('data-src'),
                  subUrl
                );
                const sCap =
                  $sub(imgEl).closest('figure').find('figcaption').text().trim() ||
                  $sub(imgEl).attr('alt')?.trim() ||
                  '';
                if (isUsefulContentImage(sSrc)) {
                  if (!seenImgs.has(sSrc)) {
                    seenImgs.add(sSrc);
                    result.images.push({ url: sSrc, caption: sCap || 'Illustration associée', alt: sCap });
                  }
                  $sub(imgEl).replaceWith(
                    `\n[IMAGE_EXTRAITE: ${sSrc}${sCap ? ` | Légende: ${sCap}` : ''}]\n`
                  );
                }
              });
              const sText = convert(subNodes.html() || '', {
                wordwrap: false,
                selectors: [{ selector: 'a', options: { ignoreHref: true } }],
              }).trim();
              if (sText) {
                subParts.push(`\n\n--- SOUS-ARTICLE (${$sub('title').text().trim()}) [${subUrl}] ---\n${sText}`);
              }
            }
          }
        } catch {
          // Ignore individual sub-link errors
        }
      }
      subText = subParts.join('');
    }

    result.text = (mainText + subText).substring(0, 220000);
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

async function tryDirectHttpSiteSearch(query, lang = 'fr') {
  const { wolHome, wolSearchBase, jwSearchBase } = getSiteConfig(lang);
  const encoded = encodeURIComponent(query.trim());
  const searchTargets = [
    `${wolSearchBase}?q=${encoded}`,
    `${jwSearchBase}?q=${encoded}&l=${lang}&sortBy=rel`,
    wolHome,
  ];

  const discovered = [];
  await Promise.all(
    searchTargets.map(async (targetUrl) => {
      try {
        const res = await scraperAxios.get(targetUrl, { headers: BROWSER_HEADERS, timeout: 10000 });
        const html = typeof res.data === 'string' ? res.data : '';
        if (isWafOrEmptyHtml(res.status, html)) return;

        const $ = cheerio.load(html);
        $('a').each((_, el) => {
          const href = resolveAbsoluteUrl($(el).attr('href'), targetUrl);
          if (
            href &&
            (href.includes('wol.jw.org/') || href.includes('jw.org/')) &&
            !href.includes('/wol/h/') &&
            !href.includes('/wol/s/') &&
            !href.includes('/rechercher/') &&
            !href.includes('/search/') &&
            (href.includes('/wol/d/') ||
              href.includes('/wol/l/') ||
              href.includes('/publications/') ||
              href.includes('/bibliotheque/') ||
              href.includes('/library/') ||
              href.includes('/enseignement'))
          ) {
            discovered.push(href);
          }
        });
      } catch {
        // Ignore individual HTTP search errors
      }
    })
  );

  return [...new Set(discovered)].slice(0, 4);
}

/**
 * Unified Search & Scraping Pipeline:
 * 1) Direct URLs supplied -> Scrape directly (0 search quota!)
 * 2) Text query -> Check cache -> Try direct HTTP search on wol.jw.org/fr/wol/s/r30/lp-f & www.jw.org/fr/rechercher/
 * 3) If WAF blocks HTTP search, perform ONE single combined Gemini 4 Flash googleSearch call across wol.jw.org & jw.org
 * 4) Also query Mediator Video API (200 OK) when videos/images requested
 */
export async function searchAndScrapeJW({
  ai,
  query = '',
  directUrls = [],
  lang = 'fr',
  contentOptions = {},
  deepScraping = false,
  skipAiGrounding = false,
}) {
  const siteCfg = getSiteConfig(lang);
  const cleanQuery = (query || '').replace(/https?:\/\/\S+/g, '').trim();

  const bundle = {
    urls: [],
    scrapedPages: [],
    combinedText: '',
    images: [],
    videos: [],
    relatedArticles: [],
    groundedSummary: '',
    needsUrlContextInGeneration: false,
    fatalError: null,
    diagnostic: 'Diagnostic : [Recherche]',
  };

  // 1. Collect direct URLs first
  const allDirectUrls = normalizeDirectUrls(query, [
    ...(Array.isArray(directUrls) ? directUrls : []),
    ...(Array.isArray(contentOptions?.articleLinks) ? contentOptions.articleLinks : []),
  ]);

  let discoveredUrls = [...allDirectUrls];
  let usedCache = false;

  // 2. If no direct URL (or extra article search requested), search WOL & JW.org
  if (discoveredUrls.length === 0 && cleanQuery) {
    const searchCacheKey = `jwsearch:v2:${cleanQuery.toLowerCase()}:${lang}`;
    const cachedSearch = await getCachedValue(searchCacheKey);
    if (cachedSearch && Array.isArray(cachedSearch.urls) && cachedSearch.urls.length > 0) {
      discoveredUrls = cachedSearch.urls;
      bundle.groundedSummary = cachedSearch.groundedSummary || '';
      usedCache = true;
    } else {
      // 2a. Try direct HTTP search on wol.jw.org & jw.org (0 AI quota!)
      const httpFoundUrls = await tryDirectHttpSiteSearch(cleanQuery, lang);
      if (httpFoundUrls.length > 0) {
        discoveredUrls = httpFoundUrls;
      } else if (!skipAiGrounding && ai) {
        // 2b. Single combined Gemini 4 Flash Google Search grounding call (coalesced)
        const searchPrompt = `Recherche exclusivement sur les sites officiels ${siteCfg.wolHome} (site:wol.jw.org) et ${siteCfg.jwSearchBase} (site:jw.org) les articles et publications les plus pertinents en langue "${lang}" pour : "${cleanQuery}".
Retourne les URLs exactes trouvées ainsi qu'un résumé factuel détaillé des points clés, versets bibliques cités, et éventuelles illustrations/vidéos mentionnées.`;

        try {
          const searchRes = await runCoalesced(`grounding:${cleanQuery.toLowerCase()}:${lang}`, () =>
            withRetryAndFallback(
              () =>
                ai.models.generateContent({
                  model: PRIMARY_FLASH_MODEL,
                  contents: searchPrompt,
                  config: buildModelConfig(PRIMARY_FLASH_MODEL, {
                    tools: [{ googleSearch: {} }],
                  }),
                }),
              () =>
                ai.models.generateContent({
                  model: FALLBACK_FLASH_MODEL,
                  contents: searchPrompt,
                  config: buildModelConfig(FALLBACK_FLASH_MODEL, {
                    tools: [{ googleSearch: {} }],
                  }),
                })
            )
          );

          const groundingUrls = [];
          const chunks = searchRes?.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
          for (const chunk of chunks) {
            if (chunk?.web?.uri) groundingUrls.push(chunk.web.uri);
            if (chunk?.web?.title && chunk?.web?.uri) {
              bundle.relatedArticles.push({ title: chunk.web.title, url: chunk.web.uri });
            }
          }
          if (searchRes?.text) {
            bundle.groundedSummary = searchRes.text.trim();
            groundingUrls.push(...extractUrlsFromText(searchRes.text));
          }

          discoveredUrls = [
            ...new Set(
              groundingUrls.filter(
                (u) =>
                  u &&
                  (u.includes('jw.org') || u.includes('wol.jw.org')) &&
                  !u.endsWith('jw.org') &&
                  !u.endsWith('jw.org/') &&
                  !u.includes('/wol/h/') &&
                  !u.includes('/rechercher/')
              )
            ),
          ].slice(0, 5);

          if (discoveredUrls.length > 0 || bundle.groundedSummary) {
            await setCachedValue(
              searchCacheKey,
              { urls: discoveredUrls, groundedSummary: bundle.groundedSummary },
              86400 * 7
            );
          }
        } catch (err) {
          if (isQuotaError(err) || isTransientError(err)) {
            bundle.fatalError = err;
            return bundle;
          }
          console.log('Combined grounding search error:', err?.message || err);
        }
      }
    }
  }

  bundle.urls = discoveredUrls;

  // 3. Scrape discovered URLs in parallel
  if (discoveredUrls.length > 0) {
    const scrapeResults = await Promise.all(
      discoveredUrls.slice(0, 4).map((u) => scrapeSingleUrl(u, { deepScraping, lang }))
    );

    const okPages = scrapeResults.filter((p) => p.scrapedOk);
    const wafBlockedPages = scrapeResults.filter((p) => p.wafBlocked);

    bundle.scrapedPages = okPages;
    if (okPages.length > 0) {
      bundle.combinedText = okPages
        .map((p) => `### SOURCE : ${p.title || p.url} (${p.url})\n${p.text}`)
        .join('\n\n---\n\n')
        .substring(0, 220000);

      for (const p of okPages) {
        bundle.images.push(...p.images);
        bundle.videos.push(...p.videos);
        bundle.relatedArticles.push(...p.relatedArticles);
      }

      bundle.diagnostic = allDirectUrls.length > 0
        ? 'Diagnostic : [Lien Direct + Scraping]'
        : usedCache
          ? 'Diagnostic : [Grounding en Cache + Scraping]'
          : 'Diagnostic : [Grounding WOL/JW + Scraping]';
    } else if (wafBlockedPages.length > 0) {
      // CloudFront WAF returned 202 to raw axios -> instruct Gemini 4 Flash to read those exact URLs via urlContext + googleSearch!
      bundle.needsUrlContextInGeneration = true;
      bundle.diagnostic = allDirectUrls.length > 0
        ? 'Diagnostic : [Lien Direct + UrlContext/Search]'
        : 'Diagnostic : [Recherche WOL/JW + Grounding]';
    }
  }

  // 4. Query JW Mediator API (always 200 OK) for real videos & thumbnails when requested
  if (contentOptions?.includeVideos || contentOptions?.includeImages) {
    const mediaQuery = cleanQuery || bundle.scrapedPages?.[0]?.title || '';
    const mediatorVideos = await searchMediatorVideos(mediaQuery, lang, 4);
    for (const mv of mediatorVideos) {
      bundle.videos.push({
        title: mv.title,
        url: mv.url,
        duration: mv.duration,
        thumbnail: mv.thumbnail,
        files: mv.downloadUrl ? [{ label: 'MP4', format: 'MP4', url: mv.downloadUrl }] : [],
      });
      if (contentOptions?.includeImages && mv.thumbnail && bundle.images.length < 4) {
        bundle.images.push({
          url: mv.thumbnail,
          caption: `Vignette vidéo JW.org : ${mv.title}`,
          alt: mv.title,
        });
      }
    }
  }

  // Deduplicate images, videos, and related articles
  const seenImgUrls = new Set();
  bundle.images = bundle.images.filter((img) => {
    if (!img?.url || seenImgUrls.has(img.url)) return false;
    seenImgUrls.add(img.url);
    return true;
  });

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
