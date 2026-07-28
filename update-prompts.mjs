import fs from 'fs';

// 1. Update api/search-content.js
let searchContent = fs.readFileSync('api/search-content.js', 'utf8');

searchContent = searchContent.replace(
  '- keyVerse: Le verset clé (ex: "Psaume 119:105")',
  '- keyVerse: Le verset clé PRINCIPAL mis en avant dans l\'article (s\'il n\'y en a pas d\'évident, cherche le verset thème ou le premier verset cité. ex: "Proverbes 14:15")'
);

searchContent = searchContent.replace(
  '- previewImage: URL de l\'image (utilise EXACTEMENT l\'"Image URL trouvée par le scraper" ci-dessus)',
  '- previewImage: L\'URL de l\'image (utilise EXACTEMENT l\'"Image URL trouvée par le scraper" ci-dessus sans rajouter de texte autour)'
);

fs.writeFileSync('api/search-content.js', searchContent);

// 2. Update api/generate-content.js
let generateContent = fs.readFileSync('api/generate-content.js', 'utf8');

generateContent = generateContent.replace(
  'Format Markdown strict requis pour la hiérarchie et la lisibilité.',
  'Format Markdown strict requis pour la hiérarchie et la lisibilité. N\'UTILISE AUCUNE BALISE HTML (pas de <b>, <i>, <ul>, etc.), UNIQUEMENT DU MARKDOWN STANDARD.'
);

fs.writeFileSync('api/generate-content.js', generateContent);
