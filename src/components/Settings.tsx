import React, { useState, useEffect } from 'react';
import { Palette, Check, Trash2, RotateCcw, ListFilter, Smartphone } from 'lucide-react';
import { saveSettings, clearHistoryOnly, totalReset } from '../utils/storage.ts';
import { AppSettings, AppView } from '../types.ts';
import { AppLanguage } from '../i18n/languages.ts';
import { useI18n } from '../i18n/I18nContext.tsx';
import ColorSearchField from './ColorSearchField.tsx';
import LanguagePicker from './LanguagePicker.tsx';

const Settings = ({
  settings,
  setSettings,
  deferredPrompt,
  handleInstallClick,
  setView,
}: {
  settings: AppSettings;
  setSettings: (s: AppSettings) => void;
  deferredPrompt: any;
  handleInstallClick: () => void;
  setView: (view: AppView) => void;
}) => {
  const { t, setLanguage } = useI18n();
  const [draft, setDraft] = useState<AppSettings>(
    () => settings || { language: 'fr', btnColor: '#4a70b5', bgColor: '#09090b', answerPreferences: [] }
  );

  useEffect(() => {
    setDraft(settings);
  }, [settings]);

  const handleLanguageSelect = (lang: AppLanguage) => {
    const updated: AppSettings = { ...draft, language: lang };
    setDraft(updated);
    setSettings(updated);
    saveSettings(updated);
    setLanguage(lang);
  };

  const saveVisuals = () => {
    setSettings(draft);
    saveSettings(draft);
    if (typeof document !== 'undefined') {
      document.documentElement.style.setProperty('--btn-color', draft.btnColor);
      document.documentElement.style.setProperty('--bg-color', draft.bgColor);
    }
    alert(t('visualsSavedAlert'));
  };

  const saveAiPrefs = () => {
    setSettings(draft);
    saveSettings(draft);
    alert(t('prefsSavedAlert'));
  };

  return (
    <div className="max-w-3xl mx-auto p-4 space-y-8 pb-20">
      {/* SECTION VISUELLE & LANGUE */}
      <section className="bg-white/5 p-6 rounded-[2rem] border border-white/10 space-y-6">
        <h3 className="flex items-center gap-2 font-black uppercase text-sm">
          <Palette size={18} /> {t('styleAndLanguage')}
        </h3>

        {/* Sélecteur de langue (23 langues, application immédiate) */}
        <LanguagePicker value={draft.language} onSelect={handleLanguageSelect} />

        {/* Boutons */}
        <ColorSearchField
          label={t('buttonColor')}
          value={draft.btnColor}
          onChange={(hex) => setDraft((prev) => ({ ...prev, btnColor: hex }))}
          placeholder={t('buttonColorPlaceholder')}
        />

        {/* Fond */}
        <ColorSearchField
          label={t('backgroundColor')}
          value={draft.bgColor}
          onChange={(hex) => setDraft((prev) => ({ ...prev, bgColor: hex }))}
          placeholder={t('bgColorPlaceholder')}
        />

        <button
          onClick={saveVisuals}
          className="w-full py-4 bg-white/10 hover:bg-white/20 rounded-xl font-bold uppercase text-xs transition-all"
        >
          {t('saveStyle')}
        </button>
      </section>

      {/* SECTION PRÉFÉRENCES DE RÉPONSE */}
      <section className="bg-white/5 p-6 rounded-[2rem] border border-white/10">
        <div className="flex justify-between items-center mb-4">
          <h3 className="font-black uppercase text-sm">{t('answerPreferences')}</h3>
          <div className="flex gap-2">
            <button
              onClick={() => setView(AppView.PREFERENCE_MANAGER)}
              className="p-2 bg-white/5 rounded-lg hover:bg-white/10 transition-all"
              aria-label={t('managePreferences')}
            >
              <ListFilter size={18} />
            </button>
            <button
              onClick={saveAiPrefs}
              className="p-2 bg-emerald-500/20 text-emerald-400 rounded-lg hover:bg-emerald-500/30 transition-all"
              aria-label={t('save')}
            >
              <Check size={18} />
            </button>
          </div>
        </div>
        <div className="space-y-2">
          {!draft.answerPreferences || draft.answerPreferences.length === 0 ? (
            <p className="text-sm opacity-50 italic">{t('noPreferenceSaved')}</p>
          ) : (
            <div className="max-h-32 overflow-y-auto space-y-2 pr-2">
              {draft.answerPreferences.map((p) => (
                <div key={p.id} className="text-xs bg-black/20 p-3 rounded-xl border border-white/5">
                  {p.text}
                </div>
              ))}
            </div>
          )}
          <button
            onClick={() => setView(AppView.PREFERENCE_MANAGER)}
            className="w-full py-3 mt-2 bg-white/5 hover:bg-white/10 rounded-xl text-xs font-bold uppercase transition-all flex items-center justify-center gap-2"
          >
            <ListFilter size={14} /> {t('managePreferences')}
          </button>
        </div>
      </section>

      {/* ZONE DE DANGER */}
      <div className="grid grid-cols-2 gap-4">
        <button
          onClick={() => {
            if (window.confirm(t('confirmClearHistory'))) clearHistoryOnly();
          }}
          className="py-4 bg-red-500/10 text-red-400 rounded-xl font-bold text-[10px] uppercase flex items-center justify-center gap-2"
        >
          <Trash2 size={14} /> {t('historyOnly')}
        </button>
        <button
          onClick={() => {
            if (window.confirm(t('confirmTotalReset'))) totalReset();
          }}
          className="py-4 bg-red-500/20 text-red-400 rounded-xl font-black text-[10px] uppercase flex items-center justify-center gap-2"
        >
          <RotateCcw size={14} /> {t('totalReset')}
        </button>
      </div>

      {/* INSTALLATION */}
      {deferredPrompt && (
        <button
          onClick={handleInstallClick}
          className="w-full py-6 bg-[var(--btn-color)] text-[var(--btn-text)] rounded-2xl font-black uppercase flex items-center justify-center gap-3 shadow-lg hover:opacity-90 transition-opacity"
        >
          <Smartphone /> {t('installApplication')}
        </button>
      )}
    </div>
  );
};

export default Settings;