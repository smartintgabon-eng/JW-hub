// src/services/apiService.ts
import { StudyPart, PredicationType, AppSettings, GeneratedStudy } from '../types';
import { ContentOptions } from '../components/ContentInclusion';

const isHtmlPayload = (text: string, contentType?: string | null): boolean => {
  const lower = text.trim().toLowerCase();
  return (
    Boolean(contentType?.toLowerCase().includes('text/html')) ||
    lower.startsWith('<!doctype') ||
    lower.startsWith('<html')
  );
};

const clearStaleServiceWorkers = async (): Promise<void> => {
  try {
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map((r) => r.unregister()));
    }
    if (typeof caches !== 'undefined') {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k)));
    }
  } catch {
    // Ignore SW cleanup errors in restricted contexts
  }
};

const fetchApiWithRecovery = async (
  endpoint: string,
  payload: Record<string, any>,
  signal?: AbortSignal
): Promise<Response> => {
  const doFetch = (url: string, bodyPayload: Record<string, any>) =>
    fetch(url, {
      method: 'POST',
      cache: 'no-store',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        Accept: bodyPayload.preferJson ? 'application/json' : 'application/json, text/plain, */*',
        'X-Requested-With': 'XMLHttpRequest',
      },
      signal,
      body: JSON.stringify(bodyPayload),
    });

  let response = await doFetch(endpoint, payload);
  let ct = (response.headers.get('content-type') || '').toLowerCase();

  if (ct.includes('text/html') || response.redirected) {
    await clearStaleServiceWorkers();
    response = await doFetch(`${endpoint}?_nc=${Date.now()}`, payload);
    ct = (response.headers.get('content-type') || '').toLowerCase();
  }

  if ((ct.includes('text/html') || response.redirected) && !payload.preferJson) {
    response = await doFetch(`${endpoint}?_json=1&_nc=${Date.now()}`, { ...payload, preferJson: true });
  }

  return response;
};

const parseJsonSafely = async <T = any>(response: Response): Promise<T> => {
  const rawText = await response.text();
  if (isHtmlPayload(rawText, response.headers.get('content-type'))) {
    throw new Error(
      `⚠️ Réponse HTML inattendue reçue du serveur (${response.status}). Veuillez actualiser l'onglet.`
    );
  }
  try {
    return JSON.parse(rawText) as T;
  } catch {
    throw new Error(
      `⚠️ Réponse JSON invalide reçue du serveur (${response.status}).`
    );
  }
};

const extractApiErrorMessage = async (response: Response): Promise<string> => {
  let rawText = '';
  try {
    rawText = (await response.text()).trim();
  } catch {
    rawText = '';
  }

  if (rawText) {
    if (isHtmlPayload(rawText, response.headers.get('content-type'))) {
      return `⚠️ Réponse HTML inattendue reçue du serveur (${response.status}). Veuillez actualiser l'onglet.`;
    }
    try {
      const parsed = JSON.parse(rawText);
      if (typeof parsed?.message === 'string' && parsed.message.trim()) {
        return parsed.message.trim();
      }
    } catch {
      return rawText;
    }
  }

  if (response.status === 429) {
    return "⚠️ Quota Gemini temporairement atteint (429). Veuillez patienter 30 à 60 secondes avant de réessayer.";
  }
  if (response.status === 503) {
    return "⚠️ Surcharge temporaire des serveurs Gemini (503). Veuillez réessayer dans quelques secondes.";
  }
  return `Erreur serveur (${response.status}).`;
};

const isFatalErrorText = (text: string): boolean => {
  const trimmed = text.trim();
  return (
    trimmed.startsWith('⚠️') ||
    trimmed.startsWith('QUOTA ERROR:') ||
    trimmed.startsWith('QUOTA_EXCEEDED:') ||
    isHtmlPayload(trimmed)
  );
};

export const callGenerateContentApi = async (
  type: 'WATCHTOWER' | 'MINISTRY' | 'PREDICATION' | 'DISCOURS' | 'DISCOURS_THEME',
  input: string | string[],
  part: StudyPart = 'tout',
  settings: AppSettings,
  isInitialSearchForPreview: boolean = false,
  preachingType: PredicationType | undefined,
  contentOptions?: ContentOptions,
  extraParams?: Record<string, any>,
  onStream?: (text: string) => void
): Promise<{ text: string; title: string; theme?: string; rawSources?: GeneratedStudy['rawSources']; aiExplanation?: string }> => {

  const controller = new AbortController();

  const payload = {
    type,
    input,
    part,
    settings,
    isInitialSearchForPreview,
    preachingType,
    contentOptions,
    articleReferences: contentOptions?.articleLinks,
    ...extraParams,
  };

  const response = await fetchApiWithRecovery('/api/generate-content', payload, controller.signal);

  if (!response.ok) {
    throw new Error(await extractApiErrorMessage(response));
  }

  const contentType = response.headers.get('content-type') || '';
  if (contentType.toLowerCase().includes('text/html')) {
    throw new Error(
      `⚠️ Réponse HTML inattendue reçue du serveur (${response.status}). Veuillez actualiser l'onglet.`
    );
  }

  if (contentType.toLowerCase().includes('application/json') || !response.body?.getReader) {
    const data = await parseJsonSafely<any>(response);
    if (data?.error) {
      throw new Error(String(data?.message || 'Une erreur serveur est survenue.').trim());
    }
    const jsonText = String(data?.text || '').trim();
    if (isFatalErrorText(jsonText)) {
      throw new Error(jsonText);
    }
    if (onStream && jsonText) onStream(jsonText);

    if (type === 'DISCOURS_THEME') {
      return data;
    }

    return {
      text: jsonText,
      title: data?.title || 'Generated Content',
      theme: data?.theme,
      rawSources: data?.rawSources,
      aiExplanation: data?.aiExplanation || jsonText,
    };
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let fullText = '';

  let done = false;
  while (!done) {
    const { done: streamDone, value } = await reader.read();
    done = streamDone;

    if (value) {
      const chunk = decoder.decode(value, { stream: true });
      fullText += chunk;

      if (isHtmlPayload(fullText, contentType)) {
        throw new Error(
          `⚠️ Réponse HTML inattendue reçue du serveur (${response.status}). Veuillez actualiser l'onglet.`
        );
      }

      const trimmedStart = fullText.trimStart();
      if (onStream && trimmedStart && !isFatalErrorText(trimmedStart)) {
        onStream(trimmedStart);
      }
    }
  }

  const cleanText = fullText.trim();
  if (!cleanText || isFatalErrorText(cleanText)) {
    throw new Error(
      isHtmlPayload(cleanText, contentType)
        ? `⚠️ Réponse HTML inattendue reçue du serveur (${response.status}). Veuillez actualiser l'onglet.`
        : cleanText || 'Aucune réponse reçue du serveur.'
    );
  }

  if (type === 'DISCOURS_THEME') {
    return { text: cleanText, title: cleanText, theme: cleanText };
  }

  let extractedTitle = 'Generated Content';
  const titleMatch = cleanText.match(/^#\s+(.+)$/m);
  if (titleMatch) {
    extractedTitle = titleMatch[1].trim();
  } else {
    const lines = cleanText.split('\n').filter((l) => l.trim().length > 0);
    if (lines.length > 0) {
      extractedTitle = lines[0].replace(/^#+\s*/, '').trim();
    }
  }

  return {
    text: cleanText,
    title: extractedTitle,
    aiExplanation: cleanText,
  };
};
