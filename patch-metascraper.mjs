import fs from 'fs';
let content = fs.readFileSync('api/generate-content.js', 'utf8');

content = content.replace(/import metascraper from 'metascraper';/g, '');
content = content.replace(/import metascraperImage from 'metascraper-image';/g, '');
content = content.replace(/import metascraperTitle from 'metascraper-title';/g, '');
content = content.replace(/import metascraperDescription from 'metascraper-description';/g, '');
content = content.replace(/import metascraperUrl from 'metascraper-url';/g, '');

content = content.replace(/const scraper = metascraper\(\[\s+metascraperImage\(\),\s+metascraperTitle\(\),\s+metascraperDescription\(\),\s+metascraperUrl\(\)\s+\]\);/g, '');

content = content.replace(/const meta = await scraper\({ html, url }\);/g, `const $meta = cheerio.load(html);
                 const meta = {
                   title: $meta('meta[property="og:title"]').attr('content') || $meta('title').text(),
                   description: $meta('meta[property="og:description"]').attr('content') || $meta('meta[name="description"]').attr('content'),
                   image: $meta('meta[property="og:image"]').attr('content'),
                   url: url
                 };`);
                 
fs.writeFileSync('api/generate-content.js', content);
console.log("Patched metascraper");
