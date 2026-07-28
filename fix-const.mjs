import fs from 'fs';
let content = fs.readFileSync('api/search-content.js', 'utf8');

content = content.replace(
  'const { questionOrSubject, settings, confirmMode, contentOptions } = body;',
  'let { questionOrSubject, settings, confirmMode, contentOptions } = body;'
);

content = content.replace(
  'const { questionOrSubject, settings, confirmMode, contentOptions } = req.body;',
  'let { questionOrSubject, settings, confirmMode, contentOptions } = req.body;'
);

fs.writeFileSync('api/search-content.js', content);
