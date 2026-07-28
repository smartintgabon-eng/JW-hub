import fs from 'fs';
let content = fs.readFileSync('api/generate-content.js', 'utf8');

const oldUrlsLogic = `        if (urlMatch) {
            urlsToScrape.push(urlMatch[0]);
        } else if (articleReferences && articleReferences.length > 0) {
            urlsToScrape.push(articleReferences[0]);
        } else {`;
        
const newUrlsLogic = `        if (urlMatch) {
            urlsToScrape.push(urlMatch[0]);
        }
        if (articleReferences && articleReferences.length > 0) {
            urlsToScrape.push(...articleReferences);
        }
        
        // Remove duplicates
        urlsToScrape = [...new Set(urlsToScrape)];
        
        if (urlsToScrape.length === 0) {`;

content = content.replace(oldUrlsLogic, newUrlsLogic);
fs.writeFileSync('api/generate-content.js', content);
