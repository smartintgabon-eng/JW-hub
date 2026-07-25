import fs from 'fs';

// Fix generate-content.js
let genContent = fs.readFileSync('api/generate-content.js', 'utf8');
genContent = genContent.replace(/const encoder = new TextEncoder\(\);\s*/g, '');
fs.writeFileSync('api/generate-content.js', genContent);

// Fix server.ts
let serverContent = fs.readFileSync('server.ts', 'utf8');
serverContent = serverContent.replace(/function createWebRequest[\s\S]*?\}\s*async function handleWebResponse[\s\S]*?\}\s*const app = express\(\);/g, 'const app = express();');
fs.writeFileSync('server.ts', serverContent);

// delete fix-api.js
if (fs.existsSync('fix-api.js')) fs.unlinkSync('fix-api.js');
