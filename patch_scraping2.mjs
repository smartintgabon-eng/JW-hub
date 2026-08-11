import fs from 'fs';

function patchFile(filename) {
    if (!fs.existsSync(filename)) return;
    let content = fs.readFileSync(filename, 'utf8');

    // 1. Increase substring limit
    content = content.replace(/\.substring\(0, 150000\)/g, '.substring(0, 300000)');

    // 2. Replace targeted extraction
    const targetExtractionStart = content.indexOf('// Targeted extraction for jw.org/wol.jw.org articles');
    const fallbackStart = content.indexOf('// Fallback to standard extraction');

    if (targetExtractionStart !== -1 && fallbackStart !== -1) {
        const replacement = `// Targeted extraction for jw.org/wol.jw.org articles
                 $('script, style, nav, footer, header, aside, .navigation, .site-header, .site-footer, .advertisement, .share-options').remove();
                 
                 let articleContent = '';
                 const jwContentNodes = $('#articleArticle, .syn-body');
                 let subLinksText = '';
                 
                 if (jwContentNodes.length > 0) {
                     // Extraire les sous-liens pour le cahier de réunion et références
                     const subLinks = [];
                     jwContentNodes.find('a').each((i, el) => {
                         let href = $(el).attr('href');
                         if (href && (href.includes('/wol/') || href.includes('/jw/') || href.includes('/fr/'))) {
                             if (href.startsWith('/')) href = new URL(href, url).href;
                             if (href.split('#')[0] !== url.split('#')[0]) {
                                 subLinks.push(href);
                             }
                         }
                     });
                     
                     // Augmentation de la limite à 25 sous-liens pour assurer une capture complète
                     const uniqueSubLinks = [...new Set(subLinks)].slice(0, 25); 
                     
                     if (uniqueSubLinks.length > 0) {
                        try {
                            const subPromises = uniqueSubLinks.map(async (subUrl) => {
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
                            subLinksText = subResults.join('');
                        } catch(e) {
                            console.warn("Erreur globale sous-liens:", e.message);
                        }
                     }

                     articleContent = convert(jwContentNodes.html() || "", {
                       wordwrap: false,
                       selectors: [
                         { selector: 'img', format: 'skip' },
                         { selector: 'a', options: { ignoreHref: true } }
                       ]
                     });
                 }
                 
                 let text = articleContent.trim();
                 if (subLinksText) {
                     text += "\\n\\n" + subLinksText;
                 }
                 
                 let imageUrl = meta.image || "";
                 if (!imageUrl) {
                   const rootForImg = jwContentNodes.length > 0 ? jwContentNodes : $('article, main, #article, body');
                   const img = rootForImg.find('img').first();
                   if (img.length) {
                     const src = img.attr('src');
                     if (src) {
                       imageUrl = src.startsWith('http') ? src : new URL(src, url).href;
                     }
                   }
                 }
                 
                 `;
        content = content.slice(0, targetExtractionStart) + replacement + content.slice(fallbackStart);
    }
    
    fs.writeFileSync(filename, content);
    console.log(`Patched ${filename}`);
}

patchFile('api/generate-content.js');
patchFile('api/search-content.js');
