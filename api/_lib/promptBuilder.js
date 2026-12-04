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

export function partitionMinistryContext(scrapedBundle = null, sourceInput = '', compact = false) {
  const combined = String(scrapedBundle?.combinedText || '');
  const grounded = String(scrapedBundle?.groundedSummary || '');
  const pages = Array.isArray(scrapedBundle?.scrapedPages) ? scrapedBundle.scrapedPages : [];

  let mainProgram = '';
  const allSubBlocks = [];
  const extraPageBlocks = [];

  if (pages.length > 0) {
    const primaryText = String(pages[0]?.text || '');
    const subSplit = primaryText.split(/\n*(?=--- SOUS-ARTICLE \()/);
    mainProgram = (subSplit[0] || '').trim();
    for (let i = 1; i < subSplit.length; i++) {
      const blk = subSplit[i].trim();
      const firstLine = blk.split('\n')[0] || '';
      allSubBlocks.push({ header: firstLine, text: blk });
    }
    for (let pIdx = 1; pIdx < pages.length; pIdx++) {
      const p = pages[pIdx];
      if (p?.text) {
        extraPageBlocks.push({
          header: p.title || p.url || `Source ${pIdx + 1}`,
          text: `### SOURCE SECONDAIRE : ${p.title || p.url} (${p.url})\n${p.text}`,
        });
      }
    }
  } else if (combined) {
    const subSplit = combined.split(/\n*(?=--- SOUS-ARTICLE \()/);
    mainProgram = (subSplit[0] || '').trim();
    for (let i = 1; i < subSplit.length; i++) {
      const blk = subSplit[i].trim();
      const firstLine = blk.split('\n')[0] || '';
      allSubBlocks.push({ header: firstLine, text: blk });
    }
  } else if (grounded) {
    mainProgram = grounded;
  } else {
    mainProgram = String(sourceInput || '').trim();
  }

  const mainBudget = compact ? 3000 : 8000;
  const subBudget = compact ? 3600 : 28000;
  const safeMain = mainProgram.substring(0, mainBudget);

  const isJoyauxRef = (h = '') => /\b(it|w\d{2}|wp\d{2}|th)\b/i.test(h);
  const isAppliqueRef = (h = '') => /\b(lmd|th)\b/i.test(h);
  const isBookStudyRef = (h = '') =>
    /\b(lfb|lff|bt|rr|cl|ypq|w\d{2}|wp\d{2})\b/i.test(h) || (!isAppliqueRef(h) && !/\bit\b/i.test(h));

  const joinWithinBudget = (blocks, budget) => {
    const joined = blocks.map((b) => b.text).join('\n\n');
    return joined.substring(0, budget);
  };

  const joyauxSubs = joinWithinBudget(
    allSubBlocks.filter((b) => isJoyauxRef(b.header)),
    compact ? 2800 : 14000
  );
  const appliqueSubs = joinWithinBudget(
    allSubBlocks.filter((b) => isAppliqueRef(b.header)),
    compact ? 2800 : 16000
  );
  const vieSubs = joinWithinBudget(
    [...allSubBlocks.filter((b) => isBookStudyRef(b.header)), ...extraPageBlocks],
    subBudget
  );

  return {
    mainProgram: safeMain,
    joyauxContext: [safeMain, joyauxSubs].filter(Boolean).join('\n\n'),
    appliqueContext: [safeMain, appliqueSubs].filter(Boolean).join('\n\n'),
    vieContext: [safeMain, vieSubs].filter(Boolean).join('\n\n'),
  };
}

export function buildMinistrySectionPrompts({
  themeTitle,
  today,
  lang = 'fr',
  userPreferences = '',
  sourceInput = '',
  scrapedBundle = null,
  contentInclusionBlock = '',
  diagnostic = 'Diagnostic : [Lien Direct + Scraping WOL]',
}) {
  const siteCfg = getSiteConfig(lang);
  const urlList = scrapedBundle?.urls?.length > 0 ? scrapedBundle.urls : [siteCfg.wolHome];
  const baseHeader = `Tu es un assistant expert pour la préparation complète de la réunion "Vie Chrétienne et Ministère" des Témoins de Jéhovah.
- Langue : ${lang} | Date du jour : ${today} | Semaine / Thème : "${themeTitle}"
- Saisie utilisateur : "${sourceInput}"
- Préférences utilisateur : ${userPreferences || 'Précis, factuel, fidèle aux enseignements bibliques et détaillé.'}
- RÈGLES STRICTES : Markdown GFM uniquement (ZÉRO balise HTML), zéro métadiscours introductif, aucune hallucination.`;

  const fourPillarFormat = `Format OBLIGATOIRE pour CHAQUE question ou perle :
- **Réponse détaillée & Explication des versets :** [Réponse complète expliquant en détail les versets bibliques et références associés.]
o **Réponses (Informations Clés) :**
  - *[Réponse doctrinale directe tirée des sources, INTÉGRALEMENT EN ITALIQUE avec les **mots-clés importants en gras**.]*
o **Commentaires :**
  - [Commentaire oral naturel et fluide prêt à être donné à main levée.]
o **Applications :**
  - [Application concrète et personnelle au quotidien.]`;

  const makeHeaderPrompt = (compact = false) => {
    const ctx = partitionMinistryContext(scrapedBundle, sourceInput, compact);
    return `${baseHeader}

MISSION UNIQUE : Rédige UNIQUEMENT l'en-tête récapitulatif de la réunion (NE rédige pas encore les 3 sections détaillées).
Génère exactement ces 3 blocs :
## Sommaire
(Liste concise des 3 grandes sections : JOYAUX DE LA PAROLE DE DIEU, APPLIQUE-TOI AU MINISTÈRE, VIE CHRÉTIENNE, avec leurs numéros d'exposés exacts.)

> **Fiche Express**
> - **Thème Principal :** [thème central exact de la semaine]
> - **Verset Clé :** [verset biblique majeur de la semaine]
> - **Idée Maîtresse :** [leçon centrale de la semaine]

## Tableau Synthétique
| Section / Exposé | Verset ou Référence Clé | Idée Directrice |
| :--- | :--- | :--- |
(Une ligne pour chaque point numéroté 1, 2, 3, 4, 5, 6, 7, 8... présent dans le programme.)

PROGRAMME DE LA SEMAINE :
"""
${ctx.mainProgram}
"""`;
  };

  const makeJoyauxPrompt = (compact = false) => {
    const ctx = partitionMinistryContext(scrapedBundle, sourceInput, compact);
    return `${baseHeader}

MISSION UNIQUE : Rédige UNIQUEMENT la section complète **## JOYAUX DE LA PAROLE DE DIEU** (ne rédige ni Applique-toi au ministère ni Vie chrétienne).

EXIGENCES IMPÉRATIVES (AUCUNE OMISSION TOLÉRÉE) :
1. **1. Discours d'introduction (10 min)** : Rédige un **script complet, chaleureux et fidèle** développant CHAQUE sous-point listé dans le programme avec les versets bibliques et les références (\`w\`) scrappées ci-dessous.
2. **2. Perles spirituelles (10 min) — TOUTES LES QUESTIONS OBLIGATOIRES** :
   - **A. Question(s) avec verset et référence précise** (ex: \`Is 30:20\` / \`it « Pain » § 8\` ou toute autre question citée) : Reprends l'intitulé exact de la question et réponds de manière approfondie en exploitant la référence scrappée.
   - **B. Question ouverte sur la lecture hebdomadaire** (*"Quelles perles spirituelles avez-vous tirées de la lecture de la Bible de cette semaine ?"*) : NE LA SAUTE JAMAIS ! Propose **4 perles spirituelles distinctes et riches** tirées des chapitres de la lecture de la Bible de la semaine (avec versets précis et leçons tirées).
   - ${fourPillarFormat}
3. **3. Lecture de la Bible (4 min)** : Indique le passage exact et résume les conseils pratiques issus de la leçon \`th\` scrappée.

CONTENU & RÉFÉRENCES JOYAUX / PERLES :
"""
${ctx.joyauxContext}
"""`;
  };

  const makeAppliquePrompt = (compact = false) => {
    const ctx = partitionMinistryContext(scrapedBundle, sourceInput, compact);
    return `${baseHeader}

MISSION UNIQUE : Rédige UNIQUEMENT la section complète **## APPLIQUE-TOI AU MINISTÈRE** (ne rédige ni Joyaux ni Vie chrétienne).

EXIGENCES IMPÉRATIVES — TRAITER CHAQUE EXPOSÉ SANS EXCEPTION :
- Identifie TOUS les exposés numérotés figurant sous **APPLIQUE-TOI AU MINISTÈRE** dans le programme (ex: **4.**, **5.**, **6.**, **7.** — qu'il y en ait 2, 3 ou 4, **TRAITE-LES ABSOLUMENT TOUS INDIVIDUELLEMENT**, sans jamais en sauter ni en fusionner aucun !).
- Pour **CHAQUE exposé** sans exception, crée une sous-section \`### [Numéro]. [Titre exact] ([Durée])\` comprenant :
  1. **Cadre & Objectif de la leçon** (en intégrant la leçon/idée \`lmd\` ou \`th\` scrappée ci-dessous).
  2. **Dialogue Complet Prêt à l'Oral** (avec répliques naturelles *Proclamateur* / *Interlocuteur*, entrée en matière, verset lu et expliqué simplement, question ou transition) **OU Discours Complet** si cet exposé est un discours d'élève.
  3. **Modèle à 3 Piliers appliqué à l'exposé** :
     - **Réponse détaillée & Explication des versets :** [Pourquoi l'approche et le verset choisis fonctionnent dans ce cadre.]
     o **Réponses (Informations Clés) :**
       - *[Point technique clé de la leçon \`lmd\` en italique avec **mots-clés en gras**.]*
     o **Commentaires :**
       - [Conseil oral pour réussir l'exposé avec naturel.]
     o **Applications :**
       - [Mise en pratique directe en prédication.]

PROGRAMME & LEÇONS LMD SCRAPPÉES :
"""
${ctx.appliqueContext}
"""`;
  };

  const makeViePrompt = (compact = false) => {
    const ctx = partitionMinistryContext(scrapedBundle, sourceInput, compact);
    return `${baseHeader}

MISSION UNIQUE : Rédige UNIQUEMENT la section complète **## VIE CHRÉTIENNE** (incluant TOUTES les parties locales/vidéo ET l'**Étude biblique de l'assemblée** avec le contenu intégral de ses sous-liens).

EXIGENCES IMPÉRATIVES — ZÉRO RÉPONSE PARTIELLE, ZÉRO QUESTION OMISE :
1. **Discussions / Vidéos / Besoins de l'assemblée** (ex: partie 7) :
   - Présente le thème, le contexte vidéo/article avec un ton chaleureux d'orateur, et réponds séparément à **CHAQUE question** posée dans cette partie selon le format ci-dessous.
2. **Étude biblique de l'assemblée (COUVERTURE 100 % INTÉGRALE DU SOUS-LIEN)** :
   - Inspecte tout le texte des sous-articles (\`lfb\`, \`bt\`, \`lff\`, ou autre publication liée ci-dessous).
   - Si le sous-lien couvre **plusieurs histoires, chapitres ou sections** (ex: Histoire 58 ET Histoire 59), traite-les **TOUTES séparément dans l'ordre**, sans jamais abréger la fin.
   - Repère **ABSOLUMENT TOUTES les questions** figurant dans le sous-article — même lorsqu'elles sont nombreuses (*Questions :*, *Question de réflexion*, *Pour aller plus loin* 1, 2, 3, 4..., *Tire des leçons*, *Élargis ta réflexion*, etc.) — et réponds à **CHACUNE individuellement** sans en regrouper ni en omettre aucune !
   - ${fourPillarFormat}

PROGRAMME & SOUS-ARTICLES VIE CHRÉTIENNE / ÉTUDE BIBLIQUE SCRAPPÉS :
"""
${ctx.vieContext}
"""`;
  };

  const mediaSection = contentInclusionBlock
    ? `## Accompagnements & Médias Officiels\n\n${
        scrapedBundle?.images?.length > 0 && !compactOnlyFlag(contentInclusionBlock)
          ? scrapedBundle.images
              .slice(0, 6)
              .map((img) => `![${img.caption || 'Illustration JW.org'}](${img.url})`)
              .join('\n\n') + '\n\n'
          : ''
      }${
        scrapedBundle?.videos?.length > 0
          ? `### Vidéos JW.org associées\n${scrapedBundle.videos
              .slice(0, 6)
              .map(
                (v) =>
                  `- [${v.title}](${v.url})${v.duration ? ` (${v.duration})` : ''}${
                    v.files?.[0]?.url ? ` — [Télécharger MP4](${v.files[0].url})` : ''
                  }`
              )
              .join('\n')}\n\n`
          : ''
      }`
    : '';

  const footerMarkdown = `${mediaSection}> **Fiche Pratique & Conclusion**
> - **À retenir cette semaine :** Mets en pratique les perles bibliques de la lecture, applique avec naturel les idées du ministère, et médite sur les leçons de l'étude biblique de l'assemblée.

## Sources
${urlList.map((u) => `- ${u}`).join('\n')}

${diagnostic}`;

  return {
    makeHeaderPrompt,
    makeJoyauxPrompt,
    makeAppliquePrompt,
    makeViePrompt,
    footerMarkdown,
  };
}

function compactOnlyFlag(text = '') {
  return !String(text).includes('Images & Analyse');
}


