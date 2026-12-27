import {
  getAiClient,
  FALLBACK_FLASH_MODEL,
  SECONDARY_FALLBACK_FLASH_MODEL,
  buildModelConfig,
  getCachedValue,
  setCachedValue,
} from './_lib/geminiClient.js';

const SERVER_TIMEOUT_MS = 3800;

function normalizeCacheKey(rawName = '') {
  return String(rawName || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function normalizeHex(raw = '') {
  const match = String(raw || '').match(/#?([0-9a-f]{6}|[0-9a-f]{3})\b/i);
  if (!match) return null;
  const code = match[1].toUpperCase();
  if (code.length === 3) {
    return `#${code[0]}${code[0]}${code[1]}${code[1]}${code[2]}${code[2]}`;
  }
  return `#${code}`;
}

function parseJsonResponse(text = '', fallbackName = '') {
  const cleaned = String(text || '')
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();

  const jsonStart = cleaned.indexOf('{');
  const jsonEnd = cleaned.lastIndexOf('}');
  if (jsonStart >= 0 && jsonEnd > jsonStart) {
    try {
      const parsed = JSON.parse(cleaned.slice(jsonStart, jsonEnd + 1));
      const hex = normalizeHex(parsed?.hex || '');
      if (hex) {
        return {
          hex,
          name: String(parsed?.name || fallbackName).trim().slice(0, 80) || fallbackName,
        };
      }
    } catch {
      // Fall through to regex extraction
    }
  }

  const hex = normalizeHex(cleaned);
  if (!hex) return null;
  return {
    hex,
    name: String(fallbackName || '').trim().slice(0, 80),
  };
}

async function parseRequestBody(req) {
  const raw = req?.body;
  if (raw && typeof raw === 'object' && !Buffer.isBuffer(raw)) {
    return raw;
  }
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw);
    } catch {
      return {};
    }
  }
  if (Buffer.isBuffer(raw)) {
    try {
      return JSON.parse(raw.toString('utf8'));
    } catch {
      return {};
    }
  }
  return {};
}

function withTimeout(promise, ms) {
  let timer;
  const timeoutPromise = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('TIMEOUT')), ms);
  });
  return Promise.race([promise, timeoutPromise]).finally(() => clearTimeout(timer));
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, message: 'Method Not Allowed' });
  }

  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');

  try {
    const body = await parseRequestBody(req);
    const colorName = String(body.colorName || '').trim().slice(0, 100);

    if (!colorName || colorName.length < 2) {
      return res.status(400).json({ ok: false, message: 'Nom de couleur requis.' });
    }

    const cacheKey = `color_lookup_v3:${normalizeCacheKey(colorName)}`;
    const cached = await getCachedValue(cacheKey);
    if (cached && cached.hex) {
      return res.status(200).json({
        ok: true,
        hex: cached.hex,
        name: cached.name || colorName,
        source: 'cache',
      });
    }

    const ai = getAiClient();
    const prompt = `Code hexadécimal (#RRGGBB) exact de la couleur : "${colorName}".
Réponds uniquement en JSON strict : {"hex":"#RRGGBB","name":"Nom exact"}`;

    let result = null;
    try {
      result = await withTimeout(
        ai.models.generateContent({
          model: FALLBACK_FLASH_MODEL,
          contents: prompt,
          config: buildModelConfig(FALLBACK_FLASH_MODEL),
        }),
        SERVER_TIMEOUT_MS
      );
    } catch {
      result = await withTimeout(
        ai.models.generateContent({
          model: SECONDARY_FALLBACK_FLASH_MODEL,
          contents: prompt,
          config: buildModelConfig(SECONDARY_FALLBACK_FLASH_MODEL),
        }),
        SERVER_TIMEOUT_MS
      );
    }

    const parsed = parseJsonResponse(result?.text || '', colorName);
    if (!parsed || !parsed.hex) {
      return res.status(200).json({
        ok: false,
        message: 'Aucune nuance exacte trouvée pour ce nom.',
      });
    }

    await setCachedValue(cacheKey, parsed, 60 * 60 * 24 * 30);

    return res.status(200).json({
      ok: true,
      hex: parsed.hex,
      name: parsed.name,
      source: 'web',
    });
  } catch (error) {
    console.warn('Color lookup error:', error?.message || error);
    return res.status(200).json({
      ok: false,
      timeout: error?.message === 'TIMEOUT',
      message: 'Recherche trop longue ou indisponible.',
    });
  }
}
