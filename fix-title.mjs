import fs from 'fs';
let content = fs.readFileSync('api/generate-content.js', 'utf8');
content = content.replace(
  'const themeTitle = input || theme || "Analyse";',
  'let themeTitle = theme || (type === "MINISTRY" ? "Cahier de Réunion" : input || "Analyse");\n    if (type === "MINISTRY" && !theme) { themeTitle = "Cahier de Réunion"; }'
);
fs.writeFileSync('api/generate-content.js', content);
