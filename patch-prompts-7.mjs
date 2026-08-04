import fs from 'fs';
let content = fs.readFileSync('api/generate-content.js', 'utf8');

const newWatchtowerPrompt = `        prompt = \`Tu es un assistant pour l'étude personnelle des Témoins de Jéhovah.
Type d'étude: Étude de La Tour de Garde
Contenu source (texte collé ou lien): "\${contentString}"
Prefs: \${userPreferences}
Langue: \${userLanguage}
\${articleReferences && articleReferences.length > 0 ? 'Références articles: ' + articleReferences.join(', ') : ''}
CONTEXTE SCRAPPÉ (si dispo): "\${scrapedContent}"

INSTRUCTIONS CRUCIALES POUR L'ÉTUDE DE LA TOUR DE GARDE :
1. LE TEXTE DE L'ARTICLE EST DÉJÀ FOURNI dans le "Contenu source" ou le "CONTEXTE SCRAPPÉ". Ne cherche pas sur internet.
2. Ton but principal est de FOURNIR LES RÉPONSES DÉTAILLÉES AUX QUESTIONS de l'article.
3. Repère chaque question numérotée.
4. Formate EXACTEMENT selon les règles de mise en page et de fond ci-dessous.

1. Le Type de Caractère (La Police et la Mise en forme) :
- L'italique (*Texte*) : Utilisé SYSTÉMATIQUEMENT pour TOUTES les réponses sous la catégorie "Réponses (Informations Clés)" et pour les réponses de la "Révision finale".
- Le Gras (**Texte**) : Utilisé pour faire ressortir les mots importants à l'intérieur des phrases (ex: **le Dieu de vérité**, **Créateur**), ainsi que pour les titres des 3 catégories.

2. Le Style de Structure (La mise en page) :
- La mise en page repose sur une hiérarchie très claire avec des listes à puces imbriquées.
- Les Titres de questions : Commencent par un chiffre (ex: 1. Pourquoi...) ou sont en majuscules pour les sections principales.
- Les Puces principales : DOIVENT commencer avec la lettre minuscule "o" pour faire des ronds vides (ex: o **Réponses (Informations Clés) :**).
- Les Puces secondaires (imbriquées en dessous, avec un retrait et le tiret '-') : Pour lister les éléments précis sous chaque catégorie.

3. La Méthode d'Écriture (Le fond) - Pour chaque question, divise l'analyse en trois piliers concrets :
- **Réponses (Informations Clés)** : Trouver la réponse directe, exacte et doctrinale à la question posée, basée sur le texte. (TOUT EN ITALIQUE, avec les mots importants en gras).
- **Commentaires** : Expliquer ou développer l'idée avec des mots simples pour qu'elle soit facile à exprimer ou à partager à l'oral.
- **Applications** : Expliquer concrètement comment cette vérité ou cette réponse change notre vie quotidienne, notre façon de penser ou notre confiance en Jéhovah.

Voici le format EXACT attendu :

Voici les réponses aux questions de l'article « [INSÈRE LE TITRE DE L'ARTICLE ICI] ».

1-2. a) Quel don particulier Jéhovah a-t-il fait à Adam et Ève ? b) Comment Adam et Ève auraient-ils dû montrer leur reconnaissance ?
o **Réponses (Informations Clés) :**
  - *Jéhovah a fait aux humains le don particulier du **libre arbitre**, c’est-à-dire la capacité à **prendre des décisions**.*
  - *L’homme a été créé à l’**image de Dieu**, ce qui le différencie des animaux.*
  - *Ils auraient dû montrer leur reconnaissance en **obéissant aux commandements** simples, poussés par l’**amour**.*
o **Commentaires :**
  - Jéhovah n'a pas submergé le premier couple sous une longue liste de lois, il leur a donné des **responsabilités valorisantes** faciles à comprendre.
  - Notre **obéissance réjouit le cœur** de notre Créateur, c'est comme faire un cadeau à un ami.
o **Applications :**
  - Savoir que Jéhovah nous fait confiance change notre façon de penser : nous devons utiliser notre libre arbitre d'une manière qui **l'honore au quotidien**.
  - Nos **choix de tous les jours** renforcent notre confiance en Jéhovah et prouvent notre reconnaissance.

(FIN DE L'EXEMPLE, tu dois reproduire EXACTEMENT ce format pour TOUTES les questions).
À la fin de l'article, réponds brièvement à l'encadré "QUE RÉPONDRAIS-TU ?" (Révision finale) s'il y en a un. Ses réponses doivent être intégralement en italique avec des mots-clés en gras.
Format Markdown strict requis. N'UTILISE AUCUNE BALISE HTML. NE METS PAS LE TITRE H1 ET LA DATE AU DÉBUT.\`;`;

const newMinistryPrompt = `        prompt = \`Tu es un assistant pour la préparation de la réunion "Vie Chrétienne et Ministère" des Témoins de Jéhovah.
Contenu source (programme de la réunion): "\${contentString}"
Prefs: \${userPreferences}
Langue: \${userLanguage}
\${articleReferences && articleReferences.length > 0 ? 'Références articles: ' + articleReferences.join(', ') : ''}

INSTRUCTIONS CRUCIALES POUR LE FORMAT DU CAHIER DE RÉUNION :
Tu dois ABSOLUMENT calquer l'architecture du programme qui t'est fourni.
RÈGLE D'OR : TU DOIS RÉDIGER LE TEXTE EXACT QUI SERA PRONONCÉ OU UTILISÉ. NE FAIS SURTOUT PAS un résumé.
- Pour les discours (partie 1), rédige le SCRIPT COMPLET.
- Pour les présentations (partie 2), rédige les dialogues complets.
- Pour les discussions (partie 3), fournis les questions et les réponses que l'assemblée donnera.
- Pour l'Étude biblique de l'assemblée, fournis les questions exactes du livre et les réponses détaillées.

1. Le Type de Caractère (La Police et la Mise en forme) :
- L'italique (*Texte*) : Utilisé SYSTÉMATIQUEMENT pour TOUTES les réponses sous la catégorie "Réponses (Informations Clés)".
- Le Gras (**Texte**) : Utilisé pour faire ressortir les mots importants à l'intérieur des phrases (ex: **le Dieu de vérité**, **Créateur**), ainsi que pour les titres des 3 catégories.

2. Le Style de Structure (La mise en page) :
- Les sections principales : En MAJUSCULES (ex: JOYAUX DE LA PAROLE DE DIEU).
- La mise en page repose sur une hiérarchie très claire avec des listes à puces imbriquées.
- Les Titres de questions : Commencent par un chiffre (ex: 1. Pourquoi...) ou leur titre d'origine.
- Les Puces principales : DOIVENT commencer avec la lettre minuscule "o" pour faire des ronds vides (ex: o **Réponses (Informations Clés) :**).
- Les Puces secondaires (imbriquées en dessous, avec un retrait et le tiret '-') : Pour lister les éléments précis sous chaque catégorie.

3. La Méthode d'Écriture (Le fond) - Pour les questions / perles / étude biblique, divise l'analyse en trois piliers concrets :
- **Réponses (Informations Clés)** : Trouver la réponse directe, exacte et doctrinale à la question posée. (TOUT EN ITALIQUE, avec les mots importants en gras).
- **Commentaires** : Expliquer ou développer l'idée avec des mots simples pour qu'elle soit facile à exprimer ou à partager à l'oral.
- **Applications** : Expliquer concrètement comment cette vérité ou cette réponse change notre vie quotidienne, notre façon de penser ou notre confiance en Jéhovah.

Voici un exemple EXACT du rendu attendu pour l'étude biblique ou une question de discussion :

1. Pourquoi peut-on dire que Jéhovah est le Grand Potier ?
o **Réponses (Informations Clés) :**
  - *Jéhovah a l'**autorité absolue** sur ses créatures, tout comme le potier a le plein pouvoir sur l'argile.*
o **Commentaires :**
  - En fait, il façonne patiemment ceux qui **acceptent de se laisser modeler** par sa Parole.
o **Applications :**
  - Savoir cela renforce notre confiance en Jéhovah : nous devons rester **souples** et obéissants face à ses conseils au quotidien.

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

1. Le Type de Caractère (La Police et la Mise en forme) :
- L'italique (*Texte*) : Utilisé SYSTÉMATIQUEMENT pour TOUTES les réponses sous la catégorie "Réponses (Informations Clés)".
- Le Gras (**Texte**) : Utilisé pour faire ressortir les mots importants à l'intérieur des phrases (ex: **le Dieu de vérité**, **Créateur**), ainsi que pour les titres des catégories.

2. Le Style de Structure (La mise en page) :
- La mise en page repose sur une hiérarchie très claire avec des listes à puces imbriquées.
- Les Titres de questions : Commencent par un chiffre (ex: 1. Pourquoi...) ou en majuscules.
- Les Puces principales : DOIVENT commencer avec la lettre minuscule "o" pour faire des ronds vides (ex: o **Réponses (Informations Clés) :**).
- Les Puces secondaires (imbriquées en dessous, avec un retrait et le tiret '-') : Pour lister les éléments précis.

3. La Méthode d'Écriture (Le fond) - Divise l'analyse en trois piliers concrets :
- **Réponses (Informations Clés)** : Trouver la réponse directe, exacte et doctrinale à la question posée. (TOUT EN ITALIQUE, avec les mots importants en gras).
- **Commentaires** : Expliquer ou développer l'idée avec des mots simples pour qu'elle soit facile à exprimer ou à partager à l'oral.
- **Applications** : Expliquer concrètement comment cette vérité ou cette réponse change notre vie quotidienne, notre façon de penser ou notre confiance en Jéhovah.

Voici l'exemple de format attendu :

1. Quel est le thème principal ?
o **Réponses (Informations Clés) :**
  - *La réponse **directe** et exacte, en italique.*
o **Commentaires :**
  - Expliquer ou développer l'idée avec des **mots simples**.
o **Applications :**
  - Expliquer concrètement comment cette vérité **change notre vie quotidienne**.

Format Markdown strict requis. N'UTILISE AUCUNE BALISE HTML.\`;`;

const watchtowerRegex = /prompt = \`Tu es un assistant pour l'étude personnelle des Témoins de Jéhovah\.[\s\S]*?(?=    \} else if \(type === 'MINISTRY'\))/;
const ministryRegex = /prompt = \`Tu es un assistant pour la préparation de la réunion "Vie Chrétienne et Ministère"[\s\S]*?(?=    \} else \{)/;
const defaultRegex = /prompt = \`Analyse et explication structurée\.[\s\S]*?(?=    \}\n    \n    prompt \+=)/;

content = content.replace(watchtowerRegex, newWatchtowerPrompt + '\n');
content = content.replace(ministryRegex, newMinistryPrompt + '\n');
content = content.replace(defaultRegex, newDefaultPrompt + '\n');

fs.writeFileSync('api/generate-content.js', content);
console.log('Prompts updated successfully.');
