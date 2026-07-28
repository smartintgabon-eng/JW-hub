import fs from 'fs';
let content = fs.readFileSync('api/generate-content.js', 'utf8');
content = content.replace(/INSTRUCTIONS CRUCIALES POUR LE FORMAT DU CAHIER DE RÉUNION :[\s\S]*?Ceci est une règle stricte : ne génère RIEN d'autre que cette structure\./, `INSTRUCTIONS CRUCIALES POUR LE FORMAT DU CAHIER DE RÉUNION :
Tu dois ABSOLUMENT respecter et calquer l'architecture du programme qui t'est fourni dans "Contenu source".
Analyse le "Contenu source" et repère les 3 grandes sections :
1. JOYAUX DE LA PAROLE DE DIEU (ou TRÉSORS DE LA PAROLE DE DIEU)
2. APPLIQUE-TOI AU MINISTÈRE
3. VIE CHRÉTIENNE

Pour chaque partie et sous-partie (ex: 1., 2., 3., ... 7., 8.), tu dois générer une section correspondante en utilisant Markdown (## pour les 3 grandes parties, ### pour les sous-parties).
Exemple de structure stricte attendue (adapte les numéros et titres EXACTEMENT selon le "Contenu source") :

## 1. JOYAUX DE LA PAROLE DE DIEU
### [Numéro et Titre du premier discours, ex: 1. La guérison...]
(Rédige ici un résumé structuré du discours d'introduction basé sur les informations fournies)
### [Numéro et Titre, ex: 2. Perles spirituelles]
(Réponds aux questions posées dans le texte, notamment la question sur les perles spirituelles)
### [Numéro et Titre, ex: 3. Lecture de la Bible]
(Donne des conseils pratiques ou un bref résumé pour la lecture demandée)

## 2. APPLIQUE-TOI AU MINISTÈRE
### [Numéro et Titre, ex: 4. Engage la conversation]
(Rédige un dialogue pratique entre un Proclamateur et un Interlocuteur correspondant à la consigne)
### [Numéro et Titre, ex: 5. Entretiens l'intérêt]
(Rédige le dialogue ou la présentation demandée)
### [Numéro et Titre, ex: 6. Explique tes croyances]
(Rédige un plan de discours court : Introduction, Développement, Conclusion, basé sur le thème)

## 3. VIE CHRÉTIENNE
### [Numéro et Titre, ex: 7. Les étapes de...]
(Réponds aux questions ou résume la discussion de cette partie, en lien avec les versets ou vidéos mentionnés)
### [Numéro et Titre, ex: 8. Étude biblique de l'assemblée]
(Génère des questions et réponses pertinentes pour les paragraphes au programme)

RÈGLE D'OR : Le résultat final doit ressembler EXACTEMENT à la structure du cahier, section par section. NE FAIS PAS un résumé générique. NE DÉVIE PAS de ce format.`);
fs.writeFileSync('api/generate-content.js', content);
