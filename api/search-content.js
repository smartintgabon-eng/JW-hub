export const maxDuration = 60;
import { Type } from '@google/genai';
import {
  getAiClient,
  PRIMARY_FLASH_MODEL,
  FALLBACK_FLASH_MODEL,
  buildModelConfig,
  getCachedValue,
  setCachedValue,
  withRetryAndFallback,
  isQuotaError,
  isTransientError,
  formatGeminiUserError,
  runCoalesced,
} from './_lib/geminiClient.js';
import {
  searchAndScrapeJW,
  normalizeDirectUrls,
  getSiteConfig,
  extractUrlsFromText,
} from './_lib/jwScraper.js';
import { buildContentInclusionBlock, buildUltraStructuredTemplate } from './_lib/promptBuilder.js';

const PREVIEW_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    previewTitle: { type: Type.STRING, description: "Titre exact de l'article" },
    previewSummary: { type: Type.STRING, description: 'Bref résumé en 2 phrases maximum' },
    previewImage: { type: Type.STRING, description: "URL de l'image principale si fournie" },
    previewInfos: { type: Type.STRING, description: 'Source ou date de publication' },
    theme: { type: Type.STRING, description: "Thème de l'article" },
    mainTheme: { type: Type.STRING, description: 'Leçon centrale ou thème principal' },
    keyVerse: { type: Type.STRING, description: 'Verset biblique clé principal' },
  },
  required: ['previewTitle', 'previewSummary', 'theme', 'mainTheme', 'keyVerse'],
};

function parseLabeledPreview(rawText = '', fallbackUrl = '', fallbackQuery = '', fallbackImage = '') {
  const getField = (label) => {
    const regex = new RegExp(`^${label}\\s*:\\s*(.+)$`, 'im');
    const match = rawText.match(regex);
    return match?.[1]?.trim() || '';
  };

  const contexteIdx = rawText.search(/^CONTEXTE\s*:/im);
  const contexte =
    contexteIdx >= 0
      ? rawText.slice(contexteIdx).replace(/^CONTEXTE\s*:\s*/im, '').trim()
      : rawText.trim();

  const rawUrl = getField('URL');
  const extractedUrls = extractUrlsFromText(rawUrl || rawText).filter(
    (u) =>
      (u.includes('jw.org') || u.includes('wol.jw.org')) &&
      !u.includes('/wol/h/') &&
      !u.includes('/rechercher/')
  );
  const resolvedUrl = extractedUrls[0] || fallbackUrl;

  const rawImg = getField('IMAGE_URL');
  const resolvedImg =
    rawImg && /^https?:\/\//i.test(rawImg) && !rawImg.toLowerCase().includes('aucune')
      ? rawImg
      : fallbackImage;

  const title = getField('TITRE') || fallbackQuery || 'Article trouvé';
  const summary = getField('RESUME') || 'Article prêt pour analyse structurée.';
  const theme = getField('THEME') || title;
  const mainTheme = getField('THEME_PRINCIPAL') || summary;
  const keyVerse = getField('VERSET_CLE') || '';

  return {
    previewJson: {
      previewTitle: title,
      previewSummary: summary,
      previewImage: resolvedImg,
      previewInfos: resolvedUrl.includes('wol.jw.org')
        ? 'Bibliothèque en ligne Watchtower (wol.jw.org)'
        : 'Site officiel JW.ORG',
      theme,
      mainTheme,
      keyVerse,
      url: resolvedUrl,
    },
    extractedUrls,
    contexte,
  };
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ message: 'Method Not Allowed' });
  }

  let isConfirmMode = false;
  try {
    const body = req.body || {};
    const { questionOrSubject, settings, confirmMode, contentOptions, part, articleReferences } = body;
    if (confirmMode) isConfirmMode = true;

    if (!questionOrSubject && !confirmMode) {
      return res.status(400).json({ message: 'Question or subject is required.' });
    }

    const ai = getAiClient();
    const userLanguage = settings?.language || 'fr';
    const userPreferences =
      (settings?.answerPreferences || [])
        .map((p) => p?.text)
        .filter(Boolean)
        .join(', ') || 'Précis, factuel, fidèle aux enseignements bibliques et détaillé.';
    const today = new Date().toLocaleDateString(userLanguage, {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });

    const deepScraping = Boolean(contentOptions?.deepScraping || body.deepScraping);
    const directUrls = normalizeDirectUrls(questionOrSubject, articleReferences);

    // --- CONFIRM MODE (MAX 1 GEMINI CALL + SHARED CACHE FOR GENERATION) ---
    if (confirmMode) {
      const previewCacheKey = `preview:v3:${String(questionOrSubject).trim().toLowerCase()}:${userLanguage}`;
      const cachedPreview = await getCachedValue(previewCacheKey);
      if (cachedPreview) {
        return res.json(cachedPreview);
      }

      // 1. Try cache + direct HTTP scraping + Mediator first (0 Gemini calls!)
      const bundle = await searchAndScrapeJW({
        ai,
        query: questionOrSubject,
        directUrls,
        lang: userLanguage,
        contentOptions,
        deepScraping,
        skipAiGrounding: true,
      });

      const siteCfg = getSiteConfig(userLanguage);
      const primaryPage = bundle.scrapedPages?.[0];
      const articleUrl = bundle.urls?.[0] || directUrls[0] || siteCfg.wolHome;
      const primaryImage = bundle.images?.[0]?.url || '';
      const rawContext =
        bundle.combinedText?.substring(0, 8000) ||
        bundle.groundedSummary?.substring(0, 6000) ||
        '';

      // Case A: Local HTTP scraping or search cache already yielded context -> 1 fast JSON formatting call (no search tool)
      if (rawContext) {
        try {
          const previewPrompt = `Extrais les métadonnées exactes en langue "${userLanguage}" pour l'article "${articleUrl}" (requête : "${questionOrSubject}").
Titre extrait : "${primaryPage?.title || ''}"
Description : "${primaryPage?.description || ''}"
Image principale trouvée : "${primaryImage}"
Contexte :
"""
${rawContext}
"""`;

          const result = await runCoalesced(`preview-json:${previewCacheKey}`, () =>
            withRetryAndFallback(
              () =>
                ai.models.generateContent({
                  model: PRIMARY_FLASH_MODEL,
                  contents: previewPrompt,
                  config: buildModelConfig(PRIMARY_FLASH_MODEL, {
                    responseMimeType: 'application/json',
                    responseSchema: PREVIEW_SCHEMA,
                  }),
                }),
              () =>
                ai.models.generateContent({
                  model: FALLBACK_FLASH_MODEL,
                  contents: previewPrompt,
                  config: buildModelConfig(FALLBACK_FLASH_MODEL, {
                    responseMimeType: 'application/json',
                    responseSchema: PREVIEW_SCHEMA,
                  }),
                })
            )
          );

          const cleanJsonText = (result.text || '{}')
            .replace(/^\s*```json\s*/g, '')
            .replace(/\s*```\s*$/g, '')
            .trim();
          const jsonOutput = JSON.parse(cleanJsonText);
          jsonOutput.url = articleUrl;
          if (primaryImage && (!jsonOutput.previewImage || !jsonOutput.previewImage.startsWith('http'))) {
            jsonOutput.previewImage = primaryImage;
          }
          if (!jsonOutput.previewInfos) {
            jsonOutput.previewInfos = articleUrl.includes('wol.jw.org')
              ? 'Bibliothèque en ligne Watchtower (wol.jw.org)'
              : 'Site officiel JW.ORG';
          }

          await setCachedValue(previewCacheKey, jsonOutput, 86400 * 3);
          return res.json(jsonOutput);
        } catch (err) {
          if (isQuotaError(err) || isTransientError(err)) {
            // If we already scraped the page title/summary locally, return local metadata without failing!
            if (primaryPage?.title) {
              const localPreview = {
                previewTitle: primaryPage.title,
                previewSummary: primaryPage.description || "L'article est prêt pour l'analyse.",
                previewImage: primaryImage,
                previewInfos: articleUrl,
                theme: primaryPage.title,
                mainTheme: primaryPage.description || '',
                keyVerse: '',
                url: articleUrl,
              };
              return res.json(localPreview);
            }
            const status = isQuotaError(err) ? 429 : 503;
            return res.status(status).json({ error: true, message: formatGeminiUserError(err) });
          }
        }
      }

      // Case B: Direct URL hit WAF (202) or fresh keyword search -> 1 SINGLE unified Gemini search+preview call!
      const cleanQuery = String(questionOrSubject).replace(/https?:\/\/\S+/g, '').trim();
      const singleSearchTools =
        directUrls.length > 0 ? [{ urlContext: {} }, { googleSearch: {} }] : [{ googleSearch: {} }];

      const unifiedPrompt =
        directUrls.length > 0
          ? `Consulte exactement cette URL (${directUrls[0]}) via urlContext ou Google Search.
Réponds en langue "${userLanguage}" STRICTEMENT avec ces lignes exactes :
TITRE: [titre exact de l'article]
RESUME: [bref résumé en 1-2 phrases]
THEME: [thème de l'article]
THEME_PRINCIPAL: [leçon centrale]
VERSET_CLE: [verset biblique clé principal, ex: Jean 17:3]
IMAGE_URL: [URL d'image officielle si trouvée, sinon Aucune]
URL: ${directUrls[0]}
CONTEXTE: [résumé détaillé des paragraphes, questions et versets clés de la page]`
          : `Recherche exclusivement sur ${siteCfg.wolHome} (site:wol.jw.org) et ${siteCfg.jwSearchBase} (site:jw.org) l'article le plus pertinent en langue "${userLanguage}" pour : "${cleanQuery}".
Réponds STRICTEMENT avec ces lignes exactes :
TITRE: [titre exact de l'article trouvé]
RESUME: [bref résumé en 1-2 phrases]
THEME: [thème exact]
THEME_PRINCIPAL: [leçon centrale]
VERSET_CLE: [verset biblique clé principal]
IMAGE_URL: [URL d'image officielle si trouvée, sinon Aucune]
URL: [URL exacte sur wol.jw.org ou jw.org]
CONTEXTE: [résumé factuel détaillé des points clés, questions et versets bibliques de l'article trouvé]`;

      const unifiedRes = await runCoalesced(`unified-preview:${previewCacheKey}`, () =>
        withRetryAndFallback(
          () =>
            ai.models.generateContent({
              model: PRIMARY_FLASH_MODEL,
              contents: unifiedPrompt,
              config: buildModelConfig(PRIMARY_FLASH_MODEL, { tools: singleSearchTools }),
            }),
          () =>
            ai.models.generateContent({
              model: FALLBACK_FLASH_MODEL,
              contents: unifiedPrompt,
              config: buildModelConfig(FALLBACK_FLASH_MODEL, { tools: [{ googleSearch: {} }] }),
            })
        )
      );

      const chunkUrls = (unifiedRes?.candidates?.[0]?.groundingMetadata?.groundingChunks || [])
        .map((c) => c?.web?.uri)
        .filter((u) => u && (u.includes('jw.org') || u.includes('wol.jw.org')));

      const parsed = parseLabeledPreview(
        unifiedRes?.text || '',
        chunkUrls[0] || articleUrl,
        cleanQuery || 'Article trouvé',
        primaryImage
      );

      // Share discovered URLs + grounded summary in cache so clicking "Générer" uses 0 search calls!
      const allFoundUrls = [...new Set([...parsed.extractedUrls, ...chunkUrls, ...directUrls])].slice(0, 5);
      if (cleanQuery && (allFoundUrls.length > 0 || parsed.contexte)) {
        await setCachedValue(
          `jwsearch:v2:${cleanQuery.toLowerCase()}:${userLanguage}`,
          { urls: allFoundUrls, groundedSummary: parsed.contexte },
          86400 * 7
        );
      }

      await setCachedValue(previewCacheKey, parsed.previewJson, 86400 * 3);
      return res.json(parsed.previewJson);
    }

    // --- PHASE 1 & 2: SEARCH & SCRAPING (SMART QUOTA) ---
    const bundle = await searchAndScrapeJW({
      ai,
      query: questionOrSubject,
      directUrls,
      lang: userLanguage,
      contentOptions,
      deepScraping,
    });

    if (bundle.fatalError) {
      const status = isQuotaError(bundle.fatalError) ? 429 : 503;
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.status(status).write(formatGeminiUserError(bundle.fatalError));
      return res.end();
    }

    let themeTitle = bundle.scrapedPages?.[0]?.title || questionOrSubject || 'Recherche biblique';
    if (themeTitle.startsWith('http')) {
      themeTitle = "Analyse approfondie d'article";
    }

    // --- PHASE 3: SINGLE-PASS ULTRA-STRUCTURED STREAMING GENERATION ---
    const contentInclusionBlock = buildContentInclusionBlock({
      contentOptions,
      scrapedBundle: bundle,
      articleReferences,
    });

    const modeSpecificRules = `${
      part && part !== 'tout' ? `- Focus prioritaire sur la section : ${part.replace(/_/g, ' ')}.\n` : ''
    }- **Questions détectées** : Repère TOUTES les questions présentes dans l'article (entre paragraphes ou en révision) et réponds à chacune avec le Modèle à 3 Piliers.
- **Sujet ou question libre** : Si l'entrée est une question biblique ou un thème général, structure la réponse en sous-points clairs utilisant chacun le Modèle à 3 Piliers.`;

    const prompt = buildUltraStructuredTemplate({
      roleInstruction:
        "Tu es un assistant expert d'étude biblique basé exclusivement sur les publications officielles des Témoins de Jéhovah (wol.jw.org et jw.org).",
      modeTitle: 'Recherche & Analyse Approfondie',
      themeTitle,
      today,
      lang: userLanguage,
      userPreferences,
      sourceInput: questionOrSubject,
      scrapedBundle: bundle,
      contentInclusionBlock,
      modeSpecificRules,
      diagnostic: bundle.diagnostic,
      includeTopTitleAndDate: true,
    });

    const needsTools =
      bundle.needsUrlContextInGeneration ||
      (!bundle.combinedText && !bundle.groundedSummary) ||
      Boolean(contentOptions?.includeArticles || contentOptions?.includeImages || contentOptions?.includeVideos);

    const tools = needsTools
      ? bundle.urls.length > 0
        ? [{ urlContext: {} }, { googleSearch: {} }]
        : [{ googleSearch: {} }]
      : undefined;

    const primaryConfig = buildModelConfig(PRIMARY_FLASH_MODEL, tools ? { tools } : {});
    const fallbackConfig = buildModelConfig(
      FALLBACK_FLASH_MODEL,
      tools ? { tools: [{ googleSearch: {} }] } : {}
    );

    const stream = await withRetryAndFallback(
      () =>
        ai.models.generateContentStream({
          model: PRIMARY_FLASH_MODEL,
          contents: prompt,
          config: primaryConfig,
        }),
      () =>
        ai.models.generateContentStream({
          model: FALLBACK_FLASH_MODEL,
          contents: prompt,
          config: fallbackConfig,
        })
    );

    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Transfer-Encoding', 'chunked');
    try {
      for await (const chunk of stream) {
        const text = chunk?.text;
        if (text) {
          res.write(text);
        }
      }
      res.end();
    } catch (streamErr) {
      if (isQuotaError(streamErr) || isTransientError(streamErr)) {
        res.write(`\n\n${formatGeminiUserError(streamErr)}`);
      }
      res.end();
    }
  } catch (error) {
    const userMessage = formatGeminiUserError(error);
    if (isConfirmMode) {
      const status = isQuotaError(error) ? 429 : isTransientError(error) ? 503 : 500;
      return res.status(status).json({ error: true, message: userMessage });
    }

    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.write(userMessage);
    res.end();
  }
}
