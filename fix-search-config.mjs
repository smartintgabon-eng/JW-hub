import fs from 'fs';
let content = fs.readFileSync('api/search-content.js', 'utf8');
content = content.replace("const config = (urlsToScrape && urlsToScrape.length === 0) ? { tools: [{ googleSearch: {} }] } : {};", "const config = (!scrapedContent) ? { tools: [{ googleSearch: {} }] } : {};");
fs.writeFileSync('api/search-content.js', content);
