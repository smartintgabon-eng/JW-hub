import fs from 'fs';
let content = fs.readFileSync('api/search-content.js', 'utf8');

content = content.replace("4. OBLIGATOIRE : Commence TOUJOURS ta réponse par un UNIQUE grand titre (H1) reprenant le thème exact : \"# ${themeTitle}\", suivi immédiatement sur la ligne suivante de la date du jour en italique : \"*${today}*\". N'écris ce titre et cette date qu'UNE SEULE FOIS au tout début.\n        \n    ${contentInclusionInstructions}\n    \n    ATTENTION AUX QUESTIONS :", "4. OBLIGATOIRE : Commence TOUJOURS ta réponse par un UNIQUE grand titre (H1) reprenant le thème exact : \"# ${themeTitle}\", suivi immédiatement sur la ligne suivante de la date du jour en italique : \"*${today}*\". N'écris ce titre et cette date qu'UNE SEULE FOIS au tout début.\n    5. SI LE TEXTE SCRAPPÉ CONTIENT LA BALISE [IMAGE_URL: url], TU DOIS ABSOLUMENT AFFICHER CETTE IMAGE au tout début de ton texte (juste après la date) en utilisant le Markdown : ![Image de l'article](url).\n        \n    ${contentInclusionInstructions}\n    \n    ATTENTION AUX QUESTIONS :");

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
      
const oldLoop = `for await (const chunk of stream) {
        const text = chunk.text;
        if (text) {
          res.write(text);
        }
      }`;

content = content.replace(newLoop, oldLoop);

fs.writeFileSync('api/search-content.js', content);
