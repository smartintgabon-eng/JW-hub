import fs from 'fs';
let content = fs.readFileSync('api/generate-content.js', 'utf8');

// Fix getAiClient
content = content.replace(/const candidates = \[\s*process\.env\.GEMINI_API_KEY,\s*process\.env\.VITE_GEMINI_API_KEY,\s*process\.env\.REACT_APP_GEMINI_API_KEY,\s*process\.env\.GOOGLE_API_KEY,\s*process\.env\.API_KEY\s*\];/, 
`const candidates = [
    process.env.VITE_GEMINI_API_KEY,
    process.env.VITE_GEMINI,
    process.env.GEMINI_API_KEY,
    process.env.REACT_APP_GEMINI_API_KEY,
    process.env.GOOGLE_API_KEY,
    process.env.API_KEY
  ];`);

// Split WATCHTOWER and MINISTRY
content = content.replace(/} else if \(type === 'WATCHTOWER' \|\| type === 'MINISTRY'\) \{[\s\S]*?Format Markdown strict requis pour la hiérarchie et la lisibilité\.`;/g, 
`} else if (type === 'WATCHTOWER') {
        prompt = \`OBLIGATOIRE : Commence TOUJOURS ta réponse par un UNIQUE grand titre (H1) reprenant le thème exact : "# \${finalThemeTitle}", suivi immédiatement sur la ligne suivante de la date du jour en italique : "*\${today}*". N'écris ce titre et cette date qu'UNE SEULE FOIS au tout début.

Tu es un assistant pour l'étude personnelle des Témoins de Jéhovah.
Type d'étude: Étude de La Tour de Garde
Contenu source (texte collé ou lien): "\${contentString}"
Prefs: \${userPreferences}
Langue: \${userLanguage}
\${articleReferences && articleReferences.length > 0 ? \`Références articles: \${articleReferences.join(', ')}\` : ''}
CONTEXTE SCRAPPÉ (si dispo): "\${scrapedContent}"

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
Format Markdown strict requis pour la hiérarchie et la lisibilité.\`;
    } else if (type === 'MINISTRY') {
        prompt = \`OBLIGATOIRE : Commence TOUJOURS ta réponse par un UNIQUE grand titre (H1) reprenant le thème exact : "# \${finalThemeTitle}", suivi immédiatement sur la ligne suivante de la date du jour en italique : "*\${today}*". N'écris ce titre et cette date qu'UNE SEULE FOIS au tout début.

Tu es un assistant pour la préparation de la réunion "Vie Chrétienne et Ministère" des Témoins de Jéhovah (Cahier de Réunion).
Contenu source (texte collé ou lien) contenant le programme de la réunion: "\${contentString}"
Prefs: \${userPreferences}
Langue: \${userLanguage}
\${articleReferences && articleReferences.length > 0 ? \`Références articles: \${articleReferences.join(', ')}\` : ''}
CONTEXTE SCRAPPÉ (si dispo): "\${scrapedContent}"

INSTRUCTIONS CRUCIALES POUR LE FORMAT DU CAHIER DE RÉUNION :
1. Tu DOIS structurer ta réponse en respectant strictement les 3 grandes rubriques de la réunion :
   - 1. JOYAUX DE LA PAROLE DE DIEU
   - 2. APPLIQUE-TOI AU MINISTÈRE
   - 3. VIE CHRÉTIENNE
2. Pour la partie "JOYAUX DE LA PAROLE DE DIEU" :
   - Fais un résumé pour le discours d'introduction (souvent le premier point de 10 min).
   - Pour les "Perles spirituelles", réponds à la question posée (souvent sur 2 versets) ET donne 2 à 3 autres perles tirées de la lecture de la Bible de la semaine (avec des leçons pratiques).
3. Pour la partie "APPLIQUE-TOI AU MINISTÈRE" :
   - Pour chaque intervention (Engage la conversation, Entretiens l'intérêt, etc.), rédige un EXEMPLE DE DIALOGUE (conversation) réaliste, simple et naturel entre un "Proclamateur" et un "Interlocuteur".
   - Si c'est un discours ("Explique tes croyances"), rédige un plan de discours avec Introduction, Développement et Conclusion.
4. Pour la partie "VIE CHRÉTIENNE" :
   - Pour l'Étude biblique de l'assemblée, fournis les réponses aux questions des paragraphes sous la forme :
     - **Réponse** : (la réponse tirée du paragraphe/verset)
     - (Et éventuellement des détails supplémentaires).
   - Pour les autres parties (vidéos, discussions), donne les idées principales à retenir ou les réponses aux questions suggérées.
5. SI LE TEXTE SCRAPPÉ CONTIENT LA BALISE [IMAGE_URL: url], affiche cette image au tout début de ton texte.
6. Ne génère que le contenu utile, pas de texte générique au début ou à la fin. Structure clairement chaque section avec des titres Markdown. Utilise le gras et les listes à puces pour que ce soit facile à lire lors de la préparation.
Format Markdown strict requis.\`;`);

fs.writeFileSync('api/generate-content.js', content);
