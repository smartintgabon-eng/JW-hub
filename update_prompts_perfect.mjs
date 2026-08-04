import fs from 'fs';

let content = fs.readFileSync('api/generate-content.js', 'utf8');

// 1. Remove all instances of "OBLIGATOIRE : Commence TOUJOURS ta réponse par un UNIQUE grand titre..."
const titleRegex = /OBLIGATOIRE : Commence TOUJOURS ta réponse par un UNIQUE grand titre.*?N'écris ce titre et cette date qu'UNE SEULE FOIS au tout début\./g;
content = content.replace(titleRegex, "");

// Also remove it from the instruction lists
const instructionTitleRegex = /4\. OBLIGATOIRE : Commence TOUJOURS ta réponse par un UNIQUE grand titre.*?N'écris ce titre et cette date qu'UNE SEULE FOIS au tout début\./g;
content = content.replace(instructionTitleRegex, "");

fs.writeFileSync('api/generate-content.js', content);
