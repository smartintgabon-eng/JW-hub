import React, { useEffect, useState } from 'react';
import { BellRing, CheckCircle, Bug, Rocket } from 'lucide-react';
import { AppSettings } from '../types.ts';
import { useI18n } from '../i18n/I18nContext.tsx';

interface UpdateEntry {
  version: string;
  isoDate: string; // Format permanent YYYY-MM-DD
  features: Array<{ title: string; body: string }>;
  fixes: Array<{ title: string; body: string }>;
}

function formatIsoUpdateDate(isoDate: string, locale: string): string {
  const parts = isoDate.split('-').map((p) => Number.parseInt(p, 10));
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) {
    return isoDate;
  }
  const [year, month, day] = parts;
  // Midday local time avoids timezone day-shift edge cases
  const safeDate = new Date(year, month - 1, day, 12, 0, 0);
  try {
    return new Intl.DateTimeFormat(locale, {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(safeDate);
  } catch {
    try {
      return new Intl.DateTimeFormat('fr-FR', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      }).format(safeDate);
    } catch {
      return isoDate;
    }
  }
}

const Updates: React.FC<{ settings?: AppSettings }> = () => {
  const { t, language } = useI18n();
  const [isMounted, setIsMounted] = useState(false);

  useEffect(() => {
    setIsMounted(true);
  }, []);

  const updates: UpdateEntry[] = [
    {
      version: '2.5.0',
      isoDate: '2026-12-30',
      features: [
        { title: t('upd250Feat1Title'), body: t('upd250Feat1Body') },
        { title: t('upd250Feat2Title'), body: t('upd250Feat2Body') },
      ],
      fixes: [
        { title: t('upd250Fix1Title'), body: t('upd250Fix1Body') },
        { title: t('upd250Fix2Title'), body: t('upd250Fix2Body') },
      ],
    },
    {
      version: '2.4.0',
      isoDate: '2026-12-27',
      features: [
        { title: t('upd240Feat1Title'), body: t('upd240Feat1Body') },
        { title: t('upd240Feat2Title'), body: t('upd240Feat2Body') },
      ],
      fixes: [
        { title: t('upd240Fix1Title'), body: t('upd240Fix1Body') },
      ],
    },
    {
      version: '2.3.0',
      isoDate: '2026-12-20',
      features: [
        { title: t('upd230Feat1Title'), body: t('upd230Feat1Body') },
        { title: t('upd230Feat2Title'), body: t('upd230Feat2Body') },
        { title: t('upd230Feat3Title'), body: t('upd230Feat3Body') },
        { title: t('upd230Feat4Title'), body: t('upd230Feat4Body') },
      ],
      fixes: [
        { title: t('upd230Fix1Title'), body: t('upd230Fix1Body') },
        { title: t('upd230Fix2Title'), body: t('upd230Fix2Body') },
      ],
    },
  ];

  return (
    <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500 pb-20 max-w-5xl mx-auto">
      <div className="flex items-center space-x-4 mb-6">
        <div style={{ backgroundColor: 'var(--btn-color)', color: 'var(--btn-text)' }} className="p-4 rounded-2xl shadow-xl">
          <BellRing size={28} />
        </div>
        <div>
          <h2 className="text-3xl font-black tracking-tight uppercase">{t('updTitle')}</h2>
          <p className="opacity-40 text-sm font-bold tracking-wide">{t('updSubtitle')}</p>
        </div>
      </div>

      <div className="space-y-12">
        {updates.map((update) => {
          const displayDate = isMounted
            ? formatIsoUpdateDate(update.isoDate, language)
            : update.isoDate;
          return (
            <div key={update.version} className="bg-white/5 border border-white/10 rounded-[2rem] p-8 space-y-6 shadow-2xl relative overflow-hidden">
              <div className="absolute top-0 right-0 p-6 text-white/10 rotate-12">
                <Rocket size={48} />
              </div>
              <div className="flex items-center justify-between gap-4 mb-4 flex-wrap">
                <div>
                  <span className="text-[10px] font-black uppercase opacity-40 tracking-widest block mb-1">{t('updVersionLabel')}</span>
                  <h3 className="text-3xl font-black uppercase tracking-tight" style={{ color: 'var(--btn-color)' }}>{update.version}</h3>
                </div>
                <time dateTime={update.isoDate} className="text-sm opacity-60 font-bold">
                  {displayDate}
                </time>
              </div>

              <div className="space-y-4 pt-4 border-t border-white/5">
                <div className="flex items-center space-x-2 text-white/70 font-bold text-lg uppercase tracking-wider mb-6">
                  <CheckCircle size={20} className="text-emerald-500" /> <span>{t('updFeaturesTitle')}</span>
                </div>
                <div className="space-y-2">
                  {update.features.map((feature, i) => (
                    <div key={i} className="mb-6">
                      <strong className="text-white font-black tracking-wide block text-xl mb-2">{feature.title}</strong>
                      <span className="text-white/70 leading-relaxed block pl-4 border-l-2 border-[var(--btn-color)]/50">{feature.body}</span>
                    </div>
                  ))}
                </div>
              </div>

              {update.fixes.length > 0 && (
                <div className="space-y-4 pt-4 border-t border-white/5">
                  <div className="flex items-center space-x-2 text-white/70 font-bold text-lg uppercase tracking-wider mb-6">
                    <Bug size={20} className="text-amber-500" /> <span>{t('updFixesTitle')}</span>
                  </div>
                  <div className="space-y-2">
                    {update.fixes.map((fix, i) => (
                      <div key={i} className="mb-6">
                        <strong className="text-white font-black tracking-wide block text-xl mb-2">{fix.title}</strong>
                        <span className="text-white/70 leading-relaxed block pl-4 border-l-2 border-[var(--btn-color)]/50">{fix.body}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default Updates;