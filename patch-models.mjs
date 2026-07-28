import fs from 'fs';

for (const file of ['api/search-content.js', 'api/generate-content.js']) {
  let content = fs.readFileSync(file, 'utf8');

  // Change all model names to gemini-2.5-flash
  content = content.replace(/gemini-pro-latest/g, 'gemini-2.5-flash');
  content = content.replace(/gemini-flash-latest/g, 'gemini-2.5-flash');
  content = content.replace(/gemini-1\.5-flash/g, 'gemini-2.5-flash');
  
  // Update withRetryAndFallback to not use the fallback model
  const oldRetry = `async function withRetryAndFallback(primaryFn, fallbackFn, retries = 2, delay = 1000) {
  try {
    return await primaryFn();
  } catch (error) {
    const errorStr = String(error?.message || error);
    const isQuotaError = errorStr.includes('429') || errorStr.includes('RESOURCE_EXHAUSTED') || errorStr.includes('quota') || errorStr.includes('limit') || errorStr.includes('Too Many Requests');
    
    if (isQuotaError && fallbackFn) {
      console.warn("[Quota Exceeded on Pro] Bascule automatique vers gemini-flash-latest...");
      try {
        return await fallbackFn();
      } catch (fallbackError) {
        console.error("Fallback vers gemini-flash-latest a également échoué:", fallbackError?.message || fallbackError);
        throw fallbackError;
      }
    }

    const isUnavailableError = errorStr.includes('503') || errorStr.includes('UNAVAILABLE') || errorStr.includes('high demand');
    if (isUnavailableError && retries > 1) {
      await new Promise(resolve => setTimeout(resolve, delay));
      return withRetryAndFallback(primaryFn, fallbackFn, retries - 1, delay * 2);
    }
    throw error;
  }
}`;

  const newRetry = `async function withRetryAndFallback(primaryFn, fallbackFn, retries = 2, delay = 1000) {
  try {
    return await primaryFn();
  } catch (error) {
    const errorStr = String(error?.message || error);
    const isUnavailableError = errorStr.includes('503') || errorStr.includes('UNAVAILABLE') || errorStr.includes('high demand') || errorStr.includes('429') || errorStr.includes('RESOURCE_EXHAUSTED');
    if (isUnavailableError && retries > 0) {
      await new Promise(resolve => setTimeout(resolve, delay));
      return withRetryAndFallback(primaryFn, fallbackFn, retries - 1, delay * 2);
    }
    throw error;
  }
}`;
  content = content.replace(oldRetry, newRetry);
  fs.writeFileSync(file, content);
}
