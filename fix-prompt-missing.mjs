import fs from 'fs';
let content = fs.readFileSync('api/generate-content.js', 'utf8');

// make sure formatting instructions are absolutely strict in both models
content = content.replace(/Format Markdown strict requis\.\\`;/g, `Format Markdown strict requis.
RAPPEL IMPORTANT : Le texte que tu vas générer doit OBLIGATOIREMENT être découpé en respectant les 3 grandes parties (1. JOYAUX DE LA PAROLE DE DIEU, 2. APPLIQUE-TOI AU MINISTÈRE, 3. VIE CHRÉTIENNE) du cahier, de manière propre et structurée.\`;`);

fs.writeFileSync('api/generate-content.js', content);
