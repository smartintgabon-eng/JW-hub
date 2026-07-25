import fs from 'fs';
let content = fs.readFileSync('api/search-content.js', 'utf8');

// The normal stream logic was incorrectly replaced with errorMessage. Let's fix it.
content = content.replace(/const stream = await withRetry\(\(\) => ai\.models\.generateContentStream\(\{[\s\S]*?config: \{ tools: \[\{ googleSearch: \{\} \}\] \} \}\)\);/g, 
`const stream = await withRetry(() => ai.models.generateContentStream({
      model: 'gemini-2.5-flash',
      contents: prompt,
      config: { tools: [{ googleSearch: {} }] }
    }));`);

content = content.replace(/res\.setHeader\('Content-Type', 'text\/plain; charset=utf-8'\);\s*res\.write\(errorMessage\);\s*res\.end\(\);\s*\} catch \(error\) \{/g, 
`res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Transfer-Encoding', 'chunked');
    try {
      for await (const chunk of stream) {
        const text = chunk.text;
        if (text) {
          res.write(text);
        }
      }
      res.end();
    } catch (e) {
      console.error("Stream error:", e);
      res.end();
    }
  } catch (error) {`);

fs.writeFileSync('api/search-content.js', content);
