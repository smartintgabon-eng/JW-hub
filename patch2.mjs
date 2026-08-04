import fs from 'fs';
let content = fs.readFileSync('api/generate-content.js', 'utf8');

const targetCode = `    // Stream Generation
    const config = { tools: [{ googleSearch: {} }] };
        
    const stream = await withRetryAndFallback(
      () => ai.models.generateContentStream({
        model: 'gemini-2.5-flash',
        contents: prompt,
        config
      }),
      () => ai.models.generateContentStream({
        model: 'gemini-2.5-flash',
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
}`;

const replacementCode = `    const config = { tools: [{ googleSearch: {} }] };
        
    // Étape 1 : Génération du brouillon (Recherche + Première analyse)
    const initialResponse = await withRetryAndFallback(
      () => ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: prompt,
        config
      }),
      () => ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: prompt,
        config
      })
    );

    const draftContent = initialResponse.text;

    // Étape 2 : Vérification et Mise en forme finale (Streaming vers l'utilisateur)
    const verificationPrompt = \`Tu es une IA de vérification et de mise en forme experte. Ton rôle est de corriger, améliorer et formater le brouillon généré par une première IA.

CONTENU SOURCE ORIGINAL :
"\${contentString}"
\${scrapedContent ? \`\\nCONTEXTE SCRAPPÉ : "\${scrapedContent}"\\n\` : ''}

BROUILLON À VÉRIFIER ET À FORMATER :
"\${draftContent}"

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
\${diagnostic}\`;

    const stream = await withRetryAndFallback(
      () => ai.models.generateContentStream({
        model: 'gemini-2.5-flash',
        contents: verificationPrompt,
        config: { temperature: 0.2 } // Faible température pour plus de précision et moins d'hallucinations
      }),
      () => ai.models.generateContentStream({
        model: 'gemini-2.5-flash',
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
  console.error("Stream error:", e);
  res.end();
}`;

content = content.replace(targetCode, replacementCode);

fs.writeFileSync('api/generate-content.js', content);
console.log('Two-step AI verification workflow implemented.');
