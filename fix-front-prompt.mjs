import fs from 'fs';
let content = fs.readFileSync('src/services/geminiFrontend.ts', 'utf8');

content = content.replace(/} else if \(type === 'MINISTRY'\) \{[\s\S]*?\} else if \(type === 'PREDICATION'\) \{/, 
`} else if (type === 'MINISTRY') {
    prompt += \`
This is a Ministry Workbook meeting part (\${part || 'full'}). 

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
Ceci est une règle stricte : ne génère RIEN d'autre que cette structure.\`;
  } else if (type === 'PREDICATION') {`);

fs.writeFileSync('src/services/geminiFrontend.ts', content);
