import fs from 'fs';

let generateContent = fs.readFileSync('api/generate-content.js', 'utf8');

const watchtowerStart = "INSTRUCTIONS CRUCIALES POUR LES RÉUNIONS ET ÉTUDES (Tour de Garde, Étude de l'Assemblée, etc.) :";
const watchtowerEnd = "N'UTILISE AUCUNE BALISE HTML (pas de <b>, <i>, <ul>, etc.), UNIQUEMENT DU MARKDOWN STANDARD.";

let startIdx = generateContent.indexOf(watchtowerStart);
let endIdx = generateContent.indexOf(watchtowerEnd, startIdx) + watchtowerEnd.length;

if (startIdx !== -1 && endIdx !== -1) {
  const newWatchtowerPrompt = `INSTRUCTIONS CRUCIALES POUR LES RÉUNIONS ET ÉTUDES (Tour de Garde, Étude de l'Assemblée, etc.) :
1. LE TEXTE DE L'ARTICLE EST DÉJÀ FOURNI dans le "Contenu source" ou le "CONTEXTE SCRAPPÉ". Ne cherche pas sur internet. Utilise uniquement ce texte, ne te plains pas de ne pas avoir le texte entier. Fais de ton mieux avec ce qui t'es fourni.
2. Ton but principal est de FOURNIR LES RÉPONSES DÉTAILLÉES AUX QUESTIONS qui se trouvent dans l'article.
3. DANS LE TEXTE, repère chaque question numérotée (ex: "1-2. a) Quelles décisions...", "3. Pourquoi..."). REPRENDS EXACTEMENT CES QUESTIONS ET RÉPONDS-Y UNE PAR UNE en te basant sur le paragraphe correspondant.
4. SI LE TEXTE CONTIENT LA BALISE [IMAGE_URL: url], AFFICHE CETTE IMAGE au tout début de ton texte (juste après la date) : ![Image de l'article](url).
5. OBLIGATION DE MISE EN FORME ET DE STRUCTURE POUR CHAQUE QUESTION :
   - Recopie la question exacte avec son numéro (ex: **1-2. a) Quelles décisions...**)
   - Sous chaque question recopiée, utilise une liste à puces avec EXACTEMENT ces trois catégories (en gras) :
     * **Réponses (Informations Clés)** : Trouve la réponse directe et doctrinale dans le paragraphe. TOUTE CETTE RÉPONSE DOIT ÊTRE FORMATÉE EN ITALIQUE (*texte en italique*).
     * **Commentaires** : Explique ou développe l'idée avec des mots simples pour faciliter la participation orale.
     * **Applications** : Explique concrètement comment cette vérité change notre vie quotidienne, notre façon de penser ou notre confiance en Jéhovah.
Format Markdown strict requis. N'UTILISE AUCUNE BALISE HTML.`;

  generateContent = generateContent.substring(0, startIdx) + newWatchtowerPrompt + generateContent.substring(endIdx);
} else {
  console.log("Could not find Watchtower block");
}

const ministryStart = "INSTRUCTIONS CRUCIALES POUR LE FORMAT DU CAHIER DE RÉUNION :";
const ministryEnd = "### 3. Lecture de la Bible...";

startIdx = generateContent.indexOf(ministryStart);
endIdx = generateContent.indexOf(ministryEnd, startIdx) + ministryEnd.length;

if (startIdx !== -1 && endIdx !== -1) {
  const newMinistryPrompt = `INSTRUCTIONS CRUCIALES POUR LE FORMAT DU CAHIER DE RÉUNION :
Tu dois ABSOLUMENT respecter et calquer l'architecture du programme qui t'est fourni dans "Contenu source".
Analyse le "Contenu source" et repère les grandes sections.

RÈGLE D'OR : NE FAIS SURTOUT PAS un résumé du programme. Pour CHAQUE exercice ou discours du programme, tu dois rédiger le CONTENU COMPLET, PRATIQUE et DÉTAILLÉ (le brouillon du discours, les réponses exactes aux questions, les idées de présentations, les perles spirituelles avec les versets, etc.) que l'étudiant pourra utiliser pour préparer et présenter sa participation. 

Tu dois TOUJOURS structurer ta réponse en Markdown STANDARD (SANS AUCUNE BALISE HTML) avec les 3 sections suivantes exactes :
## 1. JOYAUX DE LA PAROLE DE DIEU
(Rédige ici le contenu détaillé et les réponses pour la première partie, avec des sous-titres ### pour chaque titre de l'exercice)
## 2. APPLIQUE-TOI AU MINISTÈRE
(Rédige ici le contenu détaillé, les suggestions de conversation et les réponses pour la deuxième partie, avec des sous-titres ### pour chaque titre de l'exercice)
## 3. VIE CHRÉTIENNE
(Rédige ici le contenu détaillé, les réponses aux questions de l'étude biblique de l'assemblée, avec des sous-titres ### pour chaque titre de l'exercice)

Exemple d'attente :
Pour "Perles spirituelles", ne dis pas "Cette partie encourage à partager...". Tu dois PLUTÔT CHERCHER et FOURNIR 2 ou 3 perles spirituelles tirées de la lecture de la semaine (avec les versets et l'explication).
Pour l'"Étude biblique de l'assemblée", fournis les questions et les réponses détaillées basées sur les paragraphes indiqués.`;

  generateContent = generateContent.substring(0, startIdx) + newMinistryPrompt + generateContent.substring(endIdx);
} else {
  console.log("Could not find Ministry block");
}

fs.writeFileSync('api/generate-content.js', generateContent);
