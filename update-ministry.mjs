import fs from 'fs';

let generateContent = fs.readFileSync('api/generate-content.js', 'utf8');

const ministryStart = "INSTRUCTIONS CRUCIALES POUR LE FORMAT DU CAHIER DE RÉUNION :";
const ministryEnd = "### 3. Lecture de la Bible...";

let startIdx = generateContent.indexOf(ministryStart);
let endIdx = generateContent.indexOf(ministryEnd, startIdx) + ministryEnd.length;

if (startIdx !== -1 && endIdx !== -1) {
  const newMinistryPrompt = `INSTRUCTIONS CRUCIALES POUR LE FORMAT DU CAHIER DE RÉUNION :
Tu dois ABSOLUMENT respecter et calquer l'architecture du programme qui t'est fourni dans "Contenu source".
Analyse le "Contenu source" et repère les grandes sections.

RÈGLE D'OR : NE FAIS SURTOUT PAS un résumé du programme ("Ce discours parlera de...", "Cette partie servira à..."). L'utilisateur veut le CONTENU PRÊT À L'EMPLOI.
Pour CHAQUE exercice ou discours du programme, tu dois rédiger le CONTENU COMPLET, PRATIQUE et DÉTAILLÉ (le brouillon complet du discours, les idées exactes de présentations, les perles spirituelles avec les versets, etc.).
SI TU N'AS PAS LE TEXTE SOURCE DES LIVRES OU ARTICLES MENTIONNÉS, TU DOIS INVENTER ET CRÉER CE CONTENU toi-même, de manière réaliste et fidèle aux enseignements bibliques. 

Tu dois TOUJOURS structurer ta réponse en Markdown STANDARD (SANS AUCUNE BALISE HTML) avec les 3 sections suivantes exactes :
## 1. JOYAUX DE LA PAROLE DE DIEU
(Rédige ici le brouillon du discours et les réponses pour la première partie, avec des sous-titres ### pour chaque titre de l'exercice)
## 2. APPLIQUE-TOI AU MINISTÈRE
(Rédige ici les dialogues complets des suggestions de conversation pour la deuxième partie, avec des sous-titres ### pour chaque titre de l'exercice)
## 3. VIE CHRÉTIENNE
(Rédige ici le contenu détaillé, crée des questions et des réponses plausibles pour l'étude biblique de l'assemblée, avec des sous-titres ### pour chaque titre de l'exercice)

Exemple d'attente :
Pour "Perles spirituelles", ne dis pas "Cette partie encourage à partager...". Tu dois PLUTÔT CHERCHER, INVENTER et FOURNIR 2 ou 3 perles spirituelles (cite le verset + donne l'explication).
Pour l'"Étude biblique", fournis les questions et les réponses détaillées (invente-les en te basant sur le titre si tu n'as pas le texte du paragraphe).`;

  generateContent = generateContent.substring(0, startIdx) + newMinistryPrompt + generateContent.substring(endIdx);
  fs.writeFileSync('api/generate-content.js', generateContent);
  console.log("Updated Ministry prompt.");
} else {
  console.log("Could not find Ministry block");
}
