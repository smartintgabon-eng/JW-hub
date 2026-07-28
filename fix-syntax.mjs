import fs from 'fs';
for (const file of ['api/search-content.js', 'api/generate-content.js']) {
  let content = fs.readFileSync(file, 'utf8');
  content = content.replace(/\)\),/g, '),');
  content = content.replace(/\)\)\s*\n/g, ')\n');
  fs.writeFileSync(file, content);
}
