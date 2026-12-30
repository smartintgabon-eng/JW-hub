import React, { useState, useEffect } from 'react';
import { Megaphone, Loader2, AlertTriangle, BookOpen, Link as LinkIcon, Handshake, CornerRightDown, ChevronRight, ChevronLeft, Search, MessageSquareText } from 'lucide-react';
import { AppSettings, GeneratedStudy, PredicationType, AppView } from '../types.ts';
import { generateStudyContent } from '../services/geminiService.ts';
import { saveInputState, loadInputState } from '../utils/storage.ts';
import { useI18n } from '../i18n/I18nContext.tsx';
import ContentInclusion, { ContentOptions } from './ContentInclusion.tsx';
import InformalPreachingSection from './InformalPreachingSection.tsx';

interface Props {
  onGenerated: (study: GeneratedStudy) => void;
  settings: AppSettings;
  setGlobalLoadingMessage: (message: string | null) => void;
}

const PredicationTool: React.FC<Props> = ({ onGenerated, settings, setGlobalLoadingMessage }) => {
  const { t, language, languageMeta } = useI18n();
  const [predicationMode, setPredicationMode] = useState<PredicationType | null>(null);
  const [loading, setLoading] = useState(false);
  const [streamingText, setStreamingText] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);

  const [pepPublicationLink, setPepPublicationLink] = useState('');
  const [pepTopic, setPepTopic] = useState('');
  const [pepOfferStudy, setPepOfferStudy] = useState(false);
  const [pepStudyBrochureLink, setPepStudyBrochureLink] = useState('');
  const [pepCurrentAffairs, setPepCurrentAffairs] = useState('');
  const [pepStep, setPepStep] = useState(1);

  const [nvStep, setNvStep] = useState(1);
  const [nvType, setNvType] = useState<'study' | 'question' | null>(null);
  const [nvStudyLink, setNvStudyLink] = useState('');
  const [nvStudyChapterParagraph, setNvStudyChapterParagraph] = useState('');
  const [nvQuestionLeft, setNvQuestionLeft] = useState('');
  const [nvBrochureLink, setNvBrochureLink] = useState('');

  const [cbStep, setCbStep] = useState(1);
  const [cbType, setCbType] = useState<'new' | 'ongoing' | null>(null);
  const [cbChapterParagraph, setCbChapterParagraph] = useState('');
  const [cbPublicationLink, setCbPublicationLink] = useState('');
  const [contentOptions, setContentOptions] = useState<ContentOptions>({
    includeArticles: true,
    includeImages: false,
    includeVideos: false,
    includeVerses: true,
    articleLinks: [],
  });

  useEffect(() => {
    setPredicationMode(loadInputState('predicationMode', null));
    setPepPublicationLink(loadInputState('pepPublicationLink', ''));
    setPepTopic(loadInputState('pepTopic', ''));
    setPepOfferStudy(loadInputState('pepOfferStudy', false));
    setPepStudyBrochureLink(loadInputState('pepStudyBrochureLink', ''));
    setPepCurrentAffairs(loadInputState('pepCurrentAffairs', ''));
    setPepStep(loadInputState('pepStep', 1));
    setNvStep(loadInputState('nvStep', 1));
    setNvType(loadInputState('nvType', null));
    setNvStudyLink(loadInputState('nvStudyLink', ''));
    setNvStudyChapterParagraph(loadInputState('nvStudyChapterParagraph', ''));
    setNvQuestionLeft(loadInputState('nvQuestionLeft', ''));
    setNvBrochureLink(loadInputState('nvBrochureLink', ''));
    setCbStep(loadInputState('cbStep', 1));
    setCbType(loadInputState('cbType', null));
    setCbChapterParagraph(loadInputState('cbChapterParagraph', ''));
    setCbPublicationLink(loadInputState('cbPublicationLink', ''));
  }, []);

  useEffect(() => {
    if (cooldown > 0) {
      const timer = setTimeout(() => setCooldown(cooldown - 1), 1000);
      return () => clearTimeout(timer);
    }
  }, [cooldown]);

  useEffect(() => { saveInputState('predicationMode', predicationMode); }, [predicationMode]);
  useEffect(() => { saveInputState('pepPublicationLink', pepPublicationLink); }, [pepPublicationLink]);
  useEffect(() => { saveInputState('pepTopic', pepTopic); }, [pepTopic]);
  useEffect(() => { saveInputState('pepOfferStudy', pepOfferStudy); }, [pepOfferStudy]);
  useEffect(() => { saveInputState('pepStudyBrochureLink', pepStudyBrochureLink); }, [pepStudyBrochureLink]);
  useEffect(() => { saveInputState('pepCurrentAffairs', pepCurrentAffairs); }, [pepCurrentAffairs]);
  useEffect(() => { saveInputState('pepStep', pepStep); }, [pepStep]);
  useEffect(() => { saveInputState('nvStep', nvStep); }, [nvStep]);
  useEffect(() => { saveInputState('nvType', nvType); }, [nvType]);
  useEffect(() => { saveInputState('nvStudyLink', nvStudyLink); }, [nvStudyLink]);
  useEffect(() => { saveInputState('nvStudyChapterParagraph', nvStudyChapterParagraph); }, [nvStudyChapterParagraph]);
  useEffect(() => { saveInputState('nvQuestionLeft', nvQuestionLeft); }, [nvQuestionLeft]);
  useEffect(() => { saveInputState('nvBrochureLink', nvBrochureLink); }, [nvBrochureLink]);
  useEffect(() => { saveInputState('cbStep', cbStep); }, [cbStep]);
  useEffect(() => { saveInputState('cbType', cbType); }, [cbType]);
  useEffect(() => { saveInputState('cbChapterParagraph', cbChapterParagraph); }, [cbChapterParagraph]);
  useEffect(() => { saveInputState('cbPublicationLink', cbPublicationLink); }, [cbPublicationLink]);

  const resetAllStates = () => {
    setPredicationMode(null);
    setLoading(false);
    setError(null);
    setCooldown(0);
    setGlobalLoadingMessage(null);
    setPepPublicationLink('');
    setPepTopic('');
    setPepOfferStudy(false);
    setPepStudyBrochureLink('');
    setPepCurrentAffairs('');
    setPepStep(1);
    setNvStep(1);
    setNvType(null);
    setNvStudyLink('');
    setNvStudyChapterParagraph('');
    setNvQuestionLeft('');
    setNvBrochureLink('');
    setCbStep(1);
    setCbType(null);
    setCbChapterParagraph('');
    setCbPublicationLink('');
  };

  const handleGenerateContent = async (
    _title: string,
    inputDetails: string | string[],
    preachingType: PredicationType
  ) => {
    if (loading || cooldown > 0) return;

    setLoading(true);
    setStreamingText('');
    setGlobalLoadingMessage(t('predGenerating'));
    setError(null);

    try {
      const study = await generateStudyContent(
        AppView.PREDICATION,
        inputDetails,
        settings,
        contentOptions,
        'tout',
        preachingType,
        (text) => setStreamingText(text)
      );

      setGlobalLoadingMessage(t('predSaving'));
      let safeDate = '';
      try {
        safeDate = new Date().toLocaleDateString(language);
      } catch {
        safeDate = new Date().toLocaleDateString('fr-FR');
      }

      const newStudy: GeneratedStudy = {
        ...study,
        date: safeDate,
        url: (Array.isArray(inputDetails) ? inputDetails.join('\n') : inputDetails) || '',
        preachingType,
        category: `predication_${preachingType}`,
      };
      onGenerated(newStudy);
      resetAllStates();
      setStreamingText('');
    } catch (err: any) {
      handleError(err);
    } finally {
      setLoading(false);
    }
  };

  const handleError = (err: any) => {
    setGlobalLoadingMessage(null);
    const msg = err?.message || t('predUnknownError');
    setError(msg);
    if (typeof msg === 'string' && msg.includes('patienter')) {
      const match = msg.match(/patienter (\d+)s/);
      if (match && match[1]) {
        setCooldown(parseInt(match[1], 10));
      } else {
        setCooldown(90);
      }
    }
  };

  const getCommonFormStyles = () => 'w-full bg-black/40 border border-white/10 rounded-xl py-5 pl-14 pr-4 focus:border-[var(--btn-color)] outline-none transition-all font-medium';
  const getCommonLabelStyles = () => 'text-[10px] font-black uppercase opacity-40 ml-1 tracking-[0.2em]';
  const getCommonButtonStyles = (isActive: boolean) => `px-4 py-6 rounded-2xl text-sm font-bold transition-all border ${isActive ? 'bg-[var(--btn-color)] text-[var(--btn-text)] border-[var(--btn-color)] shadow-xl scale-[1.02]' : 'bg-white/5 border-white/10 opacity-60 hover:opacity-100 hover:bg-white/10'}`;

  const renderStepIndicator = (currentStep: number, totalSteps: number, title: string) => (
    <div className="mb-8">
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-2xl font-black uppercase tracking-tight" style={{ color: 'var(--btn-color)' }}>{title}</h3>
        <span className="text-xs font-bold px-3 py-1 rounded-full bg-white/10">{t('predStep')} {currentStep}/{totalSteps}</span>
      </div>
      <div className="w-full bg-white/10 h-2 rounded-full overflow-hidden">
        <div
          className="h-full transition-all duration-500 ease-out"
          style={{ width: `${(currentStep / totalSteps) * 100}%`, backgroundColor: 'var(--btn-color)' }}
        />
      </div>
    </div>
  );

  const jwBasePlaceholder = `https://www.jw.org/${languageMeta.jwLang}/...`;

  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500 pb-20 md:max-w-5xl md:mx-auto">
      <div className="flex items-center space-x-4 mb-2">
        <div style={{ backgroundColor: 'var(--btn-color)', color: 'var(--btn-text)' }} className="p-4 rounded-2xl shadow-xl">
          <Megaphone size={28} />
        </div>
        <div>
          <h2 className="text-3xl font-black tracking-tight uppercase">{t('predTitle')}</h2>
          <p className="opacity-40 text-sm font-bold tracking-wide">{t('predSubtitle')}</p>
        </div>
      </div>

      {!predicationMode && (
        <div className="bg-white/5 border border-white/10 rounded-[2rem] p-8 space-y-8 shadow-2xl relative">
          <p className="text-lg opacity-80 font-medium text-center">{t('predChooseType')}</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            <button onClick={() => setPredicationMode('porte_en_porte')} className="p-8 bg-white/10 rounded-3xl hover:bg-white/20 transition-all text-center space-y-3">
              <BookOpen size={32} className="mx-auto text-[var(--btn-color)]" />
              <span className="font-bold text-xl uppercase tracking-tight block">{t('predDoorToDoor')}</span>
            </button>
            <button onClick={() => setPredicationMode('nouvelle_visite')} className="p-8 bg-white/10 rounded-3xl hover:bg-white/20 transition-all text-center space-y-3">
              <Handshake size={32} className="mx-auto text-[var(--btn-color)]" />
              <span className="font-bold text-xl uppercase tracking-tight block">{t('predReturnVisit')}</span>
            </button>
            <button onClick={() => setPredicationMode('cours_biblique')} className="p-8 bg-white/10 rounded-3xl hover:bg-white/20 transition-all text-center space-y-3">
              <CornerRightDown size={32} className="mx-auto text-[var(--btn-color)]" />
              <span className="font-bold text-xl uppercase tracking-tight block">{t('predBibleStudy')}</span>
            </button>
            <button onClick={() => setPredicationMode('informelle')} className="p-8 bg-white/10 rounded-3xl hover:bg-white/20 transition-all text-center space-y-3 border border-[var(--btn-color)]/30">
              <MessageSquareText size={32} className="mx-auto text-[var(--btn-color)]" />
              <span className="font-bold text-xl uppercase tracking-tight block">{t('predInformal')}</span>
              <span className="text-[11px] opacity-60 block leading-snug">{t('predInformalCardDesc')}</span>
            </button>
          </div>
        </div>
      )}

      {predicationMode === 'informelle' && (
        <InformalPreachingSection
          onCancel={resetAllStates}
          onSaveToHistory={onGenerated}
        />
      )}

      {predicationMode === 'porte_en_porte' && (
        <div className="bg-white/5 border border-white/10 rounded-[2rem] p-8 space-y-8 shadow-2xl relative">
          {renderStepIndicator(pepStep, 2, t('predDoorToDoor'))}

          {pepStep === 1 && (
            <div className="space-y-6 animate-in fade-in duration-300">
              <div className="space-y-3">
                <label className={getCommonLabelStyles()}>{t('predPubLinkLabel')} <span className="opacity-40 font-normal lowercase">{t('optional')}</span></label>
                <div className="relative">
                  <input type="text" value={pepPublicationLink} onChange={(e) => setPepPublicationLink(e.target.value)} placeholder={jwBasePlaceholder} className={getCommonFormStyles()} />
                  <LinkIcon size={22} className="absolute left-5 top-1/2 -translate-y-1/2 opacity-30" />
                </div>
              </div>
              <div className="space-y-3">
                <label className={getCommonLabelStyles()}>{t('predTopicLabel')}</label>
                <div className="relative">
                  <input type="text" value={pepTopic} onChange={(e) => setPepTopic(e.target.value)} placeholder={t('predTopicPlaceholder')} className={getCommonFormStyles()} />
                  <BookOpen size={22} className="absolute left-5 top-1/2 -translate-y-1/2 opacity-30" />
                </div>
              </div>
              <div className="flex items-center space-x-3 bg-black/20 p-4 rounded-xl border border-white/10">
                <input type="checkbox" checked={pepOfferStudy} onChange={(e) => setPepOfferStudy(e.target.checked)} className="w-5 h-5 rounded-md text-[var(--btn-color)] bg-white/10 border-white/20 focus:ring-[var(--btn-color)]" />
                <label className="text-sm font-medium">{t('predOfferStudyLabel')}</label>
              </div>
              {pepOfferStudy && (
                <div className="space-y-3 animate-in fade-in duration-300">
                  <label className={getCommonLabelStyles()}>{t('predBrochureLinkLabel')} <span className="opacity-40 font-normal lowercase">{t('optional')}</span></label>
                  <div className="relative">
                    <input type="text" value={pepStudyBrochureLink} onChange={(e) => setPepStudyBrochureLink(e.target.value)} placeholder={jwBasePlaceholder} className={getCommonFormStyles()} />
                    <LinkIcon size={22} className="absolute left-5 top-1/2 -translate-y-1/2 opacity-30" />
                  </div>
                </div>
              )}
              <button onClick={() => setPepStep(2)} disabled={loading || cooldown > 0 || !pepTopic.trim()} style={{ backgroundColor: (loading || cooldown > 0 || !pepTopic.trim()) ? '#1f2937' : 'var(--btn-color)', color: 'var(--btn-text)' }} className="w-full py-5 rounded-xl font-black uppercase tracking-widest shadow-xl active:scale-95 transition-all disabled:opacity-50 flex items-center justify-center space-x-2">
                {t('next')} <ChevronRight size={20} />
              </button>
              <ContentInclusion options={contentOptions} onChange={setContentOptions} />
            </div>
          )}

          {pepStep === 2 && (
            <div className="space-y-6 animate-in fade-in duration-300">
              <button onClick={() => setPepStep(1)} className="flex items-center space-x-2 opacity-60 hover:opacity-100 mb-6">
                <ChevronLeft size={20} /> <span className="text-sm">{t('back')}</span>
              </button>
              {streamingText && <div className="p-6 bg-black/40 border border-white/5 rounded-2xl mb-4 max-h-60 overflow-y-auto text-sm opacity-80 font-serif leading-relaxed">{streamingText}</div>}
              <p className="text-lg opacity-80 font-medium text-center">{t('predProvideContext')}</p>
              <div className="space-y-3">
                <label className={getCommonLabelStyles()}>{t('predCurrentAffairsLabel')}</label>
                <textarea value={pepCurrentAffairs} onChange={(e) => setPepCurrentAffairs(e.target.value)} placeholder={t('predCurrentAffairsPlaceholder')} className="w-full h-24 bg-black/40 border border-white/10 rounded-xl py-3 px-4 focus:border-[var(--btn-color)] outline-none transition-all font-medium resize-none" />
              </div>
              <button
                onClick={() =>
                  handleGenerateContent(
                    `${t('predDoorToDoor')}: ${pepTopic}`,
                    `Publication: ${pepPublicationLink || '(Non fournie)'}, Sujet: ${pepTopic}${pepOfferStudy && pepStudyBrochureLink ? `, Offre étude: ${pepStudyBrochureLink}` : ''}${pepCurrentAffairs ? `, Actualités: ${pepCurrentAffairs}` : ''}`,
                    'porte_en_porte'
                  )
                }
                style={{ backgroundColor: (loading || cooldown > 0 || !pepTopic.trim()) ? '#1f2937' : 'var(--btn-color)', color: 'var(--btn-text)' }}
                className="w-full py-5 rounded-xl font-black uppercase tracking-widest shadow-xl active:scale-95 transition-all disabled:opacity-50 flex items-center justify-center space-x-2"
              >
                {loading ? <Loader2 size={18} className="animate-spin" /> : <Megaphone size={18} />}
                <span>{t('predGenerateBtn')}</span>
              </button>
            </div>
          )}
          {error && (
            <div className="mt-8 p-4 bg-red-500/10 text-red-400 rounded-lg flex items-center space-x-2">
              <AlertTriangle size={20} /> <p className="text-sm">{cooldown > 0 ? t('predWaitSeconds', { seconds: cooldown }) : error}</p>
            </div>
          )}
          <button onClick={resetAllStates} className="mt-8 w-full bg-white/5 border border-white/10 py-3 rounded-xl font-black text-sm uppercase tracking-widest hover:bg-white/10 transition-all">
            {t('predCancelRestart')}
          </button>
        </div>
      )}

      {predicationMode === 'nouvelle_visite' && (
        <div className="bg-white/5 border border-white/10 rounded-[2rem] p-8 space-y-8 shadow-2xl relative">
          {renderStepIndicator(nvStep, 2, t('predReturnVisit'))}

          {nvStep === 1 && (
            <div className="space-y-6 animate-in fade-in duration-300">
              <div className="space-y-4">
                <label className={getCommonLabelStyles()}>{t('predVisitTypeLabel')}</label>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <button onClick={() => setNvType('study')} className={getCommonButtonStyles(nvType === 'study')}>
                    <BookOpen size={24} className="mx-auto mb-2" />
                    {t('predContinueStudy')}
                  </button>
                  <button onClick={() => setNvType('question')} className={getCommonButtonStyles(nvType === 'question')}>
                    <Search size={24} className="mx-auto mb-2" />
                    {t('predPendingQuestion')}
                  </button>
                </div>
              </div>
              <button onClick={() => setNvStep(2)} disabled={!nvType} style={{ backgroundColor: !nvType ? '#1f2937' : 'var(--btn-color)', color: 'var(--btn-text)' }} className="w-full py-5 rounded-xl font-black uppercase tracking-widest shadow-xl active:scale-95 transition-all disabled:opacity-50 flex items-center justify-center space-x-2 mt-8">
                {t('next')} <ChevronRight size={20} />
              </button>
            </div>
          )}

          {nvStep === 2 && nvType === 'study' && (
            <div className="space-y-6 animate-in fade-in duration-300">
              <button onClick={() => setNvStep(1)} className="flex items-center space-x-2 opacity-60 hover:opacity-100 mb-6">
                <ChevronLeft size={20} /> <span className="text-sm">{t('back')}</span>
              </button>
              {streamingText && <div className="p-6 bg-black/40 border border-white/5 rounded-2xl mb-4 max-h-60 overflow-y-auto text-sm opacity-80 font-serif leading-relaxed">{streamingText}</div>}
              <div className="space-y-3">
                <label className={getCommonLabelStyles()}>{t('predArticleLinkLabel')} <span className="opacity-40 font-normal lowercase">{t('optional')}</span></label>
                <div className="relative">
                  <input type="text" value={nvStudyLink} onChange={(e) => setNvStudyLink(e.target.value)} placeholder={jwBasePlaceholder} className={getCommonFormStyles()} />
                  <LinkIcon size={22} className="absolute left-5 top-1/2 -translate-y-1/2 opacity-30" />
                </div>
              </div>
              <div className="space-y-3">
                <label className={getCommonLabelStyles()}>{t('predWhereStoppedLabel')}</label>
                <div className="relative">
                  <input type="text" value={nvStudyChapterParagraph} onChange={(e) => setNvStudyChapterParagraph(e.target.value)} placeholder={t('predWhereStoppedPlaceholder')} className={getCommonFormStyles()} />
                  <BookOpen size={22} className="absolute left-5 top-1/2 -translate-y-1/2 opacity-30" />
                </div>
              </div>
              <ContentInclusion options={contentOptions} onChange={setContentOptions} />
              <button
                onClick={() =>
                  handleGenerateContent(
                    `${t('predReturnVisit')}: ${nvStudyLink || nvStudyChapterParagraph}`,
                    `Cours Biblique: ${nvStudyLink || '(Non fournie)'}, Arrêté à: ${nvStudyChapterParagraph}`,
                    'nouvelle_visite'
                  )
                }
                style={{ backgroundColor: (loading || cooldown > 0 || !nvStudyChapterParagraph.trim()) ? '#1f2937' : 'var(--btn-color)', color: 'var(--btn-text)' }}
                className="w-full py-5 rounded-xl font-black uppercase tracking-widest shadow-xl active:scale-95 transition-all disabled:opacity-50 flex items-center justify-center space-x-2"
              >
                {loading ? <Loader2 size={18} className="animate-spin" /> : <Megaphone size={18} />}
                <span>{t('predGenerateBtn')}</span>
              </button>
            </div>
          )}

          {nvStep === 2 && nvType === 'question' && (
            <div className="space-y-6 animate-in fade-in duration-300">
              <button onClick={() => setNvStep(1)} className="flex items-center space-x-2 opacity-60 hover:opacity-100 mb-6">
                <ChevronLeft size={20} /> <span className="text-sm">{t('back')}</span>
              </button>
              {streamingText && <div className="p-6 bg-black/40 border border-white/5 rounded-2xl mb-4 max-h-60 overflow-y-auto text-sm opacity-80 font-serif leading-relaxed">{streamingText}</div>}
              <div className="space-y-3">
                <label className={getCommonLabelStyles()}>{t('predQuestionLeftLabel')}</label>
                <textarea value={nvQuestionLeft} onChange={(e) => setNvQuestionLeft(e.target.value)} placeholder={t('predQuestionLeftPlaceholder')} className="w-full h-24 bg-black/40 border border-white/10 rounded-xl py-3 px-4 focus:border-[var(--btn-color)] outline-none transition-all font-medium resize-none" />
              </div>
              <div className="space-y-3">
                <label className={getCommonLabelStyles()}>{t('predBrochureOfferLabel')} <span className="opacity-40 font-normal lowercase">{t('optional')}</span></label>
                <div className="relative">
                  <input type="text" value={nvBrochureLink} onChange={(e) => setNvBrochureLink(e.target.value)} placeholder={jwBasePlaceholder} className={getCommonFormStyles()} />
                  <LinkIcon size={22} className="absolute left-5 top-1/2 -translate-y-1/2 opacity-30" />
                </div>
              </div>
              <ContentInclusion options={contentOptions} onChange={setContentOptions} />
              <button
                onClick={() =>
                  handleGenerateContent(
                    `${t('predReturnVisit')}: ${nvQuestionLeft}`,
                    `Question en suspens: ${nvQuestionLeft}${nvBrochureLink ? `, Offre étude: ${nvBrochureLink}` : ''}`,
                    'nouvelle_visite'
                  )
                }
                style={{ backgroundColor: (loading || cooldown > 0 || !nvQuestionLeft.trim()) ? '#1f2937' : 'var(--btn-color)', color: 'var(--btn-text)' }}
                className="w-full py-5 rounded-xl font-black uppercase tracking-widest shadow-xl active:scale-95 transition-all disabled:opacity-50 flex items-center justify-center space-x-2"
              >
                {loading ? <Loader2 size={18} className="animate-spin" /> : <Megaphone size={18} />}
                <span>{t('predGenerateBtn')}</span>
              </button>
            </div>
          )}
          {error && (
            <div className="mt-8 p-4 bg-red-500/10 text-red-400 rounded-lg flex items-center space-x-2">
              <AlertTriangle size={20} /> <p className="text-sm">{cooldown > 0 ? t('predWaitSeconds', { seconds: cooldown }) : error}</p>
            </div>
          )}
          <button onClick={resetAllStates} className="mt-8 w-full bg-white/5 border border-white/10 py-3 rounded-xl font-black text-sm uppercase tracking-widest hover:bg-white/10 transition-all">
            {t('predCancelRestart')}
          </button>
        </div>
      )}

      {predicationMode === 'cours_biblique' && (
        <div className="bg-white/5 border border-white/10 rounded-[2rem] p-8 space-y-8 shadow-2xl relative">
          {renderStepIndicator(cbStep, 2, t('predBibleStudy'))}

          {cbStep === 1 && (
            <div className="space-y-6 animate-in fade-in duration-300">
              <div className="space-y-4">
                <label className={getCommonLabelStyles()}>{t('predStudyProgressLabel')}</label>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <button onClick={() => setCbType('new')} className={getCommonButtonStyles(cbType === 'new')}>
                    <BookOpen size={24} className="mx-auto mb-2" />
                    {t('predNewChapter')}
                  </button>
                  <button onClick={() => setCbType('ongoing')} className={getCommonButtonStyles(cbType === 'ongoing')}>
                    <Search size={24} className="mx-auto mb-2" />
                    {t('predOngoingChapter')}
                  </button>
                </div>
              </div>
              <button onClick={() => setCbStep(2)} disabled={!cbType} style={{ backgroundColor: !cbType ? '#1f2937' : 'var(--btn-color)', color: 'var(--btn-text)' }} className="w-full py-5 rounded-xl font-black uppercase tracking-widest shadow-xl active:scale-95 transition-all disabled:opacity-50 flex items-center justify-center space-x-2 mt-8">
                {t('next')} <ChevronRight size={20} />
              </button>
            </div>
          )}

          {cbStep === 2 && cbType && (
            <div className="space-y-6 animate-in fade-in duration-300">
              <button onClick={() => setCbStep(1)} className="flex items-center space-x-2 opacity-60 hover:opacity-100 mb-6">
                <ChevronLeft size={20} /> <span className="text-sm">{t('back')}</span>
              </button>
              {streamingText && <div className="p-6 bg-black/40 border border-white/5 rounded-2xl mb-4 max-h-60 overflow-y-auto text-sm opacity-80 font-serif leading-relaxed">{streamingText}</div>}
              {cbType === 'ongoing' && (
                <div className="space-y-3">
                  <label className={getCommonLabelStyles()}>{t('predChapterStoppedLabel')}</label>
                  <div className="relative">
                    <input type="text" value={cbChapterParagraph} onChange={(e) => setCbChapterParagraph(e.target.value)} placeholder={t('predChapterStoppedPlaceholder')} className={getCommonFormStyles()} />
                    <BookOpen size={22} className="absolute left-5 top-1/2 -translate-y-1/2 opacity-30" />
                  </div>
                </div>
              )}
              <div className="space-y-3">
                <label className={getCommonLabelStyles()}>{t('predPubLinkLabel')} <span className="opacity-40 font-normal lowercase">{t('optional')}</span></label>
                <div className="relative">
                  <input type="text" value={cbPublicationLink} onChange={(e) => setCbPublicationLink(e.target.value)} placeholder={jwBasePlaceholder} className={getCommonFormStyles()} />
                  <LinkIcon size={22} className="absolute left-5 top-1/2 -translate-y-1/2 opacity-30" />
                </div>
              </div>
              <ContentInclusion options={contentOptions} onChange={setContentOptions} />
              <button
                onClick={() =>
                  handleGenerateContent(
                    `${t('predBibleStudy')}: ${cbType === 'new' ? t('predNewChapter') : cbChapterParagraph}`,
                    `Publication: ${cbPublicationLink || '(Non fournie)'}${cbType === 'ongoing' ? `, Arrêté à: ${cbChapterParagraph}` : ''}`,
                    'cours_biblique'
                  )
                }
                style={{ backgroundColor: (loading || cooldown > 0 || (cbType === 'ongoing' && !cbChapterParagraph.trim()) || !cbPublicationLink.trim()) ? '#1f2937' : 'var(--btn-color)', color: 'var(--btn-text)' }}
                className="w-full py-5 rounded-xl font-black uppercase tracking-widest shadow-xl active:scale-95 transition-all disabled:opacity-50 flex items-center justify-center space-x-2"
              >
                {loading ? <Loader2 size={18} className="animate-spin" /> : <Megaphone size={18} />}
                <span>{t('predGenerateBtn')}</span>
              </button>
            </div>
          )}
          {error && (
            <div className="mt-8 p-4 bg-red-500/10 text-red-400 rounded-lg flex items-center space-x-2">
              <AlertTriangle size={20} /> <p className="text-sm">{cooldown > 0 ? t('predWaitSeconds', { seconds: cooldown }) : error}</p>
            </div>
          )}
          <button onClick={resetAllStates} className="mt-8 w-full bg-white/5 border border-white/10 py-3 rounded-xl font-black text-sm uppercase tracking-widest hover:bg-white/10 transition-all">
            {t('predCancelRestart')}
          </button>
        </div>
      )}
    </div>
  );
};

export default PredicationTool;