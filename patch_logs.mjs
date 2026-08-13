import fs from 'fs';

function patchFile(filename) {
    if (!fs.existsSync(filename)) return;
    let content = fs.readFileSync(filename, 'utf8');

    // Replace console.warn and console.error in the retry function with console.log
    // to prevent AI Studio from treating them as fatal application crashes.
    const searchFunctionStr = `async function withRetryAndFallback(primaryFn, fallbackFn, retries = 4, delay = 2000) {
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

    const replaceFunctionStr = `async function withRetryAndFallback(primaryFn, fallbackFn, retries = 4, delay = 2000) {
  try {
    return await primaryFn();
  } catch (error) {
    const errorStr = String(error?.message || error);
    const isRetryableError = errorStr.includes('503') || errorStr.includes('UNAVAILABLE') || errorStr.includes('high demand') || errorStr.includes('429') || errorStr.includes('RESOURCE_EXHAUSTED') || errorStr.includes('quota') || errorStr.includes('Too Many Requests');
    
    if (isRetryableError && retries > 0) {
      console.log(\`[Rate Limit / Unavailable] Retrying... (\${retries} attempts left)\`, error?.message?.substring(0, 100));
      let currentDelay = delay;
      const retryMatch = errorStr.match(/retry in ([\\d\\.]+)s/i);
      if (retryMatch && retryMatch[1]) {
        currentDelay = Math.max(delay, (parseFloat(retryMatch[1]) + 1) * 1000);
      } else if (errorStr.includes('429') || errorStr.includes('RESOURCE_EXHAUSTED') || errorStr.includes('quota')) {
        currentDelay = Math.max(delay, 8000); // 8s default for rate limits
      }
      console.log(\`Waiting \${currentDelay}ms before retry...\`);
      await new Promise(resolve => setTimeout(resolve, currentDelay));
      return withRetryAndFallback(primaryFn, fallbackFn, retries - 1, currentDelay * 1.5);
    }
    
    // If retries exhausted or not retryable, try fallback
    if (fallbackFn) {
        console.log("[Fallback] Retries exhausted, attempting fallback model...");
        try {
            return await fallbackFn();
        } catch (fbError) {
            console.log("Fallback also failed.");
        }
    }
    
    throw error;
  }
}`;

    content = content.replace(searchFunctionStr, replaceFunctionStr);
    
    // Also suppress warnings during scraping that pollute stderr
    content = content.replace(/console\.warn\(\`Scraping failed for/g, 'console.log(`Scraping failed for');
    content = content.replace(/console\.warn\("Scraping phase timed out/g, 'console.log("Scraping phase timed out');
    content = content.replace(/console\.warn\("Erreur sous-lien:"/g, 'console.log("Erreur sous-lien:"');
    content = content.replace(/console\.warn\("Erreur globale sous-liens:"/g, 'console.log("Erreur globale sous-liens:"');

    fs.writeFileSync(filename, content);
    console.log(`Patched ${filename}`);
}

patchFile('api/search-content.js');
patchFile('api/generate-content.js');
