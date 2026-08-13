export const maxDuration = 60;
import { GoogleGenAI } from '@google/genai';
import { kv } from '@vercel/kv';
import * as cheerio from 'cheerio';
import axios from 'axios';
import axiosRetryPkg from 'axios-retry';
const axiosRetry = (typeof axiosRetryPkg === 'function') ? axiosRetryPkg : axiosRetryPkg.default;
import { convert } from 'html-to-text';

axiosRetry(axios, { retries: 3, retryDelay: axiosRetry.exponentialDelay });








const scraperAxios = axios.create({
  timeout: 45000,
  headers: {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36',
    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
    'Accept-Language': 'fr,fr-FR;q=0.8,en-US;q=0.5,en;q=0.3',
  }
});

// Helper for retrying Gemini calls with automatic model fallback on quota error
async function withRetryAndFallback(primaryFn, fallbackFn, retries = 4, delay = 2000) {
  try {
    return await primaryFn();
  } catch (error) {
    const errorStr = String(error?.message || error);
    const isQuotaExhausted = errorStr.includes('free_tier_requests') || errorStr.includes('limit: 20') || errorStr.includes('RequestsPerDay');
    const isRetryableError = !isQuotaExhausted && (errorStr.includes('503') || errorStr.includes('UNAVAILABLE') || errorStr.includes('high demand') || errorStr.includes('429') || errorStr.includes('RESOURCE_EXHAUSTED') || errorStr.includes('quota') || errorStr.includes('Too Many Requests'));
    
    if (isQuotaExhausted) {
        console.log("[Quota Exhausted] Daily limit reached. Skipping retries and going straight to fallback...");
    } else if (isRetryableError && retries > 0) {
      console.log(`[Rate Limit / Unavailable] Retrying... (${retries} attempts left)`, error?.message?.substring(0, 100));
      let currentDelay = delay;
      const retryMatch = errorStr.match(/retry in ([\d\.]+)s/i);
      if (retryMatch && retryMatch[1]) {
        currentDelay = Math.max(delay, (parseFloat(retryMatch[1]) + 1) * 1000);
      } else if (errorStr.includes('429') || errorStr.includes('RESOURCE_EXHAUSTED') || errorStr.includes('quota')) {
        currentDelay = Math.max(delay, 8000); // 8s default for rate limits
      }
      console.log(`Waiting ${currentDelay}ms before retry...`);
      await new Promise(resolve => setTimeout(resolve, currentDelay));
      return withRetryAndFallback(primaryFn, fallbackFn, retries - 1, currentDelay * 1.5);
    }
    
    // If retries exhausted, quota exhausted, or not retryable, try fallback
    if (fallbackFn) {
        console.log("[Fallback] Attempting fallback model...");
        try {
            return await fallbackFn();
        } catch (fbError) {
            console.log("Fallback also failed.");
        }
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
        let themeTitle = theme || (type === "MINISTRY" ? "Cahier de Réunion" : input || "Analyse");
    if (type === "MINISTRY" && !theme) { themeTitle = "Cahier de Réunion"; }

    const contentToAnalyze = manualText || input || text;
    const contentString = Array.isArray(contentToAnalyze) ? contentToAnalyze.join('\n') : contentToAnalyze;
    
    // Determine if we should use search/scraping
    const isManualText = !!manualText;
    const urlMatch = contentString && !isManualText ? contentString.match(/https?:\/\/[^\s]+/g) : null;
    const withSearch = !isManualText && (!!urlMatch || (contentOptions && contentOptions.includeArticles) || (articleReferences && articleReferences.length > 0));
    
    let diagnostic = isManualText ? "Diagnostic : [Analyse de texte manuel]" : "Diagnostic : [Recherche]";
    let scrapedContent = "";
    let finalThemeTitle = themeTitle || (type === "MINISTRY" ? "Cahier de Réunion" : "Analyse");
    if (finalThemeTitle.startsWith('http')) {
        finalThemeTitle = "Analyse de l'article";
    }

    // --- PHASE 1 & 2: GROUNDING + SCRAPING (If applicable) ---
    if (withSearch && !isInitialSearchForPreview) {
      try {
        let urlsToScrape = [];
        const groundingCacheKey = `grounding:${input || theme}:${userLanguage}`;

        if (urlMatch) {
            urlsToScrape.push(...urlMatch);
        }
        if (articleReferences && articleReferences.length > 0) {
            urlsToScrape.push(...articleReferences);
        }
        
        // Remove duplicates
        urlsToScrape = [...new Set(urlsToScrape)];
        
        if (urlsToScrape.length === 0) {
           // 1. Check if we already have the URLs cached for this exact query
           if (process.env.KV_REST_API_URL && process.env.KV_REST_API_TOKEN) {
             try {
               const cachedUrls = await kv.get(groundingCacheKey);
               if (cachedUrls && Array.isArray(cachedUrls) && cachedUrls.length > 0) {
                 urlsToScrape = cachedUrls;
                 diagnostic = "Diagnostic : [Grounding en Cache + Scraping]";
               }
             } catch (e) {
               console.log("KV Cache read error:", e);
             }
           }

           // 2. If no cached URLs, perform the Google Search
           if (urlsToScrape.length === 0) {
             // Parallel search strictly on wol.jw.org and jw.org using Gemini's Google Search tool
             const searchPromptWol = `Recherche sur Google l'article le plus pertinent (utilise \"site:wol.jw.org\") pour le sujet : \"${input || theme}\" en langue \"${userLanguage}\".`;
             const searchPromptJw = `Recherche sur Google l'article le plus pertinent (utilise \"site:jw.org\") pour le sujet : \"${input || theme}\" en langue \"${userLanguage}\".`;
             
             let wolResult = { status: 'rejected' };
          let jwResult = { status: 'rejected' };
          try {
             const wolRes = await withRetryAndFallback(
              () => ai.models.generateContent({ model: 'gemini-2.5-flash', contents: searchPromptWol, config: { tools: [{ googleSearch: {} }] } }),
              () => ai.models.generateContent({
            model: 'gemini-1.5-flash', contents: searchPromptWol, config: { tools: [{ googleSearch: {} }] } })
             );
             wolResult = { status: 'fulfilled', value: wolRes };
          } catch(e) { console.log(e); }
          
          try {
             const jwRes = await withRetryAndFallback(
              () => ai.models.generateContent({ model: 'gemini-2.5-flash', contents: searchPromptJw, config: { tools: [{ googleSearch: {} }] } }),
              () => ai.models.generateContent({
            model: 'gemini-1.5-flash', contents: searchPromptJw, config: { tools: [{ googleSearch: {} }] } })
             );
             jwResult = { status: 'fulfilled', value: jwRes };
          } catch(e) { console.log(e); }
            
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

             urlsToScrape = [...new Set([...wolUrls, ...jwUrls].filter(url => url && (url.includes('jw.org') || url.includes('wol.jw.org')) && !url.includes('/wol/h/') && !url.endsWith('jw.org') && !url.endsWith('jw.org/') && !url.includes('/rechercher/')))];
            
            // Cache the found URLs
            if (urlsToScrape.length > 0 && process.env.KV_REST_API_URL && process.env.KV_REST_API_TOKEN) {
              try {
                await kv.set(groundingCacheKey, urlsToScrape, { ex: 86400 * 7 }); // Cache for 7 days
              } catch (e) {
                console.log("KV Cache write error:", e);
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
                console.log("KV Cache read error:", e);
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
                 const $meta = cheerio.load(html);
                 const meta = {
                   title: $meta('meta[property="og:title"]').attr('content') || $meta('title').text(),
                   description: $meta('meta[property="og:description"]').attr('content') || $meta('meta[name="description"]').attr('content'),
                   image: $meta('meta[property="og:image"]').attr('content'),
                   url: url
                 };
                 
                 const $ = cheerio.load(html);
                 
                 // Extract title specifically for jw.org if possible
                 let extractedTitle = $('header h1').text().trim();
                 if (!extractedTitle) extractedTitle = meta.title || "";
                 // Some jw.org 404 pages have a generic title, don't use it if it contains "introuvable"
                 if (extractedTitle && !extractedTitle.toLowerCase().includes("introuvable")) {
                     finalThemeTitle = extractedTitle;
                 }
                 
                 // Targeted extraction for jw.org/wol.jw.org articles
                 $('script, style, nav, footer, header, aside, .navigation, .site-header, .site-footer, .advertisement, .share-options').remove();
                 
                 let articleContent = '';
                 const jwContentNodes = $('#articleArticle, .syn-body');
                 let subLinksText = '';
                 
                 if (jwContentNodes.length > 0) {
                     // Extraire les sous-liens pour le cahier de réunion et références
                     const subLinks = [];
                     jwContentNodes.find('a').each((i, el) => {
                         let href = $(el).attr('href');
                         if (href && (href.includes('/wol/') || href.includes('/jw/') || href.includes('/fr/'))) {
                             if (href.startsWith('/')) href = new URL(href, url).href;
                             if (href.split('#')[0] !== url.split('#')[0]) {
                                 subLinks.push(href);
                             }
                         }
                     });
                     
                     // Augmentation de la limite à 25 sous-liens pour assurer une capture complète
                     const isDeepScraping = body.contentOptions?.deepScraping || body.deepScraping || false;
                     const limit = isDeepScraping ? 25 : 5;
                     const uniqueSubLinks = [...new Set(subLinks)].slice(0, limit); 
                     
                     if (uniqueSubLinks.length > 0) {
                        try {
                            const subResults = [];
                            for (const subUrl of uniqueSubLinks) {
                                try {
                                    const res = await scraperAxios.get(subUrl, { timeout: 20000 });
                                    if (res.status === 200) {
                                        const $sub = cheerio.load(res.data);
                                        $sub('script, style, nav, footer, header, aside, .navigation').remove();
                                        const subNodes = $sub('#articleArticle, .syn-body, article, main');
                                        if (subNodes.length > 0) {
                                            let sText = convert(subNodes.html() || "", {
                                                wordwrap: false,
                                                selectors: [
                                                    { selector: 'img', format: 'skip' },
                                                    { selector: 'a', options: { ignoreHref: true } }
                                                ]
                                            });
                                            subResults.push(`\n\n--- DOCUMENT ASSOCIÉ / SOUS-LIEN : ${$sub('title').text()} ---\n${sText.trim()}`);
                                        }
                                    }
                                } catch (e) {
                                    console.log("Erreur sous-lien:", subUrl, e.message);
                                }
                                // Pause de 500ms entre chaque requête pour simuler un comportement humain et éviter le Rate Limiting
                                await new Promise(resolve => setTimeout(resolve, 500));
                            }
                            subLinksText = subResults.join('');
                        } catch(e) {
                            console.log("Erreur globale sous-liens:", e.message);
                        }
                     }

                     articleContent = convert(jwContentNodes.html() || "", {
                       wordwrap: false,
                       selectors: [
                         { selector: 'img', format: 'skip' },
                         { selector: 'a', options: { ignoreHref: true } }
                       ]
                     });
                 }
                 
                 let text = articleContent.trim();
                 if (subLinksText) {
                     text += "\n\n" + subLinksText;
                 }
                 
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
                   console.log("Media API fetch failed:", e.message);
                 }
                 
                 text += mediaLinks;
                 
                 const resultObj = { text, imageUrl: imageUrl, title: extractedTitle, description: meta.description || "" };
                 
                 // Cache the scraped text
                 if (text && process.env.KV_REST_API_URL && process.env.KV_REST_API_TOKEN) {
                   try {
                     await kv.set(scrapeCacheKey, resultObj, { ex: 86400 * 30 }); // Cache for 30 days
                   } catch (e) {
                     console.log("KV Cache write error:", e);
                   }
                 }
                 return resultObj;
               }
             } catch (e) {
               console.log(`Scraping failed for ${url}:`, e.message);
             }
             return { text: "", imageUrl: "", title: "", description: "" };
           });

           const results = await Promise.race([
             Promise.all(scrapePromises),
             new Promise((_, reject) => setTimeout(() => reject(new Error('Global Scraping Timeout')), 50000))
           ]).catch(err => {
             console.log("Scraping phase timed out or failed:", err.message);
             diagnostic += " (Timeout Scraping)";
             return [];
           });
           
           const validResults = Array.isArray(results) ? results.filter(t => t && t.text && t.text.length > 0) : [];
           
           if (validResults.length > 0) {
             scrapedContent = validResults.map(t => t.text).join('\n\n---\n\n').substring(0, 300000);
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
        }
      } catch (e) {
        console.log("Grounding failed, falling back to Pure Intelligence:", e);
        diagnostic = `Diagnostic : [Recherche]`;
      }
    }
    
    // Reconstruct the prompt logic briefly
    if (type === 'DISCOURS_THEME') {
        prompt = `Génère un thème de discours biblique accrocheur et profond basé sur les publications des Témoins de Jéhovah.
Critères : "${input || 'Aucun'}". Langue : ${userLanguage}. Court et percutant. Ne renvoie QUE le thème, sans aucun autre texte.`;
    } else if (type === 'DISCOURS') {
        prompt = `Orateur chrétien (TJ). Plan discours biblique.
Type: ${discoursType}, Thème: "${theme}", Durée: ${time}, Langue: ${userLanguage}.
Prefs: ${userPreferences}.
Inclure versets et articles.
CONTEXTE SCRAPPÉ (si dispo): "${scrapedContent}"
${contentOptions ? 'Utilise ce contexte pour enrichir le discours.' : ''}
${pointsToReinforce ? `Points à renforcer: ${pointsToReinforce}` : ''}
${strengths ? `Points forts: ${strengths}` : ''}
${encouragements ? `Encouragements: ${encouragements}` : ''}`;
    } else if (type === 'PREDICATION') {
        prompt = `Tu es un proclamateur chrétien (Témoin de Jéhovah) expérimenté.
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
                                                prompt = `Tu es un assistant pour l'étude personnelle des Témoins de Jéhovah.
Type d'étude: Étude de La Tour de Garde
Contenu source (texte collé ou lien): "${contentString}"
Prefs: ${userPreferences}
Langue: ${userLanguage}
${articleReferences && articleReferences.length > 0 ? 'Références articles: ' + articleReferences.join(', ') : ''}
CONTEXTE SCRAPPÉ (si dispo): "${scrapedContent}"

INSTRUCTIONS CRUCIALES POUR L'ÉTUDE DE LA TOUR DE GARDE :
1. LE TEXTE DE L'ARTICLE EST DÉJÀ FOURNI dans le "Contenu source" ou le "CONTEXTE SCRAPPÉ". Ne cherche pas sur internet.
2. Ton but principal est de FOURNIR LES RÉPONSES DÉTAILLÉES AUX QUESTIONS de l'article.
3. Repère chaque question numérotée.
4. Formate EXACTEMENT selon les règles de mise en page et de fond ci-dessous.

1. Le Type de Caractère (La Police et la Mise en forme) :
- L'italique (*Texte*) : Utilisé SYSTÉMATIQUEMENT pour TOUTES les réponses sous la catégorie "Réponses (Informations Clés)" et pour les réponses de la "Révision finale".
- Le Gras (**Texte**) : Utilisé pour faire ressortir les mots importants à l'intérieur des phrases (ex: **le Dieu de vérité**, **Créateur**, **entretient la vie**), ainsi que pour les titres des 3 catégories.

2. Le Style de Structure (La mise en page) :
- La mise en page repose sur une hiérarchie très claire avec des listes à puces imbriquées.
- Les Titres de questions : Commencent par un chiffre (ex: 1. Pourquoi...) ou sont en majuscules pour les sections principales.
- Les Puces principales (Ronds vides o) : Introduisent les trois catégories (ex: o **Réponses (Informations Clés) :**).
- Les Puces secondaires (imbriquées en dessous, avec un retrait et le tiret '-') : Pour lister les éléments précis sous chaque catégorie.

3. La Méthode d'Écriture (Le fond) - Pour chaque question, la méthode consiste à diviser l'analyse en trois piliers concrets :
- **Réponses (Informations Clés)** [En Italique] : Trouver la réponse directe, exacte et doctrinale à la question posée, souvent basée sur les versets ou le texte de l'article. (TOUT EN ITALIQUE, avec les mots importants en gras).
- **Commentaires** : Expliquer ou développer l'idée avec des mots simples pour qu'elle soit facile à exprimer ou à partager à l'oral (lors d'une réunion par exemple).
- **Applications** : Expliquer concrètement comment cette vérité ou cette réponse change notre vie quotidienne, notre façon de penser ou notre confiance en Jéhovah.

Voici le format EXACT attendu :

Voici les réponses aux questions de l'article « [INSÈRE LE TITRE DE L'ARTICLE ICI] ».

1-2. a) Quel don particulier Jéhovah a-t-il fait à Adam et Ève ? b) Comment Adam et Ève auraient-ils dû montrer leur reconnaissance ?
o **Réponses (Informations Clés) :**
  - *Jéhovah a fait aux humains le don particulier du **libre arbitre**, c’est-à-dire la capacité à **prendre des décisions**.*
  - *L’homme a été créé à l’**image de Dieu**, ce qui le différencie des animaux.*
  - *Ils auraient dû montrer leur reconnaissance en **obéissant aux commandements** simples, poussés par l’**amour**.*
o **Commentaires :**
  - Jéhovah n'a pas submergé le premier couple sous une longue liste de lois, il leur a donné des **responsabilités valorisantes** faciles à comprendre.
  - Notre **obéissance réjouit le cœur** de notre Créateur, c'est comme faire un cadeau à un ami.
o **Applications :**
  - Savoir que Jéhovah nous fait confiance change notre façon de penser : nous devons utiliser notre libre arbitre d'une manière qui **l'honore au quotidien**.
  - Nos **choix de tous les jours** renforcent notre confiance en Jéhovah et prouvent notre reconnaissance.

ATTENTION: TU DOIS RESPECTER CE FORMAT DES 3 PILIERS (Réponses, Commentaires, Applications) AVEC LA LETTRE "o" POUR TOUTES LES QUESTIONS SANS EXCEPTION.
À la fin de l'article, réponds brièvement à l'encadré "QUE RÉPONDRAIS-TU ?" (Révision finale) s'il y en a un. Ses réponses doivent être intégralement en italique avec des mots-clés en gras.
Format Markdown strict requis. N'UTILISE AUCUNE BALISE HTML. NE METS PAS LE TITRE H1 ET LA DATE AU DÉBUT.`;
    } else if (type === 'MINISTRY') {
                                                                                                prompt = `Tu es un assistant pour la préparation de la réunion "Vie Chrétienne et Ministère" des Témoins de Jéhovah.
Contenu source (programme de la réunion): "${contentString}"
Prefs: ${userPreferences}
Langue: ${userLanguage}
${articleReferences && articleReferences.length > 0 ? 'Références articles: ' + articleReferences.join(', ') : ''}
CONTEXTE SCRAPPÉ (si dispo): "${scrapedContent}"

INSTRUCTIONS CRUCIALES POUR LE CONTENU ET LA RECHERCHE :
1. Tu DOIS UTILISER ton outil de recherche Google (Google Search tool) pour trouver les réponses aux questions basées sur les publications (ex: "w07 15/3 11", "lmd", "wcg", etc.). Ajoute "site:wol.jw.org ou site:jw.org" dans tes recherches pour trouver les sources exactes.
2. Tu dois ABSOLUMENT te baser sur le "Contenu source" (le programme de la réunion) fourni. NE CRÉE PAS DE QUESTIONS OU DE SUJETS AU HASARD.
RÈGLE D'OR : TU DOIS RÉDIGER LE TEXTE EXACT QUI SERA PRONONCÉ OU UTILISÉ EN RESPECTANT SCRUPULEUSEMENT LE PROGRAMME. NE FAIS SURTOUT PAS un résumé. NE METS PAS LA DATE au début.

Tu DOIS traiter L'INTÉGRALITÉ des sections présentes dans le "Contenu source". Ne t'arrête surtout pas avant d'avoir traité toutes les parties (y compris APPLIQUE-TOI AU MINISTÈRE et VIE CHRÉTIENNE).

DIRECTIVES STRICTES DE FORMATAGE ET DE STRUCTURE (A RESPECTER POUR CHAQUE QUESTION SANS EXCEPTION) :
- Les TITRES DES 3 GRANDES SECTIONS PRINCIPALES de la réunion doivent être en MAJUSCULES (ex: JOYAUX DE LA PAROLE DE DIEU, APPLIQUE-TOI AU MINISTÈRE, VIE CHRÉTIENNE).
- AUCUN H1 (# Titre) ni de date au début. Commence directement par le premier grand titre en majuscules, comme "JOYAUX DE LA PAROLE DE DIEU".

POUR TOUTES LES QUESTIONS DE LA RÉUNION SANS EXCEPTION (Perles spirituelles, discussions de la partie Vie Chrétienne, Étude biblique de l'assemblée) :
TU AS L'INTERDICTION FORMELLE DE RÉPONDRE PAR UN SIMPLE "Réponse :". 
Chaque réponse à une question DOIT OBLIGATOIREMENT suivre ce Modèle à Trois Piliers, introduit par la lettre "o" :

o **Réponses (Informations Clés) :**
  - *[Le texte de la réponse doctrinale exacte ici, TOUT EN ITALIQUE. Mets les **mots-clés en gras** (le gras à l'intérieur de l'italique).*
o **Commentaires :**
  - [Explication avec des mots simples pour l'oral, sans italique.]
o **Applications :**
  - [Comment cette vérité change notre vie quotidienne, notre façon de penser, sans italique.]

Analyse chaque section du programme source et génère le contenu en suivant ces instructions de rédaction :

1. JOYAUX DE LA PAROLE DE DIEU :
   - Discours d'introduction : Rédige le SCRIPT COMPLET (Discours) basé sur le thème et les références bibliques donnés.
   - Perles spirituelles : Pour CHAQUE perle (celle du programme et les autres que tu ajoutes), TU DOIS UTILISER LE MODÈLE À TROIS PILIERS DÉCRIT CI-DESSUS.

2. APPLIQUE-TOI AU MINISTÈRE :
   - Pour CHAQUE partie (Engage la conversation, Entretiens l'intérêt, Discours, etc.), rédige les dialogues complets ou le script du discours en respectant EXACTEMENT le cadre (ex: De maison en maison) et le thème.

3. VIE CHRÉTIENNE :
   - Pour les discussions avec l'assemblée (ex: vidéos, articles, besoins de l'assemblée) : ATTENTION, ce ne sont PAS des discours ni un dialogue entre deux anciens. Il s'agit d'un frère qui s'adresse à toute l'assemblée de manière interactive et pédagogique. Adopte un ton pédagogique, chaleureux, encourageant et interactif adapté à un frère s'adressant à l'assemblée. Repère la ou les questions EXACTES posées dans le programme et fournis la réponse en UTILISANT OBLIGATOIREMENT LE MODÈLE À TROIS PILIERS DÉCRIT CI-DESSUS. Les commentaires et applications de ces questions doivent refléter cette interaction pédagogique avec l'assemblée.
   - Pour l'Étude biblique de l'assemblée : fournis les questions exactes du livre et les réponses détaillées en UTILISANT OBLIGATOIREMENT LE MODÈLE À TROIS PILIERS DÉCRIT CI-DESSUS POUR CHAQUE QUESTION.

EXEMPLE PARFAIT DU FORMAT EXIGÉ POUR CHAQUE QUESTION (à reproduire systématiquement) :
1. Pourquoi peut-on dire que Jéhovah est le Grand Potier ?
o **Réponses (Informations Clés) :**
  - *Jéhovah a l'**autorité absolue** sur ses créatures, tout comme le potier a le plein pouvoir sur l'argile.*
o **Commentaires :**
  - En fait, il façonne patiemment ceux qui acceptent de se laisser modeler par sa Parole.
o **Applications :**
  - Savoir cela renforce notre confiance en Jéhovah : nous devons rester souples et obéissants face à ses conseils.

Format Markdown strict requis. N'UTILISE AUCUNE BALISE HTML. NE METS PAS LA DATE. ASSURE-TOI QUE CHAQUE QUESTION UTILISE LE MODÈLE À TROIS PILIERS SANS EXCEPTION.`;
    } else {
                                                prompt = `Analyse et explication structurée.
Contenu: "${contentString}"
Prefs: ${userPreferences}
Langue: ${userLanguage}
CONTEXTE SCRAPPÉ (si dispo): "${scrapedContent}"

INSTRUCTIONS :
1. Utilise le contenu scrappé ci-dessus comme source principale.
2. N'inclus aucune phrase d'introduction. Ne montre pas ton processus de réflexion. NE METS PAS DE TITRE H1 ET DE DATE TOUT EN HAUT.
3. SI LE TEXTE CONTIENT LA BALISE [IMAGE_URL: url], AFFICHE CETTE IMAGE au début : ![Image de l'article](url).
4. ATTENTION AUX QUESTIONS : S'il y a des questions dans le texte, TU DOIS LES TROUVER ET Y RÉPONDRE spécifiquement.

1. Le Type de Caractère (La Police et la Mise en forme) :
- L'italique (*Texte*) : Utilisé SYSTÉMATIQUEMENT pour TOUTES les réponses sous la catégorie "Réponses (Informations Clés)".
- Le Gras (**Texte**) : Utilisé pour faire ressortir les mots importants à l'intérieur des phrases (ex: **le Dieu de vérité**, **Créateur**, **entretient la vie**), ainsi que pour les titres des catégories.

2. Le Style de Structure (La mise en page) :
- La mise en page repose sur une hiérarchie très claire avec des listes à puces imbriquées.
- Les Titres de questions : Commencent par un chiffre (ex: 1. Pourquoi... ou 3. Pourquoi...) ou en majuscules.
- Les Puces principales (Ronds vides o) : Introduisent les trois catégories (ex: o **Réponses (Informations Clés) :**).
- Les Puces secondaires (imbriquées en dessous, avec un retrait et le tiret '-') : Pour lister les éléments précis.

3. La Méthode d'Écriture (Le fond) - Pour chaque question ou idée, la méthode consiste à diviser l'analyse en trois piliers concrets :
- **Réponses (Informations Clés)** [En Italique] : Trouver la réponse directe, exacte et doctrinale à la question posée. (TOUT EN ITALIQUE, avec les mots importants en gras).
- **Commentaires** : Expliquer ou développer l'idée avec des mots simples pour qu'elle soit facile à exprimer ou à partager à l'oral.
- **Applications** : Expliquer concrètement comment cette vérité ou cette réponse change notre vie quotidienne, notre façon de penser ou notre confiance en Jéhovah.

Voici l'exemple de format attendu pour TOUTES LES QUESTIONS OU IDÉES :

1. Quel est le thème principal ?
o **Réponses (Informations Clés) :**
  - *La réponse **directe** et exacte, en italique.*
o **Commentaires :**
  - Expliquer ou développer l'idée avec des **mots simples**.
o **Applications :**
  - Expliquer concrètement comment cette vérité **change notre vie quotidienne**.

ATTENTION: TU DOIS RESPECTER CE FORMAT DES 3 PILIERS (Réponses, Commentaires, Applications) AVEC LA LETTRE "o" POUR TOUTES LES QUESTIONS SANS EXCEPTION.

Format Markdown strict requis. N'UTILISE AUCUNE BALISE HTML.`;
    }
    
    prompt += `\n\nIMPORTANT : À la toute fin de ta réponse, ajoute cette ligne exacte :\n${diagnostic}`;

    const config = { tools: [{ googleSearch: {} }] };
        
    // Étape 1 : Génération du brouillon (Recherche + Première analyse)
    const initialResponse = await withRetryAndFallback(
      () => ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: prompt,
        config
      }),
              () => ai.models.generateContent({
            model: 'gemini-1.5-flash',
        contents: prompt,
        config
      })
    );

    const draftContent = initialResponse.text;

    // Étape 2 : Vérification et Mise en forme finale (Streaming vers l'utilisateur)
    const verificationPrompt = `Tu es une IA de vérification et de mise en forme experte. Ton rôle est de corriger, améliorer et formater le brouillon généré par une première IA.

CONTENU SOURCE ORIGINAL :
"${contentString}"
${scrapedContent ? `\nCONTEXTE SCRAPPÉ : "${scrapedContent}"\n` : ''}

BROUILLON À VÉRIFIER ET À FORMATER :
"${draftContent}"

INSTRUCTIONS STRICTES :
1. VÉRIFICATION (Zéro Hallucination) : Vérifie scrupuleusement que le brouillon ne contient AUCUNE information fausse, inventée ou non présente dans les sources (Contenu source ou contexte scrappé). Corrige ou supprime toute affirmation douteuse. La priorité absolue est la fiabilité doctrinale et factuelle.
2. MISE EN FORME FINALE (Les 3 Piliers) : Applique strictement les règles de mise en forme demandées initialement.
   - Assure-toi que TOUTES les questions (sans aucune exception, que ce soit pour le Cahier de Réunion ou la Tour de Garde) utilisent le modèle à trois piliers EXACTEMENT sous cette forme :
o **Réponses (Informations Clés) :**
  - *[Texte exact de la réponse doctrinale ici, TOUT EN ITALIQUE. Mots importants en **gras**]*
o **Commentaires :**
  - [Explication simple avec tes propres mots, sans italique]
o **Applications :**
  - [Application concrète, sans italique]
   - Pour la section "VIE CHRÉTIENNE" du Cahier de Réunion, assure-toi que le ton adopté dans les commentaires/applications est pédagogique, chaleureux et interactif (comme un frère s'adressant à l'assemblée).
   - Utilise le format Markdown strict. Ne génère AUCUNE balise HTML.
3. NE METS PAS de phrase d'introduction ni de conclusion indiquant que tu es l'IA de vérification (comme "Voici le texte corrigé"). Renvoie UNIQUEMENT le texte final prêt à être affiché à l'utilisateur.

IMPORTANT : À la toute fin de ta réponse, ajoute cette ligne exacte :
${diagnostic}`;

    const stream = await withRetryAndFallback(
      () => ai.models.generateContentStream({
        model: 'gemini-2.5-flash',
        contents: verificationPrompt,
        config: { temperature: 0.2 } // Faible température pour plus de précision et moins d'hallucinations
      }),
              () => ai.models.generateContentStream({
            model: 'gemini-1.5-flash',
        contents: verificationPrompt,
        config: { temperature: 0.2 }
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
      console.log("Stream error:", e);
      res.end();
    }
  } catch (error) {
    console.log('API Error encountered (handled):', error?.message || error);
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
