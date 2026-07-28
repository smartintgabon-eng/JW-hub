import fs from 'fs';

for (const file of ['api/search-content.js', 'api/generate-content.js']) {
  let content = fs.readFileSync(file, 'utf8');

  // Remove the image generation instruction from the prompt since we inject it manually
  content = content.replace(/5\. SI LE TEXTE SCRAPPÉ CONTIENT LA BALISE \[IMAGE_URL: url\].*?\n/g, "");
  content = content.replace(/3\. SI LE TEXTE SCRAPPÉ CONTIENT LA BALISE \[IMAGE_URL: url\].*?\n/g, "");
  content = content.replace(/SI LE TEXTE SCRAPPÉ CONTIENT LA BALISE \[IMAGE_URL: url\], affiche cette image juste avant "## 1. JOYAUX DE LA PAROLE DE DIEU".\n/g, "");
  
  // Also adjust the instruction numbers (approximate, Gemini is smart enough if numbers skip)

  // Replace the stream loop
  const oldLoop = `for await (const chunk of stream) {
        const text = chunk.text;
        if (text) {
          res.write(text);
        }
      }`;
      
  const newLoop = `let firstChunkSent = false;
      for await (const chunk of stream) {
        if (!firstChunkSent) {
          // If metadata is available, inject image at the top
          if (typeof metadata !== 'undefined' && metadata && metadata.imageUrl) {
            res.write(\`![Image de l'article](\${metadata.imageUrl})\\n\\n\`);
          } else if (typeof scrapedContent !== 'undefined' && scrapedContent && scrapedContent.includes('[IMAGE_URL: ')) {
             const imgMatch = scrapedContent.match(/\\[IMAGE_URL: (.*?)\\]/);
             if (imgMatch && imgMatch[1]) {
                res.write(\`![Image de l'article](\${imgMatch[1]})\\n\\n\`);
             }
          }
          firstChunkSent = true;
        }
        const text = chunk.text;
        if (text) {
          res.write(text);
        }
      }`;
      
  content = content.replace(oldLoop, newLoop);
  
  // For api/generate-content.js, there is no `metadata` defined globally before stream, only `scrapedContent`. The logic above handles it via scrapedContent check.
  
  // For the prompt about Etude Biblique de l'Assemblée
  const newInstructions = `INSTRUCTIONS CRUCIALES POUR LES RÉUNIONS ET ÉTUDES (Tour de Garde, Étude de l'Assemblée, etc.) :
1. Ton but principal est de FOURNIR LES RÉPONSES AUX QUESTIONS posées dans le texte source. Ne te contente SURTOUT PAS de répéter le texte.
2. S'il s'agit d'une étude avec des paragraphes et des questions (soit entre les paragraphes, soit à la fin comme pour l'Étude biblique de l'assemblée), TU DOIS ABSOLUMENT TROUVER TOUTES LES QUESTIONS ET Y RÉPONDRE.`;

  content = content.replace(/INSTRUCTIONS CRUCIALES :\n1\. Ton but principal est de FOURNIR LES RÉPONSES AUX QUESTIONS posées dans le texte source\. Ne te contente SURTOUT PAS de répéter le texte\./g, newInstructions);
  
  fs.writeFileSync(file, content);
}
