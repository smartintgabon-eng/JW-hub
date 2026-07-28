import fs from 'fs';
let content = fs.readFileSync('api/generate-content.js', 'utf8');

const oldLoop = `for await (const chunk of stream) {
    const text = chunk.text;
    if (text) {
      res.write(text);
    }
  }`;
  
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

content = content.replace(oldLoop, newLoop);
fs.writeFileSync('api/generate-content.js', content);
