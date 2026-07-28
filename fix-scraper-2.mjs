import fs from 'fs';
let content = fs.readFileSync('api/search-content.js', 'utf8');

// Fix JW specific scraping duplication
content = content.replace(
  "jwContentNodes.find('p').each((index, element) => {",
  "jwContentNodes.first().find('p').each((index, element) => {"
);

fs.writeFileSync('api/search-content.js', content);
