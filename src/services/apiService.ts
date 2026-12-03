// src/services/apiService.ts
import { StudyPart, PredicationType, AppSettings, GeneratedStudy } from '../types'; // Import GeneratedStudy type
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

  const response = await fetch('/api/generate-content', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    signal: controller.signal,
    body: JSON.stringify({
      type,
      input,
      part,
      settings,
      isInitialSearchForPreview,
      preachingType,
      contentOptions,
      articleReferences: contentOptions?.articleLinks,
      ...extraParams 
    }),
  });

  if (!response.ok) {
    throw new Error(await extractApiErrorMessage(response));
  }

  // Handle Streaming Response
  const reader = response.body?.getReader();
  const decoder = new TextDecoder();
  let fullText = "";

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
    // Fallback for non-streaming response (e.g. cached JSON)
    const data = await response.json();
    fullText = data?.text || "";
    if (isFatalErrorText(fullText)) {
      throw new Error(fullText.trim());
    }
    if (onStream) onStream(fullText);
    
    if (type === 'DISCOURS_THEME') {
      return data;
    }
    
    return { 
      text: fullText, 
      title: data?.title || "Generated Content",
      theme: data?.theme,
      rawSources: data?.rawSources,
      aiExplanation: data?.aiExplanation || fullText
    };
  }

  if (!fullText.trim() || isFatalErrorText(fullText)) {
    throw new Error(fullText.trim() || "Aucune réponse reçue du serveur.");
  }

  if (type === 'DISCOURS_THEME') {
    return { text: fullText, title: fullText, theme: fullText };
  }

  let extractedTitle = "Generated Content";
  const titleMatch = fullText.match(/^#\s+(.+)$/m);
  if (titleMatch) {
    extractedTitle = titleMatch[1].trim();
  } else {
    // Fallback: try to find any first line that looks like a title
    const lines = fullText.split('\n').filter(l => l.trim().length > 0);
    if (lines.length > 0) {
      extractedTitle = lines[0].replace(/^#+\s*/, '').trim();
    }
  }

  return { 
    text: fullText, 
    title: extractedTitle,
    aiExplanation: fullText
  };
};
