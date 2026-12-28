import { getSiteConfig } from './jwScraper.js';
import { getLanguageMetaServer, buildLanguageEnforcementDirective } from './languages.js';

export const DETAILED_EXCERPT_VERSE_GUIDE = `[Réponse développée citant entre guillemets (« ... ») les extraits exacts pertinents de l'article/paragraphe ET expliquant clairement chaque verset biblique utilisé ou cité (*Traduction du monde nouveau*) selon ces règles précises : (1) Indique naturellement la référence biblique au début ou au milieu de l'explication selon le sens ; (2) S'il y a plusieurs versets qui soutiennent une même idée ou une idée similaire dans la question ou le paragraphe, regroupe-les dans une explication commune tout en montrant explicitement comment ils convergent ensemble ; (3) S'il y a plusieurs versets apportant des idées différentes, passe à la ligne avec un sous-point dédié par verset (ex. \`    - **Référence :** ...\`) ; (4) Combine les deux approches (groupe commun pour les versets similaires + sous-points distincts pour les autres) dès que le passage comporte les deux cas.]`;

export function buildContentInclusionBlock({
  contentOptions = {},
  scrapedBundle = null,
  imageReferences = [],
  videoReferences = [],
  articleReferences = [],
  hideBodyUrls = false,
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
    const scrapedLinks = (scrapedBundle?.relatedArticles || []).map((a) =>
      hideBodyUrls ? `- ${a.title}` : `- [${a.title}](${a.url})`
    );
    lines.push(
      `- **Articles Complémentaires (OBLIGATOIRE)** : Intègre des références aux publications pertinentes (en citant uniquement le titre de l'article/publication dans le corps du texte, SANS aucun lien URL ni nom de site web avant la section finale Sources).${
        extraLinks.length > 0 && !hideBodyUrls ? ` Liens fournis à exploiter : ${extraLinks.join(', ')}.` : ''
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
        : `\n  Aucune image n'a été extraite localement : utilise la recherche pour repérer des articles officiels illustrés pertinents sans nommer de site web dans le texte ni inventer d'URL d'image.`;
    const refImgs =
      Array.isArray(imageReferences) && imageReferences.length > 0
        ? ` Demandes spécifiques d'images : ${imageReferences.join(' ; ')}.`
        : '';

    lines.push(
      `- **Images & Analyse Détaillée (OBLIGATOIRE)** :${refImgs}
  1. Utilise UNIQUEMENT de véritables illustrations d'articles fournies ci-dessous en Markdown exact : \`![Légende descriptive](URL)\` (n'invente JAMAIS d'URL d'image fictive et n'utilise JAMAIS de miniature ou d'image d'aperçu d'une vidéo comme illustration).
  2. Pour CHAQUE image affichée ou trouvée, rédige une **Analyse Visuelle & Spirituelle Détaillée** : description précise de la scène, lien direct avec la question ou le thème, et comment l'utiliser efficacement.${imgCtx}`
    );
  } else if (!hideBodyUrls && scrapedBundle?.images?.length > 0) {
    const firstImg = scrapedBundle.images[0];
    lines.push(
      `- **Image d'en-tête disponible** : Si pertinent en début de document, tu peux afficher l'image principale de l'article : \`![${firstImg.caption || 'Illustration'}](${firstImg.url})\`.`
    );
  }

  if (includeVideos) {
    const extractedVideos = scrapedBundle?.videos || [];
    const vidCtx =
      extractedVideos.length > 0
        ? `\n  Vidéos officielles réelles trouvées (${extractedVideos.length}) :\n  ${extractedVideos
            .slice(0, 8)
            .map((v, i) =>
              hideBodyUrls
                ? `${i + 1}. **${v.title}**${v.duration ? ` (${v.duration})` : ''}`
                : `${i + 1}. **${v.title}**${v.duration ? ` (${v.duration})` : ''} — Lien : ${v.url}${
                    v.files?.[0]?.url ? ` | Téléchargement MP4 : ${v.files[0].url}` : ''
                  }`
            )
            .join('\n  ')}`
        : `\n  Aucune vidéo locale directe n'a correspondu : utilise la recherche pour trouver de vraies vidéos officielles en lien avec le sujet (titre exact sans mentionner de nom de site ni d'URL dans le texte).`;
    const refVids =
      Array.isArray(videoReferences) && videoReferences.length > 0
        ? ` Demandes spécifiques de vidéos : ${videoReferences.join(' ; ')}.`
        : '';
    lines.push(
      `- **Vidéos & Enregistrements Officiels (OBLIGATOIRE)** :${refVids} Propose et intègre les vidéos officielles pertinentes avec leur titre exact, durée, lien et utilité pratique — **SANS JAMAIS afficher d'image d'aperçu ou de miniature pour une vidéo** (aucune syntaxe \`![...](...)\` pour les vidéos).${vidCtx}`
    );
  }

  return lines.join('\n');
}

export function buildCompactScrapedBundle(bundle = null) {
  if (!bundle) return null;
  const pages = Array.isArray(bundle.scrapedPages) ? bundle.scrapedPages : [];
  let compactCombined = '';
  if (pages.length > 0) {
    const totalCompactBudget = 6000;
    const wolPages = pages.filter((p) => p.sourcePool !== 'jw');
    const jwPages = pages.filter((p) => p.sourcePool === 'jw');
    if (wolPages.length > 0 && jwPages.length > 0) {
      const halfCompact = Math.floor(totalCompactBudget / 2);
      const wolPer = Math.max(700, Math.floor(halfCompact / wolPages.length));
      const jwPer = Math.max(700, Math.floor(halfCompact / jwPages.length));
      const wolStr = wolPages
        .map((p) => `### PUBLICATION [ENSEMBLE A] : ${p.title || 'Article'} (${p.url})\n${String(p.text || '').substring(0, wolPer)}`)
        .join('\n\n---\n\n')
        .substring(0, halfCompact);
      const jwStr = jwPages
        .map((p) => `### PUBLICATION [ENSEMBLE B] : ${p.title || 'Article'} (${p.url})\n${String(p.text || '').substring(0, jwPer)}`)
        .join('\n\n---\n\n')
        .substring(0, halfCompact);
      compactCombined = [wolStr, jwStr].filter(Boolean).join('\n\n===\n\n');
    } else {
      const perPageCompact = Math.max(900, Math.floor(totalCompactBudget / pages.length));
      compactCombined = pages
        .map((p) => `### PUBLICATION : ${p.title || 'Article'} (${p.url})\n${String(p.text || '').substring(0, perPageCompact)}`)
        .join('\n\n---\n\n')
        .substring(0, totalCompactBudget);
    }
  } else if (bundle.combinedText) {
    compactCombined = String(bundle.combinedText).substring(0, 6000);
  }

  return {
    ...bundle,
    jwSearchUrl: bundle.jwSearchUrl || '',
    combinedText: compactCombined,
    groundedSummary: bundle.groundedSummary ? String(bundle.groundedSummary).substring(0, 2400) : '',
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
  studyExpandedFormat = false,
}) {
  const langMeta = getLanguageMetaServer(lang);
  const siteCfg = getSiteConfig(langMeta.jwLang);
  const baseUrls = scrapedBundle?.urls?.length > 0 ? scrapedBundle.urls : [siteCfg.wolHome, siteCfg.jwSearchBase];
  const mergedTargetUrls =
    searchSynthesisMode && scrapedBundle?.jwSearchUrl && !baseUrls.includes(scrapedBundle.jwSearchUrl)
      ? [...baseUrls, scrapedBundle.jwSearchUrl]
      : baseUrls;
  const urlList = mergedTargetUrls.join('\n- ');

  const sanitizeBodyContext = (txt = '') =>
    searchSynthesisMode
      ? String(txt)
          .replace(/\s*\(https?:\/\/[^\s)]+\)/gi, '')
          .replace(/https?:\/\/\S+/gi, '')
          .replace(/\b(?:www\.)?(?:wol\.)?jw\.org\b/gi, '')
      : String(txt);

  const contextBlocks = [];
  if (scrapedBundle?.combinedText) {
    contextBlocks.push(
      `DOCUMENTATION BIBLIQUE — ENSEMBLES A & B (À EXPLOITER À PARTS ÉGALES 50/50) :\n"""\n${sanitizeBodyContext(scrapedBundle.combinedText)}\n"""`
    );
  }
  if (scrapedBundle?.groundedSummary) {
    contextBlocks.push(
      `NOTES ET MÉDIAS COMPLÉMENTAIRES :\n"""\n${sanitizeBodyContext(scrapedBundle.groundedSummary)}\n"""`
    );
  }
  const sourceContext = contextBlocks.join('\n\n');

  const pillarHierarchyBlock =
    ministryExpandedFormat || studyExpandedFormat
      ? `   Respecte scrupuleusement cette hiérarchie exacte à 4 niveaux POUR CHAQUE QUESTION :
   o **Réponses (Informations Clés) :**
     - *[Réponse doctrinale directe et concise tirée des sources, INTÉGRALEMENT EN ITALIQUE avec les **mots-clés importants en gras**.]*
   o **Réponse détaillée avec extraits et versets expliqués :**
     - ${DETAILED_EXCERPT_VERSE_GUIDE}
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
    ? `RÈGLE D'OR ABSOLUE DE RÉDACTION (VALABLE DANS TOUTE LA RÉPONSE) :
- **INTERDICTION TOTALE DE MENTIONNER LES SITES WEB** : Dans TOUTE la réponse (Réponse Directe, Sommaire, Fiche Express, Tableau Synthétique, Analyse Détaillée, Vidéos & Accompagnements et Synthèse Finale), il est STRICTEMENT INTERDIT d'écrire « wol.jw.org », « jw.org », « JW.ORG », « WOL », « sur ces sites », « ces sites », « le site web » ou toute autre mention de site internet. Cite EXCLUSIVEMENT les titres des articles, les noms des publications bibliques (ex: *La Tour de Garde*, *Perspicacité*, *Questions bibliques*, *Que veulent dire ces versets ?*) et les versets bibliques.
- **ÉQUILIBRE STRICT 50/50** : Exploite à parts égales les articles de l'ENSEMBLE A et ceux de l'ENSEMBLE B sans jamais négliger l'un au profit de l'autre.
- **LIENS UNIQUEMENT EN FIN DE DOCUMENT** : Les adresses URLs ne doivent apparaître QUE tout en bas dans la section \`## Sources\`.

FORMAT OBLIGATOIRE POUR LA RECHERCHE MULTI-SOURCES (MARKDOWN GFM STRICT, ZÉRO BALISE HTML) :
1. **En-tête** : Commence par un UNIQUE titre H1 \`# ${themeTitle}\` suivi sur la ligne suivante de \`*${today}*\`.
2. **## Réponse Directe à la Question** (OBLIGATOIRE TOUT EN HAUT) : Réponds immédiatement, clairement et directement à la question exacte posée ("${sourceInput}") en 1 à 2 paragraphes précis appuyés sur les versets bibliques clés, sans détour et sans jamais mentionner aucun site web.
3. **## Sommaire** : Liste concise des grandes parties et publications étudiées (sans nom de site web).
4. **Encadré Récapitulatif (Citation Markdown \`>\`)** :
   > **Fiche Express**
   > - **Réponse Clé :** ...
   > - **Verset Clé :** ...
   > - **Publications Croisées :** [Titres des publications et articles uniquement — zéro nom de site web]
5. **## Tableau Synthétique Multi-Sources** : Un tableau Markdown comparant équitablement l'ensemble des articles et publications consultés des deux ensembles (\`| Publication / Titre de l'Article | Verset Clé | Apport Direct à la Question |\`). Ne mets JAMAIS de nom de site web dans ce tableau.
6. **## Analyse Détaillée par Publication & Modèle à 3 Piliers** :
   Traite équitablement à parts égales (50/50) CHAQUE article/axe pertinent issu de l'ENSEMBLE A et de l'ENSEMBLE B, en nommant uniquement le titre de la publication/article et en respectant scrupuleusement cette hiérarchie avec le marqueur \`o\` :
   o **Réponses (Informations Clés) :**
     - *[Réponse doctrinale exacte tirée des sources, INTÉGRALEMENT EN ITALIQUE avec les **mots-clés importants en gras**.]*
   o **Commentaires :**
     - [Explication claire reliant la publication à la question posée.]
   o **Applications :**
     - [Application concrète et personnelle au quotidien.]
7. **## Images & Analyse Visuelle Détaillée** (si Images demandées ou disponibles) : Affiche chaque image réelle (\`![Légende](url)\`) suivie de son analyse visuelle et spirituelle sans nommer de site web.
8. **## Vidéos & Accompagnements Officiels** : Regroupe les vidéos (titre exact et durée uniquement), articles complémentaires (titres uniquement) et versets clés, sans jamais mentionner de site web dans le texte.
9. **## Synthèse Finale & Conclusion Pratique** : Rédige une synthèse finale structurée et complète qui croise équitablement l'ensemble des publications étudiées pour offrir une réponse définitive, mémorable et actionnable à la question posée, suivie d'un encadré \`>\` récapitulatif. INTERDICTION TOTALE de parler des sites web ou d'écrire wol.jw.org / jw.org / « ces sites » dans cette synthèse.
10. **## Sources** : UNIQUEMENT dans cette dernière section tout en bas, liste toutes les URLs réelles consultées en conservant leurs paramètres complets exacts (sans tronquer \`&link=...\`).`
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
6. **Intégration Contextuelle des Médias & Citations (PAS regroupés à la fin)** : Si des images (\`![Légende](url)\`), vidéos officielles ou articles complémentaires sont extraits ou demandés, insère **chacun exactement sous la question ou le paragraphe auquel il se rapporte** (avec son analyse visuelle/spirituelle ou son utilité concrète juste en dessous). Ne regroupe PAS les images, vidéos ou citations d'articles à la fin du document.
7. **Fiche Pratique & Conclusion** (encadré final \`>\` avec points d'action concrets + Révision finale / "Que répondrais-tu ?" si présent dans l'article).
8. **Sources** : Liste uniquement les URLs réelles utilisées.`;

  return `${roleInstruction}

PARAMÈTRES UTILISATEUR :
- Type : ${modeTitle}
- Langue de rédaction : ${langMeta.instructionName}
- ${buildLanguageEnforcementDirective(lang)}
- Préférences de réponse de l'utilisateur (À APPLIQUER STRICTEMENT) : ${userPreferences || 'Précis, factuel, fidèle aux enseignements bibliques et détaillé.'}
- Saisie / Requête : "${sourceInput}"
- URLs à lister UNIQUEMENT tout en bas dans la section ## Sources (ne jamais citer les noms de sites dans le corps de la réponse) :
- ${urlList}

${sourceContext}

DEMANDES D'ACCOMPAGNEMENTS & MÉDIAS :
${contentInclusionBlock || '- Inclure les versets bibliques clés.'}

${modeSpecificRules}

${structureBlock}

RÈGLES DE QUALITÉ :
- Zéro métadiscours ou phrase d'introduction du type "Voici votre réponse" ou "En tant qu'IA".
- Zéro hallucination : appuie-toi strictement sur le contenu documentaire fourni et les enseignements bibliques officiels.${
    searchSynthesisMode
      ? '\n- Zéro mention de nom de site web (ni jw.org, ni wol.jw.org, ni WOL, ni « ces sites ») dans tout le texte de la réponse en dehors des URLs de la section finale ## Sources.'
      : ''
  }
- À la toute fin, termine par la ligne exacte :
${diagnostic}`;
}

function splitMinistryMainSections(mainProgram = '') {
  const text = String(mainProgram || '').trim();
  if (!text) {
    return {
      weekHeader: '',
      joyauxOnly: '',
      perlesOnly: '',
      appliqueOnly: '',
      vieChretienneOnly: '',
      etudeBibliqueLine: '',
    };
  }

  const joyauxIdx = text.search(/(?:^|\n)\s*(?:JOYAUX DE LA PAROLE DE DIEU|TREASURES FROM GOD[’']S WORD|TESOROS DE LA BIBLIA)\b/i);
  const appliqueIdx = text.search(/(?:^|\n)\s*(?:APPLIQUE-TOI AU MINIST[ÈE]RE|APPLY YOURSELF TO THE FIELD MINISTRY|SEAMOS MEJORES MAESTROS)\b/i);
  const vieIdx = text.search(/(?:^|\n)\s*(?:VIE CHR[ÉE]TIENNE|LIVING AS CHRISTIANS|NUESTRA VIDA CRISTIANA)\b/i);

  const firstSectionIdx = [joyauxIdx, appliqueIdx, vieIdx].filter((i) => i >= 0).sort((a, b) => a - b)[0];
  const weekHeader = (firstSectionIdx >= 0 ? text.slice(0, firstSectionIdx) : text.split('\n').slice(0, 6).join('\n'))
    .trim()
    .slice(0, 500);

  let joyauxSlice = '';
  if (joyauxIdx >= 0) {
    const endIdx = [appliqueIdx, vieIdx].filter((i) => i > joyauxIdx).sort((a, b) => a - b)[0] ?? text.length;
    joyauxSlice = text.slice(joyauxIdx, endIdx).trim();
  }

  let perlesSlice = '';
  if (joyauxSlice) {
    const perlesStart = joyauxSlice.search(/(?:^|\n)\s*(?:2\.\s*)?(?:Perles spirituelles|Spiritual Gems|Busquemos perlas escondidas)\b/i);
    if (perlesStart >= 0) {
      const afterPerles = joyauxSlice.slice(perlesStart);
      const nextTalkIdx = afterPerles.search(/\n\s*3\.\s*(?:Lecture de la Bible|Bible Reading|Lectura de la Biblia)\b/i);
      perlesSlice = (nextTalkIdx >= 0 ? afterPerles.slice(0, nextTalkIdx) : afterPerles).trim();
    }
  }

  let appliqueSlice = '';
  if (appliqueIdx >= 0) {
    const endIdx = vieIdx > appliqueIdx ? vieIdx : text.length;
    appliqueSlice = text.slice(appliqueIdx, endIdx).trim();
  }

  let vieSlice = '';
  let vieWithoutBookStudy = '';
  let etudeBibliqueLine = '';
  if (vieIdx >= 0) {
    vieSlice = text.slice(vieIdx).trim();
    const bookStudyMatch = vieSlice.match(
      /(?:^|\n)\s*(?:\d+\.\s*)?(?:[ÉE]tude biblique de l[’']assembl[ée]e|Congregation Bible Study|Estudio b[íi]blico de la congregaci[óo]n)[^\n]*(?:\n(?!\s*(?:Paroles de conclusion|Concluding Comments|Palabras de conclusi[óo]n|Cantique|Song|C[áa]ntico|\d+\.))[^\n]*)*/i
    );
    if (bookStudyMatch) {
      etudeBibliqueLine = bookStudyMatch[0].trim();
      vieWithoutBookStudy = vieSlice.replace(bookStudyMatch[0], '').replace(/\n{3,}/g, '\n\n').trim();
    } else {
      vieWithoutBookStudy = vieSlice;
    }
  }

  const withHeader = (sectionBody, fallback = text) => {
    if (!sectionBody) return fallback;
    return weekHeader ? `${weekHeader}\n\n${sectionBody}` : sectionBody;
  };

  return {
    weekHeader,
    joyauxOnly: withHeader(joyauxSlice),
    perlesOnly: withHeader(perlesSlice, withHeader(joyauxSlice)),
    appliqueOnly: withHeader(appliqueSlice),
    vieChretienneOnly: withHeader(vieWithoutBookStudy, withHeader(vieSlice)),
    etudeBibliqueLine: withHeader(etudeBibliqueLine, ''),
  };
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
    const subSplit = primaryText.split(/\n*(?=--- SOUS-ARTICLE(?:\s+\[[^\]]+\])?\s+\()/);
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
          text: `=== SOURCE PRIORITAIRE (LIEN SECONDAIRE FOURNI PAR L'UTILISATEUR) : ${p.title || p.url} (${p.url}) ===\n${p.text}`,
        });
      }
    }
  } else if (combined) {
    const subSplit = combined.split(/\n*(?=--- SOUS-ARTICLE(?:\s+\[[^\]]+\])?\s+\()/);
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

  const mainBudget = compact ? 3200 : 8500;
  const subBudget = compact ? 4200 : 30000;
  const safeMain = mainProgram.substring(0, mainBudget);
  const sections = splitMinistryMainSections(mainProgram);

  // Strict non-overlapping classification so Joyaux Watchtower articles (w01, w24.01, w23.10) NEVER leak into Étude biblique de l'assemblée
  const isBookStudyBlock = (h = '') =>
    h.includes("[ÉTUDE BIBLIQUE DE L'ASSEMBLÉE]") ||
    /\b(lfb|lff|bt|rr|cl|ypq)\b/i.test(h) ||
    /([ée]tude biblique de l|congregation bible study|estudio b[íi]blico)/i.test(h);

  const isPerlesBlock = (h = '') => !isBookStudyBlock(h) && /\b(it|w\d{2}|wp\d{2})\b/i.test(h);
  const isJoyauxBlock = (h = '') => !isBookStudyBlock(h) && /\b(it|w\d{2}|wp\d{2}|th)\b/i.test(h);
  const isAppliqueBlock = (h = '') => !isBookStudyBlock(h) && /\b(lmd|th)\b/i.test(h);
  const isVieDiscussionBlock = (h = '') =>
    !isBookStudyBlock(h) && !isJoyauxBlock(h) && !isAppliqueBlock(h);

  const joinWithinBudget = (blocks, budget) => {
    const joined = blocks.map((b) => b.text).join('\n\n');
    return joined.substring(0, budget);
  };

  const joyauxSubs = joinWithinBudget(
    allSubBlocks.filter((b) => isJoyauxBlock(b.header)),
    compact ? 2800 : 14000
  );
  const perlesSubs = joinWithinBudget(
    allSubBlocks.filter((b) => isPerlesBlock(b.header)),
    compact ? 2800 : 14000
  );
  const appliqueSubs = joinWithinBudget(
    allSubBlocks.filter((b) => isAppliqueBlock(b.header)),
    compact ? 2800 : 16000
  );
  const vieDiscussionSubs = joinWithinBudget(
    allSubBlocks.filter((b) => isVieDiscussionBlock(b.header)),
    compact ? 2200 : 10000
  );
  // When the user explicitly provides secondary link(s), use ONLY those for the Book Study so no auto-extracted chapter competes with them
  const selectedBookStudyBlocks =
    extraPageBlocks.length > 0 ? extraPageBlocks : allSubBlocks.filter((b) => isBookStudyBlock(b.header));
  const bookStudySubs = joinWithinBudget(selectedBookStudyBlocks, subBudget);
  const vieAllSubs = joinWithinBudget(
    [...selectedBookStudyBlocks, ...allSubBlocks.filter((b) => isVieDiscussionBlock(b.header))],
    subBudget
  );

  return {
    mainProgram: safeMain,
    // Full-week section contexts (for part === 'tout')
    joyauxContext: [sections.joyauxOnly.substring(0, mainBudget), joyauxSubs].filter(Boolean).join('\n\n'),
    appliqueContext: [sections.appliqueOnly.substring(0, mainBudget), appliqueSubs].filter(Boolean).join('\n\n'),
    vieContext: [sections.weekHeader, sections.vieChretienneOnly.substring(0, mainBudget), vieAllSubs].filter(Boolean).join('\n\n'),
    // Strictly isolated single-section contexts (for single-section buttons)
    joyauxOnlyContext: [sections.joyauxOnly.substring(0, mainBudget), joyauxSubs].filter(Boolean).join('\n\n'),
    perlesOnlyContext: [sections.perlesOnly.substring(0, mainBudget), perlesSubs].filter(Boolean).join('\n\n'),
    appliqueOnlyContext: [sections.appliqueOnly.substring(0, mainBudget), appliqueSubs].filter(Boolean).join('\n\n'),
    vieOnlyContext: [sections.vieChretienneOnly.substring(0, mainBudget), vieDiscussionSubs].filter(Boolean).join('\n\n'),
    etudeBibliqueOnlyContext: [
      extraPageBlocks.length > 0 ? sections.weekHeader : sections.etudeBibliqueLine || sections.weekHeader,
      bookStudySubs,
    ]
      .filter(Boolean)
      .join('\n\n'),
  };
}

export function buildMinistrySinglePartPrompt({
  part,
  themeTitle,
  today,
  lang = 'fr',
  userPreferences = '',
  sourceInput = '',
  scrapedBundle = null,
  contentInclusionBlock = '',
  diagnostic = 'Diagnostic : [Lien Direct + Scraping WOL]',
  compact = false,
}) {
  const langMeta = getLanguageMetaServer(lang);
  const siteCfg = getSiteConfig(langMeta.jwLang);
  const ctx = partitionMinistryContext(scrapedBundle, sourceInput, compact);
  const urlList = scrapedBundle?.urls?.length > 0 ? scrapedBundle.urls : [siteCfg.wolHome];

  const fourPillarFormat = `Format OBLIGATOIRE à 4 niveaux pour CHAQUE question, perle ou point clé (respecte cet ordre exact) :
o **Réponses (Informations Clés) :**
  - *[Réponse doctrinale directe tirée des sources, INTÉGRALEMENT EN ITALIQUE avec les **mots-clés importants en gras**.]*
o **Réponse détaillée avec extraits et versets expliqués :**
  - ${DETAILED_EXCERPT_VERSE_GUIDE}
o **Commentaires :**
  - [Commentaire oral naturel et fluide prêt à être donné à main levée.]
o **Applications :**
  - [Application concrète et personnelle au quotidien.]`;

  let sectionTitle = '';
  let sectionScopeRules = '';
  let sectionContext = '';

  if (part === 'joyaux_parole_dieu') {
    sectionTitle = 'Joyaux de la Parole de Dieu';
    sectionContext = ctx.joyauxOnlyContext || ctx.mainProgram;
    sectionScopeRules = `VERROUILLAGE STRICT — SECTION UNIQUE : "JOYAUX DE LA PAROLE DE DIEU"
- INTERDICTION FORMELLE de rédiger, résumer ou mentionner : "Applique-toi au ministère", "Vie chrétienne" ou "Étude biblique de l'assemblée". Ne rédige PAS un Sommaire de toute la semaine.
- TRAITE EXCLUSIVEMENT les points 1, 2 et 3 de JOYAUX DE LA PAROLE DE DIEU :
  1. **1. Discours d'introduction (10 min)** : Rédige un **script complet, chaleureux et fidèle** développant CHAQUE sous-point avec ses versets bibliques et références (\`w\`) scrappées ci-dessous.
  2. **2. Perles spirituelles (10 min)** : Traite **TOUTES les questions** avec références (\`it\`/\`w\`) + la question ouverte sur la lecture hebdomadaire avec **4 perles spirituelles distinctes et approfondies** tirées des chapitres de la semaine. Applique le format complet à 4 niveaux pour chaque question et perle.
  3. **3. Lecture de la Bible (4 min)** : Indique le passage exact et développe les conseils pratiques issus de la leçon \`th\` scrappée.`;
  } else if (part === 'perles_spirituelles') {
    sectionTitle = 'Perles spirituelles';
    sectionContext = ctx.perlesOnlyContext || ctx.joyauxOnlyContext || ctx.mainProgram;
    sectionScopeRules = `VERROUILLAGE STRICT — SECTION UNIQUE : "2. PERLES SPIRITUELLES"
- INTERDICTION FORMELLE de rédiger le discours de 10 min (point 1), la Lecture de la Bible (point 3), "Applique-toi au ministère", "Vie chrétienne" ou "Étude biblique de l'assemblée".
- TRAITE EXCLUSIVEMENT "2. Perles spirituelles" :
  - **A. Question(s) avec verset et référence précise** (ex: \`it\` / \`w\`) : Reprends l'intitulé exact de chaque question posée et réponds-y intégralement en exploitant la référence scrappée.
  - **B. Question ouverte sur la lecture biblique de la semaine** (*"Quelles perles spirituelles avez-vous tirées de la lecture de la Bible de cette semaine ?"*) : Propose **5 perles spirituelles distinctes, riches et bien sourcées** tirées des chapitres de la lecture de la semaine.
  - ${fourPillarFormat}`;
  } else if (part === 'applique_ministere') {
    sectionTitle = 'Applique-toi au ministère';
    sectionContext = ctx.appliqueOnlyContext || ctx.mainProgram;
    sectionScopeRules = `VERROUILLAGE STRICT — SECTION UNIQUE : "APPLIQUE-TOI AU MINISTÈRE"
- INTERDICTION FORMELLE de rédiger ou mentionner "Joyaux de la Parole de Dieu", "Perles spirituelles", "Vie chrétienne" ou "Étude biblique de l'assemblée".
- TRAITE EXCLUSIVEMENT TOUS LES EXPOSÉS NUMÉROTÉS sous **APPLIQUE-TOI AU MINISTÈRE** (ex: 4, 5, 6, 7...) individuellement, sans en sauter ni en fusionner aucun :
  - Pour CHAQUE exposé, crée une sous-section \`### [Numéro]. [Titre exact] ([Durée])\` avec :
    1. **Cadre & Objectif de la leçon** (en intégrant la leçon/idée \`lmd\` ou \`th\` scrappée).
    2. **Dialogue Complet Prêt à l'Oral** (Proclamateur / Interlocuteur, naturel, avec verset lu et expliqué simplement) **OU Discours Complet** s'il s'agit d'un discours d'élève.
    3. ${fourPillarFormat}`;
  } else if (part === 'vie_chretienne') {
    sectionTitle = 'Vie chrétienne';
    sectionContext = ctx.vieOnlyContext || ctx.mainProgram;
    sectionScopeRules = `VERROUILLAGE STRICT — SECTION UNIQUE : "VIE CHRÉTIENNE" (Discussions / Vidéos / Besoins de l'assemblée)
- INTERDICTION FORMELLE de rédiger ou mentionner "Joyaux de la Parole de Dieu", "Perles spirituelles", "Applique-toi au ministère" ou "Étude biblique de l'assemblée" (sauf si l'utilisateur a uniquement saisi un article sans autre partie).
- TRAITE EXCLUSIVEMENT les parties de **VIE CHRÉTIENNE** (hors étude biblique de l'assemblée) : présente le thème, le contexte vidéo/article avec un ton chaleureux d'orateur, et réponds séparément à **CHAQUE question** posée dans cette partie selon :
  - ${fourPillarFormat}`;
  } else {
    sectionTitle = "Étude biblique de l'assemblée";
    sectionContext = ctx.etudeBibliqueOnlyContext || ctx.mainProgram;
    sectionScopeRules = `VERROUILLAGE STRICT — SECTION UNIQUE : "ÉTUDE BIBLIQUE DE L'ASSEMBLÉE"
- INTERDICTION FORMELLE de traiter "Joyaux de la Parole de Dieu", "Perles spirituelles", "Applique-toi au ministère" ou les autres discussions de "Vie chrétienne", et ne la confonds JAMAIS avec un article Tour de Garde cité dans Joyaux (\`w01\`, \`w24\`, \`w23\`...).
- PRIORITÉ ABSOLUE DES SOURCES : Si une \`=== SOURCE PRIORITAIRE (LIEN SECONDAIRE FOURNI PAR L'UTILISATEUR) ===\` figure ci-dessous, appuie-toi EN PRIORITÉ ABSOLUE sur elle ; sinon appuie-toi sur le sous-article \`[ÉTUDE BIBLIQUE DE L'ASSEMBLÉE]\` (\`lfb\`, \`bt\`, \`lff\`, etc.).
- TRAITE EXCLUSIVEMENT cette Étude biblique de l'assemblée :
  1. Développe **TOUTES les histoires, chapitres ou sections** demandés dans l'ordre exact (ex: Histoire 58 ET Histoire 59), sans jamais abréger la fin.
  2. Repère **ABSOLUMENT TOUTES les questions** figurant dans l'article source (*Questions :*, *Question de réflexion*, *Pour aller plus loin*, *Tire des leçons*, etc.) et réponds individuellement à CHACUNE :
     ${fourPillarFormat}
  3. Termine par une section dédiée **## 5 Leçons Pratiques Clés à Retenir** numérotées de 1 à 5.`;
  }

  return `Tu es un assistant expert pour la préparation de la réunion "Vie Chrétienne et Ministère" des Témoins de Jéhovah.

PARAMÈTRES UTILISATEUR :
- Mode ciblé : Section unique "${sectionTitle}" (Ne traite AUCUNE autre section du cahier)
- Langue : ${langMeta.instructionName} | Date : ${today} | Semaine / Thème : "${themeTitle}"
- ${buildLanguageEnforcementDirective(lang)}
- Préférences utilisateur : ${userPreferences || 'Précis, factuel, fidèle aux enseignements bibliques et détaillé.'}
- Saisie : "${sourceInput}"
- URLs ciblées :
${urlList.map((u) => `- ${u}`).join('\n')}

${sectionScopeRules}

CONTENU SOURCE STRICTEMENT ISOLÉ POUR CETTE SECTION :
"""
${sectionContext}
"""

ACCOMPAGNEMENTS & MÉDIAS DEMANDÉS :
${contentInclusionBlock || '- Inclure les versets bibliques clés.'}

FORMAT DE SORTIE OBLIGATOIRE (MARKDOWN GFM STRICT, ZÉRO BALISE HTML) :
1. Titre H1 : \`# ${sectionTitle} — ${themeTitle}\` suivi sur la ligne suivante de \`*${today}*\`.
2. \`> **Fiche Express — ${sectionTitle}**\` (Thème de cette partie, Verset clé, Idée maîtresse).
3. Développement intégral et exclusif de la section **${sectionTitle}** uniquement.
4. **Intégration contextuelle des médias** : insère chaque image, vidéo ou citation d'article pertinente **directement sous le point, l'exposé ou la question correspondante** (ne les regroupe pas à la fin du document).
5. \`## Sources\` (URLs réelles utilisées) et termine exactement par :
${diagnostic}

RÈGLES DE QUALITÉ : Zéro métadiscours introductif, zéro hallucination, et n'inclus JAMAIS d'autres sections du cahier.`;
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
  const langMeta = getLanguageMetaServer(lang);
  const siteCfg = getSiteConfig(langMeta.jwLang);
  const urlList = scrapedBundle?.urls?.length > 0 ? scrapedBundle.urls : [siteCfg.wolHome];
  const baseHeader = `Tu es un assistant expert pour la préparation complète de la réunion "Vie Chrétienne et Ministère" des Témoins de Jéhovah.
- Langue : ${langMeta.instructionName} | Date du jour : ${today} | Semaine / Thème : "${themeTitle}"
- ${buildLanguageEnforcementDirective(lang)}
- Saisie utilisateur : "${sourceInput}"
- Préférences utilisateur : ${userPreferences || 'Précis, factuel, fidèle aux enseignements bibliques et détaillé.'}
- RÈGLES STRICTES : Markdown GFM uniquement (ZÉRO balise HTML), zéro métadiscours introductif, aucune hallucination.`;

  const fourPillarFormat = `Format OBLIGATOIRE à 4 niveaux pour CHAQUE question ou perle (respecte cet ordre exact) :
o **Réponses (Informations Clés) :**
  - *[Réponse doctrinale directe tirée des sources, INTÉGRALEMENT EN ITALIQUE avec les **mots-clés importants en gras**.]*
o **Réponse détaillée avec extraits et versets expliqués :**
  - ${DETAILED_EXCERPT_VERSE_GUIDE}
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

const buildSectionInlineMediaDirective = (scrapedBundle, contentInclusionBlock, sliceStart = 0, sliceCount = 2) => {
  if (!contentInclusionBlock) return '';
  const imgs = Array.isArray(scrapedBundle?.images) ? scrapedBundle.images.slice(sliceStart, sliceStart + sliceCount) : [];
  const vids = Array.isArray(scrapedBundle?.videos) ? scrapedBundle.videos.slice(sliceStart, sliceStart + sliceCount) : [];
  const arts = Array.isArray(scrapedBundle?.relatedArticles) ? scrapedBundle.relatedArticles.slice(sliceStart, sliceStart + sliceCount) : [];
  const lines = [];
  if (imgs.length > 0 && !compactOnlyFlag(contentInclusionBlock)) {
    lines.push(
      `Images à insérer DIRECTEMENT sous le point ou la question correspondante (format Markdown \`![Légende](URL)\` + brève analyse visuelle) :\n${imgs
        .map((img) => `- ![${img.caption || 'Illustration'}](${img.url})`)
        .join('\n')}`
    );
  }
  if (vids.length > 0) {
    lines.push(
      `Vidéos officielles à insérer DIRECTEMENT à l'endroit pertinent de cette section :\n${vids
        .map((v) => `- [${v.title}](${v.url})${v.duration ? ` (${v.duration})` : ''}`)
        .join('\n')}`
    );
  }
  if (arts.length > 0 && contentInclusionBlock.includes('Articles Complémentaires')) {
    lines.push(
      `Citations d'articles à intégrer au fil des explications :\n${arts
        .map((a) => `- [${a.title}](${a.url})`)
        .join('\n')}`
    );
  }
  if (lines.length === 0) return '';
  return `\nMÉDIAS & CITATIONS À INTÉGRER DANS LE CORPS DE CETTE SECTION (ne jamais les regrouper à la fin) :\n${lines.join('\n')}`;
};

  const makeJoyauxPrompt = (compact = false) => {
    const ctx = partitionMinistryContext(scrapedBundle, sourceInput, compact);
    const mediaHint = buildSectionInlineMediaDirective(scrapedBundle, contentInclusionBlock, 0, 2);
    return `${baseHeader}

MISSION UNIQUE : Rédige UNIQUEMENT la section complète **## JOYAUX DE LA PAROLE DE DIEU** (ne rédige ni Applique-toi au ministère ni Vie chrétienne).

EXIGENCES IMPÉRATIVES (AUCUNE OMISSION TOLÉRÉE) :
1. **1. Discours d'introduction (10 min)** : Rédige un **script complet, chaleureux et fidèle** développant CHAQUE sous-point listé dans le programme avec les versets bibliques et les références (\`w\`) scrappées ci-dessous.
2. **2. Perles spirituelles (10 min) — TOUTES LES QUESTIONS OBLIGATOIRES** :
   - **A. Question(s) avec verset et référence précise** (ex: \`Is 30:20\` / \`it « Pain » § 8\` ou toute autre question citée) : Reprends l'intitulé exact de la question et réponds de manière approfondie en exploitant la référence scrappée.
   - **B. Question ouverte sur la lecture hebdomadaire** (*"Quelles perles spirituelles avez-vous tirées de la lecture de la Bible de cette semaine ?"*) : NE LA SAUTE JAMAIS ! Propose **4 perles spirituelles distinctes et riches** tirées des chapitres de la lecture de la Bible de la semaine (avec versets précis et leçons tirées).
   - ${fourPillarFormat}
3. **3. Lecture de la Bible (4 min)** : Indique le passage exact et résume les conseils pratiques issus de la leçon \`th\` scrappée.
${mediaHint}

CONTENU & RÉFÉRENCES JOYAUX / PERLES :
"""
${ctx.joyauxContext}
"""`;
  };

  const makeAppliquePrompt = (compact = false) => {
    const ctx = partitionMinistryContext(scrapedBundle, sourceInput, compact);
    const mediaHint = buildSectionInlineMediaDirective(scrapedBundle, contentInclusionBlock, 2, 2);
    return `${baseHeader}

MISSION UNIQUE : Rédige UNIQUEMENT la section complète **## APPLIQUE-TOI AU MINISTÈRE** (ne rédige ni Joyaux ni Vie chrétienne).

EXIGENCES IMPÉRATIVES — TRAITER CHAQUE EXPOSÉ SANS EXCEPTION :
- Identifie TOUS les exposés numérotés figurant sous **APPLIQUE-TOI AU MINISTÈRE** dans le programme (ex: **4.**, **5.**, **6.**, **7.** — qu'il y en ait 2, 3 ou 4, **TRAITE-LES ABSOLUMENT TOUS INDIVIDUELLEMENT**, sans jamais en sauter ni en fusionner aucun !).
- Pour **CHAQUE exposé** sans exception, crée une sous-section \`### [Numéro]. [Titre exact] ([Durée])\` comprenant :
  1. **Cadre & Objectif de la leçon** (en intégrant la leçon/idée \`lmd\` ou \`th\` scrappée ci-dessous).
  2. **Dialogue Complet Prêt à l'Oral** (avec répliques naturelles *Proclamateur* / *Interlocuteur*, entrée en matière, verset lu et expliqué simplement, question ou transition) **OU Discours Complet** si cet exposé est un discours d'élève.
  3. **Analyse & Préparation de l'exposé** :
     o **Réponses (Informations Clés) :**
       - *[Point technique clé de la leçon \`lmd\` en italique avec **mots-clés en gras**.]*
     o **Réponse détaillée avec extraits et versets expliqués :**
       - [Extraits exacts pertinents de la leçon \`lmd\`/\`th\` cités entre guillemets (« ... »), avec la référence du ou des versets annoncée au début ou au milieu selon le sens ; regroupe les versets ayant une idée commune en le montrant, ou va à la ligne / crée un sous-point distinct pour chaque verset différent (ou combine les deux).]
     o **Commentaires :**
       - [Conseil oral pour réussir l'exposé avec naturel.]
     o **Applications :**
       - [Mise en pratique directe en prédication.]
${mediaHint}

PROGRAMME & LEÇONS LMD SCRAPPÉES :
"""
${ctx.appliqueContext}
"""`;
  };

  const makeViePrompt = (compact = false) => {
    const ctx = partitionMinistryContext(scrapedBundle, sourceInput, compact);
    const mediaHint = buildSectionInlineMediaDirective(scrapedBundle, contentInclusionBlock, 4, 2);
    return `${baseHeader}

MISSION UNIQUE : Rédige UNIQUEMENT la section complète **## VIE CHRÉTIENNE** (incluant TOUTES les parties locales/vidéo ET l'**Étude biblique de l'assemblée** avec le contenu intégral de ses sous-liens).

EXIGENCES IMPÉRATIVES — ZÉRO RÉPONSE PARTIELLE, ZÉRO QUESTION OMISE :
1. **Discussions / Vidéos / Besoins de l'assemblée** (ex: partie 7) :
   - Présente le thème, le contexte vidéo/article avec un ton chaleureux d'orateur, et réponds séparément à **CHAQUE question** posée dans cette partie selon le format ci-dessous.
2. **Étude biblique de l'assemblée (COUVERTURE 100 % INTÉGRALE DU SOUS-LIEN)** :
   - Si une \`=== SOURCE PRIORITAIRE (LIEN SECONDAIRE FOURNI PAR L'UTILISATEUR) ===\` est présente ci-dessous, utilise-la EN PRIORITÉ ABSOLUE pour l'Étude biblique de l'assemblée sans jamais la confondre avec un autre article.
   - Sinon, inspecte tout le texte du sous-article \`[ÉTUDE BIBLIQUE DE L'ASSEMBLÉE]\` (\`lfb\`, \`bt\`, \`lff\`, etc.).
   - Si le sous-lien couvre **plusieurs histoires, chapitres ou sections** (ex: Histoire 58 ET Histoire 59), traite-les **TOUTES séparément dans l'ordre**, sans jamais abréger la fin.
   - Repère **ABSOLUMENT TOUTES les questions** figurant dans le sous-article — même lorsqu'elles sont nombreuses (*Questions :*, *Question de réflexion*, *Pour aller plus loin* 1, 2, 3, 4..., *Tire des leçons*, *Élargis ta réflexion*, etc.) — et réponds à **CHACUNE individuellement** sans en regrouper ni en omettre aucune !
   - ${fourPillarFormat}
${mediaHint}

PROGRAMME & SOUS-ARTICLES VIE CHRÉTIENNE / ÉTUDE BIBLIQUE SCRAPPÉS :
"""
${ctx.vieContext}
"""`;
  };

  const footerMarkdown = buildStudyFooterMarkdown({
    scrapedBundle,
    contentInclusionBlock,
    urlList,
    conclusionText:
      "Mets en pratique les perles bibliques de la lecture, applique avec naturel les idées du ministère, et médite sur les leçons de l'étude biblique de l'assemblée.",
    diagnostic,
  });

  return {
    makeHeaderPrompt,
    makeJoyauxPrompt,
    makeAppliquePrompt,
    makeViePrompt,
    footerMarkdown,
  };
}

export function extractWatchtowerBlocks(rawText = '') {
  const clean = String(rawText || '').trim();
  if (!clean) return null;

  // Separate optional trailing review section ("QUE RÉPONDRAIS-TU ?", "COMMENT POUVONS-NOUS...", "HOW WOULD YOU ANSWER ?")
  const reviewMatch = clean.match(
    /(?:^|\n)\s*(?:QUE R[ÉE]PONDRAIS-TU|COMMENT R[ÉE]PONDRAIS-TU|COMMENT POUVONS-NOUS[^\n]*:|HOW WOULD YOU ANSWER|HOW CAN WE[^\n]*:|¿?QU[ÉE]\s+RESPONDER[ÍI]A|¿?C[ÓO]MO PODEMOS[^\n]*:)/im
  );
  const reviewStartIdx = reviewMatch ? reviewMatch.index : -1;
  const bodyPart = reviewStartIdx >= 0 ? clean.slice(0, reviewStartIdx).trim() : clean;
  const reviewSection = reviewStartIdx >= 0 ? clean.slice(reviewStartIdx).trim() : '';

  const collectSequentialAnchors = (regex) => {
    const found = [];
    let lastFirstNum = 0;
    let m;
    while ((m = regex.exec(bodyPart)) !== null) {
      const label = m[1].replace(/\s+/g, '');
      const firstNum = parseInt(label.split(/[-–,]/)[0], 10);
      if (Number.isNaN(firstNum) || firstNum < 1 || firstNum > 35) continue;
      if (firstNum < lastFirstNum && lastFirstNum > 0) continue;
      if (firstNum - lastFirstNum > 8 && lastFirstNum > 0) continue;
      // Compute line start index
      const lineStart = m[0].startsWith('\n') ? m.index + 1 : m.index;
      found.push({ index: lineStart, label, firstNum });
      lastFirstNum = firstNum;
    }
    return found;
  };

  // Prefer numbered questions (e.g. "1. ...", "3-4. ..."); fall back to numbered paragraphs ("1 Text...")
  let anchors = collectSequentialAnchors(/(?:^|\n)[ \t]*(\d{1,2}(?:\s*[-–,]\s*\d{1,2})?)\.\s+[^\n]{4,}/g);
  if (anchors.length < 7) {
    const paraAnchors = collectSequentialAnchors(/(?:^|\n)[ \t]*(\d{1,2})\s+(?=[A-ZÀ-Ÿ«“"'[(])/g);
    if (paraAnchors.length > anchors.length) {
      anchors = paraAnchors;
    }
  }

  if (anchors.length < 8) {
    return null;
  }

  const introText = bodyPart.slice(0, anchors[0].index).trim();
  const blocksPerChunk = 6;
  const chunks = [];

  for (let i = 0; i < anchors.length; i += blocksPerChunk) {
    const startIdx = anchors[i].index;
    const endIdx = i + blocksPerChunk < anchors.length ? anchors[i + blocksPerChunk].index : bodyPart.length;
    const lastAnchor = anchors[Math.min(i + blocksPerChunk - 1, anchors.length - 1)];
    const rangeLabel = `Questions / Paragraphes ${anchors[i].label} à ${lastAnchor.label}`;
    chunks.push({
      label: rangeLabel,
      startLabel: anchors[i].label,
      endLabel: lastAnchor.label,
      text: bodyPart.slice(startIdx, endIdx).trim(),
      isLast: i + blocksPerChunk >= anchors.length,
    });
  }

  return {
    introText,
    chunks,
    reviewSection,
    totalBlocks: anchors.length,
  };
}

export function buildWatchtowerChunkPrompts({
  themeTitle,
  today,
  lang = 'fr',
  userPreferences = '',
  scrapedBundle = null,
  blocks,
  contentInclusionBlock = '',
  diagnostic = 'Diagnostic : [Lien Direct + Scraping WOL]',
}) {
  const langMeta = getLanguageMetaServer(lang);
  const siteCfg = getSiteConfig(langMeta.jwLang);
  const urlList = scrapedBundle?.urls?.length > 0 ? scrapedBundle.urls : [siteCfg.wolHome];
  const baseHeader = `Tu es un assistant expert pour l'étude approfondie de *La Tour de Garde* des Témoins de Jéhovah.
- Langue : ${langMeta.instructionName} | Date du jour : ${today} | Article : "${themeTitle}"
- ${buildLanguageEnforcementDirective(lang)}
- Préférences utilisateur : ${userPreferences || 'Précis, factuel, fidèle aux enseignements bibliques et détaillé.'}
- RÈGLES STRICTES : Markdown GFM uniquement (ZÉRO balise HTML), zéro métadiscours introductif, aucune hallucination.`;

  const introSafe = (compact) => String(blocks?.introText || '').substring(0, compact ? 900 : 2000);
  const allLabelsSummary = blocks.chunks.map((c) => c.label).join(' | ');

  const makeHeaderPrompt = (compact = false) => `${baseHeader}

MISSION UNIQUE : Rédige UNIQUEMENT l'en-tête récapitulatif de cet article de La Tour de Garde (NE réponds pas encore aux questions numérotées individuelles).
Génère exactement ces 4 blocs :
# ${themeTitle}
*${today}*

## Sommaire
(Liste des grands sous-titres et des blocs de questions couverts : ${allLabelsSummary}${blocks.reviewSection ? ' | Révision : Que répondrais-tu ?' : ''}.)

> **Fiche Express**
> - **Thème Principal :** [thème central exact de l'article]
> - **Verset Clé :** [verset thème exact]
> - **Idée Maîtresse :** [leçon centrale de l'article]

## Tableau Synthétique
| Questions / Section | Verset Clé | Idée Directrice |
| :--- | :--- | :--- |
(Résume les grandes parties de l'article.)

INTRODUCTION & APERÇU DE L'ARTICLE :
"""
${introSafe(compact)}
${blocks.chunks.map((c) => `[${c.label}]\n${c.text.substring(0, compact ? 260 : 500)}`).join('\n\n')}
"""`;

  const allImages = Array.isArray(scrapedBundle?.images) ? scrapedBundle.images.slice(0, 6) : [];
  const allVideos = Array.isArray(scrapedBundle?.videos) ? scrapedBundle.videos.slice(0, 6) : [];
  const chunkCount = Math.max(1, blocks.chunks.length);

  const chunkPromptFactories = blocks.chunks.map((chunk, chunkIdx) => ({
    label: chunk.label,
    makePrompt: (compact = false) => {
      const chunkText = compact ? chunk.text.substring(0, 4200) : chunk.text;
      const chunkImgs = allImages.filter((_, idx) => idx % chunkCount === chunkIdx);
      const chunkVids = allVideos.filter((_, idx) => idx % chunkCount === chunkIdx);
      const inlineMediaLines = [];
      if (contentInclusionBlock && !compactOnlyFlag(contentInclusionBlock) && chunkImgs.length > 0) {
        inlineMediaLines.push(
          `Images à insérer directement SOUS la question ou le paragraphe le plus pertinent de ce bloc (format \`![Légende](URL)\` + brève analyse visuelle) :\n${chunkImgs
            .map((img) => `- ![${img.caption || 'Illustration'}](${img.url})`)
            .join('\n')}`
        );
      }
      if (contentInclusionBlock && chunkVids.length > 0) {
        inlineMediaLines.push(
          `Vidéos officielles à insérer directement sous la question correspondante de ce bloc :\n${chunkVids
            .map((v) => `- [${v.title}](${v.url})${v.duration ? ` (${v.duration})` : ''}`)
            .join('\n')}`
        );
      }
      const inlineMediaDirective =
        inlineMediaLines.length > 0
          ? `\n\nMÉDIAS CONTEXTUELS DE CE BLOC (à intégrer au bon endroit, PAS à la fin de l'article) :\n${inlineMediaLines.join('\n')}`
          : '';
      const reviewBlock =
        chunk.isLast && blocks.reviewSection
          ? `\n\nENCADRÉ FINAL DE RÉVISION À TRAITER EN FIN DE BLOC :\n"""\n${blocks.reviewSection.substring(0, compact ? 1500 : 3500)}\n"""`
          : '';
      const reviewInstruction = chunk.isLast
        ? `\n- **FIN D'ARTICLE OBLIGATOIRE** : Si un encadré de révision final figure en fin d'article (ex: « Que répondrais-tu ? », « Comment pouvons-nous... », puces « Ta réponse » finales), rédige \`## Que répondrais-tu ? / Révision finale\` juste après la dernière question et réponds individuellement à CHAQUE point selon le même format exact à 4 niveaux.`
        : '';

      return `${baseHeader}

MISSION UNIQUE : Traite EXCLUSIVEMENT les paragraphes et questions de CE BLOC : **${chunk.label}**.
NE rédige PAS l'en-tête H1, ni le Sommaire, ni le Tableau Synthétique, ni les autres blocs de questions, ni la liste finale des Sources.

EXIGENCES IMPÉRATIVES — COUVERTURE 100 % INTÉGRALE DE CE BLOC :
- Repère et traite **ABSOLUMENT CHAQUE question numérotée** présente dans ce bloc dans son ordre exact (ex: 1., 2., 3-4....), sans jamais en fusionner ni en omettre aucune !
- Pour CHAQUE question sans exception, utilise un sous-titre clair \`### Question [numéro exact] : [intitulé]\` suivi EXACTEMENT de ces 4 niveaux dans cet ordre précis avec le marqueur \`o\` :
  o **Réponses (Informations Clés) :**
    - *[Réponse doctrinale exacte tirée directement des paragraphes ci-dessous, INTÉGRALEMENT EN ITALIQUE avec les **mots-clés importants en gras**.]*
  o **Réponse détaillée avec extraits et versets expliqués :**
    - ${DETAILED_EXCERPT_VERSE_GUIDE}
  o **Commentaires :**
    - [Explication orale naturelle et fluide prête à être donnée à main levée.]
  o **Applications :**
    - [Application concrète et personnelle au quotidien.]${reviewInstruction}${inlineMediaDirective}

CONTEXTE INTRODUCTIF DE L'ARTICLE :
"""
${introSafe(true)}
"""

TEXTE INTÉGRAL DE CE BLOC (${chunk.label}) :
"""
${chunkText}
"""${reviewBlock}`;
    },
  }));

  const footerMarkdown = buildStudyFooterMarkdown({
    scrapedBundle,
    contentInclusionBlock,
    urlList,
    conclusionText:
      "Médite sur chaque paragraphe et mets en pratique dès cette semaine les applications personnelles de cette étude de La Tour de Garde.",
    diagnostic,
  });

  return {
    makeHeaderPrompt,
    chunkPromptFactories,
    footerMarkdown,
  };
}

function buildStudyFooterMarkdown({
  urlList,
  conclusionText,
  diagnostic,
}) {
  return `> **Fiche Pratique & Conclusion**
> - **À retenir :** ${conclusionText}

## Sources
${urlList.map((u) => `- ${u}`).join('\n')}

${diagnostic}`;
}

function compactOnlyFlag(text = '') {
  return !String(text).includes('Images & Analyse');
}

export function buildDiscoursePrompt({
  themeTitle,
  today,
  lang = 'fr',
  userPreferences = '',
  discoursType = 'normal',
  time = 'standard',
  pointsToReinforce = [],
  strengths = [],
  encouragements = '',
  scrapedBundle = null,
  contentInclusionBlock = '',
  diagnostic = 'Diagnostic : [Discours]',
  songbookCatalog = [],
}) {
  const langMeta = getLanguageMetaServer(lang);
  const siteCfg = getSiteConfig(langMeta.jwLang);
  const urlList = scrapedBundle?.urls?.length > 0 ? scrapedBundle.urls : [siteCfg.wolHome];

  const contextBlocks = [];
  if (scrapedBundle?.combinedText) {
    contextBlocks.push(`DOCUMENTATION DE RÉFÉRENCE :\n"""\n${scrapedBundle.combinedText}\n"""`);
  }
  if (scrapedBundle?.groundedSummary) {
    contextBlocks.push(`NOTES ET RESSOURCES COMPLÉMENTAIRES :\n"""\n${scrapedBundle.groundedSummary}\n"""`);
  }
  const sourceContext = contextBlocks.join('\n\n');

  const songbookHubUrl =
    lang === 'en'
      ? 'https://www.jw.org/en/library/music-songs/sing-out-joyfully/'
      : lang === 'es'
        ? 'https://www.jw.org/es/biblioteca/musica-canciones/cantemos-con-gozo/'
        : 'https://www.jw.org/fr/biblioth%C3%A8que/musique-chansons/chantons-joyeusement/';

  const songsBlock =
    Array.isArray(songbookCatalog) && songbookCatalog.length > 0
      ? `RÉPERTOIRE OFFICIEL « CHANTONS JOYEUSEMENT POUR JÉHOVAH ! » (${songbookCatalog.length} cantiques réels — CHOISIS EXCLUSIVEMENT dans cette liste exacte, n'invente JAMAIS un numéro ni un titre) :\n${songbookCatalog
          .map((s) => `${s.number}. ${s.title} | Lien: ${s.url}`)
          .join('\n')}`
      : `RECUEIL « CHANTONS JOYEUSEMENT » : ${songbookHubUrl} (si la liste complète n'est pas disponible, renvoie vers ce lien officiel sans jamais inventer de numéro de cantique incertain).`;

  const reinforceList = Array.isArray(pointsToReinforce)
    ? pointsToReinforce.filter(Boolean)
    : pointsToReinforce
      ? [String(pointsToReinforce)]
      : [];
  const strengthsList = Array.isArray(strengths)
    ? strengths.filter(Boolean)
    : strengths
      ? [String(strengths)]
      : [];

  const specialDirectives = [
    reinforceList.length > 0
      ? `- **Points à renforcer pour l'assemblée** : ${reinforceList.join(' ; ')}`
      : '',
    strengthsList.length > 0
      ? `- **Points forts à féliciter chaleureusement** : ${strengthsList.join(' ; ')}`
      : '',
    encouragements ? `- **Encouragements spécifiques à transmettre** : ${encouragements}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  return `Tu es un orateur chrétien expérimenté (Témoin de Jéhovah) qui prépare un discours biblique fidèle, clair, chaleureux et prêt à être prononcé.

PARAMÈTRES DU DISCOURS :
- Langue obligatoire : ${langMeta.instructionName}
- ${buildLanguageEnforcementDirective(lang)}
- Type de discours : ${discoursType || 'normal'}
- Thème exact : "${themeTitle}"
- Durée prévue : ${time || 'standard'} (adapte fidèlement la longueur et le minutage à cette durée)
- Langue de rédaction : ${lang}
- Date : ${today}
- Préférences utilisateur : ${userPreferences || 'Précis, factuel, fidèle aux enseignements bibliques et détaillé.'}
${specialDirectives}

${songsBlock}

${sourceContext}

ACCOMPAGNEMENTS & VERSIONS DEMANDÉES :
${contentInclusionBlock || '- Cite avec exactitude les versets clés issus de la Traduction du monde nouveau.'}

INTERDICTIONS ABSOLUES (TRÈS IMPORTANT) :
- N'utilise **JAMAIS** le Modèle à 3 Piliers dans cette réponse : INTERDICTION TOTALE d'écrire \`o **Réponses (Informations Clés) :**\`, \`o **Commentaires :**\` ou \`o **Applications :**\`.
- N'ajoute ni \`## Sommaire\`, ni \`> **Fiche Express**\`, ni \`## Tableau Synthétique\`.
- NE regroupe **JAMAIS** les images, vidéos ou citations d'articles à la fin du discours dans une section \`## Ressources & Médias Associés\` : insère-les **directement à l'endroit exact** du discours où ils renforcent le mieux la présentation.
- Zéro métadiscours introductif du type "Voici votre discours".

STRUCTURE OBLIGATOIRE DU RENDU (MARKDOWN GFM STRICT, ZÉRO BALISE HTML) :
1. **En-tête** :
   \`# ${themeTitle}\`
   \`*${today} — Discours (${discoursType || 'normal'}) • Durée : ${time || 'standard'}*\`
2. **Encadré Cantique d'ouverture (OBLIGATOIRE AVANT LE PLAN)** :
   Choisis le cantique de *Chantons joyeusement* le plus adapté au thème exact du discours :
   \`> **Cantique d'ouverture**\`
   \`> - **Cantique n° [NUMÉRO] :** « [TITRE EXACT] » — [Écouter sur Chantons joyeusement](LIEN_EXACT)\`
   \`> - **Formule d'introduction :** « [Formule habituelle d'assemblée pour inviter l'auditoire à se lever et chanter ce cantique avant de commencer, suivie d'une courte transition vers le thème.] »\`
3. **## Plan Concis du Discours** :
   - Présente un **plan structuré, clair et concis** découpé par grandes parties avec le minutage indicatif (Introduction avec mention du cantique d'ouverture, Points principaux numérotés 1, 2, 3..., Conclusion et cantique de fin).
   - Sous chaque grande partie, liste uniquement les **idées clés essentielles** en puces brèves avec les **versets bibliques clés à lire** (*Traduction du monde nouveau*).
4. **## Discours Complet** :
   - Rédige le **texte intégral du discours mot pour mot**, naturel, fluide et vivant, prêt à être prononcé devant l'auditoire du début à la fin.
   - **Ouverture obligatoire** : dès les toutes premières phrases du discours, mentionne naturellement le **cantique d'ouverture** que l'auditoire vient de chanter (numéro et titre ou message clé) pour introduire le thème !
   - Suis fidèlement l'ordre du plan concis (Introduction accrocheuse -> Développement de chaque point principal avec transitions naturelles, illustrations parlantes, lecture et **explication claire des versets bibliques** -> Conclusion motivante et pratique).
   - **Médias & citations intégrés dans le fil du discours** : si des images (\`![Légende](URL)\`), vidéos ou citations d'articles sont disponibles/demandées, insère-les **exactement au paragraphe du discours** où l'orateur peut les projeter, montrer la vidéo ou citer l'article.
   - Adapte la densité du texte rédigé exactement à la durée prévue (${time || 'standard'}).
5. **Encadré Cantique de fin (OBLIGATOIRE POUR CONCLURE)** :
   Choisis un **AUTRE cantique** de *Chantons joyeusement* (différent du cantique d'ouverture) adapté pour conclure le discours :
   \`> **Cantique de fin**\`
   \`> - **Cantique n° [NUMÉRO] :** « [TITRE EXACT] » — [Écouter sur Chantons joyeusement](LIEN_EXACT)\`
   \`> - **Formule de conclusion :** « [Formule habituelle d'assemblée pour introduire ce dernier cantique en conclusion du discours.] »\`
${scrapedBundle?.urls?.length > 0 ? `6. **## Sources** :\n${urlList.map((u) => `- ${u}`).join('\n')}\n- [Recueil Chantons joyeusement](${songbookHubUrl})` : `6. **## Sources** :\n- [Recueil Chantons joyeusement](${songbookHubUrl})`}

Termine à la toute fin par la ligne exacte :
${diagnostic}`;
}




