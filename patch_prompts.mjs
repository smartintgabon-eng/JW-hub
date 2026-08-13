import fs from 'fs';

function patchFile(filename) {
    if (!fs.existsSync(filename)) return;
    let content = fs.readFileSync(filename, 'utf8');

    // For search-content.js
    content = content.replace(
        /const searchPromptWol = `Recherche sur Google l'article le plus pertinent sur le site https:\/\/wol\.jw\.org\/fr\/wol\/h\/r30\/lp-f pour le sujet : "\$\{questionOrSubject\}" en langue "\$\{userLanguage\}"\.`;/g,
        "const searchPromptWol = `Recherche sur Google l'article le plus pertinent (utilise \\\"site:wol.jw.org\\\") pour le sujet : \\\"\${questionOrSubject}\\\" en langue \\\"\${userLanguage}\\\".`;"
    );
    content = content.replace(
        /const searchPromptJw = `Recherche sur Google l'article le plus pertinent sur le site https:\/\/www\.jw\.org\/fr\/rechercher\/\?q= pour le sujet : "\$\{questionOrSubject\}" en langue "\$\{userLanguage\}"\.`;/g,
        "const searchPromptJw = `Recherche sur Google l'article le plus pertinent (utilise \\\"site:jw.org\\\") pour le sujet : \\\"\${questionOrSubject}\\\" en langue \\\"\${userLanguage}\\\".`;"
    );

    // For generate-content.js
    content = content.replace(
        /const searchPromptWol = `Recherche sur Google l'article le plus pertinent sur le site https:\/\/wol\.jw\.org\/fr\/wol\/h\/r30\/lp-f pour le sujet : "\$\{input \|\| theme\}" en langue "\$\{userLanguage\}"\.`;/g,
        "const searchPromptWol = `Recherche sur Google l'article le plus pertinent (utilise \\\"site:wol.jw.org\\\") pour le sujet : \\\"\${input || theme}\\\" en langue \\\"\${userLanguage}\\\".`;"
    );
    content = content.replace(
        /const searchPromptJw = `Recherche sur Google l'article le plus pertinent sur le site https:\/\/www\.jw\.org\/fr\/rechercher\/\?q= pour le sujet : "\$\{input \|\| theme\}" en langue "\$\{userLanguage\}"\.`;/g,
        "const searchPromptJw = `Recherche sur Google l'article le plus pertinent (utilise \\\"site:jw.org\\\") pour le sujet : \\\"\${input || theme}\\\" en langue \\\"\${userLanguage}\\\".`;"
    );
    
    // Adding extra protection in URLs to scrape to filter out generic homepages that cause 404 / are useless
    const filterString = `urlsToScrape = [...new Set([...wolUrls, ...jwUrls].filter(url => url && (url.includes('jw.org') || url.includes('wol.jw.org'))))];`;
    const newFilterString = `urlsToScrape = [...new Set([...wolUrls, ...jwUrls].filter(url => url && (url.includes('jw.org') || url.includes('wol.jw.org')) && !url.endsWith('/lp-f') && !url.endsWith('jw.org') && !url.endsWith('jw.org/') && !url.includes('/rechercher/')))];`;
    content = content.replace(filterString, newFilterString);

    fs.writeFileSync(filename, content);
    console.log(`Patched ${filename}`);
}

patchFile('api/search-content.js');
patchFile('api/generate-content.js');
