import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  Copy,
  Check,
  Share2,
  RefreshCw,
  Loader2,
  AlertTriangle,
  Sparkles,
  Globe,
  MapPin,
  Newspaper,
  HelpCircle,
  CalendarClock,
  PenLine,
  MessageSquareText,
  BookmarkPlus,
  ShieldCheck,
  X,
  ArrowDown,
  ArrowUp,
} from 'lucide-react';
import { useI18n } from '../i18n/I18nContext.tsx';
import {
  SOCIAL_PLATFORMS,
  SocialPlatformId,
  InformalCriteriaId,
  getPlatformSpec,
  measurePlatformText,
  buildPlatformShareUrl,
} from '../utils/socialPlatforms.ts';
import {
  generateInformalMessage,
  InformalSourceTag,
  InformalAdjustMode,
} from '../services/informalService.ts';
import { GeneratedStudy } from '../types.ts';

interface InformalPreachingSectionProps {
  onCancel: () => void;
  onSaveToHistory?: (study: GeneratedStudy) => void;
}

const InformalPreachingSection: React.FC<InformalPreachingSectionProps> = ({
  onCancel,
  onSaveToHistory,
}) => {
  const { t, language } = useI18n();
  const [platform, setPlatform] = useState<SocialPlatformId>('whatsapp');
  const [criteria, setCriteria] = useState<InformalCriteriaId>('auto');
  const [country, setCountry] = useState('');
  const [topic, setTopic] = useState('');
  const [instructions, setInstructions] = useState('');

  const [generatedMessage, setGeneratedMessage] = useState('');
  const [dossierSummary, setDossierSummary] = useState('');
  const [loading, setLoading] = useState(false);
  const [loadingPhase, setLoadingPhase] = useState<'research' | 'draft' | 'verify' | 'adjust' | null>(null);
  const [verificationPassed, setVerificationPassed] = useState(false);
  const [sourcesConsulted, setSourcesConsulted] = useState<InformalSourceTag[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const phaseTimersRef = useRef<number[]>([]);

  const clearPhaseTimers = () => {
    if (typeof window === 'undefined') return;
    phaseTimersRef.current.forEach((id) => window.clearTimeout(id));
    phaseTimersRef.current = [];
  };

  useEffect(() => {
    return () => {
      clearPhaseTimers();
      if (abortRef.current) {
        abortRef.current.abort();
        abortRef.current = null;
      }
    };
  }, []);

  const selectedSpec = useMemo(() => getPlatformSpec(platform), [platform]);
  const metrics = useMemo(
    () => measurePlatformText(generatedMessage, platform),
    [generatedMessage, platform]
  );

  const criteriaOptions: Array<{
    id: InformalCriteriaId;
    label: string;
    icon: React.ElementType;
  }> = [
    { id: 'auto', label: t('infCritAuto'), icon: Sparkles },
    { id: 'latest_news', label: t('infCritLatestNews'), icon: Newspaper },
    { id: 'country_news', label: t('infCritCountryNews'), icon: MapPin },
    { id: 'world_news', label: t('infCritWorldNews'), icon: Globe },
    { id: 'big_questions', label: t('infCritBigQuestions'), icon: HelpCircle },
    { id: 'events', label: t('infCritEvents'), icon: CalendarClock },
    { id: 'custom_topic', label: t('infCritCustomTopic'), icon: PenLine },
  ];

  const getPlatformHint = (id: SocialPlatformId): string => {
    switch (id) {
      case 'whatsapp':
        return t('infPlatHintWhatsapp');
      case 'facebook':
        return t('infPlatHintFacebook');
      case 'instagram':
        return t('infPlatHintInstagram');
      case 'x':
        return t('infPlatHintX');
      case 'telegram':
        return t('infPlatHintTelegram');
      case 'threads':
        return t('infPlatHintThreads');
      case 'linkedin':
        return t('infPlatHintLinkedin');
      case 'sms':
        return t('infPlatHintSms');
      case 'phone':
        return t('infPlatHintPhone');
      default:
        return '';
    }
  };

  const getPlatformDisplayName = (spec: { id: SocialPlatformId; name: string }): string =>
    spec.id === 'phone' ? t('infPhoneName') : spec.name;

  const formatEstimatedDuration = (seconds?: number): string => {
    if (!seconds || seconds <= 0) return '0 s';
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    if (mins <= 0) return `${secs} s`;
    return `${mins} min ${secs.toString().padStart(2, '0')}`;
  };

  const canGenerate =
    !loading &&
    (criteria !== 'country_news' || country.trim().length > 0) &&
    (criteria !== 'custom_topic' || topic.trim().length > 0);

  const handleCancelGeneration = () => {
    clearPhaseTimers();
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    setLoading(false);
    setLoadingPhase(null);
  };

  const getSourceTagLabel = (tag: InformalSourceTag): string => {
    switch (tag) {
      case 'home':
        return t('infSourceHome');
      case 'moreTopics':
        return t('infSourceMoreTopics');
      case 'questions':
        return t('infSourceQuestions');
      case 'search':
        return t('infSourceSearch');
      case 'wol':
        return t('infSourceWol');
      case 'web':
        return t('infSourceWeb');
      default:
        return tag;
    }
  };

  const handleGenerate = async () => {
    if (!canGenerate) return;

    clearPhaseTimers();
    if (abortRef.current) {
      abortRef.current.abort();
    }
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setLoadingPhase('research');
    setVerificationPassed(false);
    setSourcesConsulted([]);
    setError(null);
    setCopied(false);
    setShareFeedback(null);
    setSavedNotice(false);

    if (typeof window !== 'undefined') {
      phaseTimersRef.current = [
        window.setTimeout(() => setLoadingPhase('draft'), 10000),
        window.setTimeout(() => setLoadingPhase('verify'), 22000),
      ];
    }

    try {
      const result = await generateInformalMessage(
        {
          platform,
          criteria,
          country: criteria === 'country_news' ? country.trim() : undefined,
          topic: criteria === 'custom_topic' ? topic.trim() : undefined,
          instructions: instructions.trim() || undefined,
          language,
        },
        controller.signal
      );

      if (controller.signal.aborted) return;
      setGeneratedMessage(result.message);
      setVerificationPassed(Boolean(result.verificationPassed));
      setSourcesConsulted(Array.isArray(result.sourcesConsulted) ? result.sourcesConsulted : []);
      setDossierSummary(typeof result.dossierSummary === 'string' ? result.dossierSummary : '');
    } catch (err: any) {
      if (err?.name === 'AbortError' || controller.signal.aborted) return;
      setError(err?.message || t('infGenError'));
    } finally {
      clearPhaseTimers();
      if (!controller.signal.aborted) {
        setLoading(false);
        setLoadingPhase(null);
      }
    }
  };

  const handleAdjustLength = async (mode: InformalAdjustMode) => {
    if (loading || !generatedMessage.trim()) return;

    clearPhaseTimers();
    if (abortRef.current) {
      abortRef.current.abort();
    }
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setLoadingPhase('adjust');
    setError(null);
    setCopied(false);
    setShareFeedback(null);
    setSavedNotice(false);

    try {
      const result = await generateInformalMessage(
        {
          platform,
          criteria,
          country: criteria === 'country_news' ? country.trim() : undefined,
          topic: criteria === 'custom_topic' ? topic.trim() : undefined,
          instructions: instructions.trim() || undefined,
          language,
          adjustMode: mode,
          currentMessage: generatedMessage,
          cachedDossier: dossierSummary,
          previousSources: sourcesConsulted,
        },
        controller.signal
      );

      if (controller.signal.aborted) return;
      setGeneratedMessage(result.message);
      setVerificationPassed(Boolean(result.verificationPassed));
      if (Array.isArray(result.sourcesConsulted) && result.sourcesConsulted.length > 0) {
        setSourcesConsulted(result.sourcesConsulted);
      }
      if (typeof result.dossierSummary === 'string' && result.dossierSummary) {
        setDossierSummary(result.dossierSummary);
      }
    } catch (err: any) {
      if (err?.name === 'AbortError' || controller.signal.aborted) return;
      setError(err?.message || t('infGenError'));
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
        setLoadingPhase(null);
      }
    }
  };

  const copyTextSafely = async (value: string): Promise<boolean> => {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(value);
        return true;
      } catch {
        // Fallback below
      }
    }
    if (typeof document !== 'undefined') {
      try {
        const ta = document.createElement('textarea');
        ta.value = value;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        const ok = document.execCommand('copy');
        document.body.removeChild(ta);
        return ok;
      } catch {
        return false;
      }
    }
    return false;
  };

  const handleCopy = async () => {
    if (!generatedMessage.trim()) return;
    const ok = await copyTextSafely(generatedMessage);
    if (ok) {
      setCopied(true);
      setShareFeedback(null);
      window.setTimeout(() => setCopied(false), 2200);
    } else {
      setShareFeedback(t('infCopyFailed'));
    }
  };

  const handleShare = async () => {
    if (!generatedMessage.trim()) return;
    setShareFeedback(null);

    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({ text: generatedMessage });
        setShareFeedback(t('infShareSuccess'));
        return;
      } catch (err: any) {
        if (err?.name === 'AbortError') return;
        // Continue to direct app intent fallback below
      }
    }

    const copiedOk = await copyTextSafely(generatedMessage);
    const shareUrl = buildPlatformShareUrl(platform, generatedMessage);
    if (shareUrl && typeof document !== 'undefined') {
      try {
        const a = document.createElement('a');
        a.href = shareUrl;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setShareFeedback(
          copiedOk
            ? t('infShareOpenedAndCopied', { platform: getPlatformDisplayName(selectedSpec) })
            : t('infShareOpened', { platform: getPlatformDisplayName(selectedSpec) })
        );
        return;
      } catch {
        // Fallback notice below
      }
    }

    setShareFeedback(
      copiedOk
        ? t('infShareCopiedFallback', { platform: getPlatformDisplayName(selectedSpec) })
        : t('infCopyFailed')
    );
  };

  const handleSaveHistory = () => {
    if (!onSaveToHistory || !generatedMessage.trim()) return;
    let safeDate = '';
    try {
      safeDate = new Date().toLocaleDateString(language);
    } catch {
      safeDate = new Date().toISOString().slice(0, 10);
    }
    const labelTopic =
      criteria === 'custom_topic' && topic.trim()
        ? topic.trim()
        : criteria === 'country_news' && country.trim()
          ? country.trim()
          : t('infSectionTitle');

    onSaveToHistory({
      id: Date.now().toString(),
      type: 'PREDICATION',
      title: `${getPlatformDisplayName(selectedSpec)} — ${labelTopic}`,
      date: safeDate,
      timestamp: Date.now(),
      content: generatedMessage,
      preachingType: 'informelle',
      category: 'predication_informelle',
    });
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 2500);
  };

  const progressRatio = Math.min(100, Math.round((metrics.count / Math.max(1, metrics.limit)) * 100));
  const barColor = metrics.isOverLimit
    ? 'bg-red-500'
    : metrics.isOverRecommended
      ? 'bg-amber-400'
      : 'bg-emerald-400';
  const lineProgressRatio = Math.min(
    100,
    Math.round((metrics.lineCount / Math.max(1, metrics.lineLimit)) * 100)
  );
  const lineBarColor = metrics.isOverLineLimit
    ? 'bg-red-500'
    : metrics.isOverRecommendedLines
      ? 'bg-amber-400'
      : 'bg-emerald-400';

  return (
    <div className="bg-white/5 border border-white/10 rounded-[2rem] p-5 sm:p-8 space-y-8 shadow-2xl">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h3
            className="text-2xl font-black uppercase tracking-tight flex items-center gap-2.5"
            style={{ color: 'var(--btn-color)' }}
          >
            <MessageSquareText size={24} />
            <span>{t('infSectionTitle')}</span>
          </h3>
          <p className="text-sm opacity-65 mt-1 leading-relaxed max-w-2xl">
            {t('infSectionSubtitle')}
          </p>
        </div>
        <span className="text-[10px] font-black uppercase tracking-widest px-3 py-1.5 rounded-full bg-white/10 opacity-80">
          {t('infUniversalToneBadge')}
        </span>
      </div>

      {/* Step 1: Platform Selection */}
      <div className="space-y-3">
        <label className="text-[10px] font-black uppercase opacity-50 tracking-[0.2em] block">
          {t('infChoosePlatform')}
        </label>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          {SOCIAL_PLATFORMS.map((spec) => {
            const active = platform === spec.id;
            const displayName = getPlatformDisplayName(spec);
            return (
              <button
                key={spec.id}
                type="button"
                onClick={() => {
                  setPlatform(spec.id);
                  setShareFeedback(null);
                }}
                className={`p-3.5 rounded-2xl border text-left transition-all flex flex-col gap-1.5 ${
                  active
                    ? 'bg-[var(--btn-color)] text-[var(--btn-text)] border-[var(--btn-color)] shadow-lg scale-[1.02]'
                    : 'bg-black/25 border-white/10 hover:bg-white/10 hover:border-white/25'
                }`}
              >
                <div className="flex items-center justify-between gap-2 w-full">
                  <span className="font-black text-sm tracking-tight">{displayName}</span>
                  <span
                    className={`text-[10px] font-black px-1.5 py-0.5 rounded-md shrink-0 ${
                      active ? 'bg-black/20' : spec.accentClass
                    }`}
                  >
                    {spec.shortCode}
                  </span>
                </div>
                <span className={`text-[11px] font-bold leading-snug ${active ? 'opacity-90' : 'opacity-55'}`}>
                  {spec.isSms
                    ? t('infSmsLimitShort')
                    : spec.isPhone
                      ? t('infPhoneLimitShort')
                      : t('infMaxCharsShort', { count: spec.maxChars.toLocaleString(language) })}
                  {' · '}
                  {t('infMaxLinesShort', { count: spec.maxLines })}
                </span>
                <span className={`text-[10px] leading-tight ${active ? 'opacity-80' : 'opacity-40'}`}>
                  {getPlatformHint(spec.id)}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Step 2: Criteria Selection */}
      <div className="space-y-4">
        <label className="text-[10px] font-black uppercase opacity-50 tracking-[0.2em] block">
          {t('infChooseCriteria')}
        </label>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {criteriaOptions.map(({ id, label, icon: Icon }) => {
            const active = criteria === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setCriteria(id)}
                className={`px-4 py-3.5 rounded-xl border text-left transition-all flex items-center gap-3 text-sm font-bold ${
                  active
                    ? 'bg-white/15 border-[var(--btn-color)] text-white shadow-md'
                    : 'bg-black/25 border-white/10 opacity-75 hover:opacity-100 hover:bg-white/10'
                }`}
              >
                <Icon
                  size={18}
                  className={active ? 'text-[var(--btn-color)] shrink-0' : 'opacity-60 shrink-0'}
                />
                <span className="leading-snug">{label}</span>
              </button>
            );
          })}
        </div>

        {criteria === 'country_news' && (
          <div className="space-y-2 animate-in fade-in duration-200">
            <label className="text-[10px] font-black uppercase opacity-50 tracking-[0.2em] block">
              {t('infCountryInputLabel')}
            </label>
            <input
              type="text"
              value={country}
              onChange={(e) => setCountry(e.target.value)}
              placeholder={t('infCountryPlaceholder')}
              className="w-full bg-black/40 border border-white/10 rounded-xl py-4 px-4 focus:border-[var(--btn-color)] outline-none transition-all font-medium"
            />
          </div>
        )}

        {criteria === 'custom_topic' && (
          <div className="space-y-2 animate-in fade-in duration-200">
            <label className="text-[10px] font-black uppercase opacity-50 tracking-[0.2em] block">
              {t('infTopicInputLabel')}
            </label>
            <textarea
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder={t('infTopicPlaceholder')}
              rows={2}
              className="w-full bg-black/40 border border-white/10 rounded-xl py-3.5 px-4 focus:border-[var(--btn-color)] outline-none transition-all font-medium resize-none"
            />
          </div>
        )}

        {/* Optional instructions available for all criteria */}
        <div className="space-y-2">
          <label className="text-[10px] font-black uppercase opacity-50 tracking-[0.2em] block">
            {t('infInstructionsLabel')}
          </label>
          <textarea
            value={instructions}
            onChange={(e) => setInstructions(e.target.value)}
            placeholder={t('infInstructionsPlaceholder')}
            rows={2}
            maxLength={420}
            className="w-full bg-black/40 border border-white/10 rounded-xl py-3 px-4 focus:border-[var(--btn-color)] outline-none transition-all text-sm font-medium resize-none"
          />
          <p className="text-[11px] opacity-45 leading-snug">{t('infInstructionsHint')}</p>
        </div>
      </div>

      {/* Generate CTA */}
      <div className="space-y-3">
        <p className="text-xs opacity-50 text-center leading-relaxed">
          {t('infNoMediaNotice')}
        </p>
        <button
          type="button"
          onClick={handleGenerate}
          disabled={!canGenerate}
          style={{
            backgroundColor: !canGenerate ? '#1f2937' : 'var(--btn-color)',
            color: 'var(--btn-text)',
          }}
          className="w-full py-4 sm:py-5 rounded-xl font-black uppercase tracking-widest shadow-xl active:scale-95 transition-all disabled:opacity-50 flex items-center justify-center gap-2.5 text-sm"
        >
          {loading ? <Loader2 size={18} className="animate-spin" /> : <Sparkles size={18} />}
          <span>
            {loading
              ? loadingPhase === 'adjust'
                ? t('infAdjustingBtn')
                : loadingPhase === 'verify'
                  ? t('infPhaseVerify')
                  : loadingPhase === 'draft'
                    ? t('infPhaseDraft')
                    : t('infPhaseResearch')
              : t('infGenerateBtn')}
          </span>
        </button>

        {loading && (
          <div className="flex items-center justify-center gap-3 text-xs opacity-70 pt-1">
            <span>{t('infDepthWaitHint')}</span>
            <button
              type="button"
              onClick={handleCancelGeneration}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 font-bold"
            >
              <X size={13} /> {t('cancel')}
            </button>
          </div>
        )}
      </div>

      {error && (
        <div className="p-4 bg-red-500/10 border border-red-400/20 text-red-300 rounded-xl flex items-center gap-2.5 text-sm">
          <AlertTriangle size={18} className="shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Result Card */}
      {generatedMessage && (
        <div className="space-y-4 pt-6 border-t border-white/10 animate-in fade-in slide-in-from-bottom-2 duration-300">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="text-xs font-black uppercase tracking-wider text-[var(--btn-color)]">
              {t('infReadyForPlatform', { platform: getPlatformDisplayName(selectedSpec) })}
            </span>
            <div className="flex items-center gap-2 text-xs font-bold flex-wrap">
              {selectedSpec.isSms && (
                <span className="px-2 py-0.5 rounded-md bg-white/10 text-[11px]">
                  {metrics.encoding} • {t('infSmsSegments', { count: metrics.segments })}
                </span>
              )}
              {selectedSpec.isPhone && metrics.estimatedSeconds !== undefined && (
                <span className="px-2 py-0.5 rounded-md bg-violet-500/15 text-violet-200 text-[11px]">
                  {t('infPhoneDuration', { duration: formatEstimatedDuration(metrics.estimatedSeconds) })}
                </span>
              )}
              <span
                className={
                  metrics.isOverLimit
                    ? 'text-red-400'
                    : metrics.isOverRecommended
                      ? 'text-amber-300'
                      : 'text-emerald-400'
                }
              >
                {metrics.count.toLocaleString(language)} / {metrics.limit.toLocaleString(language)} {t('infCharsUnit')}
              </span>
              <span className="opacity-30">•</span>
              <span
                className={
                  metrics.isOverLineLimit
                    ? 'text-red-400'
                    : metrics.isOverRecommendedLines
                      ? 'text-amber-300'
                      : 'text-emerald-400'
                }
              >
                {metrics.lineCount} / {metrics.lineLimit} {t('infLinesUnit')}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div className="w-full h-1.5 bg-white/10 rounded-full overflow-hidden">
              <div
                className={`h-full transition-all duration-300 ${barColor}`}
                style={{ width: `${progressRatio}%` }}
              />
            </div>
            <div className="w-full h-1.5 bg-white/10 rounded-full overflow-hidden">
              <div
                className={`h-full transition-all duration-300 ${lineBarColor}`}
                style={{ width: `${lineProgressRatio}%` }}
              />
            </div>
          </div>

          {metrics.isOverLineLimit && (
            <p className="text-xs text-red-400/95">
              {t('infLineLimitWarning', { max: metrics.lineLimit })}
            </p>
          )}
          {metrics.isOverPreviewCutoff && selectedSpec.previewCutoff && (
            <p className="text-xs text-amber-300/90">
              {t('infCutoffWarning', { count: selectedSpec.previewCutoff })}
            </p>
          )}
          {metrics.tooManyHashtags && selectedSpec.maxHashtags && (
            <p className="text-xs text-amber-300/90">
              {t('infHashtagWarning', { max: selectedSpec.maxHashtags })}
            </p>
          )}

          <textarea
            value={generatedMessage}
            onChange={(e) => setGeneratedMessage(e.target.value)}
            rows={Math.min(14, Math.max(5, generatedMessage.split('\n').length + 3))}
            aria-label={t('infResultAriaLabel')}
            className="w-full bg-black/45 border border-white/15 rounded-2xl p-4 sm:p-5 text-base leading-relaxed focus:border-[var(--btn-color)] outline-none transition-all font-sans resize-y"
          />

          {(verificationPassed || sourcesConsulted.length > 0) && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-3.5 py-2.5 rounded-xl bg-emerald-500/10 border border-emerald-400/20 text-[11px] text-emerald-200/90">
              <span className="inline-flex items-center gap-1.5 font-bold">
                <ShieldCheck size={14} className="text-emerald-400 shrink-0" />
                {verificationPassed ? t('infVerifiedBadge') : t('infCheckedSourcesBadge')}
              </span>
              {sourcesConsulted.length > 0 && (
                <span className="opacity-80">
                  {t('infSourcesUsedLabel', {
                    sources: sourcesConsulted.map(getSourceTagLabel).join(' · '),
                  })}
                </span>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={handleCopy}
              style={{ backgroundColor: 'var(--btn-color)', color: 'var(--btn-text)' }}
              className="w-full py-3.5 rounded-xl font-black uppercase text-xs tracking-widest flex items-center justify-center gap-2 hover:opacity-90 active:scale-95 transition-all shadow-lg"
            >
              {copied ? <Check size={16} /> : <Copy size={16} />}
              <span>{copied ? t('infCopiedBtn') : t('infCopyBtn')}</span>
            </button>
            <button
              type="button"
              onClick={handleShare}
              className="w-full py-3.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 font-black uppercase text-xs tracking-widest flex items-center justify-center gap-2 active:scale-95 transition-all"
            >
              <Share2 size={16} />
              <span>{t('infShareBtn', { platform: getPlatformDisplayName(selectedSpec) })}</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleGenerate}
                disabled={loading}
                className="px-3.5 py-2 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold flex items-center gap-1.5 transition-all disabled:opacity-50"
              >
                <RefreshCw size={14} className={loading && loadingPhase !== 'adjust' ? 'animate-spin' : ''} />
                <span>{t('infRegenerateBtn')}</span>
              </button>
              <button
                type="button"
                onClick={() => handleAdjustLength('shorter')}
                disabled={loading || metrics.count <= (selectedSpec.isSms ? 65 : 120)}
                title={metrics.count <= (selectedSpec.isSms ? 65 : 120) ? t('infTooShortHint') : undefined}
                className="px-3.5 py-2 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold flex items-center gap-1.5 transition-all disabled:opacity-40"
              >
                <ArrowDown size={14} />
                <span>{t('infShorterBtn')}</span>
              </button>
              <button
                type="button"
                onClick={() => handleAdjustLength('longer')}
                disabled={loading || metrics.count >= Math.floor(selectedSpec.maxChars * 0.94)}
                title={metrics.count >= Math.floor(selectedSpec.maxChars * 0.94) ? t('infAtMaxLengthHint') : undefined}
                className="px-3.5 py-2 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold flex items-center gap-1.5 transition-all disabled:opacity-40"
              >
                <ArrowUp size={14} />
                <span>{t('infLongerBtn')}</span>
              </button>
            </div>
            {onSaveToHistory && (
              <button
                type="button"
                onClick={handleSaveHistory}
                className="px-3.5 py-2 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold flex items-center gap-1.5 transition-all"
              >
                {savedNotice ? <Check size={14} className="text-emerald-400" /> : <BookmarkPlus size={14} />}
                <span>{savedNotice ? t('infSavedToHistory') : t('infSaveToHistory')}</span>
              </button>
            )}
          </div>

          {shareFeedback && (
            <p className="text-xs text-emerald-300/90 text-center pt-1">{shareFeedback}</p>
          )}
        </div>
      )}

      <button
        type="button"
        onClick={onCancel}
        className="w-full bg-white/5 border border-white/10 py-3 rounded-xl font-black text-sm uppercase tracking-widest hover:bg-white/10 transition-all"
      >
        {t('predCancelRestart')}
      </button>
    </div>
  );
};

export default InformalPreachingSection;
