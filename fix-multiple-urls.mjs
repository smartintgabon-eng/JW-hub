import fs from 'fs';
let content = fs.readFileSync('api/generate-content.js', 'utf8');

content = content.replace("const urlMatch = contentString && !isManualText ? contentString.match(/https?:\\/\\/[^\\s]+/) : null;", "const urlMatch = contentString && !isManualText ? contentString.match(/https?:\\/\\/[^\\s]+/g) : null;");

content = content.replace("if (urlMatch) {\n            urlsToScrape.push(urlMatch[0]);\n        }", "if (urlMatch) {\n            urlsToScrape.push(...urlMatch);\n        }");

fs.writeFileSync('api/generate-content.js', content);
