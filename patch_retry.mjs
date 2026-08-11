import fs from 'fs';

function patchFile(filename) {
    if (!fs.existsSync(filename)) return;
    let content = fs.readFileSync(filename, 'utf8');

    const searchStr = `async function withRetryAndFallback(primaryFn, fallbackFn, retries = 4, delay = 2000) {
  try {
    return await primaryFn();
  } catch (error) {
    const errorStr = String(error?.message || error);
    const isRetryableError = errorStr.includes('503') || errorStr.includes('UNAVAILABLE') || errorStr.includes('high demand') || errorStr.includes('429') || errorStr.includes('RESOURCE_EXHAUSTED') || errorStr.includes('quota') || errorStr.includes('Too Many Requests');
    
    if (isRetryableError && retries > 0) {
      console.warn(\`[Rate Limit / Unavailable] Retrying... (\${retries} attempts left)\`);
      await new Promise(resolve => setTimeout(resolve, delay));
      return withRetryAndFallback(primaryFn, fallbackFn, retries - 1, delay * 1.5);
    }
    throw error;
  }
}`;

    const replacementStr = `async function withRetryAndFallback(primaryFn, fallbackFn, retries = 4, delay = 2000) {
  try {
    return await primaryFn();
  } catch (error) {
    const errorStr = String(error?.message || error);
    const isRetryableError = errorStr.includes('503') || errorStr.includes('UNAVAILABLE') || errorStr.includes('high demand') || errorStr.includes('429') || errorStr.includes('RESOURCE_EXHAUSTED') || errorStr.includes('quota') || errorStr.includes('Too Many Requests');
    
    if (isRetryableError && retries > 0) {
      console.warn(\`[Rate Limit / Unavailable] Retrying... (\${retries} attempts left)\`, error?.message?.substring(0, 100));
      let currentDelay = delay;
      const retryMatch = errorStr.match(/retry in ([\\d\\.]+)s/i);
      if (retryMatch && retryMatch[1]) {
        currentDelay = Math.max(delay, (parseFloat(retryMatch[1]) + 1) * 1000);
      } else if (errorStr.includes('429') || errorStr.includes('RESOURCE_EXHAUSTED') || errorStr.includes('quota')) {
        currentDelay = Math.max(delay, 8000); // 8s default for rate limits
      }
      console.warn(\`Waiting \${currentDelay}ms before retry...\`);
      await new Promise(resolve => setTimeout(resolve, currentDelay));
      return withRetryAndFallback(primaryFn, fallbackFn, retries - 1, currentDelay * 1.5);
    }
    
    // If retries exhausted or not retryable, try fallback
    if (fallbackFn) {
        console.warn("[Fallback] Retries exhausted, attempting fallback model...");
        try {
            return await fallbackFn();
        } catch (fbError) {
            console.error("Fallback also failed.");
        }
    }
    
    throw error;
  }
}`;

    if (content.includes(searchStr)) {
        content = content.replace(searchStr, replacementStr);
        // Replace all instances where fallback uses gemini-2.5-flash to gemini-1.5-flash
        content = content.replace(/fallbackFn = \(\) => ai\.models\.generateContent\(\{ model: 'gemini-2\.5-flash'/g, "fallbackFn = () => ai.models.generateContent({ model: 'gemini-1.5-flash'");
        // Replace in the actual calls
        content = content.replace(/,\n\s*\(\) => ai\.models\.generateContent\(\{\n?\s*model: 'gemini-2\.5-flash'/g, ",\n              () => ai.models.generateContent({\n            model: 'gemini-1.5-flash'");
        content = content.replace(/,\n\s*\(\) => ai\.models\.generateContentStream\(\{\n?\s*model: 'gemini-2\.5-flash'/g, ",\n              () => ai.models.generateContentStream({\n            model: 'gemini-1.5-flash'");
        
        fs.writeFileSync(filename, content);
        console.log(`Patched ${filename}`);
    } else {
        console.log(`Search string not found in ${filename}`);
    }
}

patchFile('api/generate-content.js');
patchFile('api/search-content.js');
