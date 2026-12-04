import { getSiteConfig } from './jwScraper.js';

export function buildContentInclusionBlock({
  contentOptions = {},
  scrapedBundle = null,
  imageReferences = [],
  videoReferences = [],
  articleReferences = [],
}) {
  const lines = [];
  const includeArticles = Boolean(contentOptions?.includeArticles || (articleReferences && articleReferences.length > 0));
  const includeImages = Boolean(contentOptions?.includeImages || (imageReferences && imageReferences.length > 0));
  const includeVideos = Boolean(contentOptions?.includeVideos || (videoReferences && videoReferences.length > 0));
  const includeVerses = contentOptions?.includeVerses !== false; // Mandatory/enabled by default unless explicitly off

  if (includeVerses) {
    lines.push(
      `- **Versets Bibliques (OBLIGATOIRE)** : Cite avec exactitude les versets clés issus de la *Traduction du monde nouveau* (ex: **Jean 17:3**), avec une brève explication de leur portée.`
    );
  }

  if (includeArticles) {
    const extraLinks = [
      ...(Array.isArray(contentOptions?.articleLinks) ? contentOptions.articleLinks : []),
      ...(Array.isArray(articleReferences) ? articleReferences : []),
    ].filter(Boolean);
    const scrapedLinks = (scrapedBundle?.relatedArticles || []).map((a) => `- [${a.title}](${a.url})`);
    lines.push(
      `- **Articles Complémentaires (OBLIGATOIRE)** : Intègre des références et liens cliquables vers les articles pertinents de jw.org et wol.jw.org.${
        extraLinks.length > 0 ? ` Liens fournis à exploiter : ${extraLinks.join(', ')}.` : ''
      }${scrapedLinks.length > 0 ? `\n  Articles extraits disponibles :\n  ${scrapedLinks.join('\n  ')}` : ''}`
    );
  }

  if (includeImages) {
    const extractedImages = scrapedBundle?.images || [];
    const imgCtx =
      extractedImages.length > 0
        ? `\n  Images réelles extraites des sources (${extractedImages.length}) :\n  ${extractedImages
            .slice(0, 8)
            .map((img, idx) => `${idx + 1}. URL: ${img.url} | Légende: ${img.caption || 'Illustration'}`)
            .join('\n  ')}`
        : `\n  Aucune image n'a été extraite localement : utilise l'outil Google Search (site:jw.org / site:wol.jw.org) pour repérer des pages/articles officiels illustrés pertinents et cite leurs liens officiels sans jamais inventer d'URL d'image.`;
    const refImgs =
      Array.isArray(imageReferences) && imageReferences.length > 0
        ? ` Demandes spécifiques d'images : ${imageReferences.join(' ; ')}.`
        : '';

    lines.push(
      `- **Images & Analyse Détaillée (OBLIGATOIRE)** :${refImgs}
  1. Affiche les images réelles extraites en Markdown exact : \`![Légende descriptive](URL)\` (n'invente JAMAIS d'URL d'image fictive).
  2. Pour CHAQUE image affichée ou trouvée, rédige une **Analyse Visuelle & Spirituelle Détaillée** : description précise de la scène, lien direct avec la question ou le thème, et comment l'utiliser efficacement.${imgCtx}`
    );
  } else if (scrapedBundle?.images?.length > 0) {
    const firstImg = scrapedBundle.images[0];
    lines.push(
      `- **Image d'en-tête disponible** : Si pertinent en début de document, tu peux afficher l'image principale : \`![${firstImg.caption || 'Illustration'}](${firstImg.url})\`.`
    );
  }

  if (includeVideos) {
    const extractedVideos = scrapedBundle?.videos || [];
    const vidCtx =
      extractedVideos.length > 0
        ? `\n  Vidéos JW.org réelles trouvées (${extractedVideos.length}) :\n  ${extractedVideos
            .slice(0, 8)
            .map(
              (v, i) =>
                `${i + 1}. **${v.title}**${v.duration ? ` (${v.duration})` : ''} — Lien : ${v.url}${
                  v.files?.[0]?.url ? ` | Téléchargement MP4 : ${v.files[0].url}` : ''
                }`
            )
            .join('\n  ')}`
        : `\n  Aucune vidéo locale directe n'a correspondu : utilise Google Search (site:jw.org) pour trouver de vraies vidéos officielles JW.org en lien avec le sujet (titre exact + lien réel).`;
    const refVids =
      Array.isArray(videoReferences) && videoReferences.length > 0
        ? ` Demandes spécifiques de vidéos : ${videoReferences.join(' ; ')}.`
        : '';
    lines.push(
      `- **Vidéos JW.org (OBLIGATOIRE)** :${refVids} Propose et intègre les vidéos officielles pertinentes avec leur titre exact, lien cliquable (\`[Titre](url)\`), durée et utilité pratique.${vidCtx}`
    );
  }

  return lines.join('\n');
}

export function buildCompactScrapedBundle(bundle = null) {
  if (!bundle) return null;
  const pages = Array.isArray(bundle.scrapedPages) ? bundle.scrapedPages : [];
  let compactCombined = '';
  if (pages.length > 0) {
    const totalCompactBudget = 5600;
    const perPageCompact = Math.max(900, Math.floor(totalCompactBudget / pages.length));
    compactCombined = pages
      .map((p) => `### SOURCE : ${p.title || p.url} (${p.url})\n${String(p.text || '').substring(0, perPageCompact)}`)
      .join('\n\n---\n\n')
      .substring(0, totalCompactBudget);
  } else if (bundle.combinedText) {
    compactCombined = String(bundle.combinedText).substring(0, 5600);
  }

  return {
    ...bundle,
    combinedText: compactCombined,
    groundedSummary: bundle.groundedSummary ? String(bundle.groundedSummary).substring(0, 2200) : '',
    images: Array.isArray(bundle.images) ? bundle.images.slice(0, 4) : [],
    videos: Array.isArray(bundle.videos) ? bundle.videos.slice(0, 4) : [],
    relatedArticles: Array.isArray(bundle.relatedArticles) ? bundle.relatedArticles.slice(0, 4) : [],
  };
}

export function buildUltraStructuredTemplate({
  roleInstruction,
  modeTitle,
  themeTitle,
  today,
  lang = 'fr',
  userPreferences = '',
  sourceInput = '',
  scrapedBundle = null,
  contentInclusionBlock = '',
  modeSpecificRules = '',
  diagnostic = 'Diagnostic : [Recherche]',
  includeTopTitleAndDate = true,
  searchSynthesisMode = false,
  ministryExpandedFormat = false,
}) {
  const siteCfg = getSiteConfig(lang);
  const urlList = scrapedBundle?.urls?.length > 0 ? scrapedBundle.urls.join('\n- ') : `${siteCfg.wolHome}\n- ${siteCfg.jwSearchBase}`;

  const sourceContext = scrapedBundle?.combinedText
    ? `CONTENU RÉEL SCRAPPÉ (SOURCES MULTIPLES PRIORITAIRES) :\n"""\n${scrapedBundle.combinedText}\n"""`
    : scrapedBundle?.groundedSummary
      ? `CONTEXTE DE RECHERCHE GROUNDED (WOL / JW.ORG) :\n"""\n${scrapedBundle.groundedSummary}\n"""`
      : '';

  const pillarHierarchyBlock = ministryExpandedFormat
    ? `   Respecte scrupuleusement cette hiérarchie exacte POUR CHAQUE QUESTION :
   - **Réponse détaillée & Explication des versets :** [Réponse complète, claire et pédagogique expliquant en détail tous les versets bibliques et références associés à la question.]
   o **Réponses (Informations Clés) :**
     - *[Réponse doctrinale directe et concise tirée des sources, INTÉGRALEMENT EN ITALIQUE avec les **mots-clés importants en gras**.]*
   o **Commentaires :**
     - [Explication orale naturelle et fluide pour répondre facilement à main levée.]
   o **Applications :**
     - [Application concrète et personnelle au quotidien.]`
    : `   Respecte scrupuleusement cette hiérarchie exacte avec le marqueur \`o\` :
   o **Réponses (Informations Clés) :**
     - *[Réponse doctrinale exacte et directe tirée des sources, INTÉGRALEMENT EN ITALIQUE avec les **mots-clés importants en gras**.]*
   o **Commentaires :**
     - [Explication claire et naturelle pour s'exprimer facilement à l'oral.]
   o **Applications :**
     - [Application concrète et personnelle au quotidien.]`;

  const structureBlock = searchSynthesisMode
    ? `FORMAT OBLIGATOIRE POUR LA RECHERCHE MULTI-SOURCES (MARKDOWN GFM STRICT, ZÉRO BALISE HTML) :
1. **En-tête** : Commence par un UNIQUE titre H1 \`# ${themeTitle}\` suivi sur la ligne suivante de \`*${today}*\`.
2. **## Réponse Directe à la Question** (OBLIGATOIRE TOUT EN HAUT) : Réponds immédiatement, clairement et directement à la question exacte posée ("${sourceInput}") en 1 à 2 paragraphes précis appuyés sur les versets bibliques clés, sans détour.
3. **## Sommaire** : Liste concise des grandes parties et sources étudiées.
4. **Encadré Récapitulatif (Citation Markdown \`>\`)** :
   > **Fiche Express**
   > - **Réponse Clé :** ...
   > - **Verset Clé :** ...
   > - **Sources Croisées :** ...
5. **## Tableau Synthétique Multi-Sources** : Un tableau Markdown comparant l'ensemble des sources consultées (\`| Source / Article | Verset Clé | Apport Direct à la Question |\`).
6. **## Analyse Détaillée par Source & Modèle à 3 Piliers** :
   Traite CHAQUE article/axe pertinent issu des multiples sources scrappées en respectant scrupuleusement cette hiérarchie avec le marqueur \`o\` :
   o **Réponses (Informations Clés) :**
     - *[Réponse doctrinale exacte tirée des sources, INTÉGRALEMENT EN ITALIQUE avec les **mots-clés importants en gras**.]*
   o **Commentaires :**
     - [Explication claire reliant la source à la question posée.]
   o **Applications :**
     - [Application concrète et personnelle au quotidien.]
7. **## Images & Analyse Visuelle Détaillée** (si Images demandées ou disponibles) : Affiche chaque image réelle (\`![Légende](url)\`) suivie de son analyse visuelle et spirituelle.
8. **## Vidéos & Accompagnements Officiels** : Regroupe les vidéos JW.org (avec titre, lien cliquable et durée), articles complémentaires et versets clés.
9. **## Synthèse Finale & Conclusion Pratique** : Rédige une synthèse finale structurée et complète qui croise l'ensemble des articles étudiés pour offrir une réponse définitive, mémorable et actionnable à la question posée, suivie d'un encadré \`>\` récapitulatif.
10. **Sources** : Liste toutes les URLs réelles consultées.`
    : `FORMAT ULTRA-STRUCTURÉ OBLIGATOIRE (MARKDOWN GFM STRICT, ZÉRO BALISE HTML) :
${
  includeTopTitleAndDate
    ? `1. **En-tête** : Commence par un UNIQUE titre H1 \`# ${themeTitle}\` suivi sur la ligne suivante de \`*${today}*\`.`
    : `1. **En-tête** : Ne rajoute pas de H1 redondant si le type impose un démarrage direct par la première section, mais garde le bloc Sommaire & Fiche Express juste en haut.`
}
2. **Sommaire (## Sommaire)** : Liste concise des grandes parties abordées.
3. **Encadré Récapitulatif (Citation Markdown \`>\`)** :
   > **Fiche Express**
   > - **Thème Principal :** ...
   > - **Verset Clé :** ...
   > - **Idée Maîtresse :** ...
4. **Tableau Synthétique** : Un tableau Markdown clair (\`| Section / Question | Verset Clé | Idée Directrice |\`) résumant l'essentiel de l'étude ou du plan.
5. **Corps Principal (OBLIGATOIRE POUR CHAQUE QUESTION OU POINT CLÉ)** :
${pillarHierarchyBlock}
6. **Images & Analyse Visuelle Détaillée** (si des images sont extraites ou demandées) : Affiche chaque image (\`![Légende](url)\`) suivie de son analyse visuelle et spirituelle détaillée.
7. **Accompagnements & Ressources** : Section dédiée regroupant les articles complémentaires, liens vidéos JW.org et versets clés demandés.
8. **Fiche Pratique & Conclusion** (encadré final \`>\` avec points d'action concrets + Révision finale / "Que répondrais-tu ?" si présent dans l'article).
9. **Sources** : Liste les URLs réelles utilisées.`;

  return `${roleInstruction}

PARAMÈTRES UTILISATEUR :
- Type : ${modeTitle}
- Langue de rédaction : ${lang}
- Préférences de réponse de l'utilisateur (À APPLIQUER STRICTEMENT) : ${userPreferences || 'Précis, factuel, fidèle aux enseignements bibliques et détaillé.'}
- Saisie / Requête : "${sourceInput}"
- Sites officiels de référence obligatoires : ${siteCfg.wolHome} et ${siteCfg.jwSearchBase}
- URLs ciblées :
- ${urlList}

${sourceContext}

DEMANDES D'ACCOMPAGNEMENTS & MÉDIAS :
${contentInclusionBlock || '- Inclure les versets bibliques clés.'}

${modeSpecificRules}

${structureBlock}

RÈGLES DE QUALITÉ :
- Zéro métadiscours ou phrase d'introduction du type "Voici votre réponse" ou "En tant qu'IA".
- Zéro hallucination : appuie-toi strictement sur le contenu scrappé, les URLs fournies et les enseignements officiels de jw.org / wol.jw.org.
- À la toute fin, termine par la ligne exacte :
${diagnostic}`;
}

