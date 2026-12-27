import React, { createContext, useContext, useState, useEffect, useCallback, useRef, useMemo } from 'react';
import {
  AppLanguage,
  LanguageMeta,
  getLanguageMeta,
  normalizeLanguageCode,
} from './languages.ts';
import {
  BASE_TRANSLATIONS,
  FR_TRANSLATIONS,
  TranslationDict,
  TranslationKey,
  interpolate,
} from './translations.ts';

const UI_CACHE_PREFIX = 'jw_ui_i18n_v1_';

interface I18nContextValue {
  language: AppLanguage;
  languageMeta: LanguageMeta;
  t: (key: TranslationKey, vars?: Record<string, string | number>) => string;
  isTranslatingUi: boolean;
  translateError: string | null;
  setLanguage: (lang: AppLanguage) => void;
}

const defaultContext: I18nContextValue = {
  language: 'fr',
  languageMeta: getLanguageMeta('fr'),
  t: (key, vars) => interpolate(FR_TRANSLATIONS[key] ?? key, vars),
  isTranslatingUi: false,
  translateError: null,
  setLanguage: () => {},
};

const I18nContext = createContext<I18nContextValue>(defaultContext);

function readCachedDictionary(lang: AppLanguage): Partial<TranslationDict> | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(`${UI_CACHE_PREFIX}${lang}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Partial<TranslationDict>) : null;
  } catch {
    return null;
  }
}

function writeCachedDictionary(lang: AppLanguage, dict: TranslationDict): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(`${UI_CACHE_PREFIX}${lang}`, JSON.stringify(dict));
  } catch {
    // Ignore storage quota errors
  }
}

interface I18nProviderProps {
  language: AppLanguage;
  onLanguageChange: (lang: AppLanguage) => void;
  children: React.ReactNode;
}

export const I18nProvider: React.FC<I18nProviderProps> = ({
  language: rawLanguage,
  onLanguageChange,
  children,
}) => {
  const language = normalizeLanguageCode(rawLanguage);
  const languageMeta = useMemo(() => getLanguageMeta(language), [language]);

  const [dynamicDict, setDynamicDict] = useState<Partial<TranslationDict> | null>(() => {
    if (language === 'fr' || language === 'en' || language === 'es') return null;
    return null; // Loaded inside useEffect to prevent SSR/hydration mismatch
  });
  const [isTranslatingUi, setIsTranslatingUi] = useState(false);
  const [translateError, setTranslateError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  // Sync <html lang="..." dir="..."> safely on client
  useEffect(() => {
    if (typeof document === 'undefined') return;
    try {
      document.documentElement.lang = language;
      document.documentElement.dir = languageMeta.dir;
    } catch {
      // Ignore DOM restrictions
    }
  }, [language, languageMeta.dir]);

  // Load or fetch translated UI dictionary for non-bundled languages
  useEffect(() => {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    setTranslateError(null);

    if (language === 'fr' || language === 'en' || language === 'es') {
      setDynamicDict(null);
      setIsTranslatingUi(false);
      return;
    }

    const baseKeys = Object.keys(FR_TRANSLATIONS) as TranslationKey[];
    const cached = readCachedDictionary(language);
    if (cached) {
      const hasAllKeys = baseKeys.every((k) => typeof cached[k] === 'string' && cached[k]!.trim().length > 0);
      setDynamicDict(cached);
      if (hasAllKeys) {
        setIsTranslatingUi(false);
        return;
      }
    } else {
      setDynamicDict(null);
    }

    const controller = new AbortController();
    abortRef.current = controller;
    setIsTranslatingUi(true);

    const fetchTranslations = async () => {
      try {
        const res = await fetch('/api/translate-ui', {
          method: 'POST',
          cache: 'no-store',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({
            targetLang: language,
            dictionary: FR_TRANSLATIONS,
          }),
          signal: controller.signal,
        });

        if (!res.ok) {
          throw new Error('HTTP error');
        }
        const rawText = await res.text();
        if (rawText.trim().toLowerCase().startsWith('<')) {
          throw new Error('Invalid response');
        }
        const data = JSON.parse(rawText);
        if (controller.signal.aborted) return;

        if (data?.translations && typeof data.translations === 'object') {
          const merged: TranslationDict = { ...FR_TRANSLATIONS };
          for (const k of baseKeys) {
            const v = data.translations[k];
            if (typeof v === 'string' && v.trim()) {
              merged[k] = v.trim();
            }
          }
          setDynamicDict(merged);
          if (data?.ok) {
            writeCachedDictionary(language, merged);
          } else {
            setTranslateError(merged.translatingUiError || FR_TRANSLATIONS.translatingUiError);
          }
        } else {
          setTranslateError(FR_TRANSLATIONS.translatingUiError);
        }
      } catch (err: any) {
        if (err?.name === 'AbortError' || controller.signal.aborted) return;
        setTranslateError(FR_TRANSLATIONS.translatingUiError);
      } finally {
        if (!controller.signal.aborted) {
          setIsTranslatingUi(false);
        }
      }
    };

    fetchTranslations();

    return () => {
      controller.abort();
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
    };
  }, [language]);

  const activeDict: TranslationDict = useMemo(() => {
    if (language === 'fr' || language === 'en' || language === 'es') {
      return BASE_TRANSLATIONS[language];
    }
    if (dynamicDict) {
      return { ...FR_TRANSLATIONS, ...dynamicDict };
    }
    return FR_TRANSLATIONS;
  }, [language, dynamicDict]);

  const t = useCallback(
    (key: TranslationKey, vars?: Record<string, string | number>) => {
      const template = activeDict[key] ?? FR_TRANSLATIONS[key] ?? key;
      return interpolate(template, vars);
    },
    [activeDict]
  );

  const setLanguage = useCallback(
    (nextLang: AppLanguage) => {
      onLanguageChange(normalizeLanguageCode(nextLang));
    },
    [onLanguageChange]
  );

  const value = useMemo<I18nContextValue>(
    () => ({
      language,
      languageMeta,
      t,
      isTranslatingUi,
      translateError,
      setLanguage,
    }),
    [language, languageMeta, t, isTranslatingUi, translateError, setLanguage]
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
};

export function useI18n(): I18nContextValue {
  return useContext(I18nContext);
}
