export const maxDuration = 60;
import {
  getAiClient,
  PRIMARY_FLASH_MODEL,
  FALLBACK_FLASH_MODEL,
  buildModelConfig,
  withRetryAndFallback,
  isQuotaError,
  isTransientError,
  getErrorHttpStatus,
  formatGeminiUserError,
} from './_lib/geminiClient.js';
import { searchAndScrapeJW, normalizeDirectUrls } from './_lib/jwScraper.js';
import {
  buildContentInclusionBlock,
  buildUltraStructuredTemplate,
  buildCompactScrapedBundle,
  buildMinistrySectionPrompts,
  partitionMinistryContext,
} from './_lib/promptBuilder.js';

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

    // Fast path for DISCOURS_THEME
    if (type === 'DISCOURS_THEME') {
      const themePrompt = `Génère un thème de discours biblique accrocheur et profond basé sur les publications des Témoins de Jéhovah (jw.org / wol.jw.org).
Critères : "${input || 'Aucun'}".
Langue : ${userLanguage}.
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
          })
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
      scrapedBundle = await searchAndScrapeJW({
        ai,
        query: searchQuery,
        directUrls,
        lang: userLanguage,
        contentOptions,
        deepScraping,
        skipSubLinks: isStructuredStudy ? false : !deepScraping,
        prioritizeStudySubLinks: isStructuredStudy,
        maxScrapePages: isStructuredStudy || deepScraping ? Math.max(4, Math.min(8, directUrls.length || 2)) : 1,
        skipAiGrounding: true,
      });

      if (scrapedBundle?.fatalError) {
        const status = getErrorHttpStatus(scrapedBundle.fatalError);
        res.setHeader('Content-Type', 'text/plain; charset=utf-8');
        return res.status(status).send(formatGeminiUserError(scrapedBundle.fatalError));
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
        'Tu es un orateur chrétien expérimenté (Témoin de Jéhovah) préparant un plan détaillé et complet de discours biblique.';
      modeTitle = `Discours (${discoursType || 'normal'} — Durée : ${time || 'standard'})`;
      modeSpecificRules = `DIRECTIVES SPÉCIFIQUES AU DISCOURS :
- Thème exact : "${theme}" | Durée : ${time || 'standard'} | Type : ${discoursType || 'normal'}.
- Adapte la densité du contenu exactement à la durée prévue (${time}).
- Structure le discours avec :
  1. **Introduction captivante** (question d'accroche, illustration ou fait biblique).
  2. **Développement en points principaux clairs** : Chaque point principal utilise le Modèle à 3 Piliers (Idée clé/Réponse doctrinale en italique, Explication orale, Application concrète) et s'appuie sur la *Traduction du monde nouveau*.
  3. **Conclusion motivante** avec appel à l'action.
${pointsToReinforce?.length ? `- **Points à renforcer pour l'assemblée** : ${Array.isArray(pointsToReinforce) ? pointsToReinforce.join(' ; ') : pointsToReinforce}` : ''}
${strengths?.length ? `- **Points forts à féliciter** : ${Array.isArray(strengths) ? strengths.join(' ; ') : strengths}` : ''}
${encouragements ? `- **Encouragements spécifiques** : ${encouragements}` : ''}`;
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
- Pour CHAQUE question sans exception, applique le Modèle à 3 Piliers (\`o **Réponses (Informations Clés) :**\` tout en italique avec mots-clés en gras, \`o **Commentaires :**\`, \`o **Applications :**\`).
- À la fin, réponds à l'encadré **"QUE RÉPONDRAIS-TU ?"** (Révision finale), avec ses réponses en italique et mots-clés en gras.`;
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

        const pHeader = runSafeSectionPass(makeHeaderPrompt);
        const pJoyaux = runSafeSectionPass(makeJoyauxPrompt);
        const pApplique = runSafeSectionPass(makeAppliquePrompt);
        const pVie = runSafeSectionPass(makeViePrompt);

        if (body.preferJson) {
          const results = await Promise.all([pHeader, pJoyaux, pApplique, pVie]);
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
          const passes = [pHeader, pJoyaux, pApplique, pVie];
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
        return;
      }

      // Single-section button mode (perles_spirituelles, joyaux_parole_dieu, applique_ministere, vie_chretienne, etude_biblique_assemblee)
      let partSpecificDirective = '';
      if (part === 'perles_spirituelles') {
        partSpecificDirective = `FOCUS EXCLUSIF SUR "2. PERLES SPIRITUELLES" :
- Reprends CHAQUE question posée avec son verset et sa référence (\`it\` / \`w\` scrappés) et réponds-y intégralement.
- Traite OBLIGATOIREMENT la question ouverte *"Quelles perles spirituelles avez-vous tirées de la lecture de la Bible de cette semaine ?"* en proposant **5 perles spirituelles distinctes et approfondies** tirées de la lecture biblique hebdomadaire.
- Pour chaque question et chaque perle, utilise : d'abord **Réponse détaillée & Explication des versets**, puis \`o Réponses (Informations Clés)\`, \`o Commentaires\`, \`o Applications\`.`;
      } else if (part === 'joyaux_parole_dieu') {
        partSpecificDirective = `FOCUS EXCLUSIF SUR "JOYAUX DE LA PAROLE DE DIEU" :
- Rédige le script complet du discours d'introduction (point 1) avec TOUS ses sous-points.
- Traite TOUTES les questions des **Perles spirituelles** (question avec référence \`it\`/\`w\` + **4 perles distinctes** pour la question ouverte sur la lecture hebdomadaire).
- Inclus les conseils pratiques pour la **Lecture de la Bible** (point 3 + leçon \`th\`).`;
      } else if (part === 'applique_ministere') {
        partSpecificDirective = `FOCUS EXCLUSIF SUR "APPLIQUE-TOI AU MINISTÈRE" :
- Traite **TOUS les exposés numérotés** présents dans cette section (ex: 4, 5, 6, 7...) **individuellement sans en omettre ni en fusionner aucun**.
- Pour CHAQUE exposé : intègre la leçon/idée \`lmd\` scrappée et rédige un **Dialogue Complet Prêt à l'Oral** (ou **Discours Complet** si c'est un discours d'élève) suivi du Modèle à 3 Piliers.`;
      } else if (part === 'etude_biblique_assemblee' || part === 'vie_chretienne') {
        partSpecificDirective = `FOCUS EXCLUSIF SUR "VIE CHRÉTIENNE" & "ÉTUDE BIBLIQUE DE L'ASSEMBLÉE" :
- Pour la discussion/vidéo, réponds séparément à CHAQUE question posée.
- Pour l'**Étude biblique de l'assemblée**, développe TOUTES les histoires, chapitres ou sections du sous-article (\`lfb\`, \`bt\`, \`lff\`, etc.) et réponds individuellement à **ABSOLUMENT TOUTES les questions** présentes dans le sous-lien (*Questions*, *Question de réflexion*, *Pour aller plus loin*, *Tire des leçons*, *Élargis ta réflexion*...) sans jamais rien abréger.`;
      }

      modeSpecificRules = `DIRECTIVES SPÉCIFIQUES AU CAHIER VIE ET MINISTÈRE :
- Base-toi scrupuleusement sur la SEMAINE EXACTE et le programme scrappé fourni.
- ${partSpecificDirective}
- Zéro omission : chaque question, chaque exposé et chaque histoire du sous-lien ciblé doit être traité individuellement selon le format demandé (Réponse détaillée & Explication des versets, puis \`o Réponses\`, \`o Commentaires\`, \`o Applications\`).`;
    }

    const buildPromptVariant = (compact = false) => {
      let targetBundle = compact ? buildCompactScrapedBundle(scrapedBundle) : scrapedBundle;
      if (type === 'MINISTRY' && part && part !== 'tout' && scrapedBundle) {
        const ctx = partitionMinistryContext(scrapedBundle, contentString, compact);
        const focusedText =
          part === 'joyaux_parole_dieu' || part === 'perles_spirituelles'
            ? ctx.joyauxContext
            : part === 'applique_ministere'
              ? ctx.appliqueContext
              : ctx.vieContext;
        if (focusedText) {
          targetBundle = {
            ...targetBundle,
            combinedText: focusedText,
          };
        }
      }
      const inclusion = compact
        ? buildContentInclusionBlock({
            contentOptions,
            scrapedBundle: targetBundle,
            imageReferences,
            videoReferences,
            articleReferences,
          })
        : contentInclusionBlock;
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
      });
    };

    const prompt = buildPromptVariant(false);

    // Single intelligent pass (no invalid urlContext 400 tool call)
    const hasRichLocalSource =
      Boolean(scrapedBundle?.combinedText && scrapedBundle.combinedText.length > 300) ||
      Boolean(scrapedBundle?.groundedSummary && scrapedBundle.groundedSummary.length > 300) ||
      (isManualText && contentString.length > 400);
    const needsLiveTools = Boolean(
      scrapedBundle?.needsUrlContextInGeneration && !hasRichLocalSource && directUrls.length === 0
    );

    const tools = needsLiveTools ? [{ googleSearch: {} }] : undefined;

    if (body.preferJson) {
      const compactPrompt = () => buildPromptVariant(true);
      const retryOpts = {
        retries: 3,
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
    const status = getErrorHttpStatus(error);
    const errorMessage = formatGeminiUserError(error);
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    return res.status(status).send(errorMessage);
  }
}
