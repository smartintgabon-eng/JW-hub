import fs from 'fs';

let content = fs.readFileSync('src/components/ContentInclusion.tsx', 'utf8');
content = content.replace(
    "articleLinks?: string[];",
    "articleLinks?: string[];\n  deepScraping?: boolean;"
);
fs.writeFileSync('src/components/ContentInclusion.tsx', content);

let gemini = fs.readFileSync('src/services/geminiService.ts', 'utf8');
if (!gemini.includes("deepScraping")) {
    gemini = gemini.replace(
        "contentOptions?: ContentOptions,",
        "contentOptions?: any," // just type it as any for simplicity if needed, or import ContentOptions. Wait, it is already imported.
    );
    // fs.writeFileSync('src/services/geminiService.ts', gemini);
}
console.log("Patched ContentOptions");
