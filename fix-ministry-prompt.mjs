import fs from 'fs';
let content = fs.readFileSync('api/generate-content.js', 'utf8');

const regex = /INSTRUCTIONS CRUCIALES POUR LE FORMAT DU CAHIER DE RÉUNION :[\s\S]*?RÈGLE D'OR : Le résultat final doit ressembler EXACTEMENT à la structure du cahier, section par section\. NE FAIS PAS un résumé générique\. NE DÉVIE PAS de ce format\./;

const newPrompt = `INSTRUCTIONS CRUCIALES POUR LE FORMAT DU CAHIER DE RÉUNION :
Tu dois ABSOLUMENT respecter et calquer l'architecture du programme qui t'est fourni dans "Contenu source".
Analyse le "Contenu source" et repère les 3 grandes sections principales.
Tu dois TOUJOURS structurer ta réponse en Markdown avec les 3 sections suivantes exactes :

## 1. JOYAUX DE LA PAROLE DE DIEU
(Rédige ici le contenu de la première partie, avec des sous-titres ### pour chaque numéro/titre de l'exercice)

## 2. APPLIQUE-TOI AU MINISTÈRE
(Rédige ici le contenu de la deuxième partie, avec des sous-titres ### pour chaque numéro/titre de l'exercice)

## 3. VIE CHRÉTIENNE
(Rédige ici le contenu de la troisième partie, avec des sous-titres ### pour chaque numéro/titre de l'exercice)

Exemple de sous-parties (adapte les numéros et titres EXACTEMENT selon le "Contenu source") :
### 1. Titre du discours
...
### 2. Perles spirituelles
...
### 3. Lecture de la Bible
...

RÈGLE D'OR : Le résultat final doit ressembler EXACTEMENT à la structure du cahier, section par section. NE FAIS PAS un résumé générique. NE DÉVIE PAS de ce format.`;

content = content.replace(regex, newPrompt);
fs.writeFileSync('api/generate-content.js', content);
