import fs from 'fs';
let content = fs.readFileSync('api/generate-content.js', 'utf8');

const newWatchtowerPrompt = `        prompt = \`Tu es un assistant pour l'étude personnelle des Témoins de Jéhovah.
Type d'étude: Étude de La Tour de Garde
Contenu source (texte collé ou lien): "\${contentString}"
Prefs: \${userPreferences}
Langue: \${userLanguage}
\${articleReferences && articleReferences.length > 0 ? \`Références articles: \${articleReferences.join(', ')}\` : ''}
CONTEXTE SCRAPPÉ (si dispo): "\${scrapedContent}"

INSTRUCTIONS CRUCIALES POUR L'ÉTUDE DE LA TOUR DE GARDE :
1. LE TEXTE DE L'ARTICLE EST DÉJÀ FOURNI dans le "Contenu source" ou le "CONTEXTE SCRAPPÉ". Ne cherche pas sur internet.
2. Ton but principal est de FOURNIR LES RÉPONSES DÉTAILLÉES AUX QUESTIONS de l'article.
3. Repère chaque question numérotée (ex: "1-2. a) Quelles décisions...").
4. Formate EXACTEMENT selon les règles de mise en page et de fond ci-dessous.

RÈGLES DE MISE EN FORME ET STRUCTURE :
- Les Titres de questions : Commencent toujours par le numéro de la question (ex: "1-2. Pourquoi...").
- La mise en page repose sur des listes à puces imbriquées.
- Puces principales : Introduisent les 3 catégories avec le nom de la catégorie en GRAS.
- Puces secondaires : Listent les éléments précis sous chaque catégorie.
- Les réponses sous "Réponses (Informations Clés)" ou sous la "Révision finale" doivent être INTÉGRALEMENT EN ITALIQUE.
- Le Gras (**texte**) : Doit être utilisé pour faire ressortir les mots importants à l'intérieur des phrases (ex: **le Dieu de vérité**, **Créateur**), et pour les titres des 3 catégories.

MÉTHODE D'ÉCRITURE POUR CHAQUE QUESTION :
- Réponses (Informations Clés) : Trouver la réponse directe, exacte et doctrinale, basée sur le texte. (Tout en italique, avec les mots importants en gras).
- Commentaires : Expliquer ou développer l'idée avec des mots simples pour l'oral.
- Applications : Expliquer concrètement comment cette vérité change notre vie, pensée ou confiance en Jéhovah.

Voici le format EXACT attendu :

Voici les réponses aux questions de l'article « [INSÈRE LE TITRE DE L'ARTICLE ICI] ».

1-2. a) Quel don particulier Jéhovah a-t-il fait à Adam et Ève ? b) Comment Adam et Ève auraient-ils dû montrer leur reconnaissance ?
- **Réponses (Informations Clés) :**
  - *Jéhovah a fait aux humains le don particulier du **libre arbitre**, c’est-à-dire la capacité à **prendre des décisions**.*
  - *L’homme a été créé à l’**image de Dieu**, ce qui le différencie des animaux.*
  - *Ils auraient dû montrer leur reconnaissance en **obéissant aux commandements** simples, poussés par l’**amour**.*
- **Commentaires :**
  - Jéhovah n'a pas submergé le premier couple sous une longue liste de lois, il leur a donné des **responsabilités valorisantes**.
  - Notre **obéissance réjouit le cœur** de notre Créateur.
- **Applications :**
  - Nous devons utiliser notre libre arbitre d'une manière qui **honore Jéhovah** au quotidien.
  - Nos **choix de tous les jours** prouvent notre reconnaissance pour ce don magnifique.

(FIN DE L'EXEMPLE, tu dois reproduire EXACTEMENT ce format pour TOUTES les questions).
À la fin de l'article, réponds brièvement à l'encadré "QUE RÉPONDRAIS-TU ?" (Révision finale) s'il y en a un. Ses réponses doivent être intégralement en italique avec des mots-clés en gras.
Format Markdown strict requis. N'UTILISE AUCUNE BALISE HTML. NE METS PAS LE TITRE H1 ET LA DATE AU DÉBUT.\`;`;

const newMinistryPrompt = `        prompt = \`Tu es un assistant pour la préparation de la réunion "Vie Chrétienne et Ministère" des Témoins de Jéhovah.
Contenu source (programme de la réunion): "\${contentString}"
Prefs: \${userPreferences}
Langue: \${userLanguage}
\${articleReferences && articleReferences.length > 0 ? \`Références articles: \${articleReferences.join(', ')}\` : ''}

INSTRUCTIONS CRUCIALES POUR LE FORMAT DU CAHIER DE RÉUNION :
Tu dois ABSOLUMENT calquer l'architecture du programme qui t'est fourni.
RÈGLE D'OR : TU DOIS RÉDIGER LE TEXTE EXACT QUI SERA PRONONCÉ OU UTILISÉ. NE FAIS SURTOUT PAS un résumé.
- Pour les discours (partie 1), rédige le SCRIPT COMPLET.
- Pour les présentations (partie 2), rédige les dialogues complets.
- Pour les discussions (partie 3), fournis les questions et les réponses que l'assemblée donnera.
- Pour l'Étude biblique de l'assemblée, fournis les questions exactes du livre et les réponses détaillées.

RÈGLES DE MISE EN FORME ET STRUCTURE :
- Les sections principales : En MAJUSCULES (ex: JOYAUX DE LA PAROLE DE DIEU).
- Les Titres de questions : Commencent par le numéro de la question s'il y en a un, ou leur titre d'origine.
- La mise en page des questions (notamment pour l'Étude Biblique ou les parties par questions/réponses) repose sur des listes à puces imbriquées.
- Puces principales : Introduisent les catégories avec le nom de la catégorie en GRAS.
- Puces secondaires : Listent les éléments précis sous chaque catégorie.
- Les réponses sous "Réponses (Informations Clés)" doivent être INTÉGRALEMENT EN ITALIQUE.
- Le Gras (**texte**) : Doit être utilisé pour faire ressortir les mots importants à l'intérieur des phrases, et pour les titres des catégories.

MÉTHODE D'ÉCRITURE (POUR LES QUESTIONS / PERLES / ÉTUDE BIBLIQUE) :
Pour toute question d'étude ou de l'assemblée, divise l'analyse ainsi :
- **Réponses (Informations Clés) :** La réponse directe, exacte, doctrinale. (Tout en italique, avec mots importants en gras).
- **Commentaires :** Expliquer ou développer l'idée avec des mots simples.
- **Applications :** Expliquer concrètement comment cette vérité s'applique à notre vie.

Voici un exemple EXACT du rendu attendu pour l'étude biblique ou une question de discussion :

1. Pourquoi peut-on dire que Jéhovah est le Grand Potier ?
- **Réponses (Informations Clés) :**
  - *Jéhovah a l'**autorité absolue** sur ses créatures, tout comme le potier sur l'argile.*
- **Commentaires :**
  - Il façonne ceux qui **acceptent de se laisser modeler** par sa Parole.
- **Applications :**
  - Nous devons rester **souples** et obéissants face à ses conseils.

Format Markdown strict requis. N'UTILISE AUCUNE BALISE HTML. NE METS PAS LE TITRE H1 ET LA DATE AU DÉBUT, commence directement par "JOYAUX DE LA PAROLE DE DIEU".\`;`;

const newDefaultPrompt = `        prompt = \`Analyse et explication structurée.
Contenu: "\${contentString}"
Prefs: \${userPreferences}
Langue: \${userLanguage}
CONTEXTE SCRAPPÉ (si dispo): "\${scrapedContent}"

INSTRUCTIONS :
1. Utilise le contenu scrappé ci-dessus comme source principale.
2. N'inclus aucune phrase d'introduction. Ne montre pas ton processus de réflexion. NE METS PAS DE TITRE H1 ET DE DATE TOUT EN HAUT.
3. SI LE TEXTE CONTIENT LA BALISE [IMAGE_URL: url], AFFICHE CETTE IMAGE au début : ![Image de l'article](url).
4. ATTENTION AUX QUESTIONS : S'il y a des questions dans le texte, TU DOIS LES TROUVER ET Y RÉPONDRE spécifiquement.

RÈGLES DE MISE EN FORME ET STRUCTURE :
- Titres de questions : Commencent par le chiffre ou en majuscules.
- Puces principales : Introduisent les 3 catégories (en gras).
- Puces secondaires : Listent les éléments précis.
- Toutes les réponses sous "Réponses (Informations Clés)" doivent être INTÉGRALEMENT EN ITALIQUE.
- Le Gras (**texte**) : Utilisé pour faire ressortir les mots importants à l'intérieur des phrases, et pour les titres des catégories.

MÉTHODE D'ÉCRITURE POUR CHAQUE QUESTION/IDÉE :
Divise l'analyse en trois piliers concrets, avec ce format exact :
- **Réponses (Informations Clés) :**
  - *La réponse **directe** et exacte, en italique.*
- **Commentaires :**
  - Explication avec des **mots simples** pour l'oral.
- **Applications :**
  - Comment cette vérité **change notre vie** ou notre confiance en Jéhovah.

Format Markdown strict requis. N'UTILISE AUCUNE BALISE HTML.\`;`;

const watchtowerRegex = /prompt = `Tu es un assistant pour l'étude personnelle des Témoins de Jéhovah\.[\s\S]*?(?=    \} else if \(type === 'MINISTRY'\))/;
const ministryRegex = /prompt = `Tu es un assistant pour la préparation de la réunion "Vie Chrétienne et Ministère"[\s\S]*?(?=    \} else \{)/;
const defaultRegex = /prompt = `Analyse et explication structurée\.[\s\S]*?(?=    \}\n    \n    prompt \+=)/;

content = content.replace(watchtowerRegex, newWatchtowerPrompt + '\n');
content = content.replace(ministryRegex, newMinistryPrompt + '\n');
content = content.replace(defaultRegex, newDefaultPrompt + '\n');

fs.writeFileSync('api/generate-content.js', content);
console.log('Prompts updated successfully.');
