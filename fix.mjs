import fs from 'fs';
let content = fs.readFileSync('api/search-content.js', 'utf8');
content = content.replace("config.tools = [{ googleSearch: {} }];", "// config.tools = [{ googleSearch: {} }]; // Tool use with a response mime type: application/json is unsupported");
fs.writeFileSync('api/search-content.js', content);
