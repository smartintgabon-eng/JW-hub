import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  Download,
  Share2,
  Loader2,
  FileText,
  FileType2,
  FileCode2,
  Image as ImageIcon,
  Send,
  Link2,
  Copy,
  Check,
  AlertCircle,
  Sparkles,
} from 'lucide-react';
import { GeneratedStudy, AppSettings } from '../types';
import {
  ExportFormat,
  requestGeminiFormattedExport,
  buildExportBlob,
  downloadExportBlob,
  shareExportBlob,
} from '../services/exportService';
import {
  exportStudyPackageFile,
  createStudyTransferLink,
  createStudyTransferCode,
  copyTextSafely,
} from '../utils/transferUtils';

interface ExportShareModalProps {
  isOpen: boolean;
  initialTab?: 'export' | 'transfer';
  onClose: () => void;
  study: GeneratedStudy;
  displayContent: string;
  studyTitle: string;
  studyTypeLabel: string;
  studyDate: string;
  settings: AppSettings;
}

const FORMAT_OPTIONS: Array<{
  id: ExportFormat;
  label: string;
  desc: string;
  icon: React.ElementType;
}> = [
  { id: 'pdf', label: 'PDF', desc: 'Document A4 prêt à imprimer', icon: FileText },
  { id: 'docx', label: 'DOCX', desc: 'Microsoft Word moderne', icon: FileType2 },
  { id: 'doc', label: 'DOC', desc: 'Word compatible universel', icon: FileType2 },
  { id: 'md', label: 'Markdown', desc: 'Texte structuré .md', icon: FileCode2 },
  { id: 'jpg', label: 'JPG', desc: 'Image haute définition', icon: ImageIcon },
];

const ExportShareModal: React.FC<ExportShareModalProps> = ({
  isOpen,
  initialTab = 'export',
  onClose,
  study,
  displayContent,
  studyTitle,
  studyTypeLabel,
  studyDate,
  settings,
}) => {
  const [activeTab, setActiveTab] = useState<'export' | 'transfer'>(initialTab);
  const [selectedFormat, setSelectedFormat] = useState<ExportFormat>('pdf');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [generatedFile, setGeneratedFile] = useState<{
    blob: Blob;
    filename: string;
    format: ExportFormat;
    usedFallback?: boolean;
  } | null>(null);

  const [copiedKey, setCopiedKey] = useState<'link' | 'code' | null>(null);
  const [transferBusy, setTransferBusy] = useState(false);
  const [transferWarning, setTransferWarning] = useState<string | null>(null);
  const [transferSuccess, setTransferSuccess] = useState<string | null>(null);
  const [transferError, setTransferError] = useState<string | null>(null);
  const [generatedLink, setGeneratedLink] = useState<string>('');
  const [generatedLinkIsLong, setGeneratedLinkIsLong] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const linkInputRef = useRef<HTMLInputElement | null>(null);
  const accentColor = settings?.btnColor || '#4a70b5';

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
      setError(null);
      setStatusMessage(null);
      setTransferWarning(null);
      setTransferSuccess(null);
      setTransferError(null);
      setCopiedKey(null);
      setGeneratedLink('');
      setGeneratedLinkIsLong(false);
    } else {
      abortRef.current?.abort();
      abortRef.current = null;
      setLoading(false);
    }
    return () => {
      abortRef.current?.abort();
    };
  }, [isOpen, initialTab, study?.id]);

  useEffect(() => {
    setGeneratedFile(null);
    setError(null);
    setStatusMessage(null);
  }, [selectedFormat, study?.id]);

  if (!isOpen) return null;

  const handleGenerate = async () => {
    if (!displayContent?.trim()) {
      setError('Cette étude ne contient aucun texte à exporter.');
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setError(null);
    setStatusMessage('Mise en forme du document (fond blanc + couleur des boutons)...');
    setGeneratedFile(null);

    try {
      const formatted = await requestGeminiFormattedExport({
        title: studyTitle,
        type: study?.type || 'MINISTRY',
        typeLabel: studyTypeLabel,
        date: studyDate,
        content: displayContent,
        format: selectedFormat,
        btnColor: accentColor,
        language: settings?.language || 'fr',
        signal: controller.signal,
      });

      if (controller.signal.aborted) return;

      setStatusMessage(`Génération du fichier ${selectedFormat.toUpperCase()}...`);
      const built = await buildExportBlob(formatted, studyTitle);

      if (controller.signal.aborted) return;

      setGeneratedFile({
        blob: built.blob,
        filename: built.filename,
        format: selectedFormat,
        usedFallback: formatted.usedFallback,
      });
      setStatusMessage(
        formatted.usedFallback
          ? `Fichier ${selectedFormat.toUpperCase()} prêt (mise en forme locale rapide appliquée).`
          : `Fichier ${selectedFormat.toUpperCase()} prêt à télécharger et partager !`
      );
    } catch (err: any) {
      if (err?.name === 'AbortError') return;
      setError(err?.message || "Une erreur est survenue lors de la création du fichier.");
      setStatusMessage(null);
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
      }
    }
  };

  const handleDownload = () => {
    if (!generatedFile) return;
    downloadExportBlob(generatedFile.blob, generatedFile.filename);
  };

  const handleShare = async () => {
    if (!generatedFile) return;
    const result = await shareExportBlob(
      generatedFile.blob,
      generatedFile.filename,
      studyTitle
    );
    if (result === 'downloaded') {
      setStatusMessage('Partage direct indisponible sur ce navigateur : fichier téléchargé.');
    } else if (result === 'shared') {
      setStatusMessage('Fichier partagé avec succès.');
    }
  };

  const studyWithDisplayContent: GeneratedStudy = {
    ...study,
    content: displayContent || study?.content || '',
  };

  const handleExportPackage = async () => {
    setTransferBusy(true);
    setTransferError(null);
    setTransferSuccess(null);
    setTransferWarning(null);
    try {
      const outcome = await exportStudyPackageFile(studyWithDisplayContent);
      if (outcome === 'shared') {
        setTransferSuccess('Paquet .jwstudy partagé vers un autre appareil.');
      } else if (outcome === 'downloaded') {
        setTransferSuccess('Fichier .jwstudy téléchargé. Ouvrez-le puis importez-le sur l’autre appareil JW Study.');
      }
    } catch (err: any) {
      setTransferError(err?.message || 'Impossible de générer le fichier .jwstudy.');
    } finally {
      setTransferBusy(false);
    }
  };

  const handleGenerateTransferLink = async () => {
    setTransferBusy(true);
    setTransferError(null);
    setTransferSuccess(null);
    setTransferWarning(null);
    try {
      const { url, isLong } = await createStudyTransferLink(studyWithDisplayContent);
      setGeneratedLink(url);
      setGeneratedLinkIsLong(isLong);
      if (isLong) {
        setTransferWarning('Cette étude est longue : si la messagerie tronque le lien, préférez le fichier .jwstudy.');
      }
      const copied = await copyTextSafely(url);
      if (copied) {
        setCopiedKey('link');
        setTransferSuccess('Lien généré et copié ! Vous pouvez aussi le copier ou le partager ci-dessous.');
        setTimeout(() => setCopiedKey(null), 2500);
      } else {
        setTransferSuccess('Lien généré ci-dessous. Utilisez « Copier » ou « Partager ».');
      }
    } catch (err: any) {
      setTransferError(err?.message || 'Impossible de générer le lien de transfert.');
    } finally {
      setTransferBusy(false);
    }
  };

  const handleCopyGeneratedLink = async () => {
    if (!generatedLink) return;
    setTransferError(null);
    const copied = await copyTextSafely(generatedLink);
    if (copied) {
      setCopiedKey('link');
      setTransferSuccess('Lien de transfert JW Study copié !');
      setTimeout(() => setCopiedKey(null), 2500);
    } else {
      linkInputRef.current?.focus();
      linkInputRef.current?.select();
      setTransferWarning('Sélectionnez le lien ci-dessus pour le copier manuellement.');
    }
  };

  const handleShareGeneratedLink = async () => {
    if (!generatedLink) return;
    setTransferError(null);
    if (generatedLinkIsLong) {
      setTransferWarning(
        'Ce lien est très long et risque d’être coupé par une messagerie : pour un envoi fiable, utilisez plutôt le fichier .jwstudy ci-dessus.'
      );
      await handleCopyGeneratedLink();
      return;
    }
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        await navigator.share({
          title: `JW Study — ${studyTitle}`,
          text: `Ouvrez ce lien sur un autre appareil JW Study pour importer : ${studyTitle}`,
          url: generatedLink,
        });
        setTransferSuccess('Lien partagé avec succès.');
        return;
      }
    } catch (err: any) {
      if (err?.name === 'AbortError') return;
    }
    await handleCopyGeneratedLink();
  };

  const handleCopyTransferCode = async () => {
    setTransferBusy(true);
    setTransferError(null);
    setTransferSuccess(null);
    setTransferWarning(null);
    try {
      const { code, isLong } = await createStudyTransferCode(studyWithDisplayContent);
      const copied = await copyTextSafely(code);
      if (copied) {
        setCopiedKey('code');
        setTransferSuccess('Code JWSTUDY1 copié ! Collez-le dans « Importer » sur un autre appareil.');
        setTimeout(() => setCopiedKey(null), 2500);
      } else {
        setTransferError('Copie automatique bloquée par le navigateur. Préférez le fichier .jwstudy.');
      }
      if (isLong) {
        setTransferWarning('Code volumineux : le fichier .jwstudy reste recommandé pour un transfert fiable.');
      }
    } catch (err: any) {
      setTransferError(err?.message || 'Impossible de copier le code de transfert.');
    } finally {
      setTransferBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/75 backdrop-blur-sm p-4 animate-in fade-in duration-200">
      <div className="bg-[#141417] text-white border border-white/10 rounded-3xl shadow-2xl max-w-xl w-full overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10 bg-white/[0.03]">
          <div className="min-w-0 pr-3">
            <div className="text-[10px] font-black uppercase tracking-widest opacity-60">
              {studyTypeLabel}
            </div>
            <h3 className="text-base font-black truncate">{studyTitle}</h3>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-xl bg-white/5 hover:bg-white/15 transition-colors"
            aria-label="Fermer"
          >
            <X size={18} />
          </button>
        </div>

        {/* Tabs */}
        <div className="grid grid-cols-2 p-2 gap-2 border-b border-white/10 bg-black/20">
          <button
            onClick={() => setActiveTab('export')}
            className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs font-black uppercase tracking-wider transition-all ${
              activeTab === 'export'
                ? 'bg-[var(--btn-color)] text-[var(--btn-text)] shadow-lg'
                : 'bg-white/5 text-white/70 hover:bg-white/10'
            }`}
          >
            <Sparkles size={15} /> Exporter & Partager
          </button>
          <button
            onClick={() => setActiveTab('transfer')}
            className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs font-black uppercase tracking-wider transition-all ${
              activeTab === 'transfer'
                ? 'bg-[var(--btn-color)] text-[var(--btn-text)] shadow-lg'
                : 'bg-white/5 text-white/70 hover:bg-white/10'
            }`}
          >
            <Send size={15} /> Vers un autre JW Study
          </button>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-5">
          {activeTab === 'export' ? (
            <>
              {/* Theme preview pill */}
              <div className="flex items-center justify-between p-3.5 rounded-2xl border border-white/10 bg-white/[0.03]">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-white border border-black/10 flex items-center justify-center shadow-inner">
                    <span
                      className="w-5 h-5 rounded-md block"
                      style={{ backgroundColor: accentColor }}
                    />
                  </div>
                  <div>
                    <div className="text-xs font-bold">Style de mise en page</div>
                    <div className="text-[11px] opacity-60">
                      Fond blanc (#FFFFFF) • Accent {accentColor.toUpperCase()}
                    </div>
                  </div>
                </div>
              </div>

              {/* Format choices */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {FORMAT_OPTIONS.map((opt) => {
                  const Icon = opt.icon;
                  const active = selectedFormat === opt.id;
                  return (
                    <button
                      key={opt.id}
                      onClick={() => setSelectedFormat(opt.id)}
                      disabled={loading}
                      className={`p-3.5 rounded-2xl border text-left transition-all ${
                        active
                          ? 'border-[var(--btn-color)] bg-[var(--btn-color)]/15'
                          : 'border-white/10 bg-white/[0.03] hover:bg-white/[0.07]'
                      }`}
                    >
                      <div className="flex items-center gap-2 mb-1">
                        <Icon
                          size={16}
                          className={active ? 'text-[var(--btn-color)]' : 'opacity-60'}
                        />
                        <span className="text-xs font-black uppercase">{opt.label}</span>
                      </div>
                      <div className="text-[10px] opacity-60 leading-snug">{opt.desc}</div>
                    </button>
                  );
                })}
              </div>

              {/* Generate action */}
              <button
                onClick={handleGenerate}
                disabled={loading}
                className="w-full py-3.5 rounded-2xl bg-[var(--btn-color)] text-[var(--btn-text)] font-black text-xs uppercase tracking-widest flex items-center justify-center gap-2 hover:opacity-95 disabled:opacity-60 transition-opacity shadow-lg"
              >
                {loading ? (
                  <>
                    <Loader2 size={16} className="animate-spin" />
                    Préparation en cours...
                  </>
                ) : (
                  <>
                    <Sparkles size={16} />
                    Générer {selectedFormat.toUpperCase()}
                  </>
                )}
              </button>

              {statusMessage && !error && (
                <div className="p-3.5 rounded-2xl bg-white/[0.05] border border-white/10 text-xs text-white/85">
                  {statusMessage}
                </div>
              )}

              {error && (
                <div className="p-3.5 rounded-2xl bg-red-500/15 border border-red-400/30 text-xs text-red-200 flex items-start gap-2">
                  <AlertCircle size={16} className="shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              {generatedFile && (
                <div className="p-4 rounded-2xl border border-white/15 bg-white/[0.04] space-y-3">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-bold truncate">{generatedFile.filename}</span>
                    <span className="opacity-60 shrink-0">
                      {Math.max(1, Math.round(generatedFile.blob.size / 1024))} Ko
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      onClick={handleDownload}
                      className="py-3 px-4 rounded-xl bg-white text-zinc-900 font-black text-xs uppercase flex items-center justify-center gap-2 hover:bg-zinc-200 transition-colors"
                    >
                      <Download size={15} /> Télécharger
                    </button>
                    <button
                      onClick={handleShare}
                      className="py-3 px-4 rounded-xl bg-[var(--btn-color)] text-[var(--btn-text)] font-black text-xs uppercase flex items-center justify-center gap-2 hover:opacity-90 transition-opacity"
                    >
                      <Share2 size={15} /> Partager
                    </button>
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className="space-y-4">
              <div className="text-xs text-white/75 leading-relaxed">
                Envoyez cette étude directement vers une autre application <strong>JW Study</strong> sur
                un autre téléphone, tablette ou ordinateur — aucune connexion ni compte requis.
              </div>

              <button
                onClick={handleExportPackage}
                disabled={transferBusy}
                className="w-full p-4 rounded-2xl border border-[var(--btn-color)]/50 bg-[var(--btn-color)]/15 hover:bg-[var(--btn-color)]/25 transition-all flex items-center gap-3 text-left"
              >
                <div className="p-2.5 rounded-xl bg-[var(--btn-color)] text-[var(--btn-text)]">
                  <Send size={18} />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="text-xs font-black uppercase">Partager / Télécharger le fichier .jwstudy</div>
                  <div className="text-[11px] opacity-70">
                    Idéal pour WhatsApp, e-mail, AirDrop ou clé USB (sans limite de taille)
                  </div>
                </div>
              </button>

              <div className="p-4 rounded-2xl border border-white/10 bg-white/[0.04] space-y-3">
                <button
                  onClick={handleGenerateTransferLink}
                  disabled={transferBusy}
                  className="w-full flex items-center gap-3 text-left"
                >
                  <div className="p-2.5 rounded-xl bg-white/10 shrink-0">
                    {transferBusy && !generatedLink ? (
                      <Loader2 size={18} className="animate-spin" />
                    ) : (
                      <Link2 size={18} />
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="text-xs font-black uppercase">
                      {generatedLink ? 'Lien d’import direct prêt' : 'Générer le lien d’import direct'}
                    </div>
                    <div className="text-[11px] opacity-70">
                      Ouvrir le lien sur l’autre appareil ajoute l’étude automatiquement
                    </div>
                  </div>
                </button>

                {generatedLink && (
                  <div className="space-y-2.5 pt-2 border-t border-white/10">
                    <input
                      ref={linkInputRef}
                      type="text"
                      readOnly
                      value={generatedLink}
                      onFocus={(e) => e.currentTarget.select()}
                      onClick={(e) => e.currentTarget.select()}
                      aria-label="Lien de transfert JW Study"
                      className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/15 text-[11px] text-white/90 font-mono focus:outline-none focus:border-[var(--btn-color)]"
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={handleCopyGeneratedLink}
                        className="py-2.5 px-3 rounded-xl bg-white text-zinc-900 font-black text-xs uppercase flex items-center justify-center gap-1.5 hover:bg-zinc-200 transition-colors"
                      >
                        {copiedKey === 'link' ? (
                          <>
                            <Check size={14} className="text-emerald-600" /> Copié
                          </>
                        ) : (
                          <>
                            <Copy size={14} /> Copier
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={handleShareGeneratedLink}
                        className="py-2.5 px-3 rounded-xl bg-[var(--btn-color)] text-[var(--btn-text)] font-black text-xs uppercase flex items-center justify-center gap-1.5 hover:opacity-90 transition-opacity"
                      >
                        <Share2 size={14} /> Partager
                      </button>
                    </div>
                    {generatedLinkIsLong && (
                      <div className="text-[10px] text-amber-200/90">
                        Longueur : {generatedLink.length.toLocaleString('fr-FR')} caractères — privilégiez .jwstudy si tronqué.
                      </div>
                    )}
                  </div>
                )}
              </div>

              <button
                onClick={handleCopyTransferCode}
                disabled={transferBusy}
                className="w-full p-4 rounded-2xl border border-white/10 bg-white/[0.04] hover:bg-white/[0.08] transition-all flex items-center gap-3 text-left"
              >
                <div className="p-2.5 rounded-xl bg-white/10">
                  {copiedKey === 'code' ? <Check size={18} className="text-emerald-400" /> : <Copy size={18} />}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="text-xs font-black uppercase">Copier le code de transfert (JWSTUDY1)</div>
                  <div className="text-[11px] opacity-70">
                    À coller dans le bouton « Importer » de l’Historique sur l’autre appareil
                  </div>
                </div>
              </button>

              {transferSuccess && (
                <div className="p-3.5 rounded-2xl bg-emerald-500/15 border border-emerald-400/30 text-xs text-emerald-200">
                  {transferSuccess}
                </div>
              )}

              {transferWarning && (
                <div className="p-3.5 rounded-2xl bg-amber-500/15 border border-amber-400/30 text-xs text-amber-200 flex items-start gap-2">
                  <AlertCircle size={15} className="shrink-0 mt-0.5" />
                  <span>{transferWarning}</span>
                </div>
              )}

              {transferError && (
                <div className="p-3.5 rounded-2xl bg-red-500/15 border border-red-400/30 text-xs text-red-200 flex items-start gap-2">
                  <AlertCircle size={15} className="shrink-0 mt-0.5" />
                  <span>{transferError}</span>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default ExportShareModal;
