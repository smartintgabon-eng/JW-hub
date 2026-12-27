import {
  getAiClient,
  PRIMARY_FLASH_MODEL,
  FALLBACK_FLASH_MODEL,
  SECONDARY_FALLBACK_FLASH_MODEL,
  buildModelConfig,
  withRetryAndFallback,
  getCachedValue,
  setCachedValue,
} from './_lib/geminiClient.js';
import { getLanguageMetaServer, normalizeLanguageCode } from './_lib/languages.js';
import crypto from 'crypto';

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

function stripFences(raw = '') {
  return String(raw || '')
    .replace(/^```(?:markdown|md|json)?\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, message: 'Method Not Allowed' });
  }

  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');

  let title = '';
  let content = '';
  let targetLang = 'fr';

  try {
    const body = await parseRequestBody(req);
    targetLang = normalizeLanguageCode(body?.targetLang || 'fr');
    title = String(body?.title || '').trim().slice(0, 300);
    content = String(body?.content || '').trim();

    if (!content) {
      return res.status(400).json({ ok: false, message: 'Contenu vide à traduire.' });
    }

    const contentSlice = content.slice(0, 45000);
    const hash = crypto
      .createHash('sha1')
      .update(`${targetLang}|${title}|${contentSlice}`)
      .digest('hex')
      .slice(0, 20);
    const cacheKey = `study_tr_v1:${targetLang}:${hash}`;

    const cached = await getCachedValue(cacheKey);
    if (cached && cached.content) {
      return res.status(200).json({
        ok: true,
        lang: targetLang,
        title: cached.title || title,
        content: cached.content,
        source: 'cache',
      });
    }

    const meta = getLanguageMetaServer(targetLang);
    const ai = getAiClient();

    const prompt = `Tu es un traducteur professionnel spécialisé dans les textes d'étude biblique.
Traduis intégralement le TITRE et le CONTENU MARKDOWN ci-dessous exclusivement en **${meta.instructionName}**.

RÈGLES STRICTES :
1. Traduis 100 % du texte lisible (titres, sous-titres, paragraphes, questions, réponses, commentaires, citations, en-têtes et cellules de tableaux, introductions et conclusions).
2. CONSERVE 100 % de la structure Markdown d'origine (\`#\`, \`##\`, \`###\`, \`**\`, \`*\`, \`>\`, listes, tableaux \`|\`).
3. CONSERVE INTACTS tous les liens URL (\`https://...\`), images \`![alt](url)\` (tu peux traduire uniquement le texte \`alt\`, JAMAIS l'URL), et numéros de cantiques/versets.
4. Ne supprime aucune section, aucune citation ni aucun média.
5. Format de réponse OBLIGATOIRE :
Première ligne exactement : TITLE: <titre traduit sur une seule ligne>
Ligne suivante : ---CONTENT---
Puis le contenu Markdown traduit intégralement, sans bloc \`\`\`markdown autour.`;

    const fullPrompt = `${prompt}

TITRE ORIGINAL : ${title}

CONTENU ORIGINAL :
${contentSlice}`;

    const result = await withRetryAndFallback(
      () =>
        ai.models.generateContent({
          model: FALLBACK_FLASH_MODEL,
          contents: fullPrompt,
          config: buildModelConfig(FALLBACK_FLASH_MODEL),
        }),
      () =>
        ai.models.generateContent({
          model: SECONDARY_FALLBACK_FLASH_MODEL,
          contents: fullPrompt,
          config: buildModelConfig(SECONDARY_FALLBACK_FLASH_MODEL),
        }),
      {
        retries: 2,
        secondaryFallbackFn: () =>
          ai.models.generateContent({
            model: PRIMARY_FLASH_MODEL,
            contents: fullPrompt,
            config: buildModelConfig(PRIMARY_FLASH_MODEL),
          }),
      }
    );

    const rawOut = stripFences(result?.text || '');
    if (!rawOut) {
      throw new Error('Empty translation');
    }

    let translatedTitle = title;
    let translatedContent = rawOut;
    const markerIdx = rawOut.indexOf('---CONTENT---');
    if (markerIdx >= 0) {
      const headerPart = rawOut.slice(0, markerIdx).trim();
      const titleMatch = headerPart.match(/^TITLE:\s*(.+)$/im);
      if (titleMatch && titleMatch[1]?.trim()) {
        translatedTitle = titleMatch[1].trim();
      }
      translatedContent = stripFences(rawOut.slice(markerIdx + '---CONTENT---'.length));
    }

    if (!translatedContent) {
      throw new Error('Empty translated body');
    }

    const payload = { title: translatedTitle, content: translatedContent };
    await setCachedValue(cacheKey, payload, 60 * 60 * 24 * 14);

    return res.status(200).json({
      ok: true,
      lang: targetLang,
      title: translatedTitle,
      content: translatedContent,
      source: 'live',
    });
  } catch (error) {
    console.warn('translate-content fallback:', error?.message || error);
    return res.status(200).json({
      ok: false,
      lang: targetLang,
      title,
      content,
      message: 'Traduction indisponible pour le moment.',
    });
  }
}
