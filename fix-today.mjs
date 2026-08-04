import fs from 'fs';
let content = fs.readFileSync('api/generate-content.js', 'utf8');
content = content.replace(/const today = new Date\(\)\.toLocaleDateString.*?\n/, "");
fs.writeFileSync('api/generate-content.js', content);
