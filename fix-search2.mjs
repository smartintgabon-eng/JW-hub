import fs from 'fs';
let content = fs.readFileSync('api/search-content.js', 'utf8');

// Pass imageUrl directly to AI
content = content.replace(
  'Contexte extrait : "${scrapedContent.substring(0, 4000)}..."',
  'Contexte extrait : "${scrapedContent.substring(0, 4000)}..."\n      Image URL trouvée par le scraper : "${metadata.imageUrl || \'\'}"'
);

// Instruct AI to use it
content = content.replace(
  '- previewImage: URL de l\'image (utilise [IMAGE_URL: ...] si présent dans le contexte)',
  '- previewImage: URL de l\'image (utilise EXACTEMENT l\'"Image URL trouvée par le scraper" ci-dessus)'
);

fs.writeFileSync('api/search-content.js', content);
