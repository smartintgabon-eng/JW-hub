import fs from 'fs';
let content = fs.readFileSync('api/search-content.js', 'utf8');

// Fix image extraction logic
content = content.replace(
  'let firstImage = meta.image || "";',
  `let firstImage = meta.image || "";
              if (!firstImage) {
                firstImage = $('meta[property="og:image"]').attr('content') || "";
              }`
);

// Fix title extraction logic
content = content.replace(
  'if (!extractedTitle) extractedTitle = meta.title || "";',
  'if (!extractedTitle) extractedTitle = meta.title || $(' + "'title'" + ').text() || "";'
);

fs.writeFileSync('api/search-content.js', content);
