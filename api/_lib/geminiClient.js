import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import { kv } from '@vercel/kv';

export const PRIMARY_FLASH_MODEL = 'gemini-4-hydrogen';
export const FALLBACK_FLASH_MODEL = 'gemini-3.1-flash-lite';

// In-memory LRU-style TTL cache to save Gemini & scraping quota even without Vercel KV
const memoryCache = new Map();
const MAX_MEMORY_CACHE_SIZE = 300;

// In-flight promise coalescing to avoid duplicate parallel Gemini calls
const inFlightRequests = new Map();

export function runCoalesced(key, fn) {
  if (inFlightRequests.has(key)) {
    return inFlightRequests.get(key);
  }
  const promise = Promise.resolve()
    .then(fn)
    .finally(() => {
      inFlightRequests.delete(key);
    });
  inFlightRequests.set(key, promise);
  return promise;
}

export function isQuotaError(error) {
  const errorStr = String(error?.message || error || '');
  return (
    errorStr.includes('free_tier_requests') ||
    errorStr.includes('RequestsPerDay') ||
    errorStr.includes('429') ||
    errorStr.includes('RESOURCE_EXHAUSTED') ||
    errorStr.includes('exceeded your current quota')
  );
}

export function isTransientError(error) {
  if (isQuotaError(error)) return false;
  const errorStr = String(error?.message || error || '');
  return (
    errorStr.includes('503') ||
    errorStr.includes('UNAVAILABLE') ||
    errorStr.includes('high demand') ||
    errorStr.includes('Too Many Requests')
  );
}

export function formatGeminiUserError(error) {
  if (isQuotaError(error)) {
    return "⚠️ Quota Gemini temporairement atteint (429). Veuillez patienter quelques instants ou vérifier votre quota dans Settings > Secrets.";
  }
  if (isTransientError(error)) {
    return "⚠️ Surcharge temporaire du modèle Gemini (503). Veuillez réessayer dans quelques secondes.";
  }
  return "Désolé, je n'ai pas pu récupérer cette information, veuillez réessayer.";
}

export function getFromMemoryCache(key) {
  const entry = memoryCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    memoryCache.delete(key);
    return null;
  }
  return entry.value;
}

export function setInMemoryCache(key, value, ttlSeconds = 3600) {
  if (memoryCache.size >= MAX_MEMORY_CACHE_SIZE) {
    const oldestKey = memoryCache.keys().next().value;
    if (oldestKey) memoryCache.delete(oldestKey);
  }
  memoryCache.set(key, {
    value,
    expiresAt: Date.now() + ttlSeconds * 1000,
  });
}

export async function getCachedValue(key) {
  const mem = getFromMemoryCache(key);
  if (mem !== null) return mem;

  if (process.env.KV_REST_API_URL && process.env.KV_REST_API_TOKEN) {
    try {
      const kvVal = await kv.get(key);
      if (kvVal !== null && kvVal !== undefined) {
        setInMemoryCache(key, kvVal, 3600);
        return kvVal;
      }
    } catch (e) {
      console.log('KV Cache read error:', e?.message || e);
    }
  }
  return null;
}

export async function setCachedValue(key, value, ttlSeconds = 86400) {
  setInMemoryCache(key, value, Math.min(ttlSeconds, 21600));
  if (process.env.KV_REST_API_URL && process.env.KV_REST_API_TOKEN) {
    try {
      await kv.set(key, value, { ex: ttlSeconds });
    } catch (e) {
      console.log('KV Cache write error:', e?.message || e);
    }
  }
}

export function getAiClient() {
  const candidates = [
    process.env.GEMINI_API_KEY,
    process.env.GOOGLE_API_KEY,
    process.env.API_KEY,
    process.env.VITE_GEMINI_API_KEY,
    process.env.VITE_GEMINI,
    process.env.REACT_APP_GEMINI_API_KEY,
  ];

  let apiKey = candidates.find((k) => k && k.trim().startsWith('AIza'));
  if (!apiKey) {
    apiKey = candidates.find((k) => k && k.trim().length > 0);
  }

  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is missing.');
  }

  const validApiKey = apiKey.trim().replace(/^["']|["']$/g, '');
  return new GoogleGenAI({
    apiKey: validApiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export function buildModelConfig(model, extraConfig = {}) {
  const config = { ...extraConfig };
  delete config.temperature;
  delete config.topP;
  delete config.topK;
  delete config.candidateCount;

  if (!config.thinkingConfig) {
    if (model === PRIMARY_FLASH_MODEL) {
      config.thinkingConfig = { thinkingLevel: ThinkingLevel.LOW };
    } else if (model === FALLBACK_FLASH_MODEL) {
      config.thinkingConfig = { thinkingLevel: ThinkingLevel.MINIMAL };
    }
  }
  return config;
}

export async function withRetryAndFallback(primaryFn, fallbackFn, retries = 2, delay = 1500) {
  try {
    return await primaryFn();
  } catch (error) {
    const errorStr = String(error?.message || error || '');
    const quota = isQuotaError(error);
    const notFound = errorStr.includes('404') || errorStr.includes('NOT_FOUND');
    const transient = !quota && !notFound && isTransientError(error);

    if (transient && retries > 0) {
      const jitter = Math.floor(Math.random() * 450);
      await new Promise((resolve) => setTimeout(resolve, delay + jitter));
      return withRetryAndFallback(primaryFn, fallbackFn, retries - 1, delay * 1.6);
    }

    if (fallbackFn) {
      try {
        return await fallbackFn();
      } catch (fbError) {
        // If primary failed due to 503 high demand and fallback hit 429, surface the clearer 503 if not a pure quota problem
        if (transient && isQuotaError(fbError)) {
          throw error;
        }
        throw fbError;
      }
    }

    throw error;
  }
}
