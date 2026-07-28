import fs from 'fs';
let content = fs.readFileSync('api/search-content.js', 'utf8');

content = content.replace(
  'const isDirectUrl = questionOrSubject && questionOrSubject.match(/^https?:\\/\\//);',
  'const isDirectUrl = questionOrSubject && (questionOrSubject.match(/^https?:\\/\\//) || questionOrSubject.trim().startsWith("jw.org") || questionOrSubject.trim().startsWith("wol.jw.org"));\n    if (isDirectUrl && !questionOrSubject.startsWith("http")) {\n      questionOrSubject = "https://" + questionOrSubject.trim();\n    }'
);

fs.writeFileSync('api/search-content.js', content);
