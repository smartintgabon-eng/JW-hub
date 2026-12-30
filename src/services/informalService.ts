import { AppLanguage } from '../i18n/languages.ts';
import { InformalCriteriaId, SocialPlatformId } from '../utils/socialPlatforms.ts';

export type InformalSourceTag = 'home' | 'moreTopics' | 'questions' | 'search' | 'wol' | 'web';
export type InformalAdjustMode = 'shorter' | 'longer';

export interface InformalMessageRequest {
  platform: SocialPlatformId;
  criteria: InformalCriteriaId;
  country?: string;
  topic?: string;
  instructions?: string;
  language: AppLanguage;
  adjustMode?: InformalAdjustMode;
  currentMessage?: string;
  cachedDossier?: string;
  previousSources?: InformalSourceTag[];
}

export interface InformalMessageResponse {
  ok: boolean;
  message: string;
  platform: SocialPlatformId;
  themeTitle?: string;
  verificationPassed?: boolean;
  sourcesConsulted?: InformalSourceTag[];
  dossierSummary?: string;
  error?: string;
}

export async function generateInformalMessage(
  payload: InformalMessageRequest,
  signal?: AbortSignal
): Promise<InformalMessageResponse> {
  const response = await fetch('/api/generate-informal', {
    method: 'POST',
    cache: 'no-store',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(payload),
    signal,
  });

  const rawText = await response.text();
  if (!rawText || rawText.trim().toLowerCase().startsWith('<')) {
    throw new Error('Réponse invalide du serveur.');
  }

  let data: InformalMessageResponse;
  try {
    data = JSON.parse(rawText);
  } catch {
    throw new Error('Impossible de lire la réponse du serveur.');
  }

  if (!response.ok || !data?.ok || !data?.message) {
    throw new Error(data?.error || 'Impossible de générer la proposition pour le moment.');
  }

  return data;
}
