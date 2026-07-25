import fs from 'fs';
let content = fs.readFileSync('src/services/geminiFrontend.ts', 'utf8');
content = content.replace(/const key = \(process\.env as any\)\.GEMINI_API_KEY \|\| \(import\.meta as any\)\.env\.VITE_GEMINI_API_KEY \|\| "";/g, 
`const key = (process.env as any).GEMINI_API_KEY || (import.meta as any).env.VITE_GEMINI_API_KEY || (import.meta as any).env.VITE_GEMINI || "";`);
fs.writeFileSync('src/services/geminiFrontend.ts', content);
