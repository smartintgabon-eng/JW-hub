import fs from 'fs';
let content = fs.readFileSync('server.ts', 'utf8');

content = content.replace(
  `const __filename = typeof __filename !== 'undefined' ? __filename : fileURLToPath(import.meta.url);
const __dirname = typeof __dirname !== 'undefined' ? __dirname : path.dirname(__filename);`,
  `const isESM = typeof import.meta !== 'undefined' && import.meta.url;
const currentFileName = isESM ? fileURLToPath(import.meta.url) : __filename;
const currentDirName = isESM ? path.dirname(currentFileName) : __dirname;`
);
content = content.replace(/__dirname/g, 'currentDirName');
content = content.replace(/const currentDirName = isESM \? path\.dirname\(currentFileName\) : currentDirName;/g, 'const currentDirName = isESM ? path.dirname(currentFileName) : __dirname;');

fs.writeFileSync('server.ts', content);
