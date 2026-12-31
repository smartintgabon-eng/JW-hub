export const maxDuration = 60;
import { Type } from '@google/genai';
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
  isAuthOrConfigError,
  getSafeProxyHttpStatus,
  formatGeminiUserError,
  runCoalesced,
  withTimeout,
  callFastResilient,
} from './_lib/geminiClient.js';
import {
  searchAndScrapeJW,
  normalizeDirectUrls,
  getSiteConfig,
  extractUrlsFromText,
  isGenericWolDescription,
  cleanArticleTitle,
} from './_lib/jwScraper.js';
import {
  normalizeLanguageCode,
  getLanguageMetaServer,
  buildLanguageEnforcementDirective,
} from './_lib/languages.js';
import {
  buildContentInclusionBlock,
  buildUltraStructuredTemplate,
  buildCompactScrapedBundle,
} from './_lib/promptBuilder.js';

const PREVIEW_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    previewTitle: { type: Type.STRING, description: "Titre exact de l'article ou du sujet" },
    previewSummary: { type: Type.STRING, description: 'Bref résumé fidèle en 2 phrases maximum' },
    previewImage: { type: Type.STRING, description: "URL de l'image principale si fournie" },
    previewInfos: { type: Type.STRING, description: 'Nom exact et date de la publication (ex: La Tour de Garde — Janvier 2026)' },
    theme: { type: Type.STRING, description: "Thème exact correspondant à l'article ou à la recherche" },
    mainTheme: { type: Type.STRING, description: 'Leçon centrale ou thème principal fidèle au sujet' },
    keyVerse: { type: Type.STRING, description: 'Verset biblique clé principal' },
  },
  required: ['previewTitle', 'previewSummary', 'previewInfos', 'theme', 'mainTheme', 'keyVerse'],
};

function formatPublicationInfos({ bundle, primaryPage, directUrls, extractedInfos = '' }) {
  if (bundle?.publicationLabel) {
    return bundle.publicationLabel;
  }
  const cleanExtracted = String(extractedInfos || '').trim();
  if (
    cleanExtracted &&
    !/^https?:\/\//i.test(cleanExtracted) &&
    !isGenericWolDescription(cleanExtracted)
  ) {
    return cleanExtracted;
  }
  if (primaryPage?.publicationInfo && !isGenericWolDescription(primaryPage.publicationInfo)) {
    return primaryPage.publicationInfo;
  }
  if (directUrls?.length > 0 && directUrls[0].includes('jw.org')) {
    return 'Publication officielle JW.ORG';
  }
  return 'Bibliothèque en ligne JW.ORG';
}

function parseLabeledPreview(
  rawText = '',
  fallbackUrl = '',
  fallbackQuery = '',
  fallbackImage = '',
  fallbackInfos = ''
) {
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
  const resolvedUrl = fallbackUrl || extractedUrls[0] || '';

  const rawImg = getField('IMAGE_URL');
  const resolvedImg =
    fallbackImage ||
    (rawImg && /^https?:\/\//i.test(rawImg) && !rawImg.toLowerCase().includes('aucune')
      ? rawImg
      : '');

  const rawTitle = cleanArticleTitle(getField('TITRE')) || fallbackQuery || 'Article identifié';
  const rawSummary = getField('RESUME');
  const summary =
    rawSummary && !isGenericWolDescription(rawSummary)
      ? rawSummary
      : `Étude biblique structurée sur : ${rawTitle}.`;

  const rawTheme = cleanArticleTitle(getField('THEME'));
  const theme = rawTheme && !isGenericWolDescription(rawTheme) ? rawTheme : rawTitle;

  const rawMainTheme = getField('THEME_PRINCIPAL');
  const mainTheme =
    rawMainTheme && !isGenericWolDescription(rawMainTheme) ? rawMainTheme : summary;

  const keyVerse = getField('VERSET_CLE') || '';
  const rawInfos = getField('PUBLICATION_INFOS');
  const previewInfos =
    fallbackInfos ||
    (rawInfos && !/^https?:\/\//i.test(rawInfos) && !isGenericWolDescription(rawInfos)
      ? rawInfos
      : 'Publication officielle JW.ORG');

  return {
    previewJson: {
      previewTitle: rawTitle,
      previewSummary: summary,
      previewImage: resolvedImg,
      previewInfos,
      theme,
      mainTheme,
      keyVerse,
      url: resolvedUrl,
    },
    extractedUrls,
    contexte,
  };
}

function setStreamingHeaders(res) {
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, no-transform');
  res.setHeader('X-Accel-Buffering', 'no');
  if (typeof res.flushHeaders === 'function') {
    res.flushHeaders();
  }
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ message: 'Method Not Allowed' });
  }

  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');

  let isConfirmMode = false;
  try {
    const body = req.body || {};
    const {
      questionOrSubject,
      settings,
      confirmMode,
      contentOptions,
      part,
      articleReferences,
      confirmedUrl,
    } = body;
    if (confirmMode) isConfirmMode = true;

    if (!questionOrSubject && !confirmMode) {
      return res.status(400).json({ message: 'Question or subject is required.' });
    }

    const ai = getAiClient();
    const userLanguage = normalizeLanguageCode(settings?.language || 'fr');
    const langMeta = getLanguageMetaServer(userLanguage);
    const userPreferences =
      (settings?.answerPreferences || [])
        .map((p) => p?.text)
        .filter(Boolean)
        .join(', ') || 'Précis, factuel, fidèle aux enseignements bibliques et détaillé.';
    let today = '';
    try {
      today = new Date().toLocaleDateString(userLanguage, {
        weekday: 'long',
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      });
    } catch {
      today = new Date().toLocaleDateString(langMeta.jwLang, {
        weekday: 'long',
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      });
    }

    const deepScraping = Boolean(contentOptions?.deepScraping || body.deepScraping);
    const directUrls = normalizeDirectUrls(questionOrSubject, [
      ...(Array.isArray(articleReferences) ? articleReferences : []),
      ...(confirmedUrl ? [confirmedUrl] : []),
    ]);

    // --- CONFIRM MODE (FAST VERCEL HOBBY SAFE: < 7.5s WORST CASE, ZERO 504) ---
    if (confirmMode) {
      const previewCacheKey = `preview:v8:${String(questionOrSubject).trim().toLowerCase()}:${userLanguage}`;
      const cachedPreview = await getCachedValue(previewCacheKey);
      if (cachedPreview) {
        return res.json(cachedPreview);
      }

      const siteCfg = getSiteConfig(langMeta.jwLang);
      const cleanQuery = String(questionOrSubject).replace(/https?:\/\/\S+/g, '').trim();

      // 1. Fast bounded HTTP scraping (max 3.6s total, zero video crawl, zero Gemini calls)
      const emptyBundle = {
        urls: [...directUrls],
        scrapedPages: [],
        images: [],
        videos: [],
        combinedText: '',
        groundedSummary: '',
        publicationInfo: null,
        publicationLabel: '',
      };
      const bundle =
        (await withTimeout(
          searchAndScrapeJW({
            ai,
            query: questionOrSubject,
            directUrls,
            lang: langMeta.jwLang,
            contentOptions,
            deepScraping: false,
            skipSubLinks: true,
            maxScrapePages: 1,
            skipAiGrounding: true,
            skipMediator: true,
            requestTimeoutMs: 2800,
          }),
          3600,
          null
        )) || emptyBundle;

      const primaryPage = bundle.scrapedPages?.[0];
      // Always preserve the user's exact link when directUrls were provided
      const userOrResolvedUrl = directUrls[0] || bundle.urls?.[0] || siteCfg.wolHome;
      const primaryImage = bundle.images?.[0]?.url || '';
      const resolvedPubInfos = formatPublicationInfos({ bundle, primaryPage, directUrls });

      const rawContext =
        bundle.combinedText?.substring(0, 4500) ||
        bundle.groundedSummary?.substring(0, 3500) ||
        '';

      // Case A: Local HTTP scraping or pub-media metadata already yielded context -> 1 fast JSON formatting call
      if (rawContext) {
        try {
          const seedTitle =
            cleanArticleTitle(primaryPage?.title) ||
            bundle.publicationInfo?.matchedTitle ||
            bundle.publicationLabel ||
            cleanQuery;
          const previewPrompt = `Extrais les métadonnées exactes en langue **${langMeta.instructionName}** correspondant STRICTEMENT à la requête ou publication demandée.
${buildLanguageEnforcementDirective(userLanguage)}
Requête utilisateur : "${questionOrSubject}"
Lien cible : "${userOrResolvedUrl}"
Nom et date de publication : "${resolvedPubInfos}"
Titre extrait : "${seedTitle}"
Résumé brut : "${primaryPage?.description && !isGenericWolDescription(primaryPage.description) ? primaryPage.description : ''}"
Image principale trouvée : "${primaryImage}"
RÈGLES STRICTES :
- N'utilise JAMAIS de phrase générique du type "Site agréé par les Témoins de Jéhovah" ou "BIBLIOTHÈQUE EN LIGNE Watchtower".
- "theme" doit correspondre exactement au sujet ou titre de l'article.
- "mainTheme" doit résumer clairement l'enseignement central de cet article ou de la requête.
- "previewInfos" doit contenir le nom et la date de la publication (jamais une URL).
Contexte :
"""
${rawContext}
"""`;

          const fastRes = await runCoalesced(`preview-json:${previewCacheKey}`, () =>
            callFastResilient(ai, previewPrompt, {
              preferFallbackFirst: true,
              budgetMs: 2800,
              primaryTimeoutMs: 2400,
              fallbackTimeoutMs: 2600,
              extraConfig: {
                responseMimeType: 'application/json',
                responseSchema: PREVIEW_SCHEMA,
              },
            })
          );

          if (fastRes.fatal && fastRes.error) {
            throw fastRes.error;
          }

          if (fastRes.text) {
            const cleanJsonText = fastRes.text
              .replace(/^\s*```json\s*/g, '')
              .replace(/\s*```\s*$/g, '')
              .trim();
            const jsonOutput = JSON.parse(cleanJsonText);

            // Enforce clean sanitized values and never overwrite the user's real jw.org link
            jsonOutput.url = userOrResolvedUrl;
            jsonOutput.previewTitle =
              cleanArticleTitle(jsonOutput.previewTitle) || seedTitle || 'Article identifié';
            if (primaryImage) {
              jsonOutput.previewImage = primaryImage;
            } else if (!jsonOutput.previewImage || !jsonOutput.previewImage.startsWith('http')) {
              jsonOutput.previewImage = '';
            }
            jsonOutput.previewInfos = formatPublicationInfos({
              bundle,
              primaryPage,
              directUrls,
              extractedInfos: jsonOutput.previewInfos,
            });
            if (!jsonOutput.previewSummary || isGenericWolDescription(jsonOutput.previewSummary)) {
              jsonOutput.previewSummary =
                primaryPage?.description || `Analyse structurée de : ${jsonOutput.previewTitle}.`;
            }
            if (!jsonOutput.theme || isGenericWolDescription(jsonOutput.theme)) {
              jsonOutput.theme = jsonOutput.previewTitle;
            }
            if (!jsonOutput.mainTheme || isGenericWolDescription(jsonOutput.mainTheme)) {
              jsonOutput.mainTheme = jsonOutput.previewSummary;
            }

            await setCachedValue(previewCacheKey, jsonOutput, 86400 * 3);
            return res.json(jsonOutput);
          }

          // Instant local preview fallback when Gemini exceeds the fast Hobby window
          const fastFallbackTitle =
            cleanArticleTitle(primaryPage?.title) ||
            bundle.publicationInfo?.matchedTitle ||
            bundle.publicationLabel ||
            cleanQuery ||
            (directUrls.length > 0 ? resolvedPubInfos : '');
          if (fastFallbackTitle) {
            const safeDesc =
              primaryPage?.description && !isGenericWolDescription(primaryPage.description)
                ? primaryPage.description
                : `Article prêt pour l'analyse : ${fastFallbackTitle}.`;
            const localPreview = {
              previewTitle: fastFallbackTitle,
              previewSummary: safeDesc,
              previewImage: primaryImage,
              previewInfos: resolvedPubInfos,
              theme: fastFallbackTitle,
              mainTheme: safeDesc,
              keyVerse: '',
              url: userOrResolvedUrl,
            };
            return res.json(localPreview);
          }
        } catch (err) {
          const fallbackTitle =
            cleanArticleTitle(primaryPage?.title) ||
            bundle.publicationInfo?.matchedTitle ||
            bundle.publicationLabel ||
            cleanQuery ||
            (directUrls.length > 0 ? resolvedPubInfos : '');
          if (fallbackTitle) {
            const safeDesc =
              primaryPage?.description && !isGenericWolDescription(primaryPage.description)
                ? primaryPage.description
                : `Article prêt pour l'analyse : ${fallbackTitle}.`;
            const localPreview = {
              previewTitle: fallbackTitle,
              previewSummary: safeDesc,
              previewImage: primaryImage,
              previewInfos: resolvedPubInfos,
              theme: fallbackTitle,
              mainTheme: safeDesc,
              keyVerse: '',
              url: userOrResolvedUrl,
            };
            return res.json(localPreview);
          }
          if (isQuotaError(err) || isTransientError(err) || isAuthOrConfigError(err)) {
            return res
              .status(getSafeProxyHttpStatus(err))
              .json({ error: true, message: formatGeminiUserError(err) });
          }
        }
      }

      // Case B: Empty local context -> Use Google Search grounding for text queries (no invalid urlContext 400!) or tool-free Gemini
      const unifiedPrompt =
        directUrls.length > 0
          ? `Analyse l'article ou la publication JW.ORG correspondant à cette URL exacte : ${directUrls[0]}
${bundle.publicationLabel ? `Publication identifiée : ${bundle.publicationLabel}\n` : ''}Réponds en langue **${langMeta.instructionName}** STRICTEMENT avec ces lignes exactes (sans aucune description générique de site) :
${buildLanguageEnforcementDirective(userLanguage)}
TITRE: [titre exact de l'article ou de la publication]
PUBLICATION_INFOS: [nom exact et date de la publication, ex: La Tour de Garde — Janvier 2026]
RESUME: [bref résumé fidèle en 1-2 phrases]
THEME: [thème exact de l'article]
THEME_PRINCIPAL: [leçon centrale biblique]
VERSET_CLE: [verset biblique clé principal, ex: Jean 17:3]
IMAGE_URL: ${primaryImage || 'Aucune'}
URL: ${directUrls[0]}
CONTEXTE: [résumé détaillé des paragraphes, questions et versets clés de l'article]`
          : `Recherche sur les publications des Témoins de Jéhovah (${siteCfg.wolHome} et ${siteCfg.jwSearchBase}) le sujet exact en langue **${langMeta.instructionName}** : "${cleanQuery}".
${buildLanguageEnforcementDirective(userLanguage)}
Réponds STRICTEMENT avec ces lignes exactes (sans aucune description générique de site) :
TITRE: [titre exact correspondant à la requête "${cleanQuery}"]
PUBLICATION_INFOS: [nom et date de la publication de référence]
RESUME: [bref résumé fidèle répondant au sujet en 1-2 phrases]
THEME: [thème exact correspondant à "${cleanQuery}"]
THEME_PRINCIPAL: [leçon biblique centrale répondant à la requête]
VERSET_CLE: [verset biblique clé principal]
IMAGE_URL: ${primaryImage || 'Aucune'}
URL: [URL exacte sur wol.jw.org ou jw.org]
CONTEXTE: [résumé factuel détaillé des points clés, questions et versets bibliques]`;

      const unifiedOutcome = await runCoalesced(`unified-preview:${previewCacheKey}`, () =>
        callFastResilient(ai, unifiedPrompt, {
          tools: directUrls.length === 0 ? [{ googleSearch: {} }] : null,
          preferFallbackFirst: true,
          budgetMs: 3600,
          primaryTimeoutMs: 2500,
          fallbackTimeoutMs: 3000,
        })
      );

      if (unifiedOutcome.fatal && unifiedOutcome.error) {
        throw unifiedOutcome.error;
      }

      const unifiedRes = unifiedOutcome.response;
      const chunkUrls = (unifiedRes?.candidates?.[0]?.groundingMetadata?.groundingChunks || [])
        .map((c) => c?.web?.uri)
        .filter((u) => u && (u.includes('jw.org') || u.includes('wol.jw.org')));

      const fallbackLabel =
        bundle.publicationInfo?.matchedTitle ||
        bundle.publicationLabel ||
        cleanQuery ||
        (directUrls.length > 0 ? resolvedPubInfos : 'Article identifié');

      if (!unifiedOutcome.text) {
        const quickSummary = `Recherche prête pour l'analyse approfondie : ${fallbackLabel}.`;
        return res.json({
          previewTitle: fallbackLabel,
          previewSummary: quickSummary,
          previewImage: primaryImage,
          previewInfos: resolvedPubInfos,
          theme: fallbackLabel,
          mainTheme: quickSummary,
          keyVerse: '',
          url: userOrResolvedUrl,
        });
      }

      const parsed = parseLabeledPreview(
        unifiedOutcome.text || '',
        directUrls[0] || chunkUrls[0] || userOrResolvedUrl,
        fallbackLabel,
        primaryImage,
        bundle.publicationLabel || ''
      );

      const allFoundUrls = [...new Set([...directUrls, ...parsed.extractedUrls, ...chunkUrls])].slice(0, 5);
      if (cleanQuery && (allFoundUrls.length > 0 || parsed.contexte)) {
        await setCachedValue(
          `jwsearch:v6:${cleanQuery.toLowerCase()}:${userLanguage}:any:6`,
          { urls: allFoundUrls, groundedSummary: parsed.contexte },
          86400 * 7
        );
      }

      await setCachedValue(previewCacheKey, parsed.previewJson, 86400 * 3);
      return res.json(parsed.previewJson);
    }

    // --- PHASE 1 & 2: MULTI-SOURCE SEARCH & SCRAPING (UP TO 6 COMPLEMENTARY ARTICLES + MEDIA) ---
    const isDirectUrlOnly =
      directUrls.length > 0 &&
      !String(questionOrSubject).replace(/https?:\/\/\S+/g, '').trim();

    const bundle = await searchAndScrapeJW({
      ai,
      query: questionOrSubject,
      directUrls,
      lang: langMeta.jwLang,
      contentOptions,
      deepScraping,
      skipSubLinks: !deepScraping && !isDirectUrlOnly,
      maxScrapePages: isDirectUrlOnly ? 2 : 8,
      skipAiGrounding: false,
      skipMediator: isDirectUrlOnly ? !contentOptions?.includeVideos : false,
      requestTimeoutMs: 7500,
      multiSourceSearch: !isDirectUrlOnly,
    });

    if (bundle.fatalError) {
      const status = getSafeProxyHttpStatus(bundle.fatalError);
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      return res.status(status).send(formatGeminiUserError(bundle.fatalError));
    }

    const cleanQuestionOnly = String(questionOrSubject).replace(/https?:\/\/\S+/g, '').trim();
    let themeTitle =
      cleanQuestionOnly ||
      cleanArticleTitle(bundle.scrapedPages?.[0]?.title) ||
      bundle.publicationInfo?.matchedTitle ||
      bundle.publicationLabel ||
      'Recherche biblique';
    if (themeTitle.startsWith('http')) {
      themeTitle = "Analyse approfondie d'article";
    }

    // --- PHASE 3: MULTI-SOURCE DIRECT ANSWER + FINAL SYNTHESIS GENERATION ---
    const contentInclusionBlock = buildContentInclusionBlock({
      contentOptions,
      scrapedBundle: bundle,
      articleReferences,
      hideBodyUrls: !isDirectUrlOnly,
    });

    const missingRequestedImages =
      Boolean(contentOptions?.includeImages) && bundle.images.length === 0;
    const missingRequestedVideos =
      Boolean(contentOptions?.includeVideos) && bundle.videos.length === 0;

    const modeSpecificRules = `${
      part && part !== 'tout' ? `- Focus prioritaire sur la section : ${part.replace(/_/g, ' ')}.\n` : ''
    }- **IMPÉRATIF QUESTION DIRECTE** : L'utilisateur a demandé : "${questionOrSubject}". Tu DOIS répondre directement et sans ambiguïté à cette question dès la section "## Réponse Directe à la Question" tout en haut, puis y revenir dans la "## Synthèse Finale & Conclusion Pratique".
- **EXPLOITATION ÉQUILIBRÉE 50/50 (${bundle.scrapedPages?.length || 0} publications croisées)** : Accorde exactement la même importance aux articles de l'ENSEMBLE A et à ceux de l'ENSEMBLE B, en citant uniquement leurs titres de publications/articles et leurs versets bibliques.
- **ZÉRO MENTION DE SITES WEB** : N'écris JAMAIS « wol.jw.org », « jw.org », « JW.ORG », « WOL » ou « ces sites » dans la Réponse Directe, le Tableau, l'Analyse Détaillée ou la Synthèse Finale (ni ailleurs dans le corps du texte). Réserve les URLs exclusivement à la section finale \`## Sources\`.
- **Médias demandés** :${
      missingRequestedImages || missingRequestedVideos
        ? ` Certains médias cochés (${[
            missingRequestedImages ? 'Images' : '',
            missingRequestedVideos ? 'Vidéos' : '',
          ]
            .filter(Boolean)
            .join(' & ')}) n'étaient pas présents localement : repère uniquement les vraies ressources officielles vérifiées par recherche (sans mentionner de nom de site web dans le corps du texte).`
        : ' Intègre fidèlement toutes les images et vidéos officielles extraites ci-dessus sans nommer de site web dans le texte.'
    }
- **ZÉRO HALLUCINATION** : N'invente JAMAIS d'URL d'image, de lien d'article, de durée de vidéo approximative ni de cantique absent du contexte fourni. Si une liste (images ou vidéos) est vide, omets simplement l'élément manquant plutôt que de fabriquer un exemple.
- **RIGUEUR CHRONOLOGIQUE & RÉDACTIONNELLE** : Relis chaque chiffre, âge et verset avant de conclure. Distingue clairement un seuil légal ou une limite citée (ex. « pas encore 20 ans » / « moins de 20 ans ») d'un âge affirmé, et veille à éviter toute coquille orthographique ou contradiction entre la Réponse Directe et la Synthèse Finale.`;

    const buildPromptVariant = (compact = false) => {
      const targetBundle = compact ? buildCompactScrapedBundle(bundle) : bundle;
      const targetInclusion = compact
        ? buildContentInclusionBlock({
            contentOptions,
            scrapedBundle: targetBundle,
            articleReferences,
            hideBodyUrls: !isDirectUrlOnly,
          })
        : contentInclusionBlock;
      return buildUltraStructuredTemplate({
        roleInstruction:
          "Tu es un assistant expert d'étude biblique basé exclusivement sur les publications bibliques officielles fournies dans le contexte ci-dessous.",
        modeTitle: 'Recherche Multi-Sources & Synthèse',
        themeTitle,
        today,
        lang: userLanguage,
        userPreferences,
        sourceInput: questionOrSubject,
        scrapedBundle: targetBundle,
        contentInclusionBlock: targetInclusion,
        modeSpecificRules,
        diagnostic: bundle.diagnostic,
        includeTopTitleAndDate: true,
        searchSynthesisMode: !isDirectUrlOnly,
      });
    };

    const prompt = buildPromptVariant(false);

    const hasLocalOrGrounded = Boolean(
      (bundle.combinedText && bundle.combinedText.length > 300) ||
      (bundle.groundedSummary && bundle.groundedSummary.length > 300)
    );
    const needsTools = Boolean(
      (!hasLocalOrGrounded && (!isDirectUrlOnly || bundle.needsUrlContextInGeneration)) ||
        missingRequestedImages ||
        missingRequestedVideos
    );

    const tools = needsTools ? [{ googleSearch: {} }] : undefined;

    if (body.preferJson) {
      const compactPrompt = () => buildPromptVariant(true);
      let genOut = await callFastResilient(ai, prompt, {
        tools,
        preferFallbackFirst: false,
        budgetMs: 20000,
        primaryTimeoutMs: 8500,
        fallbackTimeoutMs: 8500,
      });
      if (!genOut.text) {
        genOut = await callFastResilient(ai, compactPrompt(), {
          preferFallbackFirst: true,
          budgetMs: 11000,
          primaryTimeoutMs: 5500,
          fallbackTimeoutMs: 7500,
        });
      }
      if (!genOut.text && genOut.error) {
        throw genOut.error;
      }
      const fullText = (genOut.text || '').trim();
      return res.json({
        text: fullText,
        title: themeTitle,
        aiExplanation: fullText,
      });
    }

    res.status(200);
    setStreamingHeaders(res);

    let firstChunkSent = false;
    const keepaliveTimer = setInterval(() => {
      if (!firstChunkSent && !res.writableEnded) {
        try {
          res.write(' ');
        } catch {
          // Ignore closed socket writes
        }
      }
    }, 3000);

    try {
      const compactPrompt = () => buildPromptVariant(true);
      const TIMEOUT_SENTINEL = Symbol('stream-timeout');

      const tryOpenStream = async (model, contentsText, passTools, timeoutMs) => {
        try {
          const cfg = buildModelConfig(model, passTools ? { tools: passTools } : {});
          const s = await withTimeout(
            ai.models.generateContentStream({ model, contents: contentsText, config: cfg }),
            timeoutMs,
            TIMEOUT_SENTINEL
          );
          if (s === TIMEOUT_SENTINEL) return null;
          return s;
        } catch (err) {
          if (isAuthOrConfigError(err)) {
            throw err;
          }
          return null;
        }
      };

      const streamCandidates = [
        { model: PRIMARY_FLASH_MODEL, text: prompt, tools, timeoutMs: 12000 },
        { model: FALLBACK_FLASH_MODEL, text: prompt, tools, timeoutMs: 8000 },
        ...(tools
          ? [{ model: PRIMARY_FLASH_MODEL, text: prompt, tools: undefined, timeoutMs: 9000 }]
          : []),
        ...(tools
          ? [{ model: FALLBACK_FLASH_MODEL, text: prompt, tools: undefined, timeoutMs: 7500 }]
          : []),
        { model: SECONDARY_FALLBACK_FLASH_MODEL, text: prompt, tools: undefined, timeoutMs: 7000 },
        { model: FALLBACK_FLASH_MODEL, text: compactPrompt(), tools: undefined, timeoutMs: 7000 },
      ];

      let stream = null;
      for (const cand of streamCandidates) {
        stream = await tryOpenStream(cand.model, cand.text, cand.tools, cand.timeoutMs);
        if (stream) break;
      }

      if (!stream) {
        const directRes = await callFastResilient(ai, compactPrompt(), {
          preferFallbackFirst: true,
          budgetMs: 9000,
          primaryTimeoutMs: 4500,
          fallbackTimeoutMs: 6500,
        });
        if (directRes.text) {
          firstChunkSent = true;
          res.write(directRes.text);
          res.end();
          return;
        }
        throw directRes.error || new Error('Streaming unavailable');
      }

      try {
        for await (const chunk of stream) {
          const text = chunk?.text;
          if (text) {
            firstChunkSent = true;
            res.write(text);
          }
        }
      } catch (iterErr) {
        if (!firstChunkSent && (isTransientError(iterErr) || isQuotaError(iterErr))) {
          const fallbackRes = await callFastResilient(ai, compactPrompt(), {
            preferFallbackFirst: true,
            budgetMs: 8500,
            primaryTimeoutMs: 4500,
            fallbackTimeoutMs: 6500,
          });
          if (fallbackRes.text) {
            firstChunkSent = true;
            res.write(fallbackRes.text);
          }
        } else {
          throw iterErr;
        }
      }
      res.end();
    } catch (streamErr) {
      const formatted = formatGeminiUserError(streamErr);
      if (!res.writableEnded) {
        res.write(firstChunkSent ? `\n\n${formatted}` : formatted);
        res.end();
      }
    } finally {
      clearInterval(keepaliveTimer);
    }
  } catch (error) {
    const status = getSafeProxyHttpStatus(error);
    const userMessage = formatGeminiUserError(error);
    if (isConfirmMode) {
      return res.status(status).json({ error: true, message: userMessage });
    }

    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    return res.status(status).send(userMessage);
  }
}
