import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import { kv } from '@vercel/kv';

export const PRIMARY_FLASH_MODEL = 'gemini-4-hydrogen';
export const FALLBACK_FLASH_MODEL = 'gemini-3.5-flash-lite';
export const SECONDARY_FALLBACK_FLASH_MODEL = 'gemini-3.1-flash-lite';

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

// AI Studio reverse proxy intercepts 403/502/503/504 and replaces them with HTML (/warmup.html).
// Returning 200 with structured error payload for intercepted codes preserves real error messages on Preview & Vercel.
export function getSafeProxyHttpStatus(error) {
  const status = getErrorHttpStatus(error);
  if (status === 403 || status === 502 || status === 503 || status === 504) {
    return 200;
  }
  return status;
}

export function formatGeminiUserError(error) {
  const { httpCode, rawMessage } = parseGoogleErrorDetails(error);
  const codeTag = httpCode ? ` (${httpCode})` : '';

  if (
    rawMessage.includes('API_KEY_INVALID') ||
    rawMessage.includes('API key not valid') ||
    rawMessage.includes('GEMINI_API_KEY is missing') ||
    httpCode === 401 ||
    httpCode === 403
  ) {
    return `⚠️ Service momentanément indisponible${codeTag}. Veuillez réessayer plus tard.`;
  }

  if (isQuotaError(error)) {
    return `⚠️ Limite temporaire atteinte${codeTag}. Veuillez patienter quelques instants avant de réessayer.`;
  }

  if (isTransientError(error)) {
    return `⚠️ Service temporairement surchargé${codeTag}. Veuillez réessayer dans quelques secondes.`;
  }

  return `⚠️ Une erreur inattendue s'est produite${codeTag}. Veuillez réessayer.`;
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
    } else if (model === FALLBACK_FLASH_MODEL || model === SECONDARY_FALLBACK_FLASH_MODEL) {
      config.thinkingConfig = { thinkingLevel: ThinkingLevel.MINIMAL };
    }
  }
  return config;
}

export async function runWithConcurrency(tasks = [], maxConcurrent = 2, staggerMs = 350) {
  const results = new Array(tasks.length);
  let nextIndex = 0;

  async function worker(workerId) {
    if (workerId > 0 && staggerMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, workerId * staggerMs));
    }
    while (nextIndex < tasks.length) {
      const current = nextIndex++;
      results[current] = await tasks[current]();
    }
  }

  const workerCount = Math.min(Math.max(1, maxConcurrent), Math.max(1, tasks.length));
  await Promise.all(Array.from({ length: workerCount }, (_, idx) => worker(idx)));
  return results;
}

export async function withRetryAndFallback(primaryFn, fallbackFn, optionsOrRetries = 3, delay = 1400) {
  const opts =
    typeof optionsOrRetries === 'object' && optionsOrRetries !== null
      ? optionsOrRetries
      : { retries: optionsOrRetries, delay };

  const maxRounds = Math.max(1, Number(opts.retries ?? 3));
  const baseDelay = Number(opts.delay ?? 1400);
  const secondaryFallbackFn =
    typeof opts.secondaryFallbackFn === 'function' ? opts.secondaryFallbackFn : null;
  const compactPrimaryFn = typeof opts.compactPrimaryFn === 'function' ? opts.compactPrimaryFn : null;
  const compactFallbackFn = typeof opts.compactFallbackFn === 'function' ? opts.compactFallbackFn : null;

  const attemptSequence = [];
  for (let round = 0; round < maxRounds; round++) {
    attemptSequence.push({ fn: primaryFn, model: PRIMARY_FLASH_MODEL, round, compact: false });
    if (fallbackFn) {
      attemptSequence.push({ fn: fallbackFn, model: FALLBACK_FLASH_MODEL, round, compact: false });
    }
    if (secondaryFallbackFn) {
      attemptSequence.push({
        fn: secondaryFallbackFn,
        model: SECONDARY_FALLBACK_FLASH_MODEL,
        round,
        compact: false,
      });
    }
  }
  if (compactPrimaryFn) {
    attemptSequence.push({ fn: compactPrimaryFn, model: PRIMARY_FLASH_MODEL, round: maxRounds, compact: true });
    if (compactFallbackFn) {
      attemptSequence.push({ fn: compactFallbackFn, model: FALLBACK_FLASH_MODEL, round: maxRounds, compact: true });
    }
  }

  let firstPrimaryError = null;
  let lastError = null;

  for (let i = 0; i < attemptSequence.length; i++) {
    const step = attemptSequence[i];
    try {
      return await step.fn();
    } catch (error) {
      if (error && typeof error === 'object' && !error._model) {
        error._model = step.model;
      }
      if (!firstPrimaryError && step.model === PRIMARY_FLASH_MODEL) {
        firstPrimaryError = error;
      }
      lastError = error;

      const quota = isQuotaError(error);
      const authOrBadRequest = isAuthOrConfigError(error);
      const transient = !quota && !authOrBadRequest && isTransientError(error);

      // Never mask 400/401/403 invalid key or bad request errors
      if (authOrBadRequest) {
        const { httpCode } = parseGoogleErrorDetails(error);
        if (httpCode !== 404) {
          throw error;
        }
      }

      // If a fallback hit 429 quota while primary had another non-quota error, preserve primary context unless retrying
      if (quota && step.model !== PRIMARY_FLASH_MODEL && firstPrimaryError && !isQuotaError(firstPrimaryError)) {
        const hasMorePrimary = attemptSequence.slice(i + 1).some((s) => s.model === PRIMARY_FLASH_MODEL);
        if (!hasMorePrimary) {
          throw firstPrimaryError;
        }
      }

      const hasMoreSteps = i < attemptSequence.length - 1;
      if (!hasMoreSteps) {
        throw error;
      }

      // Spaced retry delay with jitter when cycling models or entering compact context mode on 503/429
      if (transient || quota) {
        const nextStep = attemptSequence[i + 1];
        const waitMs = nextStep?.compact
          ? 1200 + Math.floor(Math.random() * 400)
          : nextStep?.model !== step.model
            ? 650 + Math.floor(Math.random() * 450)
            : Math.min(4500, Math.round(baseDelay * Math.pow(1.45, step.round))) + Math.floor(Math.random() * 500);
        await new Promise((resolve) => setTimeout(resolve, waitMs));
      }
    }
  }

  throw lastError || firstPrimaryError || new Error('Gemini generation failed.');
}

export function withTimeout(promise, ms, sentinel = null) {
  let timer = null;
  const timeoutPromise = new Promise((resolve) => {
    timer = setTimeout(() => resolve(sentinel), ms);
  });
  return Promise.race([
    Promise.resolve(promise).finally(() => {
      if (timer) clearTimeout(timer);
    }),
    timeoutPromise,
  ]);
}

/**
 * Fast model dispatcher with short per-attempt timeouts and optional fallback-first ordering.
 * Designed to keep Vercel Hobby Step-1 endpoints comfortably below strict 10s serverless limits.
 */
export async function callFastResilient(
  ai,
  prompt,
  {
    tools = null,
    extraConfig = {},
    budgetMs = 6000,
    primaryTimeoutMs = 3500,
    fallbackTimeoutMs = 3500,
    preferFallbackFirst = false,
    health = null,
  } = {}
) {
  const TIMEOUT_SENTINEL = Symbol('timeout');
  const start = Date.now();
  const timeLeft = () => Math.max(0, budgetMs - (Date.now() - start));
  const state = health || { primaryHealthy: true, fallbackHealthy: true };
  let lastError = null;

  const primaryCand = {
    key: 'primary',
    model: PRIMARY_FLASH_MODEL,
    timeout: primaryTimeoutMs,
  };
  const fallbackCand = {
    key: 'fallback',
    model: FALLBACK_FLASH_MODEL,
    timeout: fallbackTimeoutMs,
  };
  const secondaryCand = {
    key: 'secondary',
    model: SECONDARY_FALLBACK_FLASH_MODEL,
    timeout: fallbackTimeoutMs,
  };

  const ordered = preferFallbackFirst
    ? [fallbackCand, secondaryCand, primaryCand]
    : [primaryCand, fallbackCand, secondaryCand];

  const activeCandidates = ordered.filter((c) => {
    if (c.key === 'primary') return state.primaryHealthy;
    if (c.key === 'fallback') return state.fallbackHealthy;
    return true;
  });

  const runPass = async (passTools) => {
    for (const cand of activeCandidates) {
      const left = timeLeft();
      if (left < 1200) break;
      const perCallMs = Math.min(cand.timeout, left);
      try {
        const cfg = buildModelConfig(
          cand.model,
          passTools ? { ...extraConfig, tools: passTools } : { ...extraConfig }
        );
        const result = await withTimeout(
          ai.models.generateContent({
            model: cand.model,
            contents: prompt,
            config: cfg,
          }),
          perCallMs,
          TIMEOUT_SENTINEL
        );
        if (result === TIMEOUT_SENTINEL) {
          if (cand.key === 'primary') state.primaryHealthy = false;
          if (cand.key === 'fallback') state.fallbackHealthy = false;
          continue;
        }
        const text = String(result?.text || '').trim();
        if (text) {
          return { response: result, text, usedTools: Boolean(passTools), modelUsed: cand.model };
        }
      } catch (err) {
        lastError = err;
        if (isAuthOrConfigError(err)) {
          const { httpCode } = parseGoogleErrorDetails(err);
          if (httpCode === 401 || httpCode === 403) {
            return { response: null, text: '', usedTools: false, error: err, fatal: true };
          }
        }
        if (cand.key === 'primary' && (isTransientError(err) || isQuotaError(err))) {
          state.primaryHealthy = false;
        }
        if (cand.key === 'fallback' && (isTransientError(err) || isQuotaError(err))) {
          state.fallbackHealthy = false;
        }
      }
    }
    return null;
  };

  const firstPass = await runPass(tools);
  if (firstPass) return firstPass;

  // Retry once without tools if tools timed out/failed and budget remains
  if (tools && timeLeft() >= 1500) {
    const noToolPass = await runPass(null);
    if (noToolPass) return noToolPass;
  }

  return { response: null, text: '', usedTools: false, error: lastError };
}
