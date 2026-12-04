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

export function parseGoogleErrorDetails(error) {
  const rawStr = String(error?.message || error || '').trim();
  let parsed = null;
  const jsonStart = rawStr.indexOf('{');
  if (jsonStart >= 0) {
    try {
      parsed = JSON.parse(rawStr.slice(jsonStart));
    } catch {
      parsed = null;
    }
  }

  const errObj = parsed?.error || parsed || {};
  const httpCode = Number(error?.status || error?.statusCode || errObj?.code || 0) || 0;
  const grpcStatus = String(errObj?.status || error?.code || '').trim();
  const rawMessage = String(errObj?.message || rawStr).trim();
  const modelName = String(error?._model || '').trim();

  let retryDelay = '';
  let quotaInfo = '';
  if (Array.isArray(errObj?.details)) {
    for (const d of errObj.details) {
      if (d?.retryDelay) retryDelay = String(d.retryDelay);
      if (Array.isArray(d?.violations) && d.violations.length > 0) {
        const v = d.violations[0];
        if (v?.quotaMetric || v?.quotaId) {
          quotaInfo = [v.quotaMetric, v.quotaId].filter(Boolean).join(' / ');
        }
      }
      if (d?.reason && !quotaInfo) {
        quotaInfo = String(d.reason);
      }
    }
  }

  return {
    httpCode,
    grpcStatus,
    rawMessage,
    modelName,
    retryDelay,
    quotaInfo,
    rawStr,
  };
}

export function isQuotaError(error) {
  const { httpCode, grpcStatus, rawMessage, rawStr } = parseGoogleErrorDetails(error);
  if (httpCode === 429 || grpcStatus === 'RESOURCE_EXHAUSTED') {
    return true;
  }
  const combined = `${rawMessage} ${rawStr}`;
  return (
    /"code"\s*:\s*429\b/.test(combined) ||
    combined.includes('RESOURCE_EXHAUSTED') ||
    combined.includes('exceeded your current quota') ||
    combined.includes('free_tier_requests') ||
    combined.includes('RequestsPerDay') ||
    combined.includes('TokensPerMinute') ||
    combined.includes('RequestsPerMinute')
  );
}

export function isTransientError(error) {
  if (isQuotaError(error)) return false;
  const { httpCode, grpcStatus, rawMessage, rawStr } = parseGoogleErrorDetails(error);
  if (httpCode === 503 || grpcStatus === 'UNAVAILABLE') {
    return true;
  }
  const combined = `${rawMessage} ${rawStr}`;
  return (
    /"code"\s*:\s*503\b/.test(combined) ||
    combined.includes('high demand') ||
    combined.includes('currently experiencing high demand') ||
    combined.includes('temporarily overloaded')
  );
}

export function isAuthOrConfigError(error) {
  const { httpCode, grpcStatus, rawMessage, rawStr } = parseGoogleErrorDetails(error);
  if (httpCode === 400 || httpCode === 401 || httpCode === 403 || httpCode === 404) {
    return true;
  }
  if (
    grpcStatus === 'INVALID_ARGUMENT' ||
    grpcStatus === 'PERMISSION_DENIED' ||
    grpcStatus === 'UNAUTHENTICATED' ||
    grpcStatus === 'NOT_FOUND'
  ) {
    return true;
  }
  const combined = `${rawMessage} ${rawStr}`;
  return (
    combined.includes('API_KEY_INVALID') ||
    combined.includes('API key not valid') ||
    combined.includes('GEMINI_API_KEY is missing')
  );
}

export function getErrorHttpStatus(error) {
  if (isQuotaError(error)) return 429;
  if (isTransientError(error)) return 503;
  const { httpCode } = parseGoogleErrorDetails(error);
  if (httpCode >= 400 && httpCode < 600) return httpCode;
  return 500;
}

export function formatGeminiUserError(error) {
  const { httpCode, grpcStatus, rawMessage, modelName, retryDelay, quotaInfo } =
    parseGoogleErrorDetails(error);

  const shortGoogleMsg = rawMessage
    .replace(/\s*For more information on this error,.*$/i, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 260);

  const metaParts = [];
  if (httpCode) metaParts.push(String(httpCode));
  else if (grpcStatus) metaParts.push(grpcStatus);
  if (modelName) metaParts.push(modelName);
  const metaTag = metaParts.length > 0 ? ` (${metaParts.join(' • ')})` : '';

  if (
    rawMessage.includes('API_KEY_INVALID') ||
    rawMessage.includes('API key not valid') ||
    rawMessage.includes('GEMINI_API_KEY is missing') ||
    httpCode === 401 ||
    httpCode === 403
  ) {
    return `⚠️ Erreur Clé API Gemini${metaTag} : ${shortGoogleMsg}. Vérifiez votre clé dans Settings > Secrets.`;
  }

  if (isQuotaError(error)) {
    const extraDetails = [
      quotaInfo ? `Métrique: ${quotaInfo}` : '',
      retryDelay ? `Réessayer dans: ${retryDelay}` : '',
    ]
      .filter(Boolean)
      .join(' | ');
    return `⚠️ Erreur Quota Gemini${metaTag} : ${shortGoogleMsg}${extraDetails ? ` [${extraDetails}]` : ''}`;
  }

  if (isTransientError(error)) {
    return `⚠️ Surcharge temporaire Gemini${metaTag} : ${shortGoogleMsg || 'Modèle temporairement surchargé. Veuillez réessayer.'}`;
  }

  return `⚠️ Erreur Gemini${metaTag} : ${shortGoogleMsg || "Une erreur inattendue s'est produite."}`;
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
  // Strictly prioritize active server secret GEMINI_API_KEY (injected via Settings > Secrets)
  const serverCandidates = [
    process.env.GEMINI_API_KEY,
    process.env.GOOGLE_API_KEY,
    process.env.API_KEY,
  ];

  let apiKey = serverCandidates.find((k) => k && k.trim().startsWith('AIza'));
  if (!apiKey) {
    apiKey = serverCandidates.find((k) => k && k.trim().length > 0);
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
    if (error && typeof error === 'object' && !error._model) {
      error._model = PRIMARY_FLASH_MODEL;
    }

    const quota = isQuotaError(error);
    const authOrBadRequest = isAuthOrConfigError(error);
    const transient = !quota && !authOrBadRequest && isTransientError(error);

    // Retry transient 503 spikes on the primary model with jittered backoff
    if (transient && retries > 0) {
      const jitter = Math.floor(Math.random() * 450);
      await new Promise((resolve) => setTimeout(resolve, delay + jitter));
      return withRetryAndFallback(primaryFn, fallbackFn, retries - 1, delay * 1.6);
    }

    // Never mask 400/401/403/404 invalid key or bad request errors by calling fallback
    if (authOrBadRequest) {
      const { httpCode } = parseGoogleErrorDetails(error);
      // Only allow fallback on 404 (model not found), never on 400/401/403
      if (httpCode !== 404) {
        throw error;
      }
    }

    if (fallbackFn) {
      try {
        return await fallbackFn();
      } catch (fbError) {
        if (fbError && typeof fbError === 'object' && !fbError._model) {
          fbError._model = FALLBACK_FLASH_MODEL;
        }
        // Never let a 429 on the fallback model mask the primary model's error
        if (isQuotaError(fbError)) {
          throw error;
        }
        throw fbError;
      }
    }

    throw error;
  }
}
