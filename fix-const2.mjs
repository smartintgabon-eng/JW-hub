import fs from 'fs';
let content = fs.readFileSync('api/search-content.js', 'utf8');

content = content.replace(
  'const { questionOrSubject, settings, confirmMode, contentOptions, part } = body;',
  'let { questionOrSubject, settings, confirmMode, contentOptions, part } = body;'
);

fs.writeFileSync('api/search-content.js', content);
