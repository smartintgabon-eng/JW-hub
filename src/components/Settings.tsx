import React, { useState, useEffect } from 'react';
import { Palette, Check, Trash2, RotateCcw, ListFilter, Globe, Smartphone } from 'lucide-react';
import { saveSettings, clearHistoryOnly, totalReset } from '../utils/storage.ts';
import { AppSettings, AppView } from '../types.ts';
import ColorSearchField from './ColorSearchField.tsx';

const Settings = ({ settings, setSettings, deferredPrompt, handleInstallClick, setView }: { settings: AppSettings, setSettings: any, deferredPrompt: any, handleInstallClick: () => void, setView: (view: AppView) => void }) => {
  const [draft, setDraft] = useState<AppSettings>(() => settings || { language: 'fr', btnColor: '#4a70b5', bgColor: '#09090b', answerPreferences: [] });

  useEffect(() => {
    setDraft(settings);
  }, [settings]);

  const saveVisuals = () => {
    setSettings(draft);
    saveSettings(draft);
    document.documentElement.style.setProperty('--btn-color', draft.btnColor);
    document.documentElement.style.setProperty('--bg-color', draft.bgColor);
    alert("Réglages visuels et langue enregistrés !");
  };

  const saveAiPrefs = () => {
    setSettings(draft);
    saveSettings(draft);
    alert("Préférences sauvegardées !");
  };

  return (
    <div className="max-w-2xl mx-auto p-4 space-y-8">
      {/* SECTION VISUELLE & LANGUE */}
      <section className="bg-white/5 p-6 rounded-[2rem] border border-white/10 space-y-6">
        <h3 className="flex items-center gap-2 font-black uppercase text-sm"><Palette size={18}/> Style & Langue</h3>
        
        {/* Langue (Point 9) */}
        <div className="flex items-center justify-between bg-black/20 p-4 rounded-xl">
           <div className="flex items-center gap-2"><Globe size={18}/> <span>Langue de l&apos;application</span></div>
           <select value={draft.language} onChange={(e) => setDraft({...draft, language: e.target.value as any})} className="bg-transparent font-bold outline-none">
              <option value="fr">Français</option>
              <option value="en">English</option>
           </select>
        </div>

        {/* Boutons (Point 1) */}
        <ColorSearchField
          label="Couleur des boutons"
          value={draft.btnColor}
          onChange={(hex) => setDraft(prev => ({ ...prev, btnColor: hex }))}
          placeholder="Ex: bleu, azul, cornflowerblue, #2563EB, rgb(37,99,235)"
        />

        {/* Fond (Point 2) */}
        <ColorSearchField
          label="Couleur de fond"
          value={draft.bgColor}
          onChange={(hex) => setDraft(prev => ({ ...prev, bgColor: hex }))}
          placeholder="Ex: noir, blanc, beige, darkslategray, #09090B"
        />

        <button onClick={saveVisuals} className="w-full py-4 bg-white/10 hover:bg-white/20 rounded-xl font-bold uppercase text-xs transition-all">Sauvegarder le style</button>
      </section>

      {/* SECTION PRÉFÉRENCES DE RÉPONSE */}
      <section className="bg-white/5 p-6 rounded-[2rem] border border-white/10">
        <div className="flex justify-between items-center mb-4">
          <h3 className="font-black uppercase text-sm">Préférences de réponse</h3>
          <div className="flex gap-2">
            <button onClick={() => setView(AppView.PREFERENCE_MANAGER)} className="p-2 bg-white/5 rounded-lg hover:bg-white/10 transition-all"><ListFilter size={18}/></button>
            <button onClick={saveAiPrefs} className="p-2 bg-emerald-500/20 text-emerald-400 rounded-lg hover:bg-emerald-500/30 transition-all"><Check size={18}/></button>
          </div>
        </div>
        <div className="space-y-2">
          {!draft.answerPreferences || draft.answerPreferences.length === 0 ? (
            <p className="text-sm opacity-50 italic">Aucune préférence enregistrée.</p>
          ) : (
            <div className="max-h-32 overflow-y-auto space-y-2 pr-2">
              {draft.answerPreferences.map(p => (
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
            <ListFilter size={14} /> Gérer les préférences
          </button>
        </div>
      </section>

      {/* ZONE DE DANGER (Point 1 & 6) */}
      <div className="grid grid-cols-2 gap-4">
        <button onClick={() => {if(window.confirm("Réinitialiser l'historique ?")) clearHistoryOnly()}} className="py-4 bg-red-500/10 text-red-400 rounded-xl font-bold text-[10px] uppercase flex items-center justify-center gap-2"><Trash2 size={14}/> Historique Seul</button>
        <button onClick={() => {if(window.confirm("Tout réinitialiser ?")) totalReset()}} className="py-4 bg-red-500/20 text-red-400 rounded-xl font-black text-[10px] uppercase flex items-center justify-center gap-2"><RotateCcw size={14}/> Réinitialisation Totale</button>
      </div>

      {/* INSTALLATION (Point 3) */}
      {deferredPrompt && (
        <button onClick={handleInstallClick} className="w-full py-6 bg-[var(--btn-color)] text-[var(--btn-text)] rounded-2xl font-black uppercase flex items-center justify-center gap-3 shadow-lg hover:opacity-90 transition-opacity"><Smartphone/> Installer l&apos;Application</button>
      )}
    </div>
  );
};

export default Settings;