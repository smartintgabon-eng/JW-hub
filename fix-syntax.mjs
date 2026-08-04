import fs from 'fs';
let content = fs.readFileSync('api/generate-content.js', 'utf8');

content = content.replace(/\\\`Références articles: /g, "'Références articles: ");
content = content.replace(/\}\\\`/g, "}'");

fs.writeFileSync('api/generate-content.js', content);
