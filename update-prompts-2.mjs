import fs from 'fs';

let generateContent = fs.readFileSync('api/generate-content.js', 'utf8');

generateContent = generateContent.replace(
  'Tu dois TOUJOURS structurer ta réponse en Markdown avec les 3 sections suivantes exactes :',
  'Tu dois TOUJOURS structurer ta réponse en Markdown STANDARD (SANS AUCUNE BALISE HTML) avec les 3 sections suivantes exactes :'
);

generateContent = generateContent.replace(
  'Format Markdown strict requis.',
  'Format Markdown strict requis. N\'UTILISE AUCUNE BALISE HTML.'
);

fs.writeFileSync('api/generate-content.js', generateContent);
