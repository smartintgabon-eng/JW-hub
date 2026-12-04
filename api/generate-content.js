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
import { buildContentInclusionBlock, buildUltraStructuredTemplate } from './_lib/promptBuilder.js';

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

      scrapedBundle = await searchAndScrapeJW({
        ai,
        query: searchQuery,
        directUrls,
        lang: userLanguage,
        contentOptions,
        deepScraping,
        skipSubLinks: !deepScraping,
        maxScrapePages: deepScraping ? 2 : 1,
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
      modeSpecificRules = `DIRECTIVES SPÉCIFIQUES AU CAHIER VIE ET MINISTÈRE :
- Base-toi scrupuleusement sur le programme fourni${part && part !== 'tout' ? `, en traitant prioritairement la section "${part.replace(/_/g, ' ')}"` : ' et traite L’INTÉGRALITÉ des 3 grandes sections'}.
- Les titres des 3 grandes sections doivent être clairement identifiés en MAJUSCULES : **JOYAUX DE LA PAROLE DE DIEU**, **APPLIQUE-TOI AU MINISTÈRE**, **VIE CHRÉTIENNE**.
- **JOYAUX DE LA PAROLE DE DIEU** : Rédige le script complet du discours d'introduction + pour chaque **Perle spirituelle** (y compris les recherches sur les références citées comme \`w\`, \`it\`, \`lmd\`, etc.), applique le Modèle à 3 Piliers.
- **APPLIQUE-TOI AU MINISTÈRE** : Rédige les dialogues complets ou le script du discours en respectant exactement le cadre et le thème.
- **VIE CHRÉTIENNE** : Pour les discussions avec l'assemblée, adopte un ton pédagogique, chaleureux et interactif (un frère s'adressant à l'assemblée) et utilise le Modèle à 3 Piliers pour chaque question et pour l'**Étude biblique de l'assemblée**.`;
    }

    const prompt = buildUltraStructuredTemplate({
      roleInstruction,
      modeTitle,
      themeTitle: finalThemeTitle,
      today,
      lang: userLanguage,
      userPreferences,
      sourceInput: contentString,
      scrapedBundle,
      contentInclusionBlock,
      modeSpecificRules,
      diagnostic,
      includeTopTitleAndDate,
    });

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
                1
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
            1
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
            1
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
          1
        );
      }

      for await (const chunk of stream) {
        const chunkText = chunk?.text;
        if (chunkText) {
          firstChunkSent = true;
          res.write(chunkText);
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
