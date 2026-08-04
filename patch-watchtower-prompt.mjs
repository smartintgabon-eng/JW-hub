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
- Le Gras (**Texte**) : Utilisé pour faire ressortir les mots importants à l'intérieur des phrases (ex: **le Dieu de vérité**, **Créateur**, **entretient la vie**), ainsi que pour les titres des 3 catégories.

2. Le Style de Structure (La mise en page) :
- La mise en page repose sur une hiérarchie très claire avec des listes à puces imbriquées.
- Les Titres de questions : Commencent par un chiffre (ex: 1. Pourquoi...) ou sont en majuscules pour les sections principales.
- Les Puces principales (Ronds vides o) : Introduisent les trois catégories (ex: o **Réponses (Informations Clés) :**).
- Les Puces secondaires (imbriquées en dessous, avec un retrait et le tiret '-') : Pour lister les éléments précis sous chaque catégorie.

3. La Méthode d'Écriture (Le fond) - Pour chaque question, la méthode consiste à diviser l'analyse en trois piliers concrets :
- **Réponses (Informations Clés)** [En Italique] : Trouver la réponse directe, exacte et doctrinale à la question posée, souvent basée sur les versets ou le texte de l'article. (TOUT EN ITALIQUE, avec les mots importants en gras).
- **Commentaires** : Expliquer ou développer l'idée avec des mots simples pour qu'elle soit facile à exprimer ou à partager à l'oral (lors d'une réunion par exemple).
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

ATTENTION: TU DOIS RESPECTER CE FORMAT DES 3 PILIERS (Réponses, Commentaires, Applications) AVEC LA LETTRE "o" POUR TOUTES LES QUESTIONS SANS EXCEPTION.
À la fin de l'article, réponds brièvement à l'encadré "QUE RÉPONDRAIS-TU ?" (Révision finale) s'il y en a un. Ses réponses doivent être intégralement en italique avec des mots-clés en gras.
Format Markdown strict requis. N'UTILISE AUCUNE BALISE HTML. NE METS PAS LE TITRE H1 ET LA DATE AU DÉBUT.\`;`;

const watchtowerRegex = /prompt = \`Tu es un assistant pour l'étude personnelle des Témoins de Jéhovah\.[\s\S]*?(?=    \} else if \(type === 'MINISTRY'\))/;

content = content.replace(watchtowerRegex, newWatchtowerPrompt + '\n');

fs.writeFileSync('api/generate-content.js', content);
console.log('Watchtower prompt updated successfully.');
