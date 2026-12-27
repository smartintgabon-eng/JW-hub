import React from 'react';
import { Home, Calendar, BookOpen, Megaphone, Search, History as HistoryIcon, BellRing, HelpCircle, Settings as SettingsIcon, Mic, Lightbulb } from 'lucide-react';
import { AppSettings, AppView } from '../types.ts';
import { useI18n } from '../i18n/I18nContext.tsx';

interface Props {
  navigateTo: (v: AppView) => void;
  deferredPrompt: any;
  handleInstallClick: () => void;
  settings: AppSettings;
}

const Tutorial: React.FC<Props> = ({ navigateTo, handleInstallClick }) => {
  const { t } = useI18n();

  const tutorialData = [
    {
      id: 'home',
      title: t('home'),
      desc: t('tutHomeDesc'),
      details: t('tutHomeDetails'),
      icon: <Home className="text-blue-400" size={32} />,
    },
    {
      id: 'workbook',
      title: t('tutWorkbookTitle'),
      desc: t('tutWorkbookDesc'),
      details: t('tutWorkbookDetails'),
      result: t('tutWorkbookResult'),
      icon: <Calendar className="text-emerald-400" size={32} />,
    },
    {
      id: 'watchtower',
      title: t('watchtower'),
      desc: t('tutWatchtowerDesc'),
      details: t('tutWatchtowerDetails'),
      result: t('tutWatchtowerResult'),
      icon: <BookOpen className="text-indigo-400" size={32} />,
    },
    {
      id: 'preaching',
      title: t('preaching'),
      desc: t('tutPreachingDesc'),
      details: t('tutPreachingDetails'),
      result: t('tutPreachingResult'),
      icon: <Megaphone className="text-violet-400" size={32} />,
    },
    {
      id: 'discours',
      title: t('discours'),
      desc: t('tutDiscoursDesc'),
      details: t('tutDiscoursDetails'),
      result: t('tutDiscoursResult'),
      icon: <Mic className="text-orange-400" size={32} />,
    },
    {
      id: 'search',
      title: t('searches'),
      desc: t('tutSearchDesc'),
      details: t('tutSearchDetails'),
      result: t('tutSearchResult'),
      icon: <Search className="text-pink-400" size={32} />,
    },
    {
      id: 'history',
      title: t('history'),
      desc: t('tutHistoryDesc'),
      details: t('tutHistoryDetails'),
      icon: <HistoryIcon className="text-amber-400" size={32} />,
    },
    {
      id: 'updates',
      title: t('updates'),
      desc: t('tutUpdatesDesc'),
      details: t('tutUpdatesDetails'),
      icon: <BellRing className="text-cyan-400" size={32} />,
    },
    {
      id: 'tutorial',
      title: t('tutorial'),
      desc: t('tutTutorialDesc'),
      details: t('tutTutorialDetails'),
      icon: <HelpCircle className="text-teal-400" size={32} />,
    },
    {
      id: 'settings',
      title: t('settings'),
      desc: t('tutSettingsDesc'),
      details: t('tutSettingsDetails'),
      icon: <SettingsIcon className="text-red-400" size={32} />,
    },
  ];

  return (
    <div className="max-w-4xl mx-auto space-y-12 animate-in fade-in duration-700 pb-24">
      <header className="text-center space-y-4">
        <div className="w-20 h-20 bg-blue-600/20 text-blue-500 rounded-3xl flex items-center justify-center mx-auto mb-6 shadow-xl">
          <Lightbulb size={40} />
        </div>
        <h2 className="text-4xl md:text-5xl font-black uppercase tracking-tighter">{t('tutTitle')}</h2>
        <p className="opacity-40 italic">{t('tutSubtitle')}</p>
      </header>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {tutorialData.map((s, i) => (
          <div key={i} className="bg-white/5 p-8 rounded-[2.5rem] border border-white/10 flex flex-col gap-6 items-start hover:bg-white/10 transition-all group">
            <div className="flex items-center gap-4 w-full">
              <div className="p-4 bg-white/5 rounded-2xl transition-transform group-hover:scale-110">{s.icon}</div>
              <h3 className="font-black uppercase text-sm tracking-widest flex-1">{s.title}</h3>
            </div>
            <p className="text-sm font-bold opacity-80 leading-relaxed w-full">{s.desc}</p>
            <div className="text-sm opacity-60 leading-relaxed w-full bg-black/20 p-4 rounded-xl">
              <span className="block mb-2 font-semibold">{t('tutHowItWorks')}</span>
              {s.details}
              {s.result && (
                <span className="block mt-3 text-emerald-400/80 font-medium">
                  {s.result}
                </span>
              )}
            </div>
          </div>
        ))}
      </div>

      <div className="p-10 bg-gradient-to-br from-indigo-600 to-blue-700 rounded-[3rem] text-center text-white shadow-2xl relative overflow-hidden">
        <div className="absolute top-0 right-0 w-64 h-64 bg-white/10 rounded-full -mr-20 -mt-20 blur-3xl"></div>
        <h3 className="text-2xl font-black uppercase mb-4">{t('tutReadyTitle')}</h3>
        <p className="opacity-80 mb-8 max-w-lg mx-auto">{t('tutSavedAuto')}</p>
        <div className="flex flex-col sm:flex-row justify-center gap-4">
          <button onClick={() => navigateTo(AppView.HOME)} className="px-8 py-4 bg-white text-indigo-700 font-black uppercase text-xs tracking-widest rounded-2xl hover:scale-105 transition-all">{t('tutReturnHome')}</button>
          <button onClick={handleInstallClick} className="px-8 py-4 bg-[var(--btn-color)] text-[var(--btn-text)] font-black uppercase text-xs tracking-widest rounded-2xl hover:opacity-90 transition-opacity shadow-lg">{t('tutInstallApp')}</button>
        </div>
      </div>
    </div>
  );
};

export default Tutorial;