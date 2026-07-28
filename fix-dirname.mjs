import fs from 'fs';
let content = fs.readFileSync('server.ts', 'utf8');

content = content.replace(
  'const __filename = fileURLToPath(import.meta.url);\nconst __dirname = path.dirname(__filename);',
  `const __filename = typeof __filename !== 'undefined' ? __filename : fileURLToPath(import.meta.url);
const __dirname = typeof __dirname !== 'undefined' ? __dirname : path.dirname(__filename);`
);

fs.writeFileSync('server.ts', content);
