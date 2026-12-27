import React, { useState, useMemo, useEffect } from 'react';
import { Globe, Search, X, Check, Loader2 } from 'lucide-react';
import {
  AppLanguage,
  SUPPORTED_LANGUAGES,
  detectUserLanguage,
  LanguageMeta,
} from '../i18n/languages.ts';
import { useI18n } from '../i18n/I18nContext.tsx';

interface LanguagePickerProps {
  value: AppLanguage;
  onSelect: (lang: AppLanguage) => void;
}

function normalizeQuery(str: string): string {
  return str
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

const LanguagePicker: React.FC<LanguagePickerProps> = ({ value, onSelect }) => {
  const { t, isTranslatingUi } = useI18n();
  const [search, setSearch] = useState('');
  const [detectedLang, setDetectedLang] = useState<AppLanguage | null>(null);

  useEffect(() => {
    setDetectedLang(detectUserLanguage());
  }, []);

  const filtered = useMemo(() => {
    const q = normalizeQuery(search);
    if (!q) return SUPPORTED_LANGUAGES;
    return SUPPORTED_LANGUAGES.filter((l) => {
      const hay = normalizeQuery(`${l.nativeName} ${l.labelFr} ${l.region} ${l.code}`);
      return hay.includes(q);
    });
  }, [search]);

  const worldLanguages = useMemo(() => filtered.filter((l) => l.group === 'world'), [filtered]);
  const africanLanguages = useMemo(() => filtered.filter((l) => l.group === 'african'), [filtered]);

  const renderCard = (lang: LanguageMeta) => {
    const isActive = value === lang.code;
    const isDetected = detectedLang === lang.code;

    return (
      <button
        key={lang.code}
        type="button"
        onClick={() => onSelect(lang.code)}
        className={`relative flex flex-col items-start text-left p-3.5 rounded-2xl border transition-all active:scale-[0.98] ${
          isActive
            ? 'border-[var(--btn-color)] bg-[var(--btn-color)]/15 shadow-md'
            : 'border-white/10 bg-black/25 hover:bg-white/10 hover:border-white/25'
        }`}
      >
        <div className="w-full flex items-center justify-between gap-2 mb-1">
          <span className="font-black text-sm leading-tight truncate">{lang.nativeName}</span>
          {isActive && isTranslatingUi ? (
            <Loader2 size={15} className="animate-spin shrink-0 text-[var(--btn-color)]" />
          ) : isActive ? (
            <span className="p-0.5 rounded-full bg-[var(--btn-color)] text-[var(--btn-text)] shrink-0">
              <Check size={12} />
            </span>
          ) : isDetected ? (
            <span className="text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-white/10 opacity-75 shrink-0">
              {t('languageDetectedBadge')}
            </span>
          ) : null}
        </div>
        <div className="w-full flex items-center justify-between gap-2">
          <span className="text-[11px] opacity-70 truncate">{lang.labelFr}</span>
          <span className="text-[9px] opacity-45 uppercase font-mono shrink-0">{lang.code}</span>
        </div>
        <span className="text-[10px] opacity-45 mt-1 truncate w-full">{lang.region}</span>
      </button>
    );
  };

  return (
    <div className="bg-black/20 p-5 rounded-2xl border border-white/10 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <Globe size={19} className="text-[var(--btn-color)]" />
          <div>
            <div className="font-black text-sm uppercase tracking-wide">{t('appLanguage')}</div>
            <p className="text-[11px] opacity-60 leading-snug">{t('languageAppliesImmediately')}</p>
          </div>
        </div>
        {isTranslatingUi && (
          <div className="flex items-center gap-1.5 text-[11px] font-bold text-[var(--btn-color)]">
            <Loader2 size={13} className="animate-spin" />
            <span>{t('languageLoadingLabel')}</span>
          </div>
        )}
      </div>

      {/* Live filter */}
      <div className="relative">
        <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 opacity-40 pointer-events-none" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t('languageSearchPlaceholder')}
          aria-label={t('appLanguage')}
          className="w-full bg-black/30 pl-10 pr-9 py-3 rounded-xl text-sm outline-none border border-white/10 focus:border-[var(--btn-color)] transition-all"
        />
        {search && (
          <button
            type="button"
            onClick={() => setSearch('')}
            aria-label={t('colorClearSearch')}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-lg hover:bg-white/10 opacity-60 hover:opacity-100"
          >
            <X size={14} />
          </button>
        )}
      </div>

      {filtered.length === 0 ? (
        <div className="py-6 text-center text-xs opacity-60">{t('languageNoMatch')}</div>
      ) : (
        <div className="space-y-5 max-h-[26rem] overflow-y-auto pr-1">
          {worldLanguages.length > 0 && (
            <div className="space-y-2.5">
              <div className="text-[10px] font-black uppercase tracking-widest opacity-55 px-1">
                {t('languageGroupWorld')}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {worldLanguages.map(renderCard)}
              </div>
            </div>
          )}

          {africanLanguages.length > 0 && (
            <div className="space-y-2.5">
              <div className="text-[10px] font-black uppercase tracking-widest opacity-55 px-1">
                {t('languageGroupAfrican')}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {africanLanguages.map(renderCard)}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default LanguagePicker;
