import React, { useState, useEffect } from 'react';
import { AppSettings, GeneratedStudy } from '../types.ts';
import { saveInputState, loadInputState } from '../utils/storage.ts';
import { Search, Loader2, BookOpen, Plus, Minus } from 'lucide-react';
import { callGenerateContentApi } from '../services/apiService.ts';
import { useI18n } from '../i18n/I18nContext.tsx';

import ContentInclusion, { ContentOptions } from './ContentInclusion.tsx';

interface Props {
  onGenerated: (study: GeneratedStudy) => void;
  settings: AppSettings;
  setGlobalLoadingMessage: (message: string | null) => void;
}

export type DiscoursType = 'normal' | 'jeudi' | 'dimanche' | 'special';
export type DiscoursTime = '5min' | '10min' | '30min' | '40min' | '1h' | 'custom';

const DiscoursTool: React.FC<Props> = ({ onGenerated, settings, setGlobalLoadingMessage }) => {
  const { t, language } = useI18n();
  const [discoursType, setDiscoursType] = useState<DiscoursType>(loadInputState('discours-type', 'normal'));
  const [time, setTime] = useState<DiscoursTime | string>(loadInputState('discours-time', ''));
  const [customTime, setCustomTime] = useState<number | ''>(loadInputState('discours-custom-time', ''));
  const [theme, setTheme] = useState(loadInputState('discours-theme', ''));
  const [themeCriteria, setThemeCriteria] = useState(loadInputState('discours-theme-criteria', ''));
  const [themeConfirmed, setThemeConfirmed] = useState<string | null>(loadInputState('discours-theme-confirmed', null));
  const [articleReferences, setArticleReferences] = useState<string[]>(loadInputState('discours-article-refs', ['']));
  const [imageReferences, setImageReferences] = useState<string[]>(loadInputState('discours-image-refs', ['']));
  const [videoReferences, setVideoReferences] = useState<string[]>(loadInputState('discours-video-refs', ['']));
  const [pointsToReinforce, setPointsToReinforce] = useState<string[]>(loadInputState('discours-points-reinforce', ['']));
  const [strengths, setStrengths] = useState<string[]>(loadInputState('discours-strengths', ['']));
  const [encouragements, setEncouragements] = useState(loadInputState('discours-encouragements', ''));
  const [loading, setLoading] = useState(false);
  const [streamingText, setStreamingText] = useState<string>(""); // For streaming
  const [error, setError] = useState<string | null>(null);
  const [contentOptions, setContentOptions] = useState<ContentOptions>({
    includeArticles: true,
    includeImages: false,
    includeVideos: false,
    includeVerses: true,
    articleLinks: [],
  });

  // Persistence effects
  useEffect(() => { saveInputState('discours-type', discoursType); }, [discoursType]);
  useEffect(() => { saveInputState('discours-time', time); }, [time]);
  useEffect(() => { saveInputState('discours-custom-time', customTime); }, [customTime]);
  useEffect(() => { saveInputState('discours-theme', theme); }, [theme]);
  useEffect(() => { saveInputState('discours-theme-criteria', themeCriteria); }, [themeCriteria]);
  useEffect(() => { saveInputState('discours-theme-confirmed', themeConfirmed); }, [themeConfirmed]);
  useEffect(() => { saveInputState('discours-article-refs', articleReferences); }, [articleReferences]);
  useEffect(() => { saveInputState('discours-image-refs', imageReferences); }, [imageReferences]);
  useEffect(() => { saveInputState('discours-video-refs', videoReferences); }, [videoReferences]);
  useEffect(() => { saveInputState('discours-points-reinforce', pointsToReinforce); }, [pointsToReinforce]);
  useEffect(() => { saveInputState('discours-strengths', strengths); }, [strengths]);
  useEffect(() => { saveInputState('discours-encouragements', encouragements); }, [encouragements]);

  const addReference = (setter: React.Dispatch<React.SetStateAction<string[]>>) => {
    setter(prev => [...prev, '']);
  };

  const removeReference = (setter: React.Dispatch<React.SetStateAction<string[]>>, index: number) => {
    setter(prev => prev.filter((_, i) => i !== index));
  };

  const updateReference = (setter: React.Dispatch<React.SetStateAction<string[]>>, index: number, value: string) => {
    setter(prev => prev.map((item, i) => (i === index ? value : item)));
  };

  const handleGenerateTheme = async () => {
    if (!themeCriteria.trim() && !theme.trim()) {
      setError(t('discEnterValueError'));
      return;
    }
    setLoading(true);
    setError(null);
    setGlobalLoadingMessage(t('discThemeGenProgress'));

    try {
      const result = await callGenerateContentApi(
        'DISCOURS_THEME',
        themeCriteria || theme,
        'tout',
        settings,
        false,
        undefined
      );
      const generatedTheme = (result?.theme || result?.text || '').trim();
      if (generatedTheme) {
        setTheme(generatedTheme);
        setThemeConfirmed(generatedTheme);
      } else {
        setError(t('discNoThemeFound'));
      }
    } catch (err: any) {
      setError(err.message || t('discThemeGenError'));
    } finally {
      setLoading(false);
      setGlobalLoadingMessage(null);
    }
  };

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

  const renderTimeSelection = () => {
    let timeOptions: (DiscoursTime | string)[] = [];
    if (discoursType === 'normal' || discoursType === 'special') {
      timeOptions = ['5min', '10min', '30min', '40min', '1h', 'custom'];
    } else if (discoursType === 'jeudi') {
      timeOptions = ['1min', '4min', '5min', '10min', '15min', 'custom'];
    } else if (discoursType === 'dimanche') {
      timeOptions = ['30min']; // Fixed time for Sunday
    }

    return (
      <div className="space-y-4">
        <label className="text-[10px] font-black uppercase opacity-40 ml-2 tracking-widest">{t('discSelectTimeLabel')}</label>
        <select value={time} onChange={(e) => setTime(e.target.value as DiscoursTime)} className="w-full bg-black/40 border border-white/10 rounded-2xl p-5 outline-none focus:border-[var(--btn-color)]">
          <option value="">--</option>
          {timeOptions.map(opt => <option key={opt} value={opt}>{opt}</option>)}
        </select>
        {time === 'custom' && (discoursType === 'normal' || discoursType === 'special' || discoursType === 'jeudi') && (
          <input
            type="number"
            value={customTime}
            onChange={(e) => setCustomTime(Number(e.target.value) || '')}
            placeholder={t('discCustomTimeLabel')}
            className="w-full bg-black/40 border border-white/10 rounded-2xl p-5 outline-none focus:border-[var(--btn-color)]"
            min={discoursType === 'jeudi' ? 1 : undefined}
            max={discoursType === 'jeudi' ? 15 : undefined}
          />
        )}
      </div>
    );
  };

  const renderReferences = () => {
    if (discoursType === 'jeudi') {
      return (
        <div className="space-y-6">
          <label className="text-[10px] font-black uppercase opacity-40 ml-2 tracking-widest">{t('discArticleRefLabel')}</label>
          {articleReferences.map((ref, i) => (
            <div key={i} className="flex gap-2 items-center">
              <input type="text" value={ref} onChange={(e) => updateReference(setArticleReferences, i, e.target.value)} placeholder={t('discArticleRefPlaceholder')} className="flex-1 bg-black/40 border border-white/10 rounded-2xl p-4 outline-none focus:border-[var(--btn-color)]" />
              <button onClick={() => removeReference(setArticleReferences, i)} className="p-3 text-red-400 bg-red-400/10 rounded-xl"><Minus size={16} /></button>
            </div>
          ))}
          <button onClick={() => addReference(setArticleReferences)} className="w-full py-4 bg-white/10 hover:bg-white/20 rounded-xl font-bold uppercase text-xs transition-all flex items-center justify-center gap-2"><Plus size={16} /> {t('discAddArticleRef')}</button>
        </div>
      );
    }

    const showImages = discoursType !== 'jeudi';
    const showVideos = discoursType !== 'jeudi';

    return (
      <div className="space-y-6">
        {showImages && (
          <div className="space-y-4">
            <label className="text-[10px] font-black uppercase opacity-40 ml-2 tracking-widest">{t('discImageRefLabel')}</label>
            {imageReferences.map((ref, i) => (
              <div key={i} className="flex gap-2 items-center">
                <input type="text" value={ref} onChange={(e) => updateReference(setImageReferences, i, e.target.value)} placeholder={t('discImageRefPlaceholder')} className="flex-1 bg-black/40 border border-white/10 rounded-2xl p-4 outline-none focus:border-[var(--btn-color)]" />
                <button onClick={() => removeReference(setImageReferences, i)} className="p-3 text-red-400 bg-red-400/10 rounded-xl"><Minus size={16} /></button>
              </div>
            ))}
            <button onClick={() => addReference(setImageReferences)} className="w-full py-4 bg-white/10 hover:bg-white/20 rounded-xl font-bold uppercase text-xs transition-all flex items-center justify-center gap-2"><Plus size={16} /> {t('discAddImageRef')}</button>
          </div>
        )}

        {showVideos && (discoursType === 'normal' || discoursType === 'dimanche' || discoursType === 'special') && (
          <div className="space-y-4">
            <label className="text-[10px] font-black uppercase opacity-40 ml-2 tracking-widest">{t('discVideoRefLabel')}</label>
            {videoReferences.map((ref, i) => (
              <div key={i} className="flex gap-2 items-center">
                <input type="text" value={ref} onChange={(e) => updateReference(setVideoReferences, i, e.target.value)} placeholder={t('discVideoRefPlaceholder')} className="flex-1 bg-black/40 border border-white/10 rounded-2xl p-4 outline-none focus:border-[var(--btn-color)]" />
                <button onClick={() => removeReference(setVideoReferences, i)} className="p-3 text-red-400 bg-red-400/10 rounded-xl"><Minus size={16} /></button>
              </div>
            ))}
            <button onClick={() => addReference(setVideoReferences)} className="w-full py-4 bg-white/10 hover:bg-white/20 rounded-xl font-bold uppercase text-xs transition-all flex items-center justify-center gap-2"><Plus size={16} /> {t('discAddVideoRef')}</button>
          </div>
        )}

        <label className="text-[10px] font-black uppercase opacity-40 ml-2 tracking-widest">{t('discArticleRefLabel')}</label>
        {articleReferences.map((ref, i) => (
          <div key={i} className="flex gap-2 items-center">
            <input type="text" value={ref} onChange={(e) => updateReference(setArticleReferences, i, e.target.value)} placeholder={t('discArticleRefPlaceholder')} className="flex-1 bg-black/40 border border-white/10 rounded-2xl p-4 outline-none focus:border-[var(--btn-color)]" />
            <button onClick={() => removeReference(setArticleReferences, i)} className="p-3 text-red-400 bg-red-400/10 rounded-xl"><Minus size={16} /></button>
          </div>
        ))}
        <button onClick={() => addReference(setArticleReferences)} className="w-full py-4 bg-white/10 hover:bg-white/20 rounded-xl font-bold uppercase text-xs transition-all flex items-center justify-center gap-2"><Plus size={16} /> {t('discAddArticleRef')}</button>
      </div>
    );
  };

  const renderSpecialDiscoursFields = () => {
    if (discoursType === 'special') {
      return (
        <div className="space-y-6">
          <label className="text-[10px] font-black uppercase opacity-40 ml-2 tracking-widest">{t('discPointReinforceLabel')}</label>
          {pointsToReinforce.map((point, i) => (
            <div key={i} className="flex gap-2 items-center">
              <input type="text" value={point} onChange={(e) => updateReference(setPointsToReinforce, i, e.target.value)} placeholder={t('discPointReinforcePlaceholder')} className="flex-1 bg-black/40 border border-white/10 rounded-2xl p-4 outline-none focus:border-[var(--btn-color)]" />
              <button onClick={() => removeReference(setPointsToReinforce, i)} className="p-3 text-red-400 bg-red-400/10 rounded-xl"><Minus size={16} /></button>
            </div>
          ))}
          <button onClick={() => addReference(setPointsToReinforce)} className="w-full py-4 bg-white/10 hover:bg-white/20 rounded-xl font-bold uppercase text-xs transition-all flex items-center justify-center gap-2"><Plus size={16} /> {t('discAddPointReinforce')}</button>

          <label className="text-[10px] font-black uppercase opacity-40 ml-2 tracking-widest">{t('discStrengthsLabel')}</label>
          {strengths.map((strength, i) => (
            <div key={i} className="flex gap-2 items-center">
              <input type="text" value={strength} onChange={(e) => updateReference(setStrengths, i, e.target.value)} placeholder={t('discStrengthsPlaceholder')} className="flex-1 bg-black/40 border border-white/10 rounded-2xl p-4 outline-none focus:border-[var(--btn-color)]" />
              <button onClick={() => removeReference(setStrengths, i)} className="p-3 text-red-400 bg-red-400/10 rounded-xl"><Minus size={16} /></button>
            </div>
          ))}
          <button onClick={() => addReference(setStrengths)} className="w-full py-4 bg-white/10 hover:bg-white/20 rounded-xl font-bold uppercase text-xs transition-all flex items-center justify-center gap-2"><Plus size={16} /> {t('discAddStrengths')}</button>

          <label className="text-[10px] font-black uppercase opacity-40 ml-2 tracking-widest">{t('discEncouragementsLabel')}</label>
          <textarea value={encouragements} onChange={(e) => setEncouragements(e.target.value)} placeholder={t('discEncouragementsPlaceholder')} className="w-full h-32 bg-black/40 border border-white/10 rounded-2xl p-5 outline-none focus:border-[var(--btn-color)] transition-all resize-none text-sm" />
        </div>
      );
    }
    return null;
  };

  const handleGenerateDiscours = async () => {
    if (!themeConfirmed) {
      setError(t('discConfirmThemeBtn'));
      return;
    }
    if (discoursType === 'jeudi' && time === 'custom' && (customTime === '' || customTime < 1 || customTime > 15)) {
      setError(t('discInvalidTimeError'));
      return;
    }

    setLoading(true);
    setError(null);
    setStreamingText("");
    setGlobalLoadingMessage(t('discGenerating'));

    try {
      const result = await callGenerateContentApi(
        'DISCOURS',
        '',
        'tout',
        settings,
        false,
        undefined,
        contentOptions,
        {
          discoursType,
          time: time === 'custom' ? customTime : time,
          theme: themeConfirmed,
          articleReferences: articleReferences.filter(Boolean),
          imageReferences: imageReferences.filter(Boolean),
          videoReferences: videoReferences.filter(Boolean),
          pointsToReinforce: pointsToReinforce.filter(Boolean),
          strengths: strengths.filter(Boolean),
          encouragements,
        },
        (text) => setStreamingText(text)
      );

      const study: GeneratedStudy = {
        id: Date.now().toString(),
        type: 'DISCOURS',
        title: themeConfirmed,
        date: (() => { try { return new Date().toLocaleDateString(language); } catch { return new Date().toLocaleDateString('fr-FR'); } })(),
        content: result.text,
        timestamp: Date.now(),
        category: `discours_${discoursType}` as any,
        url: articleReferences.filter(Boolean).join(', ') || 'N/A',
        aiExplanation: result.text,
      };

      onGenerated(study);
      // Reset form
      setDiscoursType('normal');
      setTime('');
      setCustomTime('');
      setTheme('');
      setThemeCriteria('');
      setThemeConfirmed(null);
      setArticleReferences(['']);
      setImageReferences(['']);
      setVideoReferences(['']);
      setPointsToReinforce(['']);
      setStrengths(['']);
      setEncouragements('');
      setStreamingText("");

    } catch (err: any) {
      setError(err.message || t('studyGenerationFailed'));
    } finally {
      setLoading(false);
      setGlobalLoadingMessage(null);
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-8">
      <div className="bg-white/5 border border-white/10 rounded-[2.5rem] p-10 shadow-2xl relative overflow-hidden">
        {renderStepIndicator(!themeConfirmed ? 1 : 2, 2, t('discours'))}

        {!themeConfirmed ? (
          <div className="space-y-6">
            <label className="text-[10px] font-black uppercase opacity-40 ml-2 tracking-widest">{t('discSelectTypeLabel')}</label>
            <select value={discoursType} onChange={(e) => setDiscoursType(e.target.value as DiscoursType)} className="w-full bg-black/40 border border-white/10 rounded-2xl p-5 outline-none focus:border-[var(--btn-color)]">
              <option value="normal">{t('discNormalTitle')}</option>
              <option value="jeudi">{t('discThursdayHeading')}</option>
              <option value="dimanche">{t('discSundayHeading')}</option>
              <option value="special">{t('discSpecialTitle')}</option>
            </select>

            {renderTimeSelection()}

            <label className="text-[10px] font-black uppercase opacity-40 ml-2 tracking-widest">{t('discEnterThemePlaceholder')}</label>
            <input type="text" value={theme} onChange={(e) => setTheme(e.target.value)} placeholder={t('discEnterThemePlaceholder')} className="w-full bg-black/40 border border-white/10 rounded-2xl p-5 outline-none focus:border-[var(--btn-color)]" />

            <label className="text-[10px] font-black uppercase opacity-40 ml-2 tracking-widest">{t('discThemeCriteriaPlaceholder')}</label>
            <textarea value={themeCriteria} onChange={(e) => setThemeCriteria(e.target.value)} placeholder={t('discThemeCriteriaPlaceholder')} className="w-full h-24 bg-black/40 border border-white/10 rounded-2xl p-5 outline-none focus:border-[var(--btn-color)] resize-none" />

            {error && <div className="p-4 bg-red-400/10 text-red-400 rounded-xl text-xs font-bold">{error}</div>}

            <button
              onClick={handleGenerateTheme}
              disabled={loading || (!theme.trim() && !themeCriteria.trim())}
              style={{ backgroundColor: 'var(--btn-color)', color: 'var(--btn-text)' }}
              className="w-full py-6 rounded-2xl font-black uppercase tracking-widest flex items-center justify-center gap-3 active:scale-95 disabled:opacity-30"
            >
              {loading ? <Loader2 className="animate-spin" /> : <Search />}
              {t('discGenerateThemeBtn')}
            </button>
          </div>
        ) : (
          <div className="animate-in fade-in zoom-in duration-500 space-y-8">
            <div className="p-8 bg-white/5 border border-white/10 rounded-[2rem] flex flex-col md:flex-row gap-8 items-center">
              <div className="flex-1 text-center md:text-left">
                <span className="text-[10px] font-black uppercase text-[var(--btn-color)] tracking-widest">{t('discThemeConfirmedLabel')}</span>
                <h3 className="text-2xl font-black mt-1 uppercase tracking-tight">{themeConfirmed}</h3>
              </div>
              <button onClick={() => setThemeConfirmed(null)} className="text-xs font-bold opacity-30 hover:opacity-100 uppercase underline">{t('discChangeThemeBtn')}</button>
            </div>

            {streamingText && (
              <div className="p-6 bg-black/40 border border-white/5 rounded-2xl max-h-60 overflow-y-auto text-sm opacity-80 font-serif leading-relaxed">
                {streamingText}
              </div>
            )}

            <ContentInclusion options={contentOptions} onChange={setContentOptions} />

            {renderReferences()}
            {renderSpecialDiscoursFields()}

            {error && <div className="p-4 bg-red-400/10 text-red-400 rounded-xl text-xs font-bold">{error}</div>}

            <button
              onClick={handleGenerateDiscours}
              disabled={loading}
              style={{ backgroundColor: 'var(--btn-color)', color: 'var(--btn-text)' }}
              className="w-full py-8 rounded-2xl font-black uppercase tracking-widest shadow-2xl flex items-center justify-center gap-4 active:scale-95 disabled:opacity-30"
            >
              {loading ? <Loader2 className="animate-spin" /> : <BookOpen size={32} />}
              {t('discGenerateNormalBtn')}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

export default DiscoursTool;