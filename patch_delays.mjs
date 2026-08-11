import fs from 'fs';

function patchFile(filename) {
    if (!fs.existsSync(filename)) return;
    let content = fs.readFileSync(filename, 'utf8');

    const searchStr = `                            const subPromises = uniqueSubLinks.map(async (subUrl) => {
                                try {
                                    // Timeout augmenté pour laisser le temps de scraper les longs articles
                                    const res = await scraperAxios.get(subUrl, { timeout: 20000 });
                                    if (res.status === 200) {
                                        const $sub = cheerio.load(res.data);
                                        $sub('script, style, nav, footer, header, aside, .navigation').remove();
                                        const subNodes = $sub('#articleArticle, .syn-body, article, main');
                                        if (subNodes.length > 0) {
                                            let sText = convert(subNodes.html() || "", {
                                                wordwrap: false,
                                                selectors: [
                                                    { selector: 'img', format: 'skip' },
                                                    { selector: 'a', options: { ignoreHref: true } }
                                                ]
                                            });
                                            return \`\\n\\n--- DOCUMENT ASSOCIÉ / SOUS-LIEN : \${$sub('title').text()} ---\\n\${sText.trim()}\`;
                                        }
                                    }
                                } catch (e) {
                                    console.warn("Erreur sous-lien:", subUrl, e.message);
                                }
                                return "";
                            });
                            // Parallélisation du scraping des sous-liens
                            const subResults = await Promise.all(subPromises);
                            subLinksText = subResults.join('');`;

    const replacementStr = `                            const subResults = [];
                            for (const subUrl of uniqueSubLinks) {
                                try {
                                    const res = await scraperAxios.get(subUrl, { timeout: 20000 });
                                    if (res.status === 200) {
                                        const $sub = cheerio.load(res.data);
                                        $sub('script, style, nav, footer, header, aside, .navigation').remove();
                                        const subNodes = $sub('#articleArticle, .syn-body, article, main');
                                        if (subNodes.length > 0) {
                                            let sText = convert(subNodes.html() || "", {
                                                wordwrap: false,
                                                selectors: [
                                                    { selector: 'img', format: 'skip' },
                                                    { selector: 'a', options: { ignoreHref: true } }
                                                ]
                                            });
                                            subResults.push(\`\\n\\n--- DOCUMENT ASSOCIÉ / SOUS-LIEN : \${$sub('title').text()} ---\\n\${sText.trim()}\`);
                                        }
                                    }
                                } catch (e) {
                                    console.warn("Erreur sous-lien:", subUrl, e.message);
                                }
                                // Pause de 500ms entre chaque requête pour simuler un comportement humain et éviter le Rate Limiting
                                await new Promise(resolve => setTimeout(resolve, 500));
                            }
                            subLinksText = subResults.join('');`;

    if (content.includes(searchStr)) {
        content = content.replace(searchStr, replacementStr);
        fs.writeFileSync(filename, content);
        console.log(`Patched ${filename}`);
    } else {
        console.log(`Search string not found in ${filename}`);
    }
}

patchFile('api/generate-content.js');
patchFile('api/search-content.js');
