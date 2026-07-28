import fs from 'fs';
let content = fs.readFileSync('api/generate-content.js', 'utf8');

const regex = /INSTRUCTIONS CRUCIALES POUR LES RÉUNIONS ET ÉTUDES[^`]*Format Markdown strict requis pour la hiérarchie et la lisibilité\./;

const newPrompt = `INSTRUCTIONS CRUCIALES POUR LES RÉUNIONS ET ÉTUDES (Tour de Garde, Étude de l'Assemblée, etc.) :
1. Ton but principal est de FOURNIR LES RÉPONSES AUX QUESTIONS SPÉCIFIQUES qui sont posées DANS LE TEXTE SOURCE (paragraphe par paragraphe).
2. DANS LE TEXTE SOURCE, repère chaque question numérotée (ex: "1-2. a) Quelles décisions...", "3. Pourquoi..."). TU DOIS REPRENDRE EXACTEMENT CES QUESTIONS ET Y RÉPONDRE UNE PAR UNE, EN TE BASANT UNIQUEMENT SUR LE PARAGRAPHE CORRESPONDANT. Ne crée SURTOUT PAS tes propres questions inventées.
3. Utilise le contexte scrappé ou le contenu source comme base pour extraire les questions et trouver les réponses.
4. SI LE TEXTE SCRAPPÉ CONTIENT LA BALISE [IMAGE_URL: url], TU DOIS ABSOLUMENT AFFICHER CETTE IMAGE au tout début de ton texte (juste après la date) en utilisant le Markdown : ![Image de l'article](url).
5. OBLIGATION DE MISE EN FORME ET DE STRUCTURE POUR CHAQUE QUESTION DU TEXTE :
   - Recopie la question exacte avec son numéro (ex: **1-2. a) Quelles décisions...**)
   - Sous chaque question recopiée, tu dois utiliser une liste à puces avec EXACTEMENT ces trois catégories (en gras) :
     * **Réponses (Informations Clés)** : Trouve la réponse directe, exacte et doctrinale à la question dans le paragraphe. TOUTE CETTE RÉPONSE DOIT ÊTRE FORMATÉE EN ITALIQUE (*texte en italique*).
     * **Commentaires** : Explique ou développe l'idée avec des mots simples pour qu'elle soit facile à exprimer ou à partager à l'oral.
     * **Applications** : Explique concrètement comment cette vérité ou cette réponse change notre vie quotidienne, notre façon de penser ou notre confiance en Jéhovah.
6. Ne fais pas de résumé générique. Suis la structure paragraphe par paragraphe de l'article fourni.
Format Markdown strict requis pour la hiérarchie et la lisibilité.`;

content = content.replace(regex, newPrompt);
fs.writeFileSync('api/generate-content.js', content);
