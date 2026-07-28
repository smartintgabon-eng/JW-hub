import fs from 'fs';
let content = fs.readFileSync('api/generate-content.js', 'utf8');

const newLoop = `let firstChunkSent = false;
  for await (const chunk of stream) {
    if (!firstChunkSent) {
      if (typeof scrapedContent !== 'undefined' && scrapedContent && scrapedContent.includes('[IMAGE_URL: ')) {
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

// Add the image instruction back
const instructionToAdd = "5. SI LE TEXTE SCRAPPÉ CONTIENT LA BALISE [IMAGE_URL: url], TU DOIS ABSOLUMENT AFFICHER CETTE IMAGE au tout début de ton texte (juste après la date) en utilisant le Markdown : ![Image de l'article](url).\n";

// We can just add it before "6. OBLIGATION DE MISE EN FORME"
content = content.replace(/4\. OBLIGATION DE MISE EN FORME ET DE STRUCTURE/g, instructionToAdd + '6. OBLIGATION DE MISE EN FORME ET DE STRUCTURE');
// Wait, I might mess up the numbers. Let's just append it to the general instructions.
fs.writeFileSync('api/generate-content.js', content);
