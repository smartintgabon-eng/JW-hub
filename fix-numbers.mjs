import fs from 'fs';
let content = fs.readFileSync('api/generate-content.js', 'utf8');
content = content.replace("2. S'il s'agit d'une étude avec des paragraphes et des questions (soit entre les paragraphes, soit à la fin comme pour l'Étude biblique de l'assemblée), TU DOIS ABSOLUMENT TROUVER TOUTES LES QUESTIONS ET Y RÉPONDRE.\n2. Utilise le contexte scrappé", "2. S'il s'agit d'une étude avec des paragraphes et des questions (soit entre les paragraphes, soit à la fin comme pour l'Étude biblique de l'assemblée), TU DOIS ABSOLUMENT TROUVER TOUTES LES QUESTIONS ET Y RÉPONDRE.\n3. Utilise le contexte scrappé");
fs.writeFileSync('api/generate-content.js', content);
