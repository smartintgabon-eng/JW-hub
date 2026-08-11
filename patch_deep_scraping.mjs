import fs from 'fs';

function patchFile(filename) {
    if (!fs.existsSync(filename)) return;
    let content = fs.readFileSync(filename, 'utf8');

    content = content.replace(
        "const uniqueSubLinks = [...new Set(subLinks)].slice(0, 25);",
        "const isDeepScraping = body.contentOptions?.deepScraping || body.deepScraping || false;\n                     const limit = isDeepScraping ? 25 : 5;\n                     const uniqueSubLinks = [...new Set(subLinks)].slice(0, limit);"
    );

    fs.writeFileSync(filename, content);
    console.log(`Patched ${filename}`);
}

patchFile('api/generate-content.js');
patchFile('api/search-content.js');
