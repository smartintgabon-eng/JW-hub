import React, { useState, useEffect, useMemo, useRef } from 'react';
import { 
  History as HistoryIcon, Trash2, ChevronLeft, ChevronRight, FileText, Minimize2, Maximize2, Download, Send, Upload, Languages, Loader2
} from 'lucide-react';
import { GeneratedStudy, AppSettings } from '../types.ts'; 
import { deleteFromHistory, getHistory } from '../utils/storage.ts'; 
import { getContrastTextColor } from '../utils/colorUtils.ts';
import { redistributeMediaInline } from '../utils/mediaInlineUtils.ts';
import { useI18n } from '../i18n/I18nContext.tsx';
import ExportShareModal from './ExportShareModal.tsx';
import ImportStudyModal from './ImportStudyModal.tsx';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

interface Props {
  history: GeneratedStudy[];
  setHistory: React.Dispatch<React.SetStateAction<GeneratedStudy[]>>;
  settings: AppSettings;
}

interface TranslatedEntry {
  title: string;
  content: string;
}

const STUDY_TR_CACHE_PREFIX = 'jw_study_tr_v1_';

function readStudyTranslation(studyId: string, lang: string): TranslatedEntry | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(`${STUDY_TR_CACHE_PREFIX}${studyId}_${lang}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.content === 'string' && parsed.content.trim()) {
      return { title: String(parsed.title || ''), content: parsed.content };
    }
  } catch {
    // Ignore storage restrictions
  }
  return null;
}

function writeStudyTranslation(studyId: string, lang: string, entry: TranslatedEntry): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(`${STUDY_TR_CACHE_PREFIX}${studyId}_${lang}`, JSON.stringify(entry));
  } catch {
    // Ignore storage quota errors
  }
}

function formatSafeLocaleDate(value: number | string | undefined, locale: string): string {
  try {
    const d = value !== undefined ? new Date(value) : new Date();
    if (!isNaN(d.getTime())) {
      return d.toLocaleDateString(locale);
    }
  } catch {
    // Fallback below
  }
  return new Date().toLocaleDateString('fr-FR');
}

interface SafeStudyImageProps {
  src?: string;
  alt?: string;
  fallbackLabel: string;
}

const SafeStudyImage: React.FC<SafeStudyImageProps> = ({ src, alt, fallbackLabel }) => {
  const [failed, setFailed] = useState(false);
  if (!src || failed) {
    return (
      <div className="my-6 p-4 rounded-2xl border border-white/10 bg-white/5 text-center text-xs opacity-70">
        {alt || fallbackLabel}
      </div>
    );
  }
  return (
    <figure className="my-6">
      <img
        src={src}
        alt={alt || fallbackLabel}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="rounded-2xl shadow-lg max-h-[60vh] object-contain mx-auto"
      />
      {alt && (
        <figcaption className="text-center text-xs opacity-60 mt-2 italic">{alt}</figcaption>
      )}
    </figure>
  );
};

const History: React.FC<Props> = ({ history, setHistory, settings }) => {
  const { t, language, languageMeta } = useI18n();
  const [selectedStudy, setSelectedStudy] = useState<GeneratedStudy | null>(null);
  const [readingMode, setReadingMode] = useState(false);
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [exportModalTab, setExportModalTab] = useState<'export' | 'transfer'>('export');
  const [importModalOpen, setImportModalOpen] = useState(false);

  // On-demand translation state for the opened study
  const [translatedEntry, setTranslatedEntry] = useState<TranslatedEntry | null>(null);
  const [viewTranslated, setViewTranslated] = useState(false);
  const [translating, setTranslating] = useState(false);
  const [translationError, setTranslationError] = useState<string | null>(null);
  const translateAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (translateAbortRef.current) {
      translateAbortRef.current.abort();
      translateAbortRef.current = null;
    }
    setTranslating(false);
    setTranslationError(null);

    if (!selectedStudy) {
      setTranslatedEntry(null);
      setViewTranslated(false);
      return;
    }

    const cached = readStudyTranslation(selectedStudy.id, language);
    if (cached) {
      setTranslatedEntry(cached);
      setViewTranslated(true);
    } else {
      setTranslatedEntry(null);
      setViewTranslated(false);
    }

    return () => {
      if (translateAbortRef.current) {
        translateAbortRef.current.abort();
        translateAbortRef.current = null;
      }
    };
  }, [selectedStudy, language]);

  const originalDisplayContent = useMemo(
    () => (selectedStudy ? redistributeMediaInline(selectedStudy) : ''),
    [selectedStudy]
  );

  const activeContent = viewTranslated && translatedEntry ? translatedEntry.content : originalDisplayContent;

  const getStudyTitle = (study: GeneratedStudy) => {
    if (study.title && study.title !== 'Generated Content' && study.title !== 'Nouvelle Étude') {
      return study.title;
    }
    const titleMatch = study.content.match(/^#\s+(.+)$/m);
    if (titleMatch) {
      return titleMatch[1].trim();
    }
    const lines = study.content.split('\n').filter((l) => l.trim().length > 0);
    if (lines.length > 0) {
      return lines[0].replace(/^#+\s*/, '').trim();
    }
    return t('newStudyFallback');
  };

  const activeTitle =
    selectedStudy && viewTranslated && translatedEntry?.title
      ? translatedEntry.title
      : selectedStudy
        ? getStudyTitle(selectedStudy)
        : '';

  useEffect(() => {
    if (typeof document === 'undefined') return;
    if (readingMode) document.body.classList.add('reading-mode-active');
    else document.body.classList.remove('reading-mode-active');
    return () => {
      document.body.classList.remove('reading-mode-active');
    };
  }, [readingMode]);

  const handleTranslateStudy = async () => {
    if (!selectedStudy) return;
    if (translatedEntry) {
      setViewTranslated(true);
      return;
    }

    if (translateAbortRef.current) {
      translateAbortRef.current.abort();
    }
    const controller = new AbortController();
    translateAbortRef.current = controller;

    setTranslating(true);
    setTranslationError(null);

    try {
      const res = await fetch('/api/translate-content', {
        method: 'POST',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          targetLang: language,
          title: getStudyTitle(selectedStudy),
          content: originalDisplayContent,
        }),
        signal: controller.signal,
      });

      if (!res.ok) throw new Error('HTTP error');
      const rawText = await res.text();
      if (rawText.trim().toLowerCase().startsWith('<')) throw new Error('Invalid response');
      const data = JSON.parse(rawText);

      if (controller.signal.aborted) return;

      if (data?.ok && data?.content) {
        const entry: TranslatedEntry = {
          title: String(data.title || getStudyTitle(selectedStudy)).trim(),
          content: String(data.content),
        };
        setTranslatedEntry(entry);
        setViewTranslated(true);
        writeStudyTranslation(selectedStudy.id, language, entry);
      } else {
        setTranslationError(t('translationError'));
      }
    } catch (err: any) {
      if (err?.name === 'AbortError' || controller.signal.aborted) return;
      setTranslationError(t('translationError'));
    } finally {
      if (!controller.signal.aborted) {
        setTranslating(false);
      }
    }
  };

  const handleDelete = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (window.confirm(t('deleteStudyConfirm'))) {
      deleteFromHistory(id);
      setHistory((prev) => prev.filter((h) => h.id !== id));
      if (selectedStudy?.id === id) setSelectedStudy(null);
    }
  };

  const getStudyDate = (study: GeneratedStudy) => {
    if (study.timestamp) {
      return formatSafeLocaleDate(study.timestamp, language);
    }
    if (study.date) {
      return formatSafeLocaleDate(study.date, language);
    }
    return formatSafeLocaleDate(undefined, language);
  };

  const getStudyTypeLabel = (type: GeneratedStudy['type']) => {
    switch (type) {
      case 'WATCHTOWER':
        return t('articleTypeWatchtower');
      case 'MINISTRY':
        return t('articleTypeMinistry');
      case 'PREDICATION':
        return t('articleTypePredication');
      case 'RECHERCHES':
        return t('articleTypeRecherches');
      case 'DISCOURS':
        return t('articleTypeDiscours');
      default:
        return type;
    }
  };

  const textColor = getContrastTextColor(settings.bgColor || '#f5f5f0');
  const proseClass = textColor === 'white' ? 'prose-invert' : '';

  if (selectedStudy) {
    return (
      <div className={`animate-in fade-in duration-500 pb-24 ${readingMode ? 'fixed inset-0 z-[100] bg-[var(--bg-color)] overflow-y-auto p-6' : ''}`}>
        <div className="flex flex-wrap items-center justify-between gap-2 mb-6 sticky top-0 py-4 z-20 bg-[var(--bg-color)]/95 backdrop-blur-sm transition-all">
          <button onClick={() => setSelectedStudy(null)} className="flex items-center gap-2 opacity-50 hover:opacity-100 uppercase font-black text-xs">
            <ChevronLeft size={20} /> {t('close')}
          </button>

          <div className="flex flex-wrap items-center gap-2">
            {/* On-demand translation button / Original ↔ Translated toggle */}
            {translatedEntry ? (
              <div className="flex items-center bg-white/5 rounded-xl border border-white/10 p-0.5 text-[11px] font-bold">
                <button
                  type="button"
                  onClick={() => setViewTranslated(false)}
                  className={`px-2.5 py-1.5 rounded-lg transition-all ${!viewTranslated ? 'bg-white/20' : 'opacity-60 hover:opacity-100'}`}
                >
                  {t('showOriginal')}
                </button>
                <button
                  type="button"
                  onClick={() => setViewTranslated(true)}
                  className={`px-2.5 py-1.5 rounded-lg transition-all ${viewTranslated ? 'bg-[var(--btn-color)] text-[var(--btn-text)]' : 'opacity-60 hover:opacity-100'}`}
                >
                  {t('showTranslated', { lang: languageMeta.nativeName })}
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={handleTranslateStudy}
                disabled={translating}
                className="px-3 py-2.5 bg-white/5 hover:bg-white/15 rounded-xl border border-white/10 text-[11px] font-black uppercase tracking-wider flex items-center gap-1.5 transition-all disabled:opacity-60"
              >
                {translating ? (
                  <>
                    <Loader2 size={15} className="animate-spin" />
                    <span className="hidden sm:inline">{t('translatingStudy')}</span>
                  </>
                ) : (
                  <>
                    <Languages size={15} />
                    <span className="hidden sm:inline">{t('translateToBtn', { lang: languageMeta.nativeName })}</span>
                  </>
                )}
              </button>
            )}

            <button 
              onClick={() => setReadingMode(!readingMode)} 
              className={`p-3 rounded-xl border border-white/10 transition-all ${readingMode ? 'bg-[var(--btn-color)] text-[var(--btn-text)] shadow-lg' : 'bg-white/5 hover:bg-white/10'}`}
              title={readingMode ? t('exitReadingMode') : t('readingMode')}
            >
              {readingMode ? <Minimize2 size={20}/> : <Maximize2 size={20}/>}
            </button>
            <button
              onClick={() => {
                setExportModalTab('export');
                setExportModalOpen(true);
              }}
              className="px-3.5 py-2.5 bg-[var(--btn-color)] text-[var(--btn-text)] rounded-xl font-black text-[11px] uppercase tracking-wider flex items-center gap-1.5 hover:opacity-90 transition-all shadow-lg"
              title={t('exportTooltip')}
            >
              <Download size={16} /> <span className="hidden sm:inline">{t('exportBtn')}</span>
            </button>
            <button
              onClick={() => {
                setExportModalTab('transfer');
                setExportModalOpen(true);
              }}
              className="p-3 bg-white/5 rounded-xl border border-white/10 hover:bg-white/10 transition-all"
              title={t('transferTooltip')}
            >
              <Send size={18} />
            </button>
            <button onClick={(e) => handleDelete(selectedStudy.id, e)} className="p-3 bg-white/5 rounded-xl border border-white/10 text-red-400 hover:bg-red-400/10 transition-all"><Trash2 size={20}/></button>
          </div>
        </div>

        {translationError && (
          <div className="max-w-3xl mx-auto mb-6 p-3 rounded-xl bg-amber-500/10 border border-amber-400/25 text-xs text-amber-200 flex items-center justify-between gap-3">
            <span>{translationError}</span>
            <button
              type="button"
              onClick={handleTranslateStudy}
              className="px-2.5 py-1 rounded-lg bg-amber-400/20 hover:bg-amber-400/30 font-bold"
            >
              {t('retry')}
            </button>
          </div>
        )}

        <article id="study-content-to-print" className="max-w-3xl mx-auto space-y-10">
          <header className="text-center space-y-4">
            <span className="px-4 py-1 bg-[var(--btn-color)]/20 text-[var(--btn-color)] rounded-full text-[10px] font-black uppercase tracking-widest">{getStudyTypeLabel(selectedStudy.type)}</span>
            <h1 className="text-4xl md:text-5xl font-black uppercase tracking-tighter">{activeTitle}</h1>
            <p className="opacity-30 text-xs">{getStudyDate(selectedStudy)}</p>
          </header>
          {selectedStudy.type === 'RECHERCHES' &&
          activeContent.includes('NOM :') &&
          !activeContent.includes('## ') ? (
            <div className="space-y-8">
              {activeContent.split('NOM :').map((block, i) => {
                if (!block.trim() && i === 0) return null;
                if (!block.trim()) return null;

                const lines = block.split('\n');
                const name = lines[0].trim();
                const linkLine = lines.find((l) => l.includes('LIEN :')) || '';
                const link = linkLine.replace('LIEN :', '').trim();
                const explanationLines = lines.filter((l) => l.includes('EXPLICATION :'));
                const explanation = explanationLines.map((l) => l.replace('EXPLICATION :', '').trim()).join('\n');

                return (
                  <div key={i} className="border border-white/10 rounded-2xl p-5">
                    <h4 className="font-black text-xl text-[var(--btn-color)] uppercase">{name}</h4>
                    {link && (
                      <p className="text-xs opacity-60 font-mono my-2 break-all">
                        <a href={link} target="_blank" rel="noopener noreferrer" className="text-[var(--btn-color)] hover:underline">
                          {link}
                        </a>
                      </p>
                    )}
                    {explanation && <p className="text-sm leading-relaxed">{explanation}</p>}
                  </div>
                );
              })}
            </div>
          ) : (
            <div className={`prose ${proseClass} max-w-none font-sans text-lg leading-relaxed opacity-90`}>
              <ReactMarkdown
                remarkPlugins={[remarkGfm]}
                components={{
                  // eslint-disable-next-line @typescript-eslint/no-unused-vars
                  h1: ({node, ...props}) => <h1 className="text-3xl font-bold mt-8 mb-4 text-[var(--btn-color)]" {...props} />,
                  // eslint-disable-next-line @typescript-eslint/no-unused-vars
                  h2: ({node, ...props}) => <h2 className="text-2xl font-bold mt-8 mb-3 text-[var(--btn-color)] border-b border-white/10 pb-2" {...props} />,
                  // eslint-disable-next-line @typescript-eslint/no-unused-vars
                  h3: ({node, ...props}) => <h3 className="text-xl font-bold mt-6 mb-2 text-[var(--btn-color)]" {...props} />,
                  // eslint-disable-next-line @typescript-eslint/no-unused-vars
                  strong: ({node, ...props}) => <strong className="font-black text-[var(--btn-color)]" {...props} />,
                  // eslint-disable-next-line @typescript-eslint/no-unused-vars
                  em: ({node, ...props}) => <em className="italic text-[var(--text-color)]/90" {...props} />,
                  // eslint-disable-next-line @typescript-eslint/no-unused-vars
                  ul: ({node, ...props}) => <ul className="list-disc pl-6 space-y-2 mb-4 marker:text-[var(--btn-color)]" {...props} />,
                  // eslint-disable-next-line @typescript-eslint/no-unused-vars
                  ol: ({node, ...props}) => <ol className="list-decimal pl-6 space-y-2 mb-4 text-[var(--btn-color)] font-bold" {...props} />,
                  // eslint-disable-next-line @typescript-eslint/no-unused-vars
                  li: ({node, ...props}) => <li className="mb-1 text-[var(--text-color)] font-normal" {...props} />,
                  // eslint-disable-next-line @typescript-eslint/no-unused-vars
                  p: ({node, ...props}) => {
                    const containsBlockOrImage = (n: any): boolean => {
                      if (!n || typeof n !== 'object') return false;
                      if (n.type === 'element' && ['img', 'figure', 'figcaption', 'div', 'table'].includes(n.tagName)) {
                        return true;
                      }
                      return Array.isArray(n.children) && n.children.some(containsBlockOrImage);
                    };
                    if (containsBlockOrImage(node)) {
                      return <div className="mb-4 text-[var(--text-color)]" {...props} />;
                    }
                    return <p className="mb-4 text-[var(--text-color)]" {...props} />;
                  },
                  // eslint-disable-next-line @typescript-eslint/no-unused-vars
                  blockquote: ({node, ...props}) => (
                    <blockquote className="my-6 p-5 rounded-2xl border border-white/15 bg-white/5 text-base leading-relaxed" {...props} />
                  ),
                  // eslint-disable-next-line @typescript-eslint/no-unused-vars
                  table: ({node, ...props}) => (
                    <div className="my-6 overflow-x-auto rounded-2xl border border-white/10 bg-black/20">
                      <table className="w-full text-left border-collapse text-sm" {...props} />
                    </div>
                  ),
                  // eslint-disable-next-line @typescript-eslint/no-unused-vars
                  thead: ({node, ...props}) => <thead className="bg-white/5" {...props} />,
                  // eslint-disable-next-line @typescript-eslint/no-unused-vars
                  th: ({node, ...props}) => (
                    <th className="px-4 py-3 text-xs font-bold uppercase tracking-wider text-[var(--btn-color)] border-b border-white/10" {...props} />
                  ),
                  // eslint-disable-next-line @typescript-eslint/no-unused-vars
                  td: ({node, ...props}) => (
                    <td className="px-4 py-3 text-sm border-b border-white/5 align-top tabular-nums" {...props} />
                  ),
                  // eslint-disable-next-line @typescript-eslint/no-unused-vars
                  a: ({node, ...props}) => (
                    <a
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[var(--btn-color)] underline hover:opacity-80 break-words"
                      {...props}
                    />
                  ),
                  // eslint-disable-next-line @typescript-eslint/no-unused-vars
                  hr: ({node, ...props}) => <hr className="my-8 border-white/10" {...props} />,
                  // eslint-disable-next-line @typescript-eslint/no-unused-vars
                  img: ({node, ...props}) => <SafeStudyImage {...props} fallbackLabel={t('illustrationFallback')} />
                }}
              >
                {activeContent}
              </ReactMarkdown>
            </div>
          )}
        </article>

        <ExportShareModal
          isOpen={exportModalOpen}
          initialTab={exportModalTab}
          onClose={() => setExportModalOpen(false)}
          study={selectedStudy}
          displayContent={activeContent}
          studyTitle={activeTitle}
          studyTypeLabel={getStudyTypeLabel(selectedStudy.type)}
          studyDate={getStudyDate(selectedStudy)}
          settings={settings}
        />
      </div>
    );
  }

  return (
    <div className="space-y-8 animate-in fade-in duration-500 pb-20 max-w-5xl mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
        <h2 className="text-3xl font-black uppercase flex items-center gap-3">
          <HistoryIcon className="text-[var(--btn-color)]" /> {t('historyTitle')}
        </h2>
        <button
          onClick={() => setImportModalOpen(true)}
          className="px-4 py-2.5 rounded-xl bg-[var(--btn-color)] text-[var(--btn-text)] text-xs font-black uppercase tracking-wider flex items-center gap-2 hover:opacity-90 transition-opacity shadow-lg"
        >
          <Upload size={16} /> {t('importJwStudy')}
        </button>
      </div>
      {history.length === 0 ? (
        <div className="p-20 border-2 border-dashed border-white/5 rounded-[3rem] text-center opacity-20">
          <FileText size={64} className="mx-auto mb-4" />
          <p className="uppercase font-black tracking-widest">{t('noStudySaved')}</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {history.map((study) => (
            <div key={study.id} onClick={() => setSelectedStudy(study)} className="bg-white/5 p-8 rounded-[2rem] border border-white/10 hover:border-[var(--btn-color)] transition-all cursor-pointer group relative overflow-hidden">
              <span className="text-[9px] font-black opacity-30 uppercase tracking-widest">{getStudyTypeLabel(study.type)}</span>
              <h3 className="text-xl font-black mt-2 uppercase line-clamp-2 leading-tight">{getStudyTitle(study)}</h3>
              <div className="mt-6 pt-6 border-t border-white/5 flex justify-between items-center">
                <span className="text-[10px] opacity-30">{getStudyDate(study)}</span>
                <ChevronRight size={16} className="text-[var(--btn-color)] group-hover:translate-x-1 transition-transform" />
              </div>
            </div>
          ))}
        </div>
      )}

      <ImportStudyModal
        isOpen={importModalOpen}
        onClose={() => setImportModalOpen(false)}
        onImported={(importedStudy) => {
          setHistory(getHistory());
          setSelectedStudy(importedStudy);
        }}
      />
    </div>
  );
};

export default History;
