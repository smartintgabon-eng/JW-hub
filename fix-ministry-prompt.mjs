import fs from 'fs';
let content = fs.readFileSync('api/generate-content.js', 'utf8');

const oldPrompt = `} else if (type === 'MINISTRY') {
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
Format Markdown strict requis.\`;`;

const newPrompt = `} else if (type === 'MINISTRY') {
        prompt = \`OBLIGATOIRE : Commence TOUJOURS ta réponse par un UNIQUE grand titre (H1) reprenant le thème exact : "# \${finalThemeTitle}", suivi immédiatement sur la ligne suivante de la date du jour en italique : "*\${today}*". N'écris ce titre et cette date qu'UNE SEULE FOIS au tout début.

Tu es un assistant pour la préparation de la réunion "Vie Chrétienne et Ministère" des Témoins de Jéhovah (Cahier de Réunion).
Contenu source (texte collé ou lien) contenant le programme de la réunion: "\${contentString}"
Prefs: \${userPreferences}
Langue: \${userLanguage}
\${articleReferences && articleReferences.length > 0 ? \`Références articles: \${articleReferences.join(', ')}\` : ''}
CONTEXTE SCRAPPÉ (si dispo): "\${scrapedContent}"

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
Ceci est une règle stricte : ne génère RIEN d'autre que cette structure.\`;`;

content = content.replace(oldPrompt, newPrompt);
// Fallback if previous strict replacement failed
if (content === fs.readFileSync('api/generate-content.js', 'utf8')) {
   // Try with regex
   content = content.replace(/\} else if \(type === 'MINISTRY'\) \{[\s\S]*?Format Markdown strict requis\.\\`;/, newPrompt);
}

fs.writeFileSync('api/generate-content.js', content);
