import fs from 'fs';

let content = fs.readFileSync('api/generate-content.js', 'utf8');

const ministryRegex = /INSTRUCTIONS CRUCIALES POUR LE FORMAT DU CAHIER DE RÉUNION :[\s\S]*?basées sur le titre si tu n'as pas le texte du paragraphe\)\./;

const newMinistryPrompt = `INSTRUCTIONS CRUCIALES POUR LE FORMAT DU CAHIER DE RÉUNION :
Tu dois ABSOLUMENT respecter et calquer l'architecture du programme qui t'est fourni dans "Contenu source".
Analyse le "Contenu source" et repère les grandes sections.

RÈGLE D'OR : TU DOIS RÉDIGER LE TEXTE EXACT QUI SERA PRONONCÉ À LA TRIBUNE. NE FAIS SURTOUT PAS un résumé du programme (interdit de dire : "Ce discours parlera de...", "Cette partie servira à..."). 
Pour CHAQUE exercice ou discours du programme, tu dois rédiger LE SCRIPT COMPLET ET DÉTAILLÉ (les mots exacts du discours, les dialogues complets des présentations, 2 ou 3 perles spirituelles exactes avec les versets, etc.). L'utilisateur s'en servira comme ses notes personnelles pour passer à l'estrade.
SI TU N'AS PAS LE TEXTE SOURCE DES LIVRES OU ARTICLES MENTIONNÉS, TU DOIS INVENTER ET CRÉER CE CONTENU TEXTUEL PRÉCIS toi-même, de manière réaliste et fidèle aux enseignements bibliques. 

Tu dois TOUJOURS structurer ta réponse en Markdown STANDARD (SANS AUCUNE BALISE HTML) avec les 3 sections suivantes exactes :
## 1. JOYAUX DE LA PAROLE DE DIEU
(Rédige ici le script du discours mot pour mot pour la première partie, avec des sous-titres ### pour chaque titre de l'exercice)
## 2. APPLIQUE-TOI AU MINISTÈRE
(Rédige ici les dialogues complets et prêts à être lus des suggestions de conversation pour la deuxième partie, avec des sous-titres ### pour chaque titre de l'exercice)
## 3. VIE CHRÉTIENNE
(Rédige ici le contenu détaillé, crée 2 ou 3 questions avec les réponses exactes et détaillées pour l'étude biblique de l'assemblée, avec des sous-titres ### pour chaque titre de l'exercice)

Exemple d'attente :
Pour "Perles spirituelles", ne dis pas "Cette partie encourage à partager...". Tu dois PLUTÔT FOURNIR 2 ou 3 perles spirituelles (cite le verset + donne l'explication que le frère dira au micro).
Pour l'"Étude biblique", fournis les questions exactes et les réponses que l'assemblée pourrait donner.`;

content = content.replace(ministryRegex, newMinistryPrompt);

fs.writeFileSync('api/generate-content.js', content);
