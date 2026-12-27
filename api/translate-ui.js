import {
  getAiClient,
  FALLBACK_FLASH_MODEL,
  SECONDARY_FALLBACK_FLASH_MODEL,
  buildModelConfig,
  getCachedValue,
  setCachedValue,
} from './_lib/geminiClient.js';
import { getLanguageMetaServer, normalizeLanguageCode } from './_lib/languages.js';

const CHUNK_SIZE = 70;
const CHUNK_TIMEOUT_MS = 18000;

async function parseRequestBody(req) {
  const raw = req?.body;
  if (raw && typeof raw === 'object' && !Buffer.isBuffer(raw)) return raw;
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

function parseJsonObject(rawText = '') {
  const cleaned = String(rawText || '')
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    const parsed = JSON.parse(cleaned.slice(start, end + 1));
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

async function translateChunk(ai, meta, chunkObj) {
  const prompt = `Traduis fidèlement toutes les VALEURS de ce JSON d'interface utilisateur vers la langue **${meta.instructionName}** (code: ${meta.code}).

RÈGLES STRICTES :
1. Garde EXACTEMENT toutes les clés JSON d'origine (ne traduis JAMAIS les clés).
2. Conserve intacts les marqueurs dynamiques comme {title}, {lang}, {format}, {color}, {count}, {seconds}, {query}, {hex}, {label}.
3. Conserve intacts les noms propres/techniques : JW Study, jw.org, wol.jw.org, .jwstudy, JWSTUDY1, PDF, DOC, DOCX, JPG, Markdown, #HEX, #FFFFFF, rgb(), hsl().
4. N'ajoute aucun commentaire hors du JSON. Utilise un registre clair, naturel et respectueux adapté à une application d'étude biblique.
5. Renvoie UNIQUEMENT l'objet JSON valide.

JSON SOURCE :
${JSON.stringify(chunkObj)}`;

  let result = null;
  try {
    result = await withTimeout(
      ai.models.generateContent({
        model: FALLBACK_FLASH_MODEL,
        contents: prompt,
        config: buildModelConfig(FALLBACK_FLASH_MODEL),
      }),
      CHUNK_TIMEOUT_MS
    );
  } catch {
    result = await withTimeout(
      ai.models.generateContent({
        model: SECONDARY_FALLBACK_FLASH_MODEL,
        contents: prompt,
        config: buildModelConfig(SECONDARY_FALLBACK_FLASH_MODEL),
      }),
      CHUNK_TIMEOUT_MS
    );
  }

  const parsed = parseJsonObject(result?.text || '');
  if (!parsed) return chunkObj;

  const out = {};
  for (const key of Object.keys(chunkObj)) {
    const val = parsed[key];
    out[key] = typeof val === 'string' && val.trim() ? val.trim() : chunkObj[key];
  }
  return out;
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, message: 'Method Not Allowed' });
  }

  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');

  let sourceDict = {};
  let targetLang = 'fr';

  try {
    const body = await parseRequestBody(req);
    targetLang = normalizeLanguageCode(body?.targetLang || 'fr');
    const rawDict = body?.dictionary;

    if (!rawDict || typeof rawDict !== 'object' || Array.isArray(rawDict)) {
      return res.status(400).json({ ok: false, message: 'Dictionary object required.' });
    }

    sourceDict = {};
    for (const [k, v] of Object.entries(rawDict)) {
      if (typeof v === 'string' && k.length <= 80) {
        sourceDict[k] = v.slice(0, 600);
      }
    }

    if (targetLang === 'fr') {
      return res.status(200).json({ ok: true, lang: targetLang, translations: sourceDict, source: 'base' });
    }

    const keys = Object.keys(sourceDict);
    if (keys.length === 0) {
      return res.status(200).json({ ok: true, lang: targetLang, translations: {}, source: 'empty' });
    }

    const cacheKey = `ui_i18n_v1:${targetLang}:${keys.length}`;
    const cached = await getCachedValue(cacheKey);
    if (cached && typeof cached === 'object') {
      const complete = {};
      let missingCount = 0;
      for (const k of keys) {
        if (typeof cached[k] === 'string' && cached[k].trim()) {
          complete[k] = cached[k];
        } else {
          complete[k] = sourceDict[k];
          missingCount += 1;
        }
      }
      if (missingCount === 0) {
        return res.status(200).json({ ok: true, lang: targetLang, translations: complete, source: 'cache' });
      }
    }

    const meta = getLanguageMetaServer(targetLang);
    const ai = getAiClient();

    const chunks = [];
    for (let i = 0; i < keys.length; i += CHUNK_SIZE) {
      const slice = {};
      for (const k of keys.slice(i, i + CHUNK_SIZE)) {
        slice[k] = sourceDict[k];
      }
      chunks.push(slice);
    }

    const translatedChunks = await Promise.all(
      chunks.map((chunk) => translateChunk(ai, meta, chunk).catch(() => chunk))
    );

    const merged = {};
    let translatedCount = 0;
    for (let c = 0; c < translatedChunks.length; c += 1) {
      const chunkRes = translatedChunks[c];
      for (const k of Object.keys(chunks[c])) {
        const val = chunkRes[k];
        merged[k] = typeof val === 'string' && val.trim() ? val : sourceDict[k];
        if (merged[k] !== sourceDict[k]) translatedCount += 1;
      }
    }

    if (translatedCount > 0) {
      await setCachedValue(cacheKey, merged, 60 * 60 * 24 * 30);
    }

    return res.status(200).json({
      ok: translatedCount > 0,
      lang: targetLang,
      translations: merged,
      source: 'live',
      partial: translatedCount < Math.floor(keys.length * 0.5),
    });
  } catch (error) {
    console.warn('translate-ui fallback:', error?.message || error);
    return res.status(200).json({
      ok: false,
      lang: targetLang,
      translations: sourceDict,
      source: 'fallback',
    });
  }
}
