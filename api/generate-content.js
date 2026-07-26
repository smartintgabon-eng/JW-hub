export const maxDuration = 60;
import { GoogleGenAI } from '@google/genai';
import { kv } from '@vercel/kv';
import * as cheerio from 'cheerio';
import axios from 'axios';
import axiosRetry from 'axios-retry';
import { convert } from 'html-to-text';

axiosRetry(axios, { retries: 3, retryDelay: axiosRetry.exponentialDelay });
import metascraper from 'metascraper';
import metascraperImage from 'metascraper-image';
import metascraperTitle from 'metascraper-title';
import metascraperDescription from 'metascraper-description';
import metascraperUrl from 'metascraper-url';

const scraper = metascraper([
  metascraperImage(),
  metascraperTitle(),
  metascraperDescription(),
  metascraperUrl()
]);

const scraperAxios = axios.create({
  timeout: 45000,
  headers: {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36',
    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
    'Accept-Language': 'fr,fr-FR;q=0.8,en-US;q=0.5,en;q=0.3',
  }
});

// Helper for retrying Gemini calls with automatic model fallback on quota error
async function withRetryAndFallback(primaryFn, fallbackFn, retries = 2, delay = 1000) {
  try {
    return await primaryFn();
  } catch (error) {
    const errorStr = String(error?.message || error);
    const isQuotaError = errorStr.includes('429') || errorStr.includes('RESOURCE_EXHAUSTED') || errorStr.includes('quota') || errorStr.includes('limit') || errorStr.includes('Too Many Requests');
    
    if (isQuotaError && fallbackFn) {
      console.warn("[Quota Exceeded on Pro] Bascule automatique vers gemini-flash-latest...");
      try {
        return await fallbackFn();
      } catch (fallbackError) {
        console.error("Fallback vers gemini-flash-latest a également échoué:", fallbackError?.message || fallbackError);
        throw fallbackError;
      }
    }

    const isUnavailableError = errorStr.includes('503') || errorStr.includes('UNAVAILABLE') || errorStr.includes('high demand');
    if (isUnavailableError && retries > 1) {
      await new Promise(resolve => setTimeout(resolve, delay));
      return withRetryAndFallback(primaryFn, fallbackFn, retries - 1, delay * 2);
    }
    throw error;
  }
}

// Helper to get AI client
function getAiClient() {
  const candidates = [
    process.env.VITE_GEMINI_API_KEY,
    process.env.VITE_GEMINI,
    process.env.GEMINI_API_KEY,
    process.env.REACT_APP_GEMINI_API_KEY,
    process.env.GOOGLE_API_KEY,
    process.env.API_KEY
  ];
  
  let apiKey = candidates.find(k => k && k.trim().startsWith('AIza'));
  if (!apiKey) {
    apiKey = candidates.find(k => k && k.trim().length > 0);
  }

  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is missing.");
  }
  
  const validApiKey = apiKey.trim().replace(/^["']|["']$/g, '');
  return new GoogleGenAI({ apiKey: validApiKey });
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ message: 'Method Not Allowed' });
  }

  try {
    const body = req.body || {};
    const { 
      input, 
      manualText, 
      text, 
      settings, 
      type, 
      discoursType, 
      time, 
      theme, 
      articleReferences, 
      pointsToReinforce, 
      strengths, 
      encouragements, 
      contentOptions, 
      preachingType,
      isInitialSearchForPreview 
    } = body;

    const ai = getAiClient();
    let prompt = '';
    
    const userLanguage = settings?.language || 'fr';
    const userPreferences = (settings?.answerPreferences || []).map(p => p.text).join(', ') || 'Précis, factuel, fidèle aux enseignements bibliques et détaillé.';
    const today = new Date().toLocaleDateString(userLanguage, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
    const themeTitle = input || theme || "Analyse";

    const contentToAnalyze = manualText || input || text;
    const contentString = Array.isArray(contentToAnalyze) ? contentToAnalyze.join('\n') : contentToAnalyze;
    
    // Determine if we should use search/scraping
    const isManualText = !!manualText;
    const urlMatch = contentString && !isManualText ? contentString.match(/https?:\/\/[^\s]+/) : null;
    const withSearch = !isManualText && (!!urlMatch || (contentOptions && contentOptions.includeArticles) || (articleReferences && articleReferences.length > 0));
    
    let diagnostic = isManualText ? "Diagnostic : [Analyse de texte manuel]" : "Diagnostic : [Recherche]";
    let scrapedContent = "";
    let finalThemeTitle = themeTitle || "Analyse";
    if (finalThemeTitle.startsWith('http')) {
        finalThemeTitle = "Analyse de l'article";
    }

    // --- PHASE 1 & 2: GROUNDING + SCRAPING (If applicable) ---
    if (withSearch && !isInitialSearchForPreview) {
      try {
        let urlsToScrape = [];
        const groundingCacheKey = `grounding:${input || theme}:${userLanguage}`;

        if (urlMatch) {
            urlsToScrape.push(urlMatch[0]);
        } else if (articleReferences && articleReferences.length > 0) {
            urlsToScrape.push(articleReferences[0]);
        } else {
           // 1. Check if we already have the URLs cached for this exact query
           if (process.env.KV_REST_API_URL && process.env.KV_REST_API_TOKEN) {
             try {
               const cachedUrls = await kv.get(groundingCacheKey);
               if (cachedUrls && Array.isArray(cachedUrls) && cachedUrls.length > 0) {
                 urlsToScrape = cachedUrls;
                 diagnostic = "Diagnostic : [Grounding en Cache + Scraping]";
               }
             } catch (e) {
               console.warn("KV Cache read error:", e);
             }
           }

           // 2. If no cached URLs, perform the Google Search
           if (urlsToScrape.length === 0) {
             // Parallel search strictly on wol.jw.org and jw.org using Gemini's Google Search tool
             const searchPromptWol = `Recherche sur Google l'article le plus pertinent sur le site https://wol.jw.org/fr/wol/h/r30/lp-f pour le sujet : "${input || theme}" en langue "${userLanguage}".`;
             const searchPromptJw = `Recherche sur Google l'article le plus pertinent sur le site https://www.jw.org/fr/rechercher/?q= pour le sujet : "${input || theme}" en langue "${userLanguage}".`;
             
             const [wolResult, jwResult] = await Promise.allSettled([
               withRetryAndFallback(
                 () => ai.models.generateContent({ model: 'gemini-pro-latest', contents: searchPromptWol, config: { tools: [{ googleSearch: {} }] } }),
                 () => ai.models.generateContent({ model: 'gemini-flash-latest', contents: searchPromptWol, config: { tools: [{ googleSearch: {} }] } })
               ),
               withRetryAndFallback(
                 () => ai.models.generateContent({ model: 'gemini-pro-latest', contents: searchPromptJw, config: { tools: [{ googleSearch: {} }] } }),
                 () => ai.models.generateContent({ model: 'gemini-flash-latest', contents: searchPromptJw, config: { tools: [{ googleSearch: {} }] } })
               )
             ]);
            
             const extractUrl = (text) => {
               if (!text) return null;
               const match = text.match(/https?:\/\/[^\s"']+/);
               return match ? match[0] : null;
             };

             const extractUrlsFromGrounding = (result) => {
               const urls = [];
               if (result.status === 'fulfilled' && result.value.candidates?.[0]?.groundingMetadata?.groundingChunks) {
                 const chunks = result.value.candidates[0].groundingMetadata.groundingChunks;
                 for (const chunk of chunks) {
                   if (chunk.web?.uri) {
                     urls.push(chunk.web.uri);
                   }
                 }
               }
               if (result.status === 'fulfilled' && result.value.text) {
                  const textUrl = extractUrl(result.value.text);
                  if (textUrl) urls.push(textUrl);
               }
               return urls;
             };

             const wolUrls = extractUrlsFromGrounding(wolResult);
             const jwUrls = extractUrlsFromGrounding(jwResult);

             urlsToScrape = [...new Set([...wolUrls, ...jwUrls].filter(url => url && (url.includes('jw.org') || url.includes('wol.jw.org'))))];
            
            // Cache the found URLs
            if (urlsToScrape.length > 0 && process.env.KV_REST_API_URL && process.env.KV_REST_API_TOKEN) {
              try {
                await kv.set(groundingCacheKey, urlsToScrape, { ex: 86400 * 7 }); // Cache for 7 days
              } catch (e) {
                console.warn("KV Cache write error:", e);
              }
            }
          }
        }

        if (urlsToScrape.length > 0) {
          // Scraping (25s Timeout)
          const scrapePromises = urlsToScrape.map(async (url) => {
            const scrapeCacheKey = `scrape:${url}`;
            
            // Check if we already scraped this specific URL
            if (process.env.KV_REST_API_URL && process.env.KV_REST_API_TOKEN) {
              try {
                const cachedText = await kv.get(scrapeCacheKey);
                if (cachedText) return cachedText;
              } catch (e) {
                console.warn("KV Cache read error:", e);
              }
            }

            try {
              const response = await scraperAxios.get(url, {
                headers: { 
                 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
                 'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8',
                 'Accept-Language': 'fr-FR,fr;q=0.9,en-US;q=0.8,en;q=0.7',
                 'Cache-Control': 'no-cache',
                 'Pragma': 'no-cache',
                 'Referer': 'https://www.google.com/'
               }
              });
              
              if (response.status === 200) {
                const html = response.data;
                
                // Extract metadata using metascraper
                 const meta = await scraper({ html, url });
                 
                 const $ = cheerio.load(html);
                 
                 // Extract title specifically for jw.org if possible
                 let extractedTitle = $('header h1').text().trim();
                 if (!extractedTitle) extractedTitle = meta.title || "";
                 // Some jw.org 404 pages have a generic title, don't use it if it contains "introuvable"
                 if (extractedTitle && !extractedTitle.toLowerCase().includes("introuvable")) {
                     finalThemeTitle = extractedTitle;
                 }
                 
                 // Targeted extraction for jw.org/wol.jw.org articles
                 let articleContent = '';
                 const jwContentNodes = $('#articleArticle, .syn-body');
                 if (jwContentNodes.length > 0) {
                     jwContentNodes.find('p').each((index, element) => {
                         articleContent += $(element).text().trim() + '\n\n';
                     });
                 }
                 
                 let text = articleContent.trim();
                 
                 let imageUrl = meta.image || "";
                 if (!imageUrl) {
                   const rootForImg = jwContentNodes.length > 0 ? jwContentNodes : $('article, main, #article, body');
                   const img = rootForImg.find('img').first();
                   if (img.length) {
                     const src = img.attr('src');
                     if (src) {
                       imageUrl = src.startsWith('http') ? src : new URL(src, url).href;
                     }
                   }
                 }
                 
                 // Fallback to standard extraction if targeting fails or it's not a JW article
                 if (!text) {
                     $('script, style, nav, footer, header, aside, .navigation, .site-header, .site-footer, .advertisement, .share-options').remove();
                     const contentNode = $('article, main, #article').first();
                     const rootNode = contentNode.length ? contentNode : $('body');
                     text = convert(rootNode.html() || "", {
                       wordwrap: false,
                       selectors: [
                         { selector: 'img', format: 'skip' },
                         { selector: 'a', options: { ignoreHref: true } }
                       ]
                     });
                     text = text.replace(/\n{3,}/g, '\n\n').trim();
                     if (!text) {
                       text = rootNode.text().replace(/\s+/g, ' ').trim();
                     }
                 }
                 
                 // Extract Media API links if it's a media URL
                 let mediaLinks = "";
                 try {
                   const parsedUrl = new URL(url);
                   const hash = parsedUrl.hash;
                   if (hash && hash.includes('/mediaitems/')) {
                     const parts = hash.split('/');
                     const lang = parts[0].replace('#', '');
                     const mediaId = parts[parts.length - 1];
                     if (lang && mediaId) {
                       const mediaApiUrl = `https://b.jw-cdn.org/apis/mediator/v1/media-items/${lang}/${mediaId}`;
                       const mediaResponse = await axios.get(mediaApiUrl, { timeout: 5000 });
                       if (mediaResponse.data && mediaResponse.data.media && mediaResponse.data.media[0]) {
                         const files = mediaResponse.data.media[0].files;
                         if (files && files.length > 0) {
                            mediaLinks = "\n\n### Liens de téléchargement du Média :\n";
                            files.forEach(f => {
                              if (f.progressiveDownloadURL) {
                                mediaLinks += `- [${f.label} (${f.format})](${f.progressiveDownloadURL})\n`;
                              }
                            });
                         }
                       }
                     }
                   }
                 } catch (e) {
                   console.warn("Media API fetch failed:", e.message);
                 }
                 
                 text += mediaLinks;
                 
                 const resultObj = { text, imageUrl: imageUrl, title: extractedTitle, description: meta.description || "" };
                 
                 // Cache the scraped text
                 if (text && process.env.KV_REST_API_URL && process.env.KV_REST_API_TOKEN) {
                   try {
                     await kv.set(scrapeCacheKey, resultObj, { ex: 86400 * 30 }); // Cache for 30 days
                   } catch (e) {
                     console.warn("KV Cache write error:", e);
                   }
                 }
                 return resultObj;
               }
             } catch (e) {
               console.warn(`Scraping failed for ${url}:`, e.message);
             }
             return { text: "", imageUrl: "", title: "", description: "" };
           });

           const results = await Promise.race([
             Promise.all(scrapePromises),
             new Promise((_, reject) => setTimeout(() => reject(new Error('Global Scraping Timeout')), 50000))
           ]).catch(err => {
             console.warn("Scraping phase timed out or failed:", err.message);
             diagnostic += " (Timeout Scraping)";
             return [];
           });
           
           const validResults = Array.isArray(results) ? results.filter(t => t && t.text && t.text.length > 0) : [];
           
           if (validResults.length > 0) {
             scrapedContent = validResults.map(t => t.text).join('\n\n---\n\n').substring(0, 15000);
             const firstValid = validResults.find(t => t.imageUrl || t.title);
             if (firstValid && firstValid.imageUrl) {
               scrapedContent += `\n\n[IMAGE_URL: ${firstValid.imageUrl}]`;
             }
             if (firstValid && firstValid.title) {
                 finalThemeTitle = firstValid.title;
             }
             diagnostic = `Diagnostic : [Grounding + Scraping]`;
           } else {
             diagnostic = `Diagnostic : [Recherche]`;
           }
        } else {
           diagnostic = `Diagnostic : [Recherche]`;
        }

      } catch (e) {
        console.warn("Grounding failed, falling back to Pure Intelligence:", e);
        diagnostic = `Diagnostic : [Recherche]`;
      }
    }
    
    // Reconstruct the prompt logic briefly
    if (type === 'DISCOURS_THEME') {
        prompt = `Génère un thème de discours biblique accrocheur et profond basé sur les publications des Témoins de Jéhovah.
Critères : "${input || 'Aucun'}". Langue : ${userLanguage}. Court et percutant. Ne renvoie QUE le thème, sans aucun autre texte.`;
    } else if (type === 'DISCOURS') {
        prompt = `OBLIGATOIRE : Commence TOUJOURS ta réponse par un UNIQUE grand titre (H1) reprenant le thème exact : "# ${finalThemeTitle}", suivi immédiatement sur la ligne suivante de la date du jour en italique : "*${today}*". N'écris ce titre et cette date qu'UNE SEULE FOIS au tout début.

Orateur chrétien (TJ). Plan discours biblique.
Type: ${discoursType}, Thème: "${theme}", Durée: ${time}, Langue: ${userLanguage}.
Prefs: ${userPreferences}.
Inclure versets et articles.
CONTEXTE SCRAPPÉ (si dispo): "${scrapedContent}"
${contentOptions ? 'Utilise ce contexte pour enrichir le discours.' : ''}
${pointsToReinforce ? `Points à renforcer: ${pointsToReinforce}` : ''}
${strengths ? `Points forts: ${strengths}` : ''}
${encouragements ? `Encouragements: ${encouragements}` : ''}`;
    } else if (type === 'PREDICATION') {
        prompt = `OBLIGATOIRE : Commence TOUJOURS ta réponse par un UNIQUE grand titre (H1) reprenant le thème exact : "# ${finalThemeTitle}", suivi immédiatement sur la ligne suivante de la date du jour en italique : "*${today}*". N'écris ce titre et cette date qu'UNE SEULE FOIS au tout début.

Tu es un proclamateur chrétien (Témoin de Jéhovah) expérimenté.
Prépare une présentation de prédication.
Type de prédication: ${preachingType || 'Non spécifié'}
Sujet / Contenu de base: "${contentString}"
Prefs: ${userPreferences}
Langue: ${userLanguage}
${articleReferences && articleReferences.length > 0 ? `Références articles: ${articleReferences.join(', ')}` : ''}
CONTEXTE SCRAPPÉ (si dispo): "${scrapedContent}"

INSTRUCTIONS :
1. Rédige une présentation naturelle, conversationnelle et biblique.
2. Inclus une question d'introduction, un verset biblique, et une question en suspens.
3. Utilise le contexte scrappé si pertinent.
Format Markdown.`;
    } else if (type === 'WATCHTOWER') {
        prompt = `OBLIGATOIRE : Commence TOUJOURS ta réponse par un UNIQUE grand titre (H1) reprenant le thème exact : "# ${finalThemeTitle}", suivi immédiatement sur la ligne suivante de la date du jour en italique : "*${today}*". N'écris ce titre et cette date qu'UNE SEULE FOIS au tout début.

Tu es un assistant pour l'étude personnelle des Témoins de Jéhovah.
Type d'étude: Étude de La Tour de Garde
Contenu source (texte collé ou lien): "${contentString}"
Prefs: ${userPreferences}
Langue: ${userLanguage}
${articleReferences && articleReferences.length > 0 ? `Références articles: ${articleReferences.join(', ')}` : ''}
CONTEXTE SCRAPPÉ (si dispo): "${scrapedContent}"

INSTRUCTIONS CRUCIALES :
1. Ton but principal est de FOURNIR LES RÉPONSES AUX QUESTIONS posées dans le texte source. Ne te contente SURTOUT PAS de répéter le texte.
2. Utilise le contexte scrappé comme source principale si disponible, sinon utilise le texte fourni.
3. SI LE TEXTE SCRAPPÉ CONTIENT LA BALISE [IMAGE_URL: url], TU DOIS ABSOLUMENT AFFICHER CETTE IMAGE au tout début de ton texte (juste après la date) en utilisant le Markdown : ![Image de l'article](url).
4. OBLIGATION DE MISE EN FORME ET DE STRUCTURE POUR CHAQUE QUESTION :
   - Les Titres de questions doivent commencer par un chiffre (ex: 1. Pourquoi...) ou être en majuscules pour les sections principales.
   - Sous chaque question, tu dois utiliser une liste à puces avec EXACTEMENT ces trois catégories (en gras) :
     * **Réponses (Informations Clés)** : Trouve la réponse directe, exacte et doctrinale à la question. TOUTE CETTE RÉPONSE DOIT ÊTRE FORMATÉE EN ITALIQUE (*texte en italique*).
     * **Commentaires** : Explique ou développe l'idée avec des mots simples pour qu'elle soit facile à exprimer ou à partager à l'oral.
     * **Applications** : Explique concrètement comment cette vérité ou cette réponse change notre vie quotidienne, notre façon de penser ou notre confiance en Jéhovah.
5. Utilise le Gras (**Texte**) pour faire ressortir les mots importants à l'intérieur des phrases.
Format Markdown strict requis pour la hiérarchie et la lisibilité.`;
    } else if (type === 'MINISTRY') {
        prompt = `OBLIGATOIRE : Commence TOUJOURS ta réponse par un UNIQUE grand titre (H1) reprenant le thème exact : "# ${finalThemeTitle}", suivi immédiatement sur la ligne suivante de la date du jour en italique : "*${today}*". N'écris ce titre et cette date qu'UNE SEULE FOIS au tout début.

Tu es un assistant pour la préparation de la réunion "Vie Chrétienne et Ministère" des Témoins de Jéhovah (Cahier de Réunion).
Contenu source (texte collé ou lien) contenant le programme de la réunion: "${contentString}"
Prefs: ${userPreferences}
Langue: ${userLanguage}
${articleReferences && articleReferences.length > 0 ? `Références articles: ${articleReferences.join(', ')}` : ''}
CONTEXTE SCRAPPÉ (si dispo): "${scrapedContent}"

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
    } else {
        prompt = `Analyse et explication structurée.
Contenu: "${contentString}"
Prefs: ${userPreferences}
Langue: ${userLanguage}
CONTEXTE SCRAPPÉ (si dispo): "${scrapedContent}"

INSTRUCTIONS :
1. Utilise le contenu scrappé ci-dessus comme source principale.
2. N'inclus aucune phrase d'introduction ou de métadiscours (ex: "Voici l'analyse", "Voici ma réflexion", "Voici les réponses"). Ne montre pas ton processus de réflexion.
3. Si le contexte est vide, ignore le scraping et utilise UNIQUEMENT le contenu brut fourni.
4. OBLIGATOIRE : Commence TOUJOURS ta réponse par un UNIQUE grand titre (H1) reprenant le thème exact : "# ${finalThemeTitle}", suivi immédiatement sur la ligne suivante de la date du jour en italique : "*${today}*". N'écris ce titre et cette date qu'UNE SEULE FOIS au tout début.
5. SI LE TEXTE SCRAPPÉ CONTIENT LA BALISE [IMAGE_URL: url], TU DOIS ABSOLUMENT AFFICHER CETTE IMAGE au tout début de ton texte (juste après la date) en utilisant le Markdown : ![Image de l'article](url).
6. OBLIGATION DE MISE EN FORME ET DE STRUCTURE :
   - Les Titres de questions (s'il y en a) doivent commencer par un chiffre ou être en majuscules pour les sections principales.
   - Sous chaque idée principale ou question, tu dois utiliser une liste à puces avec EXACTEMENT ces trois catégories (en gras) :
     * **Réponses (Informations Clés)** : Trouve la réponse directe, exacte et doctrinale. TOUTE CETTE RÉPONSE DOIT ÊTRE FORMATÉE EN ITALIQUE (*texte en italique*).
     * **Commentaires** : Explique ou développe l'idée avec des mots simples pour qu'elle soit facile à exprimer ou à partager à l'oral.
     * **Applications** : Explique concrètement comment cette vérité ou cette réponse change notre vie quotidienne, notre façon de penser ou notre confiance en Jéhovah.
7. Utilise le Gras (**Texte**) pour faire ressortir les mots importants à l'intérieur des phrases.

Format Markdown strict requis.`;
    }
    
    prompt += `\n\nIMPORTANT : À la toute fin de ta réponse, ajoute cette ligne exacte :\n${diagnostic}`;

    // Stream Generation
    const config = withSearch ? { tools: [{ googleSearch: {} }] } : {};
    
    
    const stream = await withRetryAndFallback(
      () => ai.models.generateContentStream({
        model: 'gemini-pro-latest',
        contents: prompt,
        config
      }),
      () => ai.models.generateContentStream({
        model: 'gemini-flash-latest',
        contents: prompt,
        config
      })
    );

    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
res.setHeader('Transfer-Encoding', 'chunked');
try {
  for await (const chunk of stream) {
    const text = chunk.text;
    if (text) {
      res.write(text);
    }
  }
  res.end();
} catch (e) {
  console.error("Stream error:", e);
  res.end();
}

  } catch (error) {
    console.warn('API Error encountered (handled):', error?.message || error);
    const errorStr = String(error?.message || error);
    let errorMessage = "Désolé, je n'ai pas pu récupérer cette information, veuillez réessayer. " + errorStr;
    if (errorStr.includes('429') || errorStr.includes('RESOURCE_EXHAUSTED') || errorStr.includes('Too Many Requests') || errorStr.includes('exceeded your current quota')) {
        errorMessage = "⚠️ Quota dépassé : Vous avez atteint la limite de l'API. Veuillez vérifier votre plan ou réessayer plus tard.";
    } else if (errorStr.includes('503') || errorStr.includes('UNAVAILABLE') || errorStr.includes('high demand')) {
        errorMessage = "⚠️ Surcharge : L'IA est actuellement très sollicitée. Veuillez patienter et réessayer dans quelques instants.";
    }
    
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
res.write(errorMessage);
res.end();

  }
}
