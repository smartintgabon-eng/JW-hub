import fs from 'fs';
for (const file of ['api/search-content.js', 'api/generate-content.js']) {
  let content = fs.readFileSync(file, 'utf8');

  // Find Promise.allSettled for search
  const parallelSearchRegex = /const \[wolResult, jwResult\] = await Promise\.allSettled\(\[\s+withRetryAndFallback\(\s+\(\) => ai\.models\.generateContent\((\{[\s\S]*?\}\)\s*),\s*\(\) => ai\.models\.generateContent\(\{[\s\S]*?\}\)\s*\),\s*withRetryAndFallback\(\s*\(\) => ai\.models\.generateContent\((\{[\s\S]*?\}\)\s*),\s*\(\) => ai\.models\.generateContent\(\{[\s\S]*?\}\)\s*\)\s+\]\);/g;

  content = content.replace(parallelSearchRegex, `let wolResult = { status: 'rejected' };
          let jwResult = { status: 'rejected' };
          try {
             const wolRes = await withRetryAndFallback(
              () => ai.models.generateContent($1),
              () => ai.models.generateContent($1)
             );
             wolResult = { status: 'fulfilled', value: wolRes };
          } catch(e) {}
          
          try {
             const jwRes = await withRetryAndFallback(
              () => ai.models.generateContent($2),
              () => ai.models.generateContent($2)
             );
             jwResult = { status: 'fulfilled', value: jwRes };
          } catch(e) {}`);

  fs.writeFileSync(file, content);
}
