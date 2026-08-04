import fs from 'fs';
let content = fs.readFileSync('api/generate-content.js', 'utf8');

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
- Le Gras (**Texte**) : Utilisé pour faire ressortir les mots importants à l'intérieur des phrases (ex: **le Dieu de vérité**, **Créateur**, **entretient la vie**), ainsi que pour les titres des catégories.

2. Le Style de Structure (La mise en page) :
- La mise en page repose sur une hiérarchie très claire avec des listes à puces imbriquées.
- Les Titres de questions : Commencent par un chiffre (ex: 1. Pourquoi... ou 3. Pourquoi...) ou en majuscules.
- Les Puces principales (Ronds vides o) : Introduisent les trois catégories (ex: o **Réponses (Informations Clés) :**).
- Les Puces secondaires (imbriquées en dessous, avec un retrait et le tiret '-') : Pour lister les éléments précis.

3. La Méthode d'Écriture (Le fond) - Pour chaque question ou idée, la méthode consiste à diviser l'analyse en trois piliers concrets :
- **Réponses (Informations Clés)** [En Italique] : Trouver la réponse directe, exacte et doctrinale à la question posée. (TOUT EN ITALIQUE, avec les mots importants en gras).
- **Commentaires** : Expliquer ou développer l'idée avec des mots simples pour qu'elle soit facile à exprimer ou à partager à l'oral.
- **Applications** : Expliquer concrètement comment cette vérité ou cette réponse change notre vie quotidienne, notre façon de penser ou notre confiance en Jéhovah.

Voici l'exemple de format attendu pour TOUTES LES QUESTIONS OU IDÉES :

1. Quel est le thème principal ?
o **Réponses (Informations Clés) :**
  - *La réponse **directe** et exacte, en italique.*
o **Commentaires :**
  - Expliquer ou développer l'idée avec des **mots simples**.
o **Applications :**
  - Expliquer concrètement comment cette vérité **change notre vie quotidienne**.

ATTENTION: TU DOIS RESPECTER CE FORMAT DES 3 PILIERS (Réponses, Commentaires, Applications) AVEC LA LETTRE "o" POUR TOUTES LES QUESTIONS SANS EXCEPTION.

Format Markdown strict requis. N'UTILISE AUCUNE BALISE HTML.\`;`;

const defaultRegex = /prompt = \`Analyse et explication structurée\.[\s\S]*?(?=    \}\n    \n    prompt \+=)/;

content = content.replace(defaultRegex, newDefaultPrompt + '\n');

fs.writeFileSync('api/generate-content.js', content);
console.log('Default prompt updated successfully.');
