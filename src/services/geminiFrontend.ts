import { GoogleGenAI, ThinkingLevel } from "@google/genai";
import { AppSettings, StudyPart, PredicationType } from "../types";

// Helper to get the API key
const getApiKey = () => {
  const key = (process.env as any).GEMINI_API_KEY || (import.meta as any).env.VITE_GEMINI_API_KEY || (import.meta as any).env.VITE_GEMINI || "";
  return key.trim();
};

let genAI: any = null;

const getGenAI = () => {
  if (!genAI) {
    const apiKey = getApiKey();
    if (!apiKey) {
      console.warn("GEMINI_API_KEY is missing. AI features may not work.");
    }
    genAI = new GoogleGenAI({ apiKey });
  }
  return genAI;
};

export const generateContentFrontend = async (
  modelName: string = "gemini-pro-latest",
  prompt: string,
  useSearch: boolean = true,
  useThinking: boolean = false,
  retries: number = 2
) => {
  const ai = getGenAI();
  
  // Internal function to attempt generation
  const attempt = async (targetModel: string, withSearch: boolean) => {
    const config: any = {};
    if (withSearch) {
      config.tools = [{ googleSearch: {} }];
    }
    if (useThinking && targetModel.includes("pro")) {
      config.thinkingConfig = { thinkingLevel: ThinkingLevel.HIGH };
    }

    return await ai.models.generateContent({
      model: targetModel,
      contents: prompt,
      config
    });
  };

  let currentModel = modelName || "gemini-pro-latest";

  for (let i = 0; i < retries; i++) {
    try {
      // First attempt with currentModel
      const response = await attempt(currentModel, useSearch);

      return {
        text: response.text,
        groundingChunks: response.candidates?.[0]?.groundingMetadata?.groundingChunks
      };
    } catch (error: any) {
      const errorMsg = error.message || String(error);
      const isQuotaError = errorMsg.includes("429") || errorMsg.includes("quota") || errorMsg.includes("limit") || errorMsg.includes("RESOURCE_EXHAUSTED") || errorMsg.includes("Too Many Requests");
      
      // CRITICAL FALLBACK 1: If current model hit quota, fallback to gemini-flash-latest
      if (isQuotaError && currentModel !== "gemini-flash-latest") {
        console.warn(`[Quota atteint pour ${currentModel}] Transposition automatique vers gemini-flash-latest...`);
        currentModel = "gemini-flash-latest";
        try {
          const fallbackResponse = await attempt("gemini-flash-latest", useSearch);
          return {
            text: fallbackResponse.text,
            groundingChunks: fallbackResponse.candidates?.[0]?.groundingMetadata?.groundingChunks
          };
        } catch (fallbackError: any) {
          const fbMsg = fallbackError?.message || String(fallbackError);
          const isFbQuota = fbMsg.includes("429") || fbMsg.includes("quota") || fbMsg.includes("limit") || fbMsg.includes("RESOURCE_EXHAUSTED");
          // FALLBACK 2: If search tool is causing quota issues, try WITHOUT search on flash
          if (isFbQuota && useSearch) {
            console.warn("Quota de recherche atteint. Tentative de secours sans recherche Google...");
            try {
              const noSearchResponse = await attempt("gemini-flash-latest", false);
              return {
                text: noSearchResponse.text + "\n\n*(Note: Cette réponse a été générée avec Gemini Flash sans recherche en direct car le quota de recherche est saturé)*",
                groundingChunks: []
              };
            } catch (noSearchErr) {
              // Ignore and let loop retry
            }
          }
        }
      } else if (isQuotaError && useSearch) {
        // Fallback without search if already on flash
        try {
          const fallbackResponse = await attempt("gemini-flash-latest", false);
          return {
            text: fallbackResponse.text + "\n\n*(Note: Cette réponse a été générée sans recherche en direct car le quota de recherche est saturé)*",
            groundingChunks: []
          };
        } catch (fallbackError) {
          // If even fallback fails, continue loop
        }
      }

      if (i < retries - 1) {
        const waitTime = (i + 1) * 1500;
        await new Promise(resolve => setTimeout(resolve, waitTime));
        continue;
      }

      console.error("Gemini Frontend Error:", error);
      if (isQuotaError) {
        throw new Error("Le quota des API Gemini est temporairement saturé. Veuillez réessayer dans quelques minutes.");
      }
      throw error;
    }
  }
  throw new Error("Échec de la génération après plusieurs tentatives.");
};

export const performSearchFrontend = async (
  query: string,
  settings: AppSettings,
  confirmMode: boolean = false,
  contentOptions?: any
) => {
  const model = "gemini-pro-latest";
  
  if (confirmMode) {
    const metadataPrompt = `Extract from ${query}:
    1. Title
    2. Theme Bible Verse (if any)
    3. Brief Summary (1-2 sentences)
    4. Main Image URL
    
    Return ONLY a JSON object: {"title": "...", "themeVerse": "...", "summary": "...", "image": "..."}. 
    Use "https://assets.jw.org/assets/m/jwb/jwb_placeholder.png" if no image.`;

    const result = await generateContentFrontend(model, metadataPrompt, true);
    try {
      const jsonStr = result.text.replace(/```json\n?|\n?```/g, '').trim();
      const metadata = JSON.parse(jsonStr);
      return {
        previewTitle: metadata.title || "Article trouvé",
        previewSummary: metadata.summary || metadata.themeVerse || "Aperçu non disponible.",
        previewImage: metadata.image || "https://assets.jw.org/assets/m/jwb/jwb_placeholder.png",
        previewInfos: metadata.themeVerse ? `Verset Thème: ${metadata.themeVerse}` : `Source: jw.org`
      };
    } catch (e) {
      return {
        previewTitle: "Article trouvé",
        previewSummary: "Aperçu non disponible.",
        previewImage: "https://assets.jw.org/assets/m/jwb/jwb_placeholder.png",
        previewInfos: "Source: jw.org"
      };
    }
  } else {
    let contentInclusionInstructions = "";
    if (contentOptions) {
      if (contentOptions.includeArticles) contentInclusionInstructions += "Include references to other relevant articles from jw.org or wol.jw.org.\n";
      if (contentOptions.includeImages) contentInclusionInstructions += "Describe relevant images or visual aids.\n";
      if (contentOptions.includeVideos) contentInclusionInstructions += "Suggest relevant videos from jw.org.\n";
      if (contentOptions.includeVerses) contentInclusionInstructions += "Include key Bible verses (NWT).\n";
    }

    const prompt = `Answer based on Jehovah's Witnesses teachings: "${query}". 
    User Preferences: ${JSON.stringify(settings.answerPreferences || [])}
    ${contentInclusionInstructions}
    Use Google Search to find relevant info on jw.org or wol.jw.org. Format in Markdown.`;

    const result = await generateContentFrontend(model, prompt, true);
    return { text: result.text };
  }
};

export const generateStudyContentFrontend = async (
  view: string,
  input: string | string[],
  settings: AppSettings,
  contentOptions?: any,
  part: StudyPart = 'tout',
  preachingType?: PredicationType
) => {
  // Switch to Flash for everything to save quota (1500 RPD vs 50 RPD for Pro)
  const model = "gemini-pro-latest";
  const userPreferences = (settings.answerPreferences || []).map(p => p.text).join(', ') || 'Précis, factuel, fidèle aux enseignements bibliques et détaillé.';
  
  let type: 'WATCHTOWER' | 'MINISTRY' | 'PREDICATION' = 'WATCHTOWER';
  if (view === 'MINISTRY') type = 'MINISTRY';
  if (view === 'PREDICATION') type = 'PREDICATION';

  const contentString = Array.isArray(input) ? input.join('\n') : input;
  
  let prompt = `Analyze the following content and provide a structured explanation based on user preferences.\nContent/Context: "${contentString}"\nUser Preferences: ${userPreferences}\n
  IMPORTANT: Your response must be strictly based on the teachings found on jw.org and wol.jw.org. Use the Google Search tool to read the content of any URLs provided and verify information on these sites.`;
  
  if (type === 'WATCHTOWER') {
    prompt += `\nThis is a Watchtower study article. 
    Format the response STRICTLY as follows, without skipping any paragraphs or questions:
    1. A clear title.
    2. A brief summary of the article.
    3. Detailed answers to EVERY paragraph question, following the EXACT numerical order of the article (e.g., 1, 2, 3, 4-5, 6, etc.). 
    4. For each paragraph or group of paragraphs, you MUST state the question first, then provide a detailed, faithful, and point-by-point explanation based on the article content.
    5. Include the revision questions at the end with their respective answers, also in numerical order.
    DO NOT group questions unless they are explicitly grouped in the article (e.g., 4-5).`;
  } else if (type === 'MINISTRY') {
    prompt += `
This is a Ministry Workbook meeting part (${part || 'full'}). 

INSTRUCTIONS CRUCIALES POUR LE FORMAT DU CAHIER DE RÉUNION :
Tu dois impérativement utiliser la structure exacte ci-dessous, en reprenant les numéros et les titres exacts du texte source. Ne regroupe SURTOUT PAS sous des titres génériques comme "TRÉSORS DE LA PAROLE DE DIEU" ou "CHERCHONS DES PERLES". Utilise LA STRUCTURE OFFICIELLE EXACTE SUIVANTE (copie ce format tel quel) :

## 1. JOYAUX DE LA PAROLE DE DIEU
### 1. [Titre du premier discours d'introduction basé sur le texte source]
(Résumé du discours d'introduction basé sur le texte)

### 2. Perles spirituelles
- **[Copier la question exacte du cahier]**
  - **Réponse :** (Ta réponse)
- **Quelles perles spirituelles avez-vous tirées de la lecture de la Bible de cette semaine ?**
  - (Perle 1)
  - (Perle 2)

### 3. Lecture de la Bible
(Conseils ou points sur la lecture)

## 2. APPLIQUE-TOI AU MINISTÈRE
### 4. [Ex: Engage la conversation]
(Dialogue pratique Proclamateur/Interlocuteur)

### 5. [Ex: Entretiens l'intérêt]
(Dialogue ou contenu)

### 6. [Ex: Explique tes croyances]
(S'il s'agit d'un discours, donne : Introduction, Développement, Conclusion)

## 3. VIE CHRÉTIENNE
### 7. [Titre de la partie, ex: Les étapes de la guérison spirituelle]
(Résumé ou réponses aux questions)

### 8. Étude biblique de l'assemblée
(Questions et réponses des paragraphes)
- **Question X :** ...
  - **Réponse :** ...

SI LE TEXTE SCRAPPÉ CONTIENT LA BALISE [IMAGE_URL: url], affiche cette image juste avant "## 1. JOYAUX DE LA PAROLE DE DIEU".
Ceci est une règle stricte : ne génère RIEN d'autre que cette structure.`;
  } else if (type === 'PREDICATION') {
    prompt += `\nThis is a preparation for field ministry (${preachingType}). 
    Context: ${contentString}
    Provide a prepared presentation or discussion points suitable for this ministry type.
    Include:
    - An engaging opening question or remark.
    - A scripture to share and explain.
    - A transition to a publication or a follow-up question.
    - Practical tips for handling common objections if applicable.`;
  }

  const result = await generateContentFrontend(model, prompt, true, model.includes("pro"));
  
  let title = "Nouvelle Étude";
  const titleMatch = result.text.match(/^# (.*)/m);
  if (titleMatch) title = titleMatch[1];
  
  return {
    text: result.text,
    title,
    rawSources: []
  };
};

export const generateDiscourseContentFrontend = async (
  discoursType: string,
  time: string,
  theme: string,
  settings: AppSettings
) => {
  // Switch to Flash for everything to save quota (1500 RPD vs 50 RPD for Pro)
  const model = "gemini-pro-latest";
  const userPreferences = (settings.answerPreferences || []).map(p => p.text).join(', ') || 'Précis, factuel, fidèle aux enseignements bibliques et détaillé.';

  const prompt = `Tu es un orateur chrétien expérimenté (Témoin de Jéhovah). Prépare un plan détaillé pour un discours biblique.
  Type de discours : ${discoursType}
  Thème : "${theme}"
  Durée prévue : ${time}
  Préférences de l'utilisateur : ${userPreferences}
  
  Le discours doit inclure :
  1. Une introduction captivante.
  2. Un développement structuré avec des sous-thèmes clairs et des versets bibliques pertinents (Traduction du monde nouveau).
  3. Une conclusion motivante.
  Assure-toi que le contenu est adapté à la durée prévue (${time}) et strictement basé sur les enseignements bibliques des Témoins de Jéhovah.
  Use Google Search to find relevant info on jw.org or wol.jw.org. Format in Markdown.`;

  const result = await generateContentFrontend(model, prompt, true, true);
  
  return {
    text: result.text,
    title: theme,
    rawSources: []
  };
};

export const generateDiscourseThemeFrontend = async (
  input: string
) => {
  const model = "gemini-pro-latest";
  
  const prompt = `Génère un thème de discours biblique accrocheur et profond basé sur les publications des Témoins de Jéhovah.
  Critères de l'utilisateur (optionnel) : "${input || 'Aucun critère spécifique'}".
  Le thème doit être court (moins de 10 mots), percutant, et adapté à un public chrétien.
  Ne renvoie QUE le thème, sans guillemets ni texte supplémentaire.`;

  const result = await generateContentFrontend(model, prompt, true);
  return result.text.trim();
};
