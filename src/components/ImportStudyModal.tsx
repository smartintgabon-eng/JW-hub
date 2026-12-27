import React, { useState, useRef } from 'react';
import { X, Upload, Loader2, AlertCircle, CheckCircle2 } from 'lucide-react';
import { GeneratedStudy } from '../types';
import { decodeStudyTransfer, importStudyIntoHistory } from '../utils/transferUtils';
import { useI18n } from '../i18n/I18nContext.tsx';

interface ImportStudyModalProps {
  isOpen: boolean;
  onClose: () => void;
  onImported: (study: GeneratedStudy) => void;
}

const ImportStudyModal: React.FC<ImportStudyModalProps> = ({ isOpen, onClose, onImported }) => {
  const { t } = useI18n();
  const [rawInput, setRawInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  if (!isOpen) return null;

  const processPayload = async (payload: string) => {
    setLoading(true);
    setError(null);
    setSuccess(null);
    try {
      const decoded = await decodeStudyTransfer(payload);
      const saved = importStudyIntoHistory(decoded);
      setSuccess(t('importAddedSuccess', { title: saved.title }));
      setRawInput('');
      setTimeout(() => {
        onImported(saved);
        onClose();
      }, 650);
    } catch (err: any) {
      setError(err?.message || t('importFailed'));
    } finally {
      setLoading(false);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      await processPayload(text);
    } catch (err: any) {
      setError(err?.message || t('importFileReadFailed'));
    } finally {
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  return (
    <div className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/75 backdrop-blur-sm p-4 animate-in fade-in duration-200">
      <div className="bg-[#141417] text-white border border-white/10 rounded-3xl shadow-2xl max-w-lg w-full overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10 bg-white/[0.03]">
          <h3 className="text-base font-black uppercase tracking-wider">{t('importModalTitle')}</h3>
          <button
            onClick={onClose}
            className="p-2 rounded-xl bg-white/5 hover:bg-white/15 transition-colors"
            aria-label={t('close')}
          >
            <X size={18} />
          </button>
        </div>

        <div className="p-6 space-y-5">
          <div>
            <input
              ref={fileInputRef}
              type="file"
              accept=".jwstudy,.json,application/json"
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              onClick={() => fileInputRef.current?.click()}
              disabled={loading}
              className="w-full py-6 px-4 rounded-2xl border-2 border-dashed border-white/15 hover:border-[var(--btn-color)] bg-white/[0.03] hover:bg-white/[0.06] transition-all flex flex-col items-center justify-center gap-2"
            >
              <Upload size={26} className="text-[var(--btn-color)]" />
              <span className="text-xs font-black uppercase tracking-wider">
                {t('importChooseFile')}
              </span>
              <span className="text-[11px] opacity-60">{t('importChooseFileDesc')}</span>
            </button>
          </div>

          <div className="relative flex items-center">
            <div className="flex-grow border-t border-white/10" />
            <span className="mx-3 text-[10px] font-bold uppercase tracking-widest opacity-50">{t('or')}</span>
            <div className="flex-grow border-t border-white/10" />
          </div>

          <div className="space-y-2.5">
            <label className="text-xs font-bold block opacity-80">
              {t('importPasteLabel')}
            </label>
            <textarea
              value={rawInput}
              onChange={(e) => setRawInput(e.target.value)}
              rows={4}
              placeholder="https://...#jwimport=... ou JWSTUDY1:..."
              className="w-full rounded-2xl bg-black/40 border border-white/10 p-3.5 text-xs text-white placeholder:opacity-40 focus:outline-none focus:border-[var(--btn-color)]"
            />
            <button
              onClick={() => processPayload(rawInput)}
              disabled={loading || !rawInput.trim()}
              className="w-full py-3 rounded-xl bg-[var(--btn-color)] text-[var(--btn-text)] font-black text-xs uppercase tracking-widest flex items-center justify-center gap-2 hover:opacity-90 disabled:opacity-50 transition-opacity"
            >
              {loading ? (
                <>
                  <Loader2 size={15} className="animate-spin" />
                  {t('importBusy')}
                </>
              ) : (
                t('importSubmitBtn')
              )}
            </button>
          </div>

          {error && (
            <div className="p-3.5 rounded-2xl bg-red-500/15 border border-red-400/30 text-xs text-red-200 flex items-start gap-2">
              <AlertCircle size={15} className="shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {success && (
            <div className="p-3.5 rounded-2xl bg-emerald-500/15 border border-emerald-400/30 text-xs text-emerald-200 flex items-start gap-2">
              <CheckCircle2 size={15} className="shrink-0 mt-0.5" />
              <span>{success}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default ImportStudyModal;
