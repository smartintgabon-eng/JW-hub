import fs from 'fs';

let content = fs.readFileSync('api/generate-content.js', 'utf8');

const elseStart = "} else {";
const elseEnd = "prompt += `\\n\\nIMPORTANT";

const newElse = `} else {
        prompt = \`Analyse et explication structurée.
Contenu: "\${contentString}"
Prefs: \${userPreferences}
Langue: \${userLanguage}
CONTEXTE SCRAPPÉ (si dispo): "\${scrapedContent}"

INSTRUCTIONS :
1. Utilise le contenu scrappé ci-dessus comme source principale.
2. N'inclus aucune phrase d'introduction ou de métadiscours. Ne montre pas ton processus de réflexion. NE METS PAS DE TITRE H1 ET DE DATE TOUT EN HAUT. Commence directement par le contenu utile.
3. Si le contexte est vide, ignore le scraping et utilise UNIQUEMENT le contenu brut fourni.
4. SI LE TEXTE CONTIENT LA BALISE [IMAGE_URL: url], AFFICHE CETTE IMAGE au tout début de ton texte en utilisant le Markdown : ![Image de l'article](url).
5. ATTENTION AUX QUESTIONS : S'il y a des questions dans le texte, TU DOIS LES TROUVER ET Y RÉPONDRE spécifiquement.
6. OBLIGATION DE MISE EN FORME ET DE STRUCTURE :
   - Sous chaque idée principale ou question, utilise une liste sans puces avec EXACTEMENT ces trois catégories (en gras) :
     **Réponses (Informations Clés)** : Trouve la réponse directe, exacte. (Toute cette réponse en italique).
     **Commentaires** : Explique l'idée simplement.
     **Applications** : Explique concrètement comment cette vérité s'applique.
7. Format Markdown strict requis. N'UTILISE AUCUNE BALISE HTML.\`;
    }
    
    `;

const startIdx = content.indexOf(elseStart);
const endIdx = content.indexOf(elseEnd);

if (startIdx !== -1 && endIdx !== -1) {
    content = content.substring(0, startIdx) + newElse + content.substring(endIdx);
    fs.writeFileSync('api/generate-content.js', content);
    console.log("Else prompt updated successfully.");
} else {
    console.log("Failed to find else block indices.");
}
