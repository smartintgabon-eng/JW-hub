import fs from 'fs';
let contentGenerate = fs.readFileSync('api/generate-content.js', 'utf8');
contentGenerate = contentGenerate.replace(/contents: prompt, config,\n        config/g, 'contents: prompt,\n        config');
contentGenerate = contentGenerate.replace(/contents: prompt, config\n      }\)/g, 'contents: prompt,\n        config\n      })');
fs.writeFileSync('api/generate-content.js', contentGenerate);

let contentSearch = fs.readFileSync('api/search-content.js', 'utf8');
contentSearch = contentSearch.replace(/contents: prompt, config,\n        config/g, 'contents: prompt,\n        config');
contentSearch = contentSearch.replace(/contents: prompt, config\n      }\)/g, 'contents: prompt,\n        config\n      })');
fs.writeFileSync('api/search-content.js', contentSearch);
