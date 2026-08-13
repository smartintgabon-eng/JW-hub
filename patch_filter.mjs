import fs from 'fs';

function patchFile(filename) {
    if (!fs.existsSync(filename)) return;
    let content = fs.readFileSync(filename, 'utf8');

    const oldFilter = `!url.endsWith('/lp-f') && !url.endsWith('jw.org') && !url.endsWith('jw.org/') && !url.includes('/rechercher/')`;
    const newFilter = `!url.includes('/wol/h/') && !url.endsWith('jw.org') && !url.endsWith('jw.org/') && !url.includes('/rechercher/')`;
    content = content.replace(oldFilter, newFilter);

    fs.writeFileSync(filename, content);
    console.log(`Patched ${filename}`);
}

patchFile('api/search-content.js');
patchFile('api/generate-content.js');
