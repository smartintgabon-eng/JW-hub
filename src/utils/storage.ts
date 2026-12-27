
// src/utils/storage.ts
import { HistoryCategory, GeneratedStudy, AppSettings } from '../types.ts'; 
import { detectUserLanguage, isSupportedLanguage } from '../i18n/languages.ts';

const SETTINGS_KEY = 'jw_study_pro_settings';
const HISTORY_KEY = 'jw_study_pro_history';
const INPUT_STATE_KEY_PREFIX = 'jw_study_pro_input_'; // Prefix for input states

// Default settings
const defaultSettings: AppSettings = {
  bgColor: '#09090b',
  btnColor: '#4a70b5',
  autoSave: true, 
  modelName: 'gemini-4-hydrogen', 
  answerPreferences: [], // Default to an empty array
  language: 'fr', // Overridden automatically with detectUserLanguage() when no language is saved
};

export const getSettings = (): AppSettings => {
  try {
    const savedSettings = localStorage.getItem(SETTINGS_KEY);
    const parsed = savedSettings ? JSON.parse(savedSettings) : {};
    const detectedLang = detectUserLanguage();

    const settings: AppSettings = {
      ...defaultSettings,
      ...parsed,
      language: isSupportedLanguage(parsed?.language) ? parsed.language : detectedLang,
      bgColor: parsed?.bgColor || defaultSettings.bgColor,
      btnColor: parsed?.btnColor || defaultSettings.btnColor,
    };

    // Defensively clean up answerPreferences
    if (Array.isArray(settings.answerPreferences)) {
      settings.answerPreferences = settings.answerPreferences.filter(p => p && typeof p === 'object' && p.id && p.text);
    } else {
      settings.answerPreferences = [];
    }

    // Ensure default preference exists if array is empty
    if (settings.answerPreferences.length === 0) {
      settings.answerPreferences = [{ id: 'default', text: 'Précis, factuel, fidèle aux enseignements bibliques et détaillé.' }];
    }

    return settings;
  } catch (error) {
    console.error("Error getting settings from localStorage:", error);
    return defaultSettings;
  }
};

export const saveSettings = (settings: AppSettings) => {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch (error) {
    console.error("Error saving settings to localStorage:", error);
  }
};

export const getHistory = (): GeneratedStudy[] => {
  try {
    const savedHistory = localStorage.getItem(HISTORY_KEY);
    let history: GeneratedStudy[] = savedHistory ? JSON.parse(savedHistory) : [];
    
    // Failsafe: Filter out any invalid entries from corrupted storage
    history = history.filter(study => study && typeof study === 'object');

    // Migration de données si nécessaire pour ajouter 'category' aux anciennes études
    return history.map(study => {
      if (!study.category) {
        if (study.type === 'WATCHTOWER') {
          study.category = 'tour_de_garde';
        } else if (study.type === 'MINISTRY') {
          study.category = 'cahier_vie_et_ministere';
        } else if (study.type === 'PREDICATION' && study.preachingType) {
          study.category = `predication_${study.preachingType}` as HistoryCategory;
        } else if (study.type === 'RECHERCHES') { // Handle new RECHERCHES type
          study.category = 'recherches';
        } else {
          study.category = 'cahier_vie_et_ministere'; // Default fallback
        }
      }
      // Ensure type is PREDICATION for preachingType to be valid for old data
      if (study.preachingType && study.type !== 'PREDICATION') {
        study.type = 'PREDICATION';
      }
      return study;
    });

  } catch (error) {
    console.error("Error getting history from localStorage:", error);
    return [];
  }
};

export const saveToHistory = (study: GeneratedStudy) => {
  try {
    const history = getHistory(); // Get history with potential migration
    
    // Ensure category is set before saving
    if (!study.category) {
        if (study.type === 'WATCHTOWER') {
            study.category = 'tour_de_garde';
        } else if (study.type === 'MINISTRY') {
            study.category = 'cahier_vie_et_ministere';
        } else if (study.type === 'PREDICATION' && study.preachingType) {
            study.category = `predication_${study.preachingType}` as HistoryCategory;
        } else if (study.type === 'RECHERCHES') {
            study.category = 'recherches';
        } else {
            study.category = 'cahier_vie_et_ministere'; // Fallback
        }
    }

    // Check if the study already exists and update it, otherwise add new
    const existingIndex = history.findIndex(s => s.id === study.id);
    if (existingIndex > -1) {
      history[existingIndex] = study;
    } else {
      history.unshift(study); // Add new study to the beginning
    }
    localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
  } catch (error) {
    console.error("Error saving to history in localStorage:", error);
  }
};

export const deleteFromHistory = (id: string) => {
  try {
    let history = getHistory();
    history = history.filter(study => study.id !== id);
    localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
  } catch (error) {
    console.error("Error deleting from history in localStorage:", error);
  }
};

export const clearHistoryOnly = () => {
  try {
    localStorage.removeItem(HISTORY_KEY);
  } catch (error) {
    console.error("Error clearing history from localStorage:", error);
  }
};

export const saveInputState = (key: string, value: any) => {
  try {
    localStorage.setItem(INPUT_STATE_KEY_PREFIX + key, JSON.stringify(value));
  } catch (error) {
    console.error(`Error saving input state for ${key}:`, error);
  }
};

export const loadInputState = (key: string, defaultValue: any) => {
  try {
    const savedValue = localStorage.getItem(INPUT_STATE_KEY_PREFIX + key);
    return savedValue ? JSON.parse(savedValue) : defaultValue;
  } catch (error) {
    console.error(`Error loading input state for ${key}:`, error);
    return defaultValue;
  }
};

export const totalReset = async () => {
  try {
    localStorage.clear();
    // Clear service worker caches if supported
    if ('caches' in window) {
      const keys = await caches.keys();
      await Promise.all(keys.map(key => caches.delete(key)));
    }
    // Unregister service worker
    if ('serviceWorker' in navigator) {
      const registrations = await navigator.serviceWorker.getRegistrations();
      for (const registration of registrations) {
        await registration.unregister();
      }
    }
    alert("Application réinitialisée avec succès ! La page va maintenant se recharger.");
    window.location.reload();
  } catch (error) {
    console.error("Error during total reset:", error);
    alert("Erreur lors de la réinitialisation totale. Veuillez réessayer.");
  }
};
