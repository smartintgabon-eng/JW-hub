import fs from 'fs';

let content = fs.readFileSync('api/generate-content.js', 'utf8');

const ministryStart = "INSTRUCTIONS CRUCIALES POUR LE FORMAT DU CAHIER DE RÉUNION :";
const ministryEnd = "si tu n'as pas le texte du paragraphe).";

let startIdx = content.indexOf(ministryStart);
let endIdx = content.indexOf(ministryEnd, startIdx);

if (startIdx !== -1 && endIdx !== -1) {
  // Check if there are other versions of the prompt string to clean up
  const endMarker = "`;";
  let promptEndIdx = content.indexOf(endMarker, startIdx);
  
  const newMinistryPrompt = `INSTRUCTIONS CRUCIALES POUR LE FORMAT DU CAHIER DE RÉUNION :
Tu dois ABSOLUMENT respecter et calquer l'architecture du programme qui t'est fourni dans "Contenu source" et formater ta réponse EXACTEMENT comme l'exemple ci-dessous.

RÈGLE D'OR : TU DOIS RÉDIGER LE TEXTE EXACT QUI SERA PRONONCÉ. NE FAIS SURTOUT PAS un résumé du programme.
- Pour les discours (partie 1), rédige le SCRIPT COMPLET ET DÉTAILLÉ.
- Pour les présentations (partie 2), rédige les dialogues complets.
- Pour les discussions (partie 3), ce n'est PAS un discours, c'est un frère qui pose des questions à l'assemblée (ex: "Discussion avec l'assemblée"). Fournis les questions et les réponses de l'assemblée.
- Pour l'Étude biblique de l'assemblée, fournis les questions exactes du livre et les réponses détaillées que l'assemblée donnera.

Tu dois TOUJOURS structurer ta réponse en Markdown STANDARD avec les 3 sections suivantes exactes et les numéros correspondants à l'article :

1. JOYAUX DE LA PAROLE DE DIEU
1. Titre du discours (10 min)
(Discours d'introduction)
[Rédige le discours complet ici]

2. Perles spirituelles (10 min)
[Question de l'article]
Réponse : [Réponse détaillée]
Quelles perles spirituelles avez-vous tirées de la lecture de la Bible de cette semaine ?
[Donne 2 ou 3 perles : sujet, verset, explication]

3. Lecture de la Bible (4 min)
[Indique le passage et un conseil]

2. APPLIQUE-TOI AU MINISTÈRE
4. [Titre de la présentation] (4 min)
(Exposé à deux personnes : Le Proclamateur et l'Interlocuteur)
Cadre : [Prédication de maison en maison, etc.]
Le Proclamateur : "..."
L'Interlocuteur : "..."

3. VIE CHRÉTIENNE
Cantique [Numéro]
[Numéro]. [Titre de la partie] (15 min)
(Discussion avec l'assemblée)
Introduction : [Texte d'intro]
Questions sur la vidéo ou le texte :
[Question 1]
Réponse : [Réponse]

[Numéro]. Étude biblique de l'assemblée (30 min)
(Examen du livre...)
[Question 1]
Réponse :
[Réponse détaillée, formatée avec des tirets ou paragraphes]

(FIN DE L'EXEMPLE, tu dois reproduire EXACTEMENT ce format, en utilisant les vrais titres, numéros et temps du programme fourni).`;

  content = content.substring(0, startIdx) + newMinistryPrompt + content.substring(promptEndIdx);
  fs.writeFileSync('api/generate-content.js', content);
  console.log("Ministry prompt replaced.");
} else {
  console.log("Could not find start or end index.");
}
