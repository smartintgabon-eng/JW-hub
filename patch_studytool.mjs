import fs from 'fs';

let content = fs.readFileSync('src/components/StudyTool.tsx', 'utf8');

// Add deepScraping state
content = content.replace(
    "const [useManual, setUseManual] = useState(type === 'WATCHTOWER');",
    "const [useManual, setUseManual] = useState(type === 'WATCHTOWER');\n  const [deepScraping, setDeepScraping] = useState(type === 'MINISTRY');"
);

// Pass deepScraping to handleInitialScan's performSearch call
content = content.replace(
    "const data = await performSearch(mainLink, settings, undefined, true);",
    "const data = await performSearch(mainLink, settings, { includeArticles: false, includeImages: false, includeVideos: false, includeVerses: false, articleLinks: [], deepScraping }, true);"
);

// Pass deepScraping to generateStudyContent's contentOptions
content = content.replace(
    "includeVerses: false,\n          articleLinks: []\n        }",
    "includeVerses: false,\n          articleLinks: [],\n          deepScraping\n        }"
);

// Add toggle UI under the URL input
const toggleUI = `                </div>
                {!useManual && (
                  <div className="flex items-center gap-3 mt-4 ml-2 bg-black/20 p-3 rounded-xl border border-white/5">
                    <input 
                      type="checkbox" 
                      id="deepScraping" 
                      checked={deepScraping} 
                      onChange={(e) => setDeepScraping(e.target.checked)}
                      className="w-4 h-4 accent-[var(--btn-color)]"
                    />
                    <label htmlFor="deepScraping" className="text-xs opacity-70 cursor-pointer">
                      Activer le scraping récursif (suit les sous-liens de l'article)
                    </label>
                  </div>
                )}`;
content = content.replace(
    "</div>\n                {extraLinks.map((link, idx) => (",
    toggleUI + "\n                {extraLinks.map((link, idx) => ("
);

fs.writeFileSync('src/components/StudyTool.tsx', content);
console.log("Patched StudyTool.tsx");
