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
        ? `\n  Images réelles extraites des pages :\n  ${extractedImages
            .slice(0, 6)
            .map((img, idx) => `${idx + 1}. URL: ${img.url} | Légende: ${img.caption || 'Illustration'}`)
            .join('\n  ')}`
        : '';
    const refImgs =
      Array.isArray(imageReferences) && imageReferences.length > 0
        ? ` Demandes spécifiques d'images : ${imageReferences.join(' ; ')}.`
        : '';

    lines.push(
      `- **Images & Analyse Détaillée (OBLIGATOIRE)** :${refImgs}
  1. Affiche chaque image réelle extraite en Markdown exact : \`![Légende descriptive](URL)\` (n'invente JAMAIS d'URL d'image si aucune URL n'est disponible ; dans ce cas décris l'illustration officielle trouvée via la recherche).
  2. Pour CHAQUE image affichée ou mentionnée, rédige une **Analyse Visuelle & Spirituelle Détaillée** : description précise de la scène/des détails visuels, lien direct avec le paragraphe ou le thème, et comment la commenter efficacement à l'oral.${imgCtx}`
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
        ? `\n  Vidéos JW.org réelles trouvées :\n  ${extractedVideos
            .slice(0, 5)
            .map(
              (v, i) =>
                `${i + 1}. **${v.title}**${v.duration ? ` (${v.duration})` : ''} — Lien : ${v.url}${
                  v.files?.[0]?.url ? ` | Téléchargement : ${v.files[0].url}` : ''
                }`
            )
            .join('\n  ')}`
        : '';
    const refVids =
      Array.isArray(videoReferences) && videoReferences.length > 0
        ? ` Demandes spécifiques de vidéos : ${videoReferences.join(' ; ')}.`
        : '';
    lines.push(
      `- **Vidéos JW.org (OBLIGATOIRE)** :${refVids} Propose et intègre les vidéos officielles pertinentes avec leur titre, lien cliquable et le moment idéal pour les présenter.${vidCtx}`
    );
  }

  return lines.join('\n');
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
}) {
  const siteCfg = getSiteConfig(lang);
  const urlList = scrapedBundle?.urls?.length > 0 ? scrapedBundle.urls.join('\n- ') : `${siteCfg.wolHome}\n- ${siteCfg.jwSearchBase}`;

  const sourceContext = scrapedBundle?.combinedText
    ? `CONTENU RÉEL SCRAPPÉ (SOURCE PRIORITAIRE) :\n"""\n${scrapedBundle.combinedText}\n"""`
    : scrapedBundle?.groundedSummary
      ? `CONTEXTE DE RECHERCHE GROUNDED (WOL / JW.ORG) :\n"""\n${scrapedBundle.groundedSummary}\n"""`
      : '';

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

FORMAT ULTRA-STRUCTURÉ OBLIGATOIRE (MARKDOWN GFM STRICT, ZÉRO BALISE HTML) :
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
5. **Corps Principal & Modèle à 3 Piliers (OBLIGATOIRE POUR CHAQUE QUESTION OU POINT CLÉ)** :
   Respecte scrupuleusement cette hiérarchie exacte avec le marqueur \`o\` :
   o **Réponses (Informations Clés) :**
     - *[Réponse doctrinale exacte et directe tirée des sources, INTÉGRALEMENT EN ITALIQUE avec les **mots-clés importants en gras**.]*
   o **Commentaires :**
     - [Explication claire et naturelle pour s'exprimer facilement à l'oral.]
   o **Applications :**
     - [Application concrète et personnelle au quotidien.]
6. **Images & Analyse Visuelle Détaillée** (si des images sont extraites ou demandées) : Affiche chaque image (\`![Légende](url)\`) suivie de son analyse visuelle et spirituelle détaillée.
7. **Accompagnements & Ressources** : Section dédiée regroupant les articles complémentaires, liens vidéos JW.org et versets clés demandés.
8. **Fiche Pratique & Conclusion** (encadré final \`>\` avec points d'action concrets + Révision finale / "Que répondrais-tu ?" si présent dans l'article).
9. **Sources** : Liste les URLs réelles utilisées.

RÈGLES DE QUALITÉ :
- Zéro métadiscours ou phrase d'introduction du type "Voici votre réponse" ou "En tant qu'IA".
- Zéro hallucination : appuie-toi strictement sur le contenu scrappé, les URLs fournies (via urlContext/Google Search si nécessaire) et les enseignements officiels de jw.org / wol.jw.org.
- À la toute fin, termine par la ligne exacte :
${diagnostic}`;
}
