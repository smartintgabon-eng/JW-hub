export const maxDuration = 60;
import { GoogleGenAI } from '@google/genai';
import { kv } from '@vercel/kv';
import * as cheerio from 'cheerio';
import axios from 'axios';
import axiosRetryPkg from 'axios-retry';
const axiosRetry = (typeof axiosRetryPkg === 'function') ? axiosRetryPkg : axiosRetryPkg.default;
import { convert } from 'html-to-text';

axiosRetry(axios, { retries: 3, retryDelay: axiosRetry.exponentialDelay });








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

const scraperAxios = axios.create({
  timeout: 45000,
});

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

  let isConfirmMode = false;
  try {
    const body = req.body || {};
    let { questionOrSubject, settings, confirmMode, contentOptions, part } = body;
    if (confirmMode) isConfirmMode = true;

    if (!questionOrSubject && !confirmMode) {
      return res.status(400).json({ message: 'Question or subject is required.' });
    }

    const ai = getAiClient();
    const userLanguage = settings?.language || 'fr';
    const today = new Date().toLocaleDateString(userLanguage, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
    let themeTitle = questionOrSubject || "Recherche";
    if (themeTitle.startsWith('http')) {
        themeTitle = "Recherche d'article";
    }
    let diagnostic = "Diagnostic : [Recherche]";
    let scrapedContent = "";
    let articleUrl = "";
    let metadata = {};

    // Check if input is a direct URL
    const isDirectUrl = questionOrSubject && (questionOrSubject.match(/^https?:\/\//) || questionOrSubject.trim().startsWith("jw.org") || questionOrSubject.trim().startsWith("wol.jw.org"));
    if (isDirectUrl && !questionOrSubject.startsWith("http")) {
      questionOrSubject = "https://" + questionOrSubject.trim();
    }

    // --- PHASE 1: GROUNDING (Parallel Search via Google Search ONLY) ---
    try {
      let urlsToScrape = [];
      const groundingCacheKey = `grounding:${questionOrSubject}:${userLanguage}`;

      if (isDirectUrl) {
        urlsToScrape = [questionOrSubject.trim()];
        diagnostic = "Diagnostic : [Lien Direct + Scraping]";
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
            console.log("KV Cache read error:", e);
          }
        }

        // 2. If no cached URLs, perform the Google Search
        if (urlsToScrape.length === 0) {
          // Parallel search strictly on wol.jw.org and jw.org using Gemini's Google Search tool
          const searchPromptWol = `Recherche sur Google l'article le plus pertinent (utilise \"site:wol.jw.org\") pour le sujet : \"${questionOrSubject}\" en langue \"${userLanguage}\".`;
          const searchPromptJw = `Recherche sur Google l'article le plus pertinent (utilise \"site:jw.org\") pour le sujet : \"${questionOrSubject}\" en langue \"${userLanguage}\".`;
          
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

      articleUrl = urlsToScrape[0] || "";

      if (urlsToScrape.length > 0) {
        // --- PHASE 2: SCRAPING (25s Timeout) ---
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
              if (!extractedTitle) extractedTitle = meta.title || $('title').text() || "";
              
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
          return [];
        });
        
        const validResults = Array.isArray(results) ? results.filter(t => t && t.text && t.text.length > 0) : [];
        
        if (validResults.length > 0) {
          scrapedContent = validResults.map(t => t.text).join('\n\n---\n\n').substring(0, 300000);
          const firstValid = validResults.find(t => t.imageUrl || t.title);
          if (firstValid) {
            metadata = firstValid;
            if (firstValid.title) themeTitle = firstValid.title;
            if (firstValid.imageUrl) {
              scrapedContent += `\n\n[IMAGE_URL: ${firstValid.imageUrl}]`;
            }
          }
          if (!isDirectUrl) diagnostic = `Diagnostic : [Grounding + Scraping]`;
        } else {
          diagnostic = `Diagnostic : [Recherche]`;
        }
      } else {
        diagnostic = `Diagnostic : [Recherche]`;
      }

    } catch (e) {
      console.log("Grounding failed, falling back to Pure Intelligence:", e);
      diagnostic = `Diagnostic : [Recherche]`;
    }

    // Handle confirmMode (Preview)
    if (confirmMode) {
      const previewPrompt = `
      Génère un aperçu JSON détaillé pour l'article à l'URL "${articleUrl}" (ou basé sur la requête "${questionOrSubject}").
      Titre extrait : "${metadata.title || ''}"
      Description extraite : "${metadata.description || ''}"
      Contexte extrait : "${scrapedContent.substring(0, 4000)}..."
      Image URL trouvée par le scraper : "${metadata.imageUrl || ''}"
      
      INSTRUCTIONS :
      1. Identifie précisément l'image principale de l'article.
      2. Extrais le Thème exact.
      3. Identifie le Thème Principal ou la leçon centrale de l'article.
      4. Trouve le Verset Clé cité ou mis en avant.
      
      Renvoie un objet JSON avec :
      - previewTitle: Titre de l'article
      - previewSummary: Bref résumé (2 phrases max)
      - previewImage: L'URL de l'image (utilise EXACTEMENT l'"Image URL trouvée par le scraper" ci-dessus sans rajouter de texte autour)
      - previewInfos: Source ou date
      - theme: Le thème de l'article
      - mainTheme: Le thème principal ou la leçon centrale
      - keyVerse: Le verset clé PRINCIPAL mis en avant dans l'article (s'il n'y en a pas d'évident, cherche le verset thème ou le premier verset cité. ex: "Proverbes 14:15")
      - url: "${articleUrl}"
      
      Renvoie UNIQUEMENT du JSON valide.`;

      const config = { responseMimeType: 'application/json' };
      if (!scrapedContent) {
        // config.tools = [{ googleSearch: {} }]; // Tool use with a response mime type: application/json is unsupported
      }

      try {
        const result = await withRetryAndFallback(
          () => ai.models.generateContent({
            model: 'gemini-2.5-flash',
            contents: previewPrompt,
            config
          }),
              () => ai.models.generateContent({
            model: 'gemini-1.5-flash',
            contents: previewPrompt,
            config: { responseMimeType: 'application/json' }
          })
        );
        
        res.setHeader('Content-Type', 'application/json');

        try {
            let jsonOutput = JSON.parse(result.text.replace(/^\s*```json\s*/g, '').replace(/\s*```\s*$/g, '').trim());
            if (metadata.imageUrl && !jsonOutput.previewImage) {
                jsonOutput.previewImage = metadata.imageUrl;
            } else if (metadata.imageUrl && jsonOutput.previewImage && !jsonOutput.previewImage.startsWith('http')) {
                jsonOutput.previewImage = metadata.imageUrl;
            }
            return res.json(jsonOutput);
        } catch (parseError) {
            console.log("Failed to parse JSON from AI, returning raw or fallback:", parseError);
            return res.send(result.text);
        }

      } catch (e) {
        console.log("Preview generation failed, falling back to scraped metadata:", e);
        const fallbackJson = {
          previewTitle: metadata.title || "Article trouvé",
          previewSummary: metadata.description || "L'article est prêt pour l'analyse.",
          previewImage: metadata.imageUrl || "",
          previewInfos: "Source extraite",
          url: articleUrl
        };
        return res.json(fallbackJson);
      }
    }

    // --- PHASE 3: GENERATION ---
    let contentInclusionInstructions = "";
    if (contentOptions) {
      if (contentOptions.includeArticles) contentInclusionInstructions += "Include references to other relevant articles from jw.org or wol.jw.org.\n";
      if (contentOptions.includeImages) contentInclusionInstructions += "Describe relevant images or visual aids that could be used.\n";
      if (contentOptions.includeVideos) contentInclusionInstructions += "Suggest relevant videos from jw.org.\n";
      contentInclusionInstructions += "Include key Bible verses (NWT) - this is MANDATORY.\n";
    }

    const prompt = `
    Question/Sujet : "${questionOrSubject}"
    Langue : ${userLanguage}
    ${part && part !== 'tout' ? `SECTION SPÉCIFIQUE : ${part.replace(/_/g, ' ')}` : ""}
    
    CONTEXTE PRINCIPAL (SCRAPPÉ) :
    "${scrapedContent}"
    
    INSTRUCTIONS :
    1. Utilise PRINCIPALEMENT le contexte scrappé ci-dessus pour générer ta réponse.
    2. N'inclus aucune phrase d'introduction ou de métadiscours. Donne directement les réponses.
    3. Si le contexte est vide, ignore le scraping et utilise UNIQUEMENT le contenu brut fourni par la recherche Google (Grounding).
    4. OBLIGATOIRE : Commence TOUJOURS ta réponse par un UNIQUE grand titre (H1) reprenant le thème exact : "# ${themeTitle}", suivi immédiatement sur la ligne suivante de la date du jour en italique : "*${today}*". N'écris ce titre et cette date qu'UNE SEULE FOIS au tout début.
    5. SI LE TEXTE SCRAPPÉ CONTIENT LA BALISE [IMAGE_URL: url], TU DOIS ABSOLUMENT AFFICHER CETTE IMAGE au tout début de ton texte (juste après la date) en utilisant le Markdown : ![Image de l'article](url).
        
    ${contentInclusionInstructions}
    
    ATTENTION AUX QUESTIONS : S'il y a des questions dans le texte (soit entre les paragraphes comme pour la Tour de Garde ou l'étude biblique de l'assemblée, soit à la fin), TU DOIS LES TROUVER ET Y RÉPONDRE spécifiquement.

    Structure et Mise en forme de la réponse (OBLIGATOIRE) :
    1. Introduction directe.
    2. Pour chaque point clé ou question abordée, utilise une structure avec ces trois catégories exactes :
       - **Réponses (Informations Clés)** : [La réponse doctrinale et directe. TOUT CE TEXTE DOIT ÊTRE EN ITALIQUE].
       - **Commentaires** : [Explication simple pour l'oral].
       - **Applications** : [Application concrète au quotidien].
    3. Utilise le gras (**texte**) pour faire ressortir les mots importants dans tes phrases.
    4. Conclusion pratique.
    5. SOURCES : Liste les liens utilisés.
    
    Formatte en Markdown strict.
    
    IMPORTANT : À la toute fin de ta réponse, ajoute cette ligne exacte :
    ${diagnostic}`;

    // Stream Generation
    const config = (!scrapedContent) ? { tools: [{ googleSearch: {} }] } : {};
    const stream = await withRetryAndFallback(
      () => ai.models.generateContentStream({
        model: 'gemini-2.5-flash',
        contents: prompt,
        config
      }),
              () => ai.models.generateContentStream({
            model: 'gemini-1.5-flash',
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
      console.log("Stream error:", e);
      res.end();
    }
  } catch (error) {
    console.log('API Error encountered (handled):', error?.message || error);
    
    // Fallback message requested by user
    let errorMessage = "Désolé, je n'ai pas pu récupérer cette information, veuillez réessayer.";
    
    const errorStr = String(error?.message || error);
    if (errorStr.includes('429') || errorStr.includes('RESOURCE_EXHAUSTED') || errorStr.includes('Too Many Requests') || errorStr.includes('exceeded your current quota')) {
        errorMessage = "QUOTA ERROR: " + errorStr;
    } else if (errorStr.includes('503') || errorStr.includes('UNAVAILABLE') || errorStr.includes('high demand')) {
        errorMessage = "⚠️ Surcharge : L'IA est actuellement très sollicitée. Veuillez patienter et réessayer dans quelques instants.";
    }
    
    // If it's a JSON request (like confirmMode), return JSON
    if (isConfirmMode) {
      return res.status(200).json({ message: errorMessage });
    }

    // Otherwise return a stream with the error message so the UI displays it gracefully
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
res.write(errorMessage);
res.end();
  }
}
