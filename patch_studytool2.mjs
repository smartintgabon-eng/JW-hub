import fs from 'fs';

let content = fs.readFileSync('src/components/StudyTool.tsx', 'utf8');

const target = `<div className="space-y-3">
                      {extraLinks.map((link, i) => (`;

const toggleUI = `{!useManual && (
                  <div className="flex items-center gap-3 mt-4 ml-2 mb-4 bg-black/20 p-3 rounded-xl border border-white/5">
                    <input 
                      type="checkbox" 
                      id="deepScraping" 
                      checked={deepScraping} 
                      onChange={(e) => setDeepScraping(e.target.checked)}
                      className="w-4 h-4 accent-[var(--btn-color)]"
                    />
                    <label htmlFor="deepScraping" className="text-xs opacity-70 cursor-pointer">
                      Activer le scraping récursif (inclus les sous-liens)
                    </label>
                  </div>
                )}
                <div className="space-y-3">
                      {extraLinks.map((link, i) => (`

if (content.includes('<div className="space-y-3">\n                      {extraLinks.map((link, i) => (')) {
    content = content.replace(
        '<div className="space-y-3">\n                      {extraLinks.map((link, i) => (',
        toggleUI
    );
    fs.writeFileSync('src/components/StudyTool.tsx', content);
    console.log("Patched StudyTool.tsx");
} else {
    console.log("Target not found!");
}
