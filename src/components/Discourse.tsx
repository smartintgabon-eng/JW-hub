import React, { useState } from 'react';
import NormalDiscourse from './NormalDiscourse.tsx';
import ThursdayDiscourse from './ThursdayDiscourse.tsx';
import SundayDiscourse from './SundayDiscourse.tsx';
import SpecialDiscourse from './SpecialDiscourse.tsx';
import { AppSettings, GeneratedStudy } from '../types';
import { useI18n } from '../i18n/I18nContext.tsx';
import { Mic, Calendar, Sun, Star, ChevronLeft } from 'lucide-react';

interface DiscourseProps {
  settings: AppSettings;
  setGlobalLoadingMessage: (message: string | null) => void;
  onGenerated: (study: GeneratedStudy) => void;
}

enum DiscourseType {
  NORMAL = 'normal',
  THURSDAY = 'thursday',
  SUNDAY = 'sunday',
  SPECIAL = 'special',
}

const Discourse: React.FC<DiscourseProps> = ({ settings, setGlobalLoadingMessage, onGenerated }) => {
  const { t } = useI18n();
  const [selectedType, setSelectedType] = useState<DiscourseType | null>(null);

  const renderDiscourseContent = () => {
    switch (selectedType) {
      case DiscourseType.NORMAL:
        return <NormalDiscourse settings={settings} setGlobalLoadingMessage={setGlobalLoadingMessage} onGenerated={onGenerated} />;
      case DiscourseType.THURSDAY:
        return <ThursdayDiscourse settings={settings} setGlobalLoadingMessage={setGlobalLoadingMessage} onGenerated={onGenerated} />;
      case DiscourseType.SUNDAY:
        return <SundayDiscourse settings={settings} setGlobalLoadingMessage={setGlobalLoadingMessage} onGenerated={onGenerated} />;
      case DiscourseType.SPECIAL:
        return <SpecialDiscourse settings={settings} setGlobalLoadingMessage={setGlobalLoadingMessage} onGenerated={onGenerated} />;
      default:
        return (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mt-8">
            <button
              onClick={() => setSelectedType(DiscourseType.NORMAL)}
              className="group p-8 bg-white/5 border border-white/10 rounded-[2rem] hover:border-[var(--btn-color)] transition-all flex flex-col items-center text-center shadow-lg hover:shadow-xl"
            >
              <div className="w-16 h-16 rounded-full bg-[var(--btn-color)]/20 flex items-center justify-center mb-6 group-hover:scale-110 transition-transform">
                <Mic size={32} className="text-[var(--btn-color)]" />
              </div>
              <h3 className="text-xl font-black uppercase tracking-wider mb-2">{t('discNormalTitle')}</h3>
              <p className="text-sm opacity-60">{t('discNormalDesc')}</p>
            </button>
            <button
              onClick={() => setSelectedType(DiscourseType.THURSDAY)}
              className="group p-8 bg-white/5 border border-white/10 rounded-[2rem] hover:border-[var(--btn-color)] transition-all flex flex-col items-center text-center shadow-lg hover:shadow-xl"
            >
              <div className="w-16 h-16 rounded-full bg-[var(--btn-color)]/20 flex items-center justify-center mb-6 group-hover:scale-110 transition-transform">
                <Calendar size={32} className="text-[var(--btn-color)]" />
              </div>
              <h3 className="text-xl font-black uppercase tracking-wider mb-2">{t('discThursdayTitle')}</h3>
              <p className="text-sm opacity-60">{t('discThursdayDesc')}</p>
            </button>
            <button
              onClick={() => setSelectedType(DiscourseType.SUNDAY)}
              className="group p-8 bg-white/5 border border-white/10 rounded-[2rem] hover:border-[var(--btn-color)] transition-all flex flex-col items-center text-center shadow-lg hover:shadow-xl"
            >
              <div className="w-16 h-16 rounded-full bg-[var(--btn-color)]/20 flex items-center justify-center mb-6 group-hover:scale-110 transition-transform">
                <Sun size={32} className="text-[var(--btn-color)]" />
              </div>
              <h3 className="text-xl font-black uppercase tracking-wider mb-2">{t('discSundayTitle')}</h3>
              <p className="text-sm opacity-60">{t('discSundayDesc')}</p>
            </button>
            <button
              onClick={() => setSelectedType(DiscourseType.SPECIAL)}
              className="group p-8 bg-white/5 border border-white/10 rounded-[2rem] hover:border-[var(--btn-color)] transition-all flex flex-col items-center text-center shadow-lg hover:shadow-xl"
            >
              <div className="w-16 h-16 rounded-full bg-[var(--btn-color)]/20 flex items-center justify-center mb-6 group-hover:scale-110 transition-transform">
                <Star size={32} className="text-[var(--btn-color)]" />
              </div>
              <h3 className="text-xl font-black uppercase tracking-wider mb-2">{t('discSpecialTitle')}</h3>
              <p className="text-sm opacity-60">{t('discSpecialDesc')}</p>
            </button>
          </div>
        );
    }
  };

  return (
    <div className="max-w-5xl mx-auto p-4 md:p-8 text-[var(--text-color)] animate-in fade-in duration-500">
      <div className="flex items-center justify-between mb-8">
        <h2 className="text-3xl font-black uppercase tracking-tighter flex items-center gap-3">
          <Mic className="text-[var(--btn-color)]" size={36} />
          {t('discTitle')}
        </h2>
      </div>
      
      {!selectedType ? (
        <p className="text-lg opacity-70 mb-8 max-w-2xl">
          {t('discIntro')}
        </p>
      ) : (
        <button
          onClick={() => setSelectedType(null)}
          className="mb-8 px-6 py-3 bg-white/5 border border-white/10 text-[var(--text-color)] rounded-xl hover:bg-white/10 transition-all flex items-center gap-2 font-bold uppercase text-sm tracking-wider"
        >
          <ChevronLeft size={18} /> {t('discBackToTypes')}
        </button>
      )}
      
      {renderDiscourseContent()}
    </div>
  );
};

export default Discourse;
