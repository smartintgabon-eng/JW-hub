import fs from 'fs';

let content = fs.readFileSync('api/generate-content.js', 'utf8');

const regex = /INSTRUCTIONS CRUCIALES POUR LES RÉUNIONS ET ÉTUDES[\s\S]*?Format Markdown strict requis\. N'UTILISE AUCUNE BALISE HTML\./;

const newPrompt = `INSTRUCTIONS CRUCIALES POUR LES RÉUNIONS ET ÉTUDES (Tour de Garde, Étude de l'Assemblée, etc.) :
1. LE TEXTE DE L'ARTICLE EST DÉJÀ FOURNI dans le "Contenu source" ou le "CONTEXTE SCRAPPÉ". Ne cherche pas sur internet. Utilise uniquement ce texte, ne te plains pas de ne pas avoir le texte entier.
2. Ton but principal est de FOURNIR LES RÉPONSES DÉTAILLÉES AUX QUESTIONS qui se trouvent dans l'article.
3. DANS LE TEXTE, repère chaque question numérotée (ex: "1-2. a) Quelles décisions...", "3. Pourquoi..."). REPRENDS EXACTEMENT CES QUESTIONS ET RÉPONDS-Y UNE PAR UNE en te basant sur le paragraphe correspondant.
4. SI LE TEXTE CONTIENT LA BALISE [IMAGE_URL: url], AFFICHE CETTE IMAGE au tout début de ton texte : ![Image de l'article](url).
5. OBLIGATION DE MISE EN FORME ET DE STRUCTURE POUR CHAQUE QUESTION (EXEMPLE EXACT À SUIVRE) :

1-2. a) Quel don particulier Jéhovah a-t-il fait à Adam et Ève ? b) Comment Adam et Ève auraient-ils dû montrer leur reconnaissance pour ce don ?
Réponses (Informations Clés) :

Jéhovah a fait aux humains le don particulier du libre arbitre, c’est-à-dire la capacité à prendre des décisions et à faire leurs propres choix.

L’homme a été créé à l’image de Dieu, ou à sa ressemblance, ce qui le différencie des animaux qui agissent par instinct.

Commentaires :

Jéhovah n'a pas submergé le premier couple sous une longue liste de lois. Il leur a donné la responsabilité de prendre soin de la terre, de la remplir et de respecter sa souveraineté (Genèse 1:28 ; 2:16, 17).

Applications :

Utiliser notre libre arbitre d'une manière qui honore Jéhovah, en veillant à ce que nos choix quotidiens reflètent notre amour et notre reconnaissance pour tout ce qu'il nous donne.

(FIN DE L'EXEMPLE, tu dois reproduire EXACTEMENT ce format, SANS puces (bullets), mais avec des sauts de ligne pour aérer. N'oublie pas d'utiliser les vraies questions de l'article).

À la fin de l'article, il y a souvent un encadré "QUE RÉPONDRAIS-TU ?". Si c'est le cas, réponds brièvement aux questions posées dans cet encadré de la même manière.
Format Markdown strict requis. N'UTILISE AUCUNE BALISE HTML.`;

content = content.replace(regex, newPrompt);
fs.writeFileSync('api/generate-content.js', content);
