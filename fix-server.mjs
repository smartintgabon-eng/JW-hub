import fs from 'fs';
let content = fs.readFileSync('server.ts', 'utf8');
content = content.replace(/\/\/ Adapter to convert Express req to Web Request[\s\S]*?async function startServer\(\) \{/g, 'async function startServer() {');
fs.writeFileSync('server.ts', content);
