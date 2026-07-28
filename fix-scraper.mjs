import fs from 'fs';
let content = fs.readFileSync('api/search-content.js', 'utf8');

// Fix JW specific scraping
content = content.replace(
  "const jwContentNodes = $('#articleArticle, .syn-body');",
  "const jwContentNodes = $('.docSubContent, #article, main');"
);

fs.writeFileSync('api/search-content.js', content);
