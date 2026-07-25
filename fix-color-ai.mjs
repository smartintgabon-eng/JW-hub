import fs from 'fs';
let content = fs.readFileSync('api/get-color.js', 'utf8');

content = content.replace(/const candidates = \[\s*process\.env\.GEMINI_API_KEY,\s*process\.env\.VITE_GEMINI_API_KEY,\s*process\.env\.REACT_APP_GEMINI_API_KEY,\s*process\.env\.GOOGLE_API_KEY,\s*process\.env\.API_KEY\s*\];/, 
`const candidates = [
    process.env.VITE_GEMINI_API_KEY,
    process.env.VITE_GEMINI,
    process.env.GEMINI_API_KEY,
    process.env.REACT_APP_GEMINI_API_KEY,
    process.env.GOOGLE_API_KEY,
    process.env.API_KEY
  ];`);

fs.writeFileSync('api/get-color.js', content);
