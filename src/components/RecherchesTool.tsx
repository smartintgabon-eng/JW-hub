import React, { useState, useEffect } from 'react';
import { Search, Loader2, AlertTriangle, Info } from 'lucide-react';
import { AppSettings, GeneratedStudy } from '../types.ts';
import { performSearch } from '../services/geminiService.ts';
import { saveInputState, loadInputState } from '../utils/storage.ts';
import { useI18n } from '../i18n/I18nContext.tsx';
import ContentInclusion, { ContentOptions } from './ContentInclusion.tsx';
import ResilientImage from './ResilientImage.tsx';

interface Props {
  onGenerated: (study: GeneratedStudy) => void;
  settings: AppSettings;
  setGlobalLoadingMessage: (message: string | null) => void;
}

const RecherchesTool: React.FC<Props> = ({ onGenerated, settings, setGlobalLoadingMessage }) => {
  const { t, language } = useI18n();
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [articleConfirmed, setArticleConfirmed] = useState<any>(null);
  const [streamingText, setStreamingText] = useState<string>('');
  const [contentOptions, setContentOptions] = useState<ContentOptions>({
    includeArticles: false,
    includeImages: false,
    includeVideos: false,
    includeVerses: false,
    articleLinks: [],
  });

  useEffect(() => {
    setQuery(loadInputState('recherches-query', ''));
  }, []);

  useEffect(() => {
    saveInputState('recherches-query', query);
  }, [query]);

  const handleInitialScan = async () => {
    if (!query.trim()) {
      setError(t('enterQuery'));
      return;
    }
    setLoading(true);
    setError(null);
    setArticleConfirmed(null);
    setGlobalLoadingMessage(t('articleSearchInProgress'));

    try {
      const data = await performSearch(query, settings, undefined, true);
      if (data.previewTitle) {
        setArticleConfirmed(data);
      } else {
        setError(t('noArticleFound'));
      }
    } catch (err: any) {
      setError(err?.message || t('cannotConfirmArticle'));
    } finally {
      setLoading(false);
      setGlobalLoadingMessage(null);
    }
  };

  const handleGenerateContent = async () => {
    if (!query.trim() || !articleConfirmed) return;
    setLoading(true);
    setError(null);
    setStreamingText('');
    setGlobalLoadingMessage(t('analysisInProgress'));

    try {
      const confirmedUrl =
        articleConfirmed?.url && !String(articleConfirmed.url).includes('/wol/h/')
          ? String(articleConfirmed.url)
          : '';

      const data = await performSearch(
        query,
        settings,
        contentOptions,
        false,
        (text) => {
          setStreamingText(text);
        },
        undefined,
        confirmedUrl
      );

      let safeDate = '';
      try {
        safeDate = new Date().toLocaleDateString(language);
      } catch {
        safeDate = new Date().toLocaleDateString('fr-FR');
      }

      const study: GeneratedStudy = {
        id: Date.now().toString(),
        type: 'RECHERCHES',
        title: data?.title || articleConfirmed?.previewTitle || query,
        date: safeDate,
        content: data.text,
        rawSources: [],
        aiExplanation: data.text,
        timestamp: Date.now(),
        category: 'recherches',
        url: confirmedUrl ? [confirmedUrl] : [query],
      };

      onGenerated(study);
      setQuery('');
      setArticleConfirmed(null);
      setStreamingText('');
    } catch (err: any) {
      setError(err?.message || t('studyGenerationFailed'));
    } finally {
      setLoading(false);
      setGlobalLoadingMessage(null);
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div className="bg-white/5 p-8 rounded-[2rem] border border-white/10 shadow-2xl">
        <h2 className="text-2xl font-black uppercase mb-6 flex items-center gap-3">
          <Search className="text-[var(--btn-color)]" /> {t('advancedSearch')}
        </h2>
        
        {!articleConfirmed ? (
          <>
            <textarea
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('searchPlaceholder')}
              className="w-full h-32 bg-black/40 border border-white/10 rounded-2xl p-5 outline-none focus:border-[var(--btn-color)] transition-all resize-none mb-4"
            />

            {error && (
              <div className="p-4 bg-red-500/10 text-red-400 rounded-xl mb-4 flex items-center gap-2">
                <AlertTriangle size={20} /> <span className="text-sm">{error}</span>
              </div>
            )}

            <button
              onClick={handleInitialScan}
              disabled={loading || !query.trim()}
              style={{ backgroundColor: 'var(--btn-color)', color: 'var(--btn-text)' }}
              className="w-full py-5 rounded-xl font-black uppercase tracking-widest flex items-center justify-center gap-3 active:scale-95 disabled:opacity-30 transition-all"
            >
              {loading ? <Loader2 className="animate-spin" /> : <Search />}
              <span>{t('searchArticle')}</span>
            </button>
          </>
        ) : (
          <div className="animate-in fade-in zoom-in duration-500 space-y-8">
            <div className="p-8 bg-white/5 border border-white/10 rounded-[2rem] flex flex-col md:flex-row gap-8 items-center">
              {articleConfirmed.previewImage && (
                <ResilientImage
                  src={articleConfirmed.previewImage}
                  alt={articleConfirmed.previewTitle || 'Article'}
                  fallbackLabel={t('illustrationFallback')}
                  variant="preview"
                  className="w-32 h-32 shadow-xl"
                />
              )}
              <div className="flex-1 text-center md:text-left">
                <span className="text-[10px] font-black uppercase text-[var(--btn-color)] tracking-widest">{t('articleFound')}</span>
                <h3 className="text-2xl font-black mt-1 uppercase tracking-tight">{articleConfirmed.previewTitle}</h3>
                <p className="text-sm opacity-50 mt-2 italic">{articleConfirmed.previewSummary}</p>
                {articleConfirmed.previewInfos && (
                  <p className="text-xs opacity-40 mt-2 flex items-center gap-2">
                    <Info size={14} className="text-[var(--btn-color)]" /> {t('studyKeyInfos')} {articleConfirmed.previewInfos}
                  </p>
                )}
                <div className="mt-4 space-y-2 border-t border-white/5 pt-4">
                  {(articleConfirmed.theme || articleConfirmed.previewTitle) && (
                    <p className="text-sm font-bold text-[var(--btn-color)] flex items-center gap-2">
                      <span className="opacity-40 text-[10px] uppercase tracking-widest">{t('studyThemeLabel')}</span> {articleConfirmed.theme || articleConfirmed.previewTitle}
                    </p>
                  )}
                  {articleConfirmed.mainTheme && (
                    <p className="text-sm font-bold text-white/80 flex items-center gap-2">
                      <span className="opacity-40 text-[10px] uppercase tracking-widest">{t('studyMainThemeLabel')}</span> {articleConfirmed.mainTheme}
                    </p>
                  )}
                  {articleConfirmed.keyVerse && (
                    <p className="text-sm italic text-white/60 flex items-center gap-2">
                      <span className="opacity-40 text-[10px] uppercase tracking-widest not-italic">{t('studyKeyVerseLabel')}</span> {articleConfirmed.keyVerse}
                    </p>
                  )}
                </div>
              </div>
              <button onClick={() => setArticleConfirmed(null)} className="text-xs font-bold opacity-30 hover:opacity-100 uppercase underline">{t('changeSearch')}</button>
            </div>
            
            <ContentInclusion options={contentOptions} onChange={setContentOptions} />

            {error && (
              <div className="p-4 bg-red-500/10 text-red-400 rounded-xl mb-4 flex items-center gap-2">
                <AlertTriangle size={20} /> <span className="text-sm">{error}</span>
              </div>
            )}

            {streamingText && (
              <div className="p-6 bg-black/40 border border-white/5 rounded-2xl mb-4 max-h-60 overflow-y-auto text-sm opacity-80 font-serif leading-relaxed">
                {streamingText}
              </div>
            )}

            <button
              onClick={handleGenerateContent}
              disabled={loading}
              style={{ backgroundColor: 'var(--btn-color)', color: 'var(--btn-text)' }}
              className="w-full py-8 rounded-2xl font-black uppercase tracking-widest shadow-2xl flex items-center justify-center gap-4 active:scale-95 disabled:opacity-30"
            >
              {loading ? <Loader2 className="animate-spin" /> : <Info size={32} />}
              <span>{t('generateFullExplanation')}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

export default RecherchesTool;