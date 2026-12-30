import React from 'react';
import { Download, Share, PlusSquare, Smartphone, X } from 'lucide-react';
import { useI18n } from '../i18n/I18nContext.tsx';

interface PWAInstallBannerProps {
  isInstallable: boolean;
  isInstalled: boolean;
  isIOS: boolean;
  showIOSModal: boolean;
  setShowIOSModal: (open: boolean) => void;
  onInstall: () => void;
}

const PWAInstallBanner: React.FC<PWAInstallBannerProps> = ({
  isInstallable,
  isInstalled,
  isIOS,
  showIOSModal,
  setShowIOSModal,
  onInstall,
}) => {
  const { t } = useI18n();

  if (isInstalled || (!isInstallable && !isIOS)) {
    return null;
  }

  return (
    <>
      <div className="w-full max-w-xl mb-6 px-4 py-3.5 rounded-2xl bg-white/5 border border-white/15 backdrop-blur-md flex flex-col sm:flex-row items-center justify-between gap-3 shadow-xl animate-in fade-in slide-in-from-top-2 duration-500">
        <div className="flex items-center gap-3 text-left">
          <div
            style={{ backgroundColor: 'var(--btn-color)', color: 'var(--btn-text)' }}
            className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 shadow-md"
          >
            <Smartphone size={20} />
          </div>
          <div>
            <p className="text-sm font-black tracking-tight leading-snug">
              {t('pwaBannerTitle')}
            </p>
            <p className="text-xs opacity-60 leading-snug">
              {isIOS ? t('pwaBannerSubtitleIOS') : t('pwaBannerSubtitle')}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onInstall}
          style={{ backgroundColor: 'var(--btn-color)', color: 'var(--btn-text)' }}
          className="px-4 py-2.5 rounded-xl font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 hover:opacity-90 active:scale-95 transition-all shadow-lg shrink-0 w-full sm:w-auto"
        >
          <Download size={15} />
          <span>{t('pwaInstallBtn')}</span>
        </button>
      </div>

      {showIOSModal && (
        <div className="fixed inset-0 z-[10001] flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 animate-in fade-in duration-200">
          <div className="bg-[#18181b] text-white border border-white/15 rounded-3xl max-w-sm w-full p-6 space-y-5 shadow-2xl animate-in zoom-in-95 duration-200">
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-lg font-black uppercase tracking-tight">
                {t('pwaIOSGuideTitle')}
              </h3>
              <button
                type="button"
                onClick={() => setShowIOSModal(false)}
                className="p-1.5 rounded-lg text-white/60 hover:text-white hover:bg-white/10 transition-colors"
                aria-label={t('close')}
              >
                <X size={18} />
              </button>
            </div>
            <p className="text-sm text-white/75 leading-relaxed">
              {t('pwaIOSGuideIntro')}
            </p>
            <ol className="space-y-3 text-sm text-white/90 text-left">
              <li className="flex items-start gap-3">
                <span className="w-6 h-6 rounded-full bg-white/10 flex items-center justify-center text-xs font-black shrink-0">1</span>
                <span className="flex items-center gap-1.5 flex-wrap leading-snug">
                  {t('pwaIOSStep1')} <Share size={15} className="text-[var(--btn-color)] inline shrink-0" />
                </span>
              </li>
              <li className="flex items-start gap-3">
                <span className="w-6 h-6 rounded-full bg-white/10 flex items-center justify-center text-xs font-black shrink-0">2</span>
                <span className="flex items-center gap-1.5 flex-wrap leading-snug">
                  {t('pwaIOSStep2')} <PlusSquare size={15} className="text-[var(--btn-color)] inline shrink-0" />
                </span>
              </li>
              <li className="flex items-start gap-3">
                <span className="w-6 h-6 rounded-full bg-white/10 flex items-center justify-center text-xs font-black shrink-0">3</span>
                <span className="leading-snug">{t('pwaIOSStep3')}</span>
              </li>
            </ol>
            <button
              type="button"
              onClick={() => setShowIOSModal(false)}
              style={{ backgroundColor: 'var(--btn-color)', color: 'var(--btn-text)' }}
              className="w-full py-3 rounded-xl font-black text-xs uppercase tracking-widest hover:opacity-90 transition-opacity"
            >
              {t('ok')}
            </button>
          </div>
        </div>
      )}
    </>
  );
};

export default PWAInstallBanner;
