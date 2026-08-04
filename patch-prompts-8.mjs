import fs from 'fs';
let content = fs.readFileSync('api/generate-content.js', 'utf8');

content = content.replace(/\$\{articleReferences && articleReferences\.length > 0 \? \\\`Références articles: \$\{articleReferences\.join\(', '\)\}\\\` : ''\}/g, "\${articleReferences && articleReferences.length > 0 ? 'Références articles: ' + articleReferences.join(', ') : ''}");

fs.writeFileSync('api/generate-content.js', content);
console.log('Prompts patched');
