import React, { useState, useEffect, useMemo } from 'react';
import { 
  History as HistoryIcon, Trash2, ChevronLeft, ChevronRight, FileText, Minimize2, Maximize2, Download, Send, Upload
} from 'lucide-react';
import { GeneratedStudy, AppSettings } from '../types.ts'; 
import { deleteFromHistory, getHistory } from '../utils/storage.ts'; 
import { getContrastTextColor } from '../utils/colorUtils.ts';
import { redistributeMediaInline } from '../utils/mediaInlineUtils.ts';
import ExportShareModal from './ExportShareModal.tsx';
import ImportStudyModal from './ImportStudyModal.tsx';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

interface Props {
  history: GeneratedStudy[];
  setHistory: React.Dispatch<React.SetStateAction<GeneratedStudy[]>>;
  settings: AppSettings;
}

const getLocalizedText = (settings: AppSettings, key: string) => {
  const texts: { [key: string]: { [lang: string]: string } } = {
    'close': { 'fr': 'Fermer', 'en': 'Close', 'es': 'Cerrar' },
    'deleteStudyConfirm': { 'fr': 'Voulez-vous supprimer cette étude ?', 'en': 'Do you want to delete this study?', 'es': '¿Desea eliminar este estudio?' },
    'emptyContent': { 'fr': 'Contenu vide !', 'en': 'Empty content!', 'es': '¡Contenido vacío!' },
    'historyTitle': { 'fr': 'Historique Local', 'en': 'Local History', 'es': 'Historial Local' },
    'noStudySaved': { 'fr': 'Aucune étude sauvegardée', 'en': 'No study saved', 'es': 'Ningún estudio guardado' },
    'partLabelJoyaux': { 'fr': 'Joyaux de la Parole de Dieu', 'en': 'Treasures from God\'s Word', 'es': 'Joyas de la Palabra de Dios' },
    'partLabelPerles': { 'fr': 'Perles Spirituelles', 'en': 'Spiritual Gems', 'es': 'Perlas Espirituales' },
    'partLabelAppliqueToi': { 'fr': 'Applique-toi au Ministère', 'en': 'Apply Yourself to the Ministry', 'es': 'Aplicarse al Ministerio' },
    'partLabelVieChretienne': { 'fr': 'Vie Chrétienne', 'en': 'Christian Life', 'es': 'Vida Cristiana' },
    'partLabelEtudeBiblique': { 'fr': 'Étude Biblique de l\'Assemblée', 'en': 'Congregation Bible Study', 'es': 'Estudio Bíblico de la Congregación' },
    'partLabelTout': { 'fr': 'Toutes les parties', 'en': 'All Parts', 'es': 'Todas las partes' },
    'articleTypeWatchtower': { 'fr': 'Tour de Garde', 'en': 'Watchtower', 'es': 'La Atalaya' },
    'articleTypeMinistry': { 'fr': 'Cahier de Réunion', 'en': 'Meeting Workbook', 'es': 'Cuaderno de Reuniones' },
    'articleTypePredication': { 'fr': 'Prédication', 'en': 'Preaching', 'es': 'Predicación' },
    'articleTypeRecherches': { 'fr': 'Recherches', 'en': 'Research', 'es': 'Búsquedas' },
    'articleTypeDiscours': { 'fr': 'Discours', 'en': 'Talk', 'es': 'Discurso' },
    'generatedOn': { 'fr': 'Généré le', 'en': 'Generated on', 'es': 'Generado el' },
  };
  return texts[key]?.[settings.language] || texts[key]?.['fr'];
};

interface SafeStudyImageProps {
  src?: string;
  alt?: string;
  className?: string;
}

const SafeStudyImage: React.FC<SafeStudyImageProps> = ({ src, alt }) => {
  const [failed, setFailed] = useState(false);
  if (!src || failed) {
    return (
      <div className="my-6 p-4 rounded-2xl border border-white/10 bg-white/5 text-center text-xs opacity-70">
        {alt || 'Illustration associée'}
      </div>
    );
  }
  return (
    <figure className="my-6">
      <img
        src={src}
        alt={alt || 'Illustration'}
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
  const [selectedStudy, setSelectedStudy] = useState<GeneratedStudy | null>(null);
  const [readingMode, setReadingMode] = useState(false);
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [exportModalTab, setExportModalTab] = useState<'export' | 'transfer'>('export');
  const [importModalOpen, setImportModalOpen] = useState(false);

  const displayContent = useMemo(
    () => (selectedStudy ? redistributeMediaInline(selectedStudy) : ''),
    [selectedStudy]
  );

  useEffect(() => {
    if (readingMode) document.body.classList.add('reading-mode-active');
    else document.body.classList.remove('reading-mode-active');
  }, [readingMode]);

  const handleDelete = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (window.confirm(getLocalizedText(settings, 'deleteStudyConfirm'))) {
      deleteFromHistory(id);
      setHistory(prev => prev.filter(h => h.id !== id));
      if (selectedStudy?.id === id) setSelectedStudy(null);
    }
  };

  const getStudyDate = (study: GeneratedStudy) => {
    if (study.timestamp) {
      return new Date(study.timestamp).toLocaleDateString(settings.language === 'fr' ? 'fr-FR' : settings.language === 'es' ? 'es-ES' : 'en-US');
    }
    if (study.date) {
      const d = new Date(study.date);
      if (!isNaN(d.getTime())) {
        return d.toLocaleDateString(settings.language === 'fr' ? 'fr-FR' : settings.language === 'es' ? 'es-ES' : 'en-US');
      }
    }
    return new Date().toLocaleDateString(settings.language === 'fr' ? 'fr-FR' : settings.language === 'es' ? 'es-ES' : 'en-US');
  };

  const getStudyTitle = (study: GeneratedStudy) => {
    if (study.title && study.title !== "Generated Content" && study.title !== "Nouvelle Étude") {
      return study.title;
    }
    const titleMatch = study.content.match(/^#\s+(.+)$/m);
    if (titleMatch) {
      return titleMatch[1].trim();
    }
    const lines = study.content.split('\n').filter(l => l.trim().length > 0);
    if (lines.length > 0) {
      return lines[0].replace(/^#+\s*/, '').trim();
    }
    return "Nouvelle Étude";
  };

  const getStudyTypeLabel = (type: GeneratedStudy['type']) => {
    switch (type) {
      case 'WATCHTOWER': return getLocalizedText(settings, 'articleTypeWatchtower');
      case 'MINISTRY': return getLocalizedText(settings, 'articleTypeMinistry');
      case 'PREDICATION': return getLocalizedText(settings, 'articleTypePredication');
      case 'RECHERCHES': return getLocalizedText(settings, 'articleTypeRecherches');
      case 'DISCOURS': return getLocalizedText(settings, 'articleTypeDiscours');
      default: return type;
    }
  };

  const textColor = getContrastTextColor(settings.bgColor || '#f5f5f0');
  const proseClass = textColor === 'white' ? 'prose-invert' : '';

  if (selectedStudy) {
    return (
      <div className={`animate-in fade-in duration-500 pb-24 ${readingMode ? 'fixed inset-0 z-[100] bg-[var(--bg-color)] overflow-y-auto p-6' : ''}`}>
        <div className="flex items-center justify-between mb-10 sticky top-0 py-4 z-20 bg-[var(--bg-color)]/95 backdrop-blur-sm transition-all">
          <button onClick={() => setSelectedStudy(null)} className="flex items-center gap-2 opacity-50 hover:opacity-100 uppercase font-black text-xs">
            <ChevronLeft size={20} /> {getLocalizedText(settings, 'close')}
          </button>
          <div className="flex gap-2">
            <button 
              onClick={() => setReadingMode(!readingMode)} 
              className={`p-3 rounded-xl border border-white/10 transition-all ${readingMode ? 'bg-[var(--btn-color)] text-[var(--btn-text)] shadow-lg' : 'bg-white/5 hover:bg-white/10'}`}
              title={readingMode ? "Quitter le mode lecture" : "Mode lecture"}
            >
              {readingMode ? <Minimize2 size={20}/> : <Maximize2 size={20}/>}
            </button>
            <button
              onClick={() => {
                setExportModalTab('export');
                setExportModalOpen(true);
              }}
              className="px-3.5 py-2.5 bg-[var(--btn-color)] text-[var(--btn-text)] rounded-xl font-black text-[11px] uppercase tracking-wider flex items-center gap-1.5 hover:opacity-90 transition-all shadow-lg"
              title="Exporter et partager (PDF, DOC, DOCX, Markdown, JPG)"
            >
              <Download size={16} /> <span className="hidden sm:inline">Exporter</span>
            </button>
            <button
              onClick={() => {
                setExportModalTab('transfer');
                setExportModalOpen(true);
              }}
              className="p-3 bg-white/5 rounded-xl border border-white/10 hover:bg-white/10 transition-all"
              title="Envoyer vers une autre application JW Study"
            >
              <Send size={18} />
            </button>
            <button onClick={(e) => handleDelete(selectedStudy.id, e)} className="p-3 bg-white/5 rounded-xl border border-white/10 text-red-400 hover:bg-red-400/10 transition-all"><Trash2 size={20}/></button>
          </div>
        </div>

        <article id="study-content-to-print" className="max-w-3xl mx-auto space-y-10">
          <header className="text-center space-y-4">
            <span className="px-4 py-1 bg-[var(--btn-color)]/20 text-[var(--btn-color)] rounded-full text-[10px] font-black uppercase tracking-widest">{getStudyTypeLabel(selectedStudy.type)}</span>
            <h1 className="text-4xl md:text-5xl font-black uppercase tracking-tighter">{selectedStudy.title}</h1>
            <p className="opacity-30 text-xs">{new Date(selectedStudy.timestamp).toLocaleDateString(settings.language === 'fr' ? 'fr-FR' : settings.language === 'es' ? 'es-ES' : 'en-US')}</p>
          </header>
          {selectedStudy.type === 'RECHERCHES' &&
          selectedStudy.content.includes('NOM :') &&
          !selectedStudy.content.includes('## ') ? (
            <div className="space-y-8">
              {selectedStudy.content.split('NOM :').map((block, i) => {
                if (!block.trim() && i === 0) return null;
                if (!block.trim()) return null;

                const lines = block.split('\n');
                const name = lines[0].trim();
                const linkLine = lines.find(l => l.includes('LIEN :')) || '';
                const link = linkLine.replace('LIEN :', '').trim();
                const explanationLines = lines.filter(l => l.includes('EXPLICATION :'));
                const explanation = explanationLines.map(l => l.replace('EXPLICATION :', '').trim()).join('\n');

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
                  img: ({node, ...props}) => <SafeStudyImage {...props} />
                }}
              >
                {displayContent}
              </ReactMarkdown>
            </div>
          )}
        </article>

        <ExportShareModal
          isOpen={exportModalOpen}
          initialTab={exportModalTab}
          onClose={() => setExportModalOpen(false)}
          study={selectedStudy}
          displayContent={displayContent}
          studyTitle={getStudyTitle(selectedStudy)}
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
          <HistoryIcon className="text-[var(--btn-color)]" /> {getLocalizedText(settings, 'historyTitle')}
        </h2>
        <button
          onClick={() => setImportModalOpen(true)}
          className="px-4 py-2.5 rounded-xl bg-[var(--btn-color)] text-[var(--btn-text)] text-xs font-black uppercase tracking-wider flex items-center gap-2 hover:opacity-90 transition-opacity shadow-lg"
        >
          <Upload size={16} /> Importer JW Study
        </button>
      </div>
      {history.length === 0 ? (
        <div className="p-20 border-2 border-dashed border-white/5 rounded-[3rem] text-center opacity-20">
          <FileText size={64} className="mx-auto mb-4" />
          <p className="uppercase font-black tracking-widest">{getLocalizedText(settings, 'noStudySaved')}</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {history.map(study => (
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
