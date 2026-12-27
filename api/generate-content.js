export const maxDuration = 60;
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
import { searchAndScrapeJW, normalizeDirectUrls, fetchSongbookCatalog } from './_lib/jwScraper.js';
import {
  normalizeLanguageCode,
  getLanguageMetaServer,
  buildLanguageEnforcementDirective,
} from './_lib/languages.js';
import {
  buildContentInclusionBlock,
  buildUltraStructuredTemplate,
  buildCompactScrapedBundle,
  buildMinistrySectionPrompts,
  buildMinistrySinglePartPrompt,
  extractWatchtowerBlocks,
  buildWatchtowerChunkPrompts,
  buildDiscoursePrompt,
} from './_lib/promptBuilder.js';

async function executeMultiPass({ ai, res, body, promptFactories, footerMarkdown, finalThemeTitle }) {
  const runSafeSectionPass = (promptFactory) =>
    withRetryAndFallback(
      () =>
        ai.models.generateContent({
          model: PRIMARY_FLASH_MODEL,
          contents: promptFactory(false),
          config: buildModelConfig(PRIMARY_FLASH_MODEL),
        }),
      () =>
        ai.models.generateContent({
          model: FALLBACK_FLASH_MODEL,
          contents: promptFactory(false),
          config: buildModelConfig(FALLBACK_FLASH_MODEL),
        }),
      {
        retries: 3,
        secondaryFallbackFn: () =>
          ai.models.generateContent({
            model: SECONDARY_FALLBACK_FLASH_MODEL,
            contents: promptFactory(false),
            config: buildModelConfig(SECONDARY_FALLBACK_FLASH_MODEL),
          }),
        compactPrimaryFn: () =>
          ai.models.generateContent({
            model: PRIMARY_FLASH_MODEL,
            contents: promptFactory(true),
            config: buildModelConfig(PRIMARY_FLASH_MODEL),
          }),
        compactFallbackFn: () =>
          ai.models.generateContent({
            model: FALLBACK_FLASH_MODEL,
            contents: promptFactory(true),
            config: buildModelConfig(FALLBACK_FLASH_MODEL),
          }),
      }
    ).then(
      (r) => ({ ok: true, text: (r?.text || '').trim() }),
      (err) => ({ ok: false, err })
    );

  // Pace multi-pass execution (max 2 concurrent requests) to avoid 503/429 spikes while keeping ordered streaming
  const maxConcurrent = 2;
  let activeCount = 0;
  const waitQueue = [];
  const acquireSlot = async () => {
    if (activeCount < maxConcurrent) {
      activeCount++;
      return;
    }
    await new Promise((resolve) => waitQueue.push(resolve));
    activeCount++;
  };
  const releaseSlot = () => {
    activeCount--;
    const next = waitQueue.shift();
    if (next) next();
  };

  const passes = promptFactories.map((factory, idx) =>
    (async () => {
      if (idx > 0) {
        await new Promise((resolve) => setTimeout(resolve, Math.min(idx, 2) * 350));
      }
      await acquireSlot();
      try {
        return await runSafeSectionPass(factory);
      } finally {
        releaseSlot();
      }
    })()
  );

  if (body.preferJson) {
    const results = await Promise.all(passes);
    const failed = results.find((r) => !r.ok);
    if (failed) {
      throw failed.err;
    }
    const fullText = [...results.map((r) => r.text), footerMarkdown]
      .filter(Boolean)
      .join('\n\n');
    return res.json({
      text: fullText,
      title: finalThemeTitle,
      aiExplanation: fullText,
    });
  }

  res.status(200);
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, no-transform');
  res.setHeader('X-Accel-Buffering', 'no');
  if (typeof res.flushHeaders === 'function') {
    res.flushHeaders();
  }

  let firstChunkSent = false;
  const keepaliveTimer = setInterval(() => {
    if (!firstChunkSent && !res.writableEnded) {
      try {
        res.write(' ');
      } catch {
        // Ignore closed socket
      }
    }
  }, 3000);

  try {
    for (let idx = 0; idx < passes.length; idx++) {
      const outcome = await passes[idx];
      if (!outcome.ok) {
        throw outcome.err;
      }
      if (outcome.text) {
        const prefix = firstChunkSent ? '\n\n' : '';
        firstChunkSent = true;
        res.write(`${prefix}${outcome.text}`);
      }
    }
    if (footerMarkdown) {
      res.write(`${firstChunkSent ? '\n\n' : ''}${footerMarkdown}`);
    }
    res.end();
  } catch (multiErr) {
    const formatted = formatGeminiUserError(multiErr);
    if (!res.writableEnded) {
      res.write(firstChunkSent ? `\n\n${formatted}` : formatted);
      res.end();
    }
  } finally {
    clearInterval(keepaliveTimer);
  }
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ message: 'Method Not Allowed' });
  }

  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');

  try {
    const body = req.body || {};
    const {
      input,
      manualText,
      text,
      settings,
      type,
      discoursType,
      time,
      theme,
      articleReferences,
      imageReferences,
      videoReferences,
      pointsToReinforce,
      strengths,
      encouragements,
      contentOptions,
      preachingType,
      part,
    } = body;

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

    // Fast path for DISCOURS_THEME
    if (type === 'DISCOURS_THEME') {
      const themePrompt = `Génère un thème de discours biblique accrocheur et profond basé sur les publications des Témoins de Jéhovah (jw.org / wol.jw.org).
Critères : "${input || 'Aucun'}".
Langue : ${langMeta.instructionName}.
${buildLanguageEnforcementDirective(userLanguage)}
Le thème doit être court (moins de 10 mots) et percutant. Ne renvoie QUE le thème, sans guillemets ni texte supplémentaire.`;

      const themeRes = await withRetryAndFallback(
        () =>
          ai.models.generateContent({
            model: PRIMARY_FLASH_MODEL,
            contents: themePrompt,
            config: buildModelConfig(PRIMARY_FLASH_MODEL),
          }),
        () =>
          ai.models.generateContent({
            model: FALLBACK_FLASH_MODEL,
            contents: themePrompt,
            config: buildModelConfig(FALLBACK_FLASH_MODEL),
          }),
        {
          retries: 3,
          secondaryFallbackFn: () =>
            ai.models.generateContent({
              model: SECONDARY_FALLBACK_FLASH_MODEL,
              contents: themePrompt,
              config: buildModelConfig(SECONDARY_FALLBACK_FLASH_MODEL),
            }),
        }
      );

      const generatedTheme = (themeRes?.text || '').trim();
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      return res.send(generatedTheme);
    }

    const contentToAnalyze = manualText || input || text || '';
    const contentString = Array.isArray(contentToAnalyze)
      ? contentToAnalyze.join('\n')
      : String(contentToAnalyze);

    const isManualText = Boolean(manualText);
    const deepScraping = Boolean(contentOptions?.deepScraping || body.deepScraping);
    const directUrls = normalizeDirectUrls(isManualText ? '' : contentString, [
      ...(Array.isArray(articleReferences) ? articleReferences : []),
      ...(Array.isArray(contentOptions?.articleLinks) ? contentOptions.articleLinks : []),
    ]);

    // Enrich Watchtower/Ministry/Predication (and Discours only when URLs or media/articles are requested)
    const wantsExternalSearch =
      type === 'DISCOURS'
        ? directUrls.length > 0 ||
          Boolean(
            contentOptions?.includeArticles ||
              contentOptions?.includeImages ||
              contentOptions?.includeVideos ||
              (Array.isArray(imageReferences) && imageReferences.some(Boolean)) ||
              (Array.isArray(videoReferences) && videoReferences.some(Boolean))
          )
        : directUrls.length > 0 ||
          !isManualText ||
          Boolean(
            contentOptions?.includeArticles ||
              contentOptions?.includeImages ||
              contentOptions?.includeVideos
          );

    let scrapedBundle = null;
    if (wantsExternalSearch) {
      const searchQuery =
        type === 'DISCOURS'
          ? `${theme || ''} ${contentString}`.trim()
          : isManualText
            ? `${theme || ''} ${contentString.substring(0, 120)}`.trim()
            : contentString;

      const isStructuredStudy = type === 'MINISTRY' || type === 'WATCHTOWER';
      const expectedPub = type === 'WATCHTOWER' ? 'w' : type === 'MINISTRY' ? 'mwb' : '';
      const shouldSkipSubLinks =
        type === 'WATCHTOWER' ? true : type === 'MINISTRY' ? false : !deepScraping;

      scrapedBundle = await searchAndScrapeJW({
        ai,
        query: searchQuery,
        directUrls,
        lang: langMeta.jwLang,
        contentOptions,
        deepScraping,
        skipSubLinks: shouldSkipSubLinks,
        prioritizeStudySubLinks: isStructuredStudy,
        maxScrapePages: isStructuredStudy || deepScraping ? Math.max(4, Math.min(8, directUrls.length || 2)) : 1,
        skipAiGrounding: true,
        expectedPub,
      });

      if (scrapedBundle?.fatalError) {
        const status = getSafeProxyHttpStatus(scrapedBundle.fatalError);
        res.setHeader('Content-Type', 'text/plain; charset=utf-8');
        return res.status(status).send(formatGeminiUserError(scrapedBundle.fatalError));
      }
    }

    let songbookCatalog = [];
    if (type === 'DISCOURS') {
      try {
        songbookCatalog = await fetchSongbookCatalog(langMeta.jwLang);
      } catch (songErr) {
        console.log('Songbook catalog unavailable:', songErr?.message || songErr);
        songbookCatalog = [];
      }
    }

    const cleanTitle = (scrapedBundle?.scrapedPages?.[0]?.title || '')
      .replace(/\s*[—–|-]\s*(BIBLIOTHÈQUE EN LIGNE Watchtower|Watchtower ONLINE LIBRARY|BIBLIOTECA EN LÍNEA Watchtower)\s*$/i, '')
      .trim();

    let finalThemeTitle =
      theme ||
      cleanTitle ||
      scrapedBundle?.publicationInfo?.matchedTitle ||
      scrapedBundle?.publicationLabel ||
      (type === 'MINISTRY' ? 'Cahier de Réunion' : type === 'WATCHTOWER' ? 'Étude de La Tour de Garde' : 'Étude Biblique');
    if (finalThemeTitle.startsWith('http')) {
      finalThemeTitle = "Analyse de l'article";
    }

    const diagnostic = isManualText
      ? 'Diagnostic : [Analyse de texte manuel]'
      : scrapedBundle?.diagnostic || 'Diagnostic : [Recherche]';

    const contentInclusionBlock = buildContentInclusionBlock({
      contentOptions,
      scrapedBundle,
      imageReferences,
      videoReferences,
      articleReferences,
    });

    let roleInstruction = "Tu es un assistant expert d'étude biblique pour les Témoins de Jéhovah.";
    let modeTitle = 'Étude & Analyse';
    let modeSpecificRules = '';
    let includeTopTitleAndDate = true;

    if (type === 'DISCOURS') {
      roleInstruction =
        'Tu es un orateur chrétien expérimenté (Témoin de Jéhovah) préparant un plan concis suivi du discours biblique complet rédigé.';
      modeTitle = `Discours (${discoursType || 'normal'} — Durée : ${time || 'standard'})`;
    } else if (type === 'PREDICATION') {
      roleInstruction =
        'Tu es un proclamateur chrétien expérimenté (Témoin de Jéhovah) préparant une présentation de ministère naturelle, chaleureuse et biblique.';
      modeTitle = `Prédication (${(preachingType || 'porte_en_porte').replace(/_/g, ' ')})`;
      modeSpecificRules = `DIRECTIVES SPÉCIFIQUES À LA PRÉDICATION :
- Type de ministère : ${preachingType || 'porte_en_porte'}.
- Prépare un **Dialogue / Script prêt à l'oral** (Entrée en matière naturelle, Verset biblique lu et expliqué simplement, Transition vers la publication ou question en suspens pour revenir).
- Inclus dans le Corps Principal les points clés et éventuelles objections courantes traités selon le Modèle à 3 Piliers.`;
    } else if (type === 'WATCHTOWER') {
      roleInstruction =
        "Tu es un assistant expert pour l'étude approfondie de *La Tour de Garde* des Témoins de Jéhovah.";
      modeTitle = 'Étude de La Tour de Garde';
      modeSpecificRules = `DIRECTIVES SPÉCIFIQUES À LA TOUR DE GARDE :
- Repère CHAQUE question numérotée dans l'ordre exact de l'article (ex: 1, 2, 3-4...) sans en sauter aucune.
- Pour CHAQUE question sans exception, applique exactement cet ordre à 4 niveaux :
  1. \`o **Réponses (Informations Clés) :**\` (entièrement en italique avec mots-clés en gras)
  2. \`o **Réponse détaillée avec extraits et versets expliqués :**\` (extraits exacts entre guillemets « ... », référence biblique placée au début ou au milieu selon le sens, et traitement adaptatif des versets : regrouper en le montrant ceux qui partagent une même idée, passer à la ligne / sous-point distinct pour chaque verset différent, ou combiner les deux)
  3. \`o **Commentaires :**\` (commentaire oral naturel prêt à main levée)
  4. \`o **Applications :**\` (application concrète)
- À la fin, réponds à l'encadré **"QUE RÉPONDRAIS-TU ?"** (Révision finale) avec ce même format exact à 4 niveaux.`;
    } else if (type === 'MINISTRY') {
      roleInstruction =
        'Tu es un assistant expert pour la préparation complète de la réunion "Vie Chrétienne et Ministère" des Témoins de Jéhovah.';
      modeTitle = `Cahier Vie et Ministère${part && part !== 'tout' ? ` — Section : ${part.replace(/_/g, ' ')}` : ''}`;
      includeTopTitleAndDate = false;

      // Orchestrated 4-pass parallel section generation when generating the FULL week (part === 'tout')
      const hasMinistryRichSource =
        Boolean(scrapedBundle?.combinedText && scrapedBundle.combinedText.length > 300) ||
        Boolean(scrapedBundle?.groundedSummary && scrapedBundle.groundedSummary.length > 300) ||
        (isManualText && contentString.length > 400);
      const needsSearchOnlyFallback = Boolean(
        scrapedBundle?.needsUrlContextInGeneration && !hasMinistryRichSource && directUrls.length === 0
      );
      const isFullMinistryWeek = !part || part === 'tout';
      if (isFullMinistryWeek && !needsSearchOnlyFallback) {
        const {
          makeHeaderPrompt,
          makeJoyauxPrompt,
          makeAppliquePrompt,
          makeViePrompt,
          footerMarkdown,
        } = buildMinistrySectionPrompts({
          themeTitle: finalThemeTitle,
          today,
          lang: userLanguage,
          userPreferences,
          sourceInput: contentString,
          scrapedBundle,
          contentInclusionBlock,
          diagnostic,
        });

        await executeMultiPass({
          ai,
          res,
          body,
          promptFactories: [makeHeaderPrompt, makeJoyauxPrompt, makeAppliquePrompt, makeViePrompt],
          footerMarkdown,
          finalThemeTitle,
        });
        return;
      }

      // Single-section button mode (perles_spirituelles, joyaux_parole_dieu, applique_ministere, vie_chretienne, etude_biblique_assemblee)
      // Handled strictly inside buildMinistrySinglePartPrompt below so only the chosen section is generated.
    }

    const buildPromptVariant = (compact = false) => {
      if (type === 'MINISTRY' && part && part !== 'tout') {
        return buildMinistrySinglePartPrompt({
          part,
          themeTitle: finalThemeTitle,
          today,
          lang: userLanguage,
          userPreferences,
          sourceInput: contentString,
          scrapedBundle,
          contentInclusionBlock,
          diagnostic,
          compact,
        });
      }
      const targetBundle = compact ? buildCompactScrapedBundle(scrapedBundle) : scrapedBundle;
      const inclusion = compact
        ? buildContentInclusionBlock({
            contentOptions,
            scrapedBundle: targetBundle,
            imageReferences,
            videoReferences,
            articleReferences,
          })
        : contentInclusionBlock;
      if (type === 'DISCOURS') {
        return buildDiscoursePrompt({
          themeTitle: finalThemeTitle,
          today,
          lang: userLanguage,
          userPreferences,
          discoursType,
          time,
          pointsToReinforce,
          strengths,
          encouragements,
          scrapedBundle: targetBundle,
          contentInclusionBlock: inclusion,
          diagnostic,
          songbookCatalog,
        });
      }
      return buildUltraStructuredTemplate({
        roleInstruction,
        modeTitle,
        themeTitle: finalThemeTitle,
        today,
        lang: userLanguage,
        userPreferences,
        sourceInput: contentString,
        scrapedBundle: targetBundle,
        contentInclusionBlock: inclusion,
        modeSpecificRules,
        diagnostic,
        includeTopTitleAndDate,
        ministryExpandedFormat: type === 'MINISTRY',
        studyExpandedFormat: type === 'WATCHTOWER' || type === 'MINISTRY',
      });
    };

    // Single intelligent pass (no invalid urlContext 400 tool call)
    const hasRichLocalSource =
      Boolean(scrapedBundle?.combinedText && scrapedBundle.combinedText.length > 300) ||
      Boolean(scrapedBundle?.groundedSummary && scrapedBundle.groundedSummary.length > 300) ||
      (isManualText && contentString.length > 400);
    const needsLiveTools = Boolean(
      scrapedBundle?.needsUrlContextInGeneration && !hasRichLocalSource && directUrls.length === 0
    );

    // Watchtower full-article block chunking (>= 8 numbered questions/paragraphs, works for both URL & manualText)
    if (type === 'WATCHTOWER' && !needsLiveTools) {
      const wtRawText = isManualText
        ? contentString
        : scrapedBundle?.scrapedPages?.[0]?.text || scrapedBundle?.combinedText || scrapedBundle?.groundedSummary || '';
      const wtBlocks = wtRawText.length > 1200 ? extractWatchtowerBlocks(wtRawText) : null;
      if (wtBlocks && wtBlocks.chunks.length >= 2) {
        const { makeHeaderPrompt, chunkPromptFactories, footerMarkdown } = buildWatchtowerChunkPrompts({
          themeTitle: finalThemeTitle,
          today,
          lang: userLanguage,
          userPreferences,
          sourceInput: contentString,
          scrapedBundle,
          blocks: wtBlocks,
          contentInclusionBlock,
          diagnostic,
        });

        await executeMultiPass({
          ai,
          res,
          body,
          promptFactories: [makeHeaderPrompt, ...chunkPromptFactories.map((c) => c.makePrompt)],
          footerMarkdown,
          finalThemeTitle,
        });
        return;
      }
    }

    const prompt = buildPromptVariant(false);
    const tools = needsLiveTools ? [{ googleSearch: {} }] : undefined;

    if (body.preferJson) {
      const compactPrompt = () => buildPromptVariant(true);
      const retryOpts = {
        retries: 3,
        secondaryFallbackFn: () =>
          ai.models.generateContent({
            model: SECONDARY_FALLBACK_FLASH_MODEL,
            contents: prompt,
            config: buildModelConfig(SECONDARY_FALLBACK_FLASH_MODEL),
          }),
        compactPrimaryFn: () =>
          ai.models.generateContent({
            model: PRIMARY_FLASH_MODEL,
            contents: compactPrompt(),
            config: buildModelConfig(PRIMARY_FLASH_MODEL),
          }),
        compactFallbackFn: () =>
          ai.models.generateContent({
            model: FALLBACK_FLASH_MODEL,
            contents: compactPrompt(),
            config: buildModelConfig(FALLBACK_FLASH_MODEL),
          }),
      };

      const genRes = tools
        ? await (async () => {
            try {
              return await ai.models.generateContent({
                model: PRIMARY_FLASH_MODEL,
                contents: prompt,
                config: buildModelConfig(PRIMARY_FLASH_MODEL, { tools }),
              });
            } catch (toolErr) {
              if (!isQuotaError(toolErr) && !isTransientError(toolErr)) throw toolErr;
              return withRetryAndFallback(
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
                retryOpts
              );
            }
          })()
        : await withRetryAndFallback(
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
            retryOpts
          );

      const fullText = (genRes?.text || '').trim();
      return res.json({
        text: fullText,
        title: finalThemeTitle,
        aiExplanation: fullText,
      });
    }

    res.status(200);
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, no-transform');
    res.setHeader('X-Accel-Buffering', 'no');
    if (typeof res.flushHeaders === 'function') {
      res.flushHeaders();
    }

    let firstChunkSent = false;
    const keepaliveTimer = setInterval(() => {
      if (!firstChunkSent && !res.writableEnded) {
        try {
          res.write(' ');
        } catch {
          // Ignore write errors on closed sockets
        }
      }
    }, 3000);

    try {
      const compactPrompt = () => buildPromptVariant(true);
      const streamRetryOpts = {
        retries: 3,
        secondaryFallbackFn: () =>
          ai.models.generateContentStream({
            model: SECONDARY_FALLBACK_FLASH_MODEL,
            contents: prompt,
            config: buildModelConfig(SECONDARY_FALLBACK_FLASH_MODEL),
          }),
        compactPrimaryFn: () =>
          ai.models.generateContentStream({
            model: PRIMARY_FLASH_MODEL,
            contents: compactPrompt(),
            config: buildModelConfig(PRIMARY_FLASH_MODEL),
          }),
        compactFallbackFn: () =>
          ai.models.generateContentStream({
            model: FALLBACK_FLASH_MODEL,
            contents: compactPrompt(),
            config: buildModelConfig(FALLBACK_FLASH_MODEL),
          }),
      };

      let stream;
      if (tools) {
        try {
          stream = await ai.models.generateContentStream({
            model: PRIMARY_FLASH_MODEL,
            contents: prompt,
            config: buildModelConfig(PRIMARY_FLASH_MODEL, { tools }),
          });
        } catch (toolErr) {
          if (!isQuotaError(toolErr) && !isTransientError(toolErr)) {
            throw toolErr;
          }
          stream = await withRetryAndFallback(
            () =>
              ai.models.generateContentStream({
                model: PRIMARY_FLASH_MODEL,
                contents: prompt,
                config: buildModelConfig(PRIMARY_FLASH_MODEL),
              }),
            () =>
              ai.models.generateContentStream({
                model: FALLBACK_FLASH_MODEL,
                contents: prompt,
                config: buildModelConfig(FALLBACK_FLASH_MODEL),
              }),
            streamRetryOpts
          );
        }
      } else {
        stream = await withRetryAndFallback(
          () =>
            ai.models.generateContentStream({
              model: PRIMARY_FLASH_MODEL,
              contents: prompt,
              config: buildModelConfig(PRIMARY_FLASH_MODEL),
            }),
          () =>
            ai.models.generateContentStream({
              model: FALLBACK_FLASH_MODEL,
              contents: prompt,
              config: buildModelConfig(FALLBACK_FLASH_MODEL),
            }),
          streamRetryOpts
        );
      }

      try {
        for await (const chunk of stream) {
          const chunkText = chunk?.text;
          if (chunkText) {
            firstChunkSent = true;
            res.write(chunkText);
          }
        }
      } catch (iterErr) {
        if (!firstChunkSent && (isTransientError(iterErr) || isQuotaError(iterErr))) {
          const fallbackRes = await withRetryAndFallback(
            () =>
              ai.models.generateContent({
                model: FALLBACK_FLASH_MODEL,
                contents: compactPrompt(),
                config: buildModelConfig(FALLBACK_FLASH_MODEL),
              }),
            () =>
              ai.models.generateContent({
                model: PRIMARY_FLASH_MODEL,
                contents: compactPrompt(),
                config: buildModelConfig(PRIMARY_FLASH_MODEL),
              }),
            { retries: 2 }
          );
          const fallbackText = (fallbackRes?.text || '').trim();
          if (fallbackText) {
            firstChunkSent = true;
            res.write(fallbackText);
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
    const errorMessage = formatGeminiUserError(error);
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    return res.status(status).send(errorMessage);
  }
}
