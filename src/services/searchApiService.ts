// src/services/searchApiService.ts
import { AppSettings, GeneratedStudy } from '../types';
import { ContentOptions } from '../components/ContentInclusion';

const extractApiErrorMessage = async (response: Response): Promise<string> => {
  let rawText = '';
  try {
    rawText = (await response.text()).trim();
  } catch {
    rawText = '';
  }

  if (rawText) {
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
    trimmed.startsWith('⚠️ Quota') ||
    trimmed.startsWith('⚠️ Surcharge') ||
    trimmed.startsWith('⚠️ Erreur') ||
    trimmed.startsWith('QUOTA ERROR:') ||
    trimmed.startsWith('QUOTA_EXCEEDED:')
  );
};

export const callSearchContentApi = async (
  questionOrSubject: string,
  settings: AppSettings,
  confirmMode: boolean,
  contentOptions?: ContentOptions,
  onStream?: (text: string) => void,
  part?: string
): Promise<{
  text: string;
  title: string;
  theme?: string;
  rawSources?: GeneratedStudy['rawSources'];
  aiExplanation?: string;
  previewTitle?: string;
  previewSummary?: string;
  previewImage?: string;
  previewInfos?: string;
  mainTheme?: string;
  keyVerse?: string;
  url?: string;
}> => {
  const controller = new AbortController();

  const response = await fetch('/api/search-content', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    signal: controller.signal,
    body: JSON.stringify({
      questionOrSubject,
      settings,
      confirmMode,
      contentOptions,
      part,
      articleReferences: contentOptions?.articleLinks,
    }),
  });

  if (!response.ok) {
    throw new Error(await extractApiErrorMessage(response));
  }

  if (confirmMode) {
    const data = await response.json();
    if (data?.error || (!data?.previewTitle && data?.message)) {
      throw new Error(data?.message || "Impossible de confirmer l'article.");
    }
    return data;
  }

  const reader = response.body?.getReader();
  const decoder = new TextDecoder();
  let fullText = '';

  if (reader) {
    let done = false;
    while (!done) {
      const { done: streamDone, value } = await reader.read();
      done = streamDone;

      if (value) {
        const chunk = decoder.decode(value, { stream: true });
        fullText += chunk;

        if (onStream && !isFatalErrorText(fullText)) {
          onStream(fullText);
        }
      }
    }
  } else {
    const data = await response.json();
    fullText = data?.text || '';
    if (isFatalErrorText(fullText)) {
      throw new Error(fullText.trim());
    }
    if (onStream) onStream(fullText);

    return {
      text: fullText,
      title: data?.title || questionOrSubject,
      theme: data?.theme,
      rawSources: data?.rawSources,
      aiExplanation: data?.aiExplanation || fullText,
    };
  }

  if (!fullText.trim() || isFatalErrorText(fullText)) {
    throw new Error(fullText.trim() || "Aucune réponse reçue du serveur.");
  }

  let extractedTitle = questionOrSubject;
  const titleMatch = fullText.match(/^#\s+(.+)$/m);
  if (titleMatch?.[1]) {
    extractedTitle = titleMatch[1].trim();
  }

  return {
    text: fullText,
    title: extractedTitle,
    aiExplanation: fullText,
  };
};
