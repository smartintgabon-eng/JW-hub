import React, { useState, useEffect } from 'react';
import { Search, Link as LinkIcon, Calendar, Loader2, ShieldCheck, Plus, Minus, Info } from 'lucide-react'; 
import { StudyPart, GeneratedStudy, AppSettings, AppView } from '../types.ts'; 
import { generateStudyContent, performSearch } from '../services/geminiService.ts';
import { useI18n } from '../i18n/I18nContext.tsx';
import ContentInclusion, { ContentOptions } from './ContentInclusion.tsx';
import ResilientImage from './ResilientImage.tsx';

interface Props {
  type: 'WATCHTOWER' | 'MINISTRY';
  onGenerated: (study: GeneratedStudy) => void;
  settings: AppSettings;
  setGlobalLoadingMessage: (message: string | null) => void; 
}

const StudyTool: React.FC<Props> = ({ type, onGenerated, settings, setGlobalLoadingMessage }) => {
  const { t, languageMeta } = useI18n();
  const [mainLink, setMainLink] = useState('');
  const [extraLinks, setExtraLinks] = useState<string[]>([]);
  const [manualText, setManualText] = useState('');
  const [useManual, setUseManual] = useState(type === 'WATCHTOWER');
  const [deepScraping, setDeepScraping] = useState(type === 'MINISTRY');
  const [loading, setLoading] = useState(false);
  const [articleConfirmed, setArticleConfirmed] = useState<any>(null);
  const [streamingText, setStreamingText] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const [contentOptions, setContentOptions] = useState<ContentOptions>({
    includeArticles: false,
    includeImages: false,
    includeVideos: false,
    includeVerses: true,
    articleLinks: [],
  });

  useEffect(() => {
    try {
      const savedMainLink = localStorage.getItem(`${type}-mainLink`);
      if (savedMainLink) setMainLink(savedMainLink);
      const savedExtraLinks = localStorage.getItem(`${type}-extraLinks`);
      if (savedExtraLinks) setExtraLinks(JSON.parse(savedExtraLinks));
      const savedManualText = localStorage.getItem(`${type}-manualText`);
      if (savedManualText) setManualText(savedManualText);
      const savedUseManual = localStorage.getItem(`${type}-useManual`);
      if (savedUseManual) setUseManual(JSON.parse(savedUseManual));
      const saved = localStorage.getItem('cached_link_' + type);
      if (saved) setMainLink(saved);
    } catch {
      // Ignore storage errors
    }
  }, [type]);

  useEffect(() => {
    try {
      localStorage.setItem('cached_link_' + type, mainLink);
    } catch {
      // Ignore
    }
  }, [mainLink, type]);
  useEffect(() => {
    try {
      localStorage.setItem(`${type}-extraLinks`, JSON.stringify(extraLinks));
    } catch {
      // Ignore
    }
  }, [extraLinks, type]);
  useEffect(() => {
    try {
      localStorage.setItem(`${type}-manualText`, manualText);
    } catch {
      // Ignore
    }
  }, [manualText, type]);
  useEffect(() => {
    try {
      localStorage.setItem(`${type}-useManual`, JSON.stringify(useManual));
    } catch {
      // Ignore
    }
  }, [useManual, type]);

  const addExtraLink = () => {
    if (extraLinks.length < 5) {
      setExtraLinks([...extraLinks, '']);
    }
  };
  const removeExtraLink = (idx: number) => setExtraLinks(extraLinks.filter((_, i) => i !== idx));
  const updateExtraLink = (idx: number, val: string) => {
    const next = [...extraLinks];
    next[idx] = val;
    setExtraLinks(next);
  };

  const handleInitialScan = async () => {
    if ((!mainLink && !useManual) || (useManual && !manualText)) {
      setError(t('studyProvideLinkOrText'));
      return;
    }
    setLoading(true);
    setError(null);
    setGlobalLoadingMessage(t('studyAnalysisProgress'));

    try {
      if (useManual) {
        setArticleConfirmed({
          previewTitle: `${t('studyManualInput')} (${type === 'WATCHTOWER' ? t('studyTitleWatchtower') : t('studyTitleMinistry')})`,
          previewSummary: t('studyReadyForAnalysis'),
          previewImage: null,
          previewInfos: '',
        });
      } else {
        const data = await performSearch(mainLink, settings, { ...contentOptions, deepScraping }, true);
        setArticleConfirmed(data);
      }
    } catch (err: any) {
      setError(err?.message || t('studyCannotAccess'));
    } finally {
      setLoading(false);
      setGlobalLoadingMessage(null);
    }
  };

  const startGeneration = async (part: StudyPart | 'tout') => {
    setLoading(true);
    setError(null);
    setStreamingText('');
    setGlobalLoadingMessage(`${t('studyGenerating')} ${part.replace(/_/g, ' ')}...`);

    try {
      const combinedInput = !useManual
        ? mainLink + (extraLinks.length ? '\n' + extraLinks.join('\n') : '')
        : manualText || '';

      const study = await generateStudyContent(
        type === 'WATCHTOWER' ? AppView.WATCHTOWER : AppView.MINISTRY,
        combinedInput,
        settings,
        {
          ...contentOptions,
          deepScraping,
        },
        part,
        undefined,
        (text) => setStreamingText(text)
      );

      onGenerated({
        ...study,
        title:
          study.title && study.title !== 'Nouvelle Étude' && study.title !== 'Generated Content'
            ? study.title
            : articleConfirmed?.previewTitle || study.title,
        part: part === 'tout' ? undefined : (part as StudyPart),
        category: type === 'WATCHTOWER' ? 'tour_de_garde' : 'cahier_vie_et_ministere',
        url: useManual
          ? t('studyManualInput')
          : mainLink + (extraLinks.length ? ', ' + extraLinks.join(', ') : ''),
      });

      setMainLink('');
      setExtraLinks([]);
      setManualText('');
      setUseManual(type === 'WATCHTOWER');
      setArticleConfirmed(null);
      setStreamingText('');
    } catch (err: any) {
      setError(err?.message || t('studyGenerationFailed'));
    } finally {
      setLoading(false);
      setGlobalLoadingMessage(null);
    }
  };

  const ministryOptions = [
    { id: 'joyaux_parole_dieu', label: t('minOptJoyaux'), desc: t('minOptJoyauxDesc') },
    { id: 'perles_spirituelles', label: t('minOptPerles'), desc: t('minOptPerlesDesc') },
    { id: 'applique_ministere', label: t('minOptApplique'), desc: t('minOptAppliqueDesc') },
    { id: 'vie_chretienne', label: t('minOptVie'), desc: t('minOptVieDesc') },
    { id: 'etude_biblique_assemblee', label: t('minOptEtude'), desc: t('minOptEtudeDesc') },
    { id: 'tout', label: t('minOptTout'), desc: t('minOptToutDesc') },
  ];

  const mainLinkPlaceholder = `https://www.jw.org/${languageMeta.jwLang}/...`;

  return (
    <div className="max-w-4xl mx-auto space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div className="bg-white/5 border border-white/10 rounded-[2.5rem] p-10 shadow-2xl relative overflow-hidden">
        <h2 className="text-3xl font-black uppercase mb-8 flex items-center gap-4">
          <div className="p-3 bg-[var(--btn-color)] rounded-2xl"><Calendar size={28} /></div>
          {type === 'WATCHTOWER' ? t('studyTitleWatchtower') : t('studyTitleMinistry')}
        </h2>

        {!articleConfirmed ? (
          <div className="space-y-6">
            <div className="flex bg-white/5 p-1 rounded-xl w-fit mb-6">
              <button onClick={() => setUseManual(false)} className={`px-4 py-2 rounded-lg text-xs font-bold uppercase transition-all ${!useManual ? 'bg-white/10 shadow' : 'opacity-40'}`}>{t('studyJwLink')}</button>
              <button onClick={() => setUseManual(true)} className={`px-4 py-2 rounded-lg text-xs font-bold uppercase transition-all ${useManual ? 'bg-white/10 shadow' : 'opacity-40'}`}>{t('studyManualInput')}</button>
            </div>

            {useManual ? (
              <textarea
                value={manualText}
                onChange={(e) => {
                  setManualText(e.target.value);
                  try {
                    localStorage.setItem(`${type}-manualText`, e.target.value);
                  } catch {
                    // Ignore
                  }
                }}
                placeholder={type === 'WATCHTOWER' ? t('studyManualPlaceholderWT') : t('studyManualPlaceholderMin')}
                className="w-full h-64 bg-black/40 border border-white/10 rounded-2xl p-5 outline-none focus:border-[var(--btn-color)] transition-all resize-none"
              />
            ) : (
              <div className="space-y-6">
                <div>
                  <label className="text-[10px] font-black uppercase opacity-40 ml-2 tracking-widest">{t('studyMainLinkLabel')}</label>
                  <div className="relative mt-2">
                    <input
                      type="text"
                      value={mainLink}
                      onChange={(e) => {
                        setMainLink(e.target.value);
                        try {
                          localStorage.setItem(`${type}-mainLink`, e.target.value);
                        } catch {
                          // Ignore
                        }
                      }}
                      placeholder={mainLinkPlaceholder}
                      className="w-full bg-black/40 border border-white/10 rounded-2xl py-5 pl-14 pr-4 focus:border-[var(--btn-color)] outline-none"
                    />
                    <LinkIcon className="absolute left-5 top-1/2 -translate-y-1/2 opacity-30" />
                  </div>
                </div>

                {type === 'MINISTRY' && (
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <label className="text-[10px] font-black uppercase opacity-40 ml-2 tracking-widest">{t('studyExtraLinksLabel')}</label>
                      <button onClick={addExtraLink} className="p-2 bg-[var(--btn-color)]/20 text-[var(--btn-color)] rounded-lg hover:bg-[var(--btn-color)]/30"><Plus size={16}/></button>
                    </div>
                    {!useManual && (
                      <div className="flex items-center gap-3 mt-4 ml-2 mb-4 bg-black/20 p-3 rounded-xl border border-white/5">
                        <input
                          type="checkbox"
                          id="deepScraping"
                          checked={deepScraping}
                          onChange={(e) => setDeepScraping(e.target.checked)}
                          className="w-4 h-4 accent-[var(--btn-color)]"
                        />
                        <label htmlFor="deepScraping" className="text-xs opacity-70 cursor-pointer">
                          {t('studyDeepScrapingLabel')}
                        </label>
                      </div>
                    )}
                    <div className="space-y-3">
                      {extraLinks.map((link, i) => (
                        <div key={i} className="flex gap-2">
                          <input type="text" value={link} onChange={(e) => updateExtraLink(i, e.target.value)} placeholder={t('studyExtraLinkPlaceholder')} className="flex-1 bg-black/40 border border-white/10 rounded-xl py-3 px-4 focus:border-[var(--btn-color)] outline-none text-sm" />
                          <button onClick={() => removeExtraLink(i)} className="p-3 text-red-400 bg-red-400/10 rounded-xl"><Minus size={16}/></button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {error && <div className="p-4 bg-red-400/10 text-red-400 rounded-xl text-xs font-bold">{error}</div>}

            <button
              onClick={handleInitialScan}
              disabled={loading || ((!mainLink && !useManual) || (useManual && !manualText))}
              style={{ backgroundColor: 'var(--btn-color)', color: 'var(--btn-text)' }}
              className="w-full py-6 rounded-2xl font-black uppercase tracking-widest flex items-center justify-center gap-3 active:scale-95 disabled:opacity-30"
            >
              {loading ? <Loader2 className="animate-spin" /> : <Search />}
              {t('studyConfirmArticle')}
            </button>
          </div>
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
                <span className="text-[10px] font-black uppercase text-[var(--btn-color)] tracking-widest">{t('studyArticleIdentified')}</span>
                <h3 className="text-2xl font-black mt-1 uppercase tracking-tight">{articleConfirmed.previewTitle || articleConfirmed.title}</h3>
                <p className="text-sm opacity-50 mt-2 italic">{articleConfirmed.previewSummary || t('studyReadyForAnalysis')}</p>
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
              <button onClick={() => setArticleConfirmed(null)} className="text-xs font-bold opacity-30 hover:opacity-100 uppercase underline">{t('change')}</button>
            </div>

            <ContentInclusion options={contentOptions} onChange={setContentOptions} />

            {error && <div className="p-4 bg-red-400/10 text-red-400 rounded-xl text-xs font-bold">{error}</div>}

            {streamingText && (
              <div className="p-6 bg-black/40 border border-white/5 rounded-2xl max-h-60 overflow-y-auto text-sm opacity-80 font-serif leading-relaxed">
                {streamingText}
              </div>
            )}

            {type === 'MINISTRY' ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {ministryOptions.map((opt) => (
                  <button
                    key={opt.id}
                    disabled={loading}
                    onClick={() => startGeneration(opt.id as StudyPart)}
                    className="p-6 bg-white/5 border border-white/10 rounded-2xl text-left hover:bg-white/10 hover:border-[var(--btn-color)] transition-all group disabled:opacity-30"
                  >
                    <h4 className="font-black uppercase text-sm group-hover:text-[var(--btn-color)]">{opt.label}</h4>
                    <p className="text-[10px] opacity-40 mt-1">{opt.desc}</p>
                  </button>
                ))}
              </div>
            ) : (
              <button
                onClick={() => startGeneration('tout')}
                disabled={loading}
                style={{ backgroundColor: 'var(--btn-color)', color: 'var(--btn-text)' }}
                className="w-full py-8 rounded-2xl font-black uppercase tracking-widest shadow-2xl flex items-center justify-center gap-4 active:scale-95 disabled:opacity-30"
              >
                {loading ? <Loader2 className="animate-spin" size={28} /> : <ShieldCheck size={32} />}
                {t('studyLaunchFullAnalysis')}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default StudyTool;