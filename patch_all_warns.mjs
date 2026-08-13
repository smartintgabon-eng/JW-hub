import fs from 'fs';

function patchFile(filename) {
    if (!fs.existsSync(filename)) return;
    let content = fs.readFileSync(filename, 'utf8');

    content = content.replace(/console\.warn/g, 'console.log');
    content = content.replace(/console\.error/g, 'console.log');

    fs.writeFileSync(filename, content);
    console.log(`Patched ${filename}`);
}

patchFile('api/search-content.js');
patchFile('api/generate-content.js');
