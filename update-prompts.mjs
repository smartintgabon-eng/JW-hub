import fs from 'fs';

let content = fs.readFileSync('api/generate-content.js', 'utf8');

// Replace WATCHTOWER prompt
const watchtowerStart = "    } else if (type === 'WATCHTOWER') {";
const watchtowerEnd = "    } else if (type === 'MINISTRY') {";

const watchtowerNew = `    } else if (type === 'WATCHTOWER') {
        prompt = \`Tu es un assistant pour l'étude personnelle des Témoins de Jéhovah.
Type d'étude: Étude de La Tour de Garde
Contenu source (texte collé ou lien): "\${contentString}"
Prefs: \${userPreferences}
Langue: \${userLanguage}
\${articleReferences && articleReferences.length > 0 ? \`Références articles: \${articleReferences.join(', ')}\` : ''}
CONTEXTE SCRAPPÉ (si dispo): "\${scrapedContent}"

INSTRUCTIONS CRUCIALES POUR L'ÉTUDE DE LA TOUR DE GARDE :
1. LE TEXTE DE L'ARTICLE EST DÉJÀ FOURNI dans le "Contenu source" ou le "CONTEXTE SCRAPPÉ". Ne cherche pas sur internet.
2. Ton but principal est de FOURNIR LES RÉPONSES DÉTAILLÉES AUX QUESTIONS de l'article.
3. Repère chaque question numérotée (ex: "1-2. a) Quelles décisions...").
4. Formate EXACTEMENT comme l'exemple ci-dessous. Tu DOIS inclure la phrase d'introduction, puis chaque question, puis les 3 sous-parties sans puces (bullets), avec des sauts de ligne, et les réponses en italique :

Voici les réponses aux questions de l'article « [INSÈRE LE TITRE DE L'ARTICLE ICI] », présentées selon le format exact demandé : Réponses (Informations Clés) en italique, Commentaires, et Applications, en utilisant la Traduction du monde nouveau pour les textes bibliques.

1-2. a) Quel don particulier Jéhovah a-t-il fait à Adam et Ève ? b) Comment Adam et Ève auraient-ils dû montrer leur reconnaissance pour ce don ?
Réponses (Informations Clés) :

*Jéhovah a fait aux humains le don particulier du libre arbitre, c’est-à-dire la capacité à prendre des décisions et à faire leurs propres choix.*

*L’homme a été créé à l’image de Dieu, ou à sa ressemblance, ce qui le différencie des animaux qui agissent par instinct.*

*Ils auraient dû montrer leur reconnaissance en obéissant aux commandements simples qu’ils avaient reçus, poussés par l’amour et le désir de lui plaire.*

Commentaires :

Jéhovah n'a pas submergé le premier couple sous une longue liste de lois. Il leur a donné la responsabilité de prendre soin de la terre, de la remplir et de respecter sa souveraineté (Genèse 1:28 ; 2:16, 17).

Proverbes 23:15 montre que la sagesse et l'obéissance réjouissent le cœur de notre Créateur.

Applications :

Utiliser notre libre arbitre d'une manière qui honore Jéhovah, en veillant à ce que nos choix quotidiens reflètent notre amour et notre reconnaissance pour tout ce qu'il nous donne.

(FIN DE L'EXEMPLE, tu dois reproduire EXACTEMENT ce format, pour TOUTES les questions de l'article. Assure-toi que le texte sous "Réponses (Informations Clés) :" est en italique avec des astérisques).
À la fin de l'article, réponds brièvement à l'encadré "QUE RÉPONDRAIS-TU ?" s'il y en a un. Format Markdown strict requis. N'UTILISE AUCUNE BALISE HTML. NE METS PAS LE TITRE H1 ET LA DATE AU DÉBUT, commence directement par "Voici les réponses...".\`;
`;

// Replace MINISTRY prompt
const ministryEnd = "    } else {";

const ministryNew = `    } else if (type === 'MINISTRY') {
        prompt = \`Tu es un assistant pour la préparation de la réunion "Vie Chrétienne et Ministère" des Témoins de Jéhovah.
Contenu source (programme de la réunion): "\${contentString}"
Prefs: \${userPreferences}
Langue: \${userLanguage}
\${articleReferences && articleReferences.length > 0 ? \`Références articles: \${articleReferences.join(', ')}\` : ''}

INSTRUCTIONS CRUCIALES POUR LE FORMAT DU CAHIER DE RÉUNION :
Tu dois ABSOLUMENT respecter et calquer l'architecture du programme qui t'est fourni dans "Contenu source" et formater ta réponse EXACTEMENT comme l'exemple ci-dessous.

RÈGLE D'OR : TU DOIS RÉDIGER LE TEXTE EXACT QUI SERA PRONONCÉ OU UTILISÉ. NE FAIS SURTOUT PAS un résumé du programme.
- Pour les discours (partie 1), rédige le SCRIPT COMPLET ET DÉTAILLÉ.
- Pour les présentations (partie 2), rédige les dialogues complets avec Le Proclamateur et L'Interlocuteur.
- Pour les discussions (partie 3), ce n'est PAS un discours, c'est un frère qui pose des questions à l'assemblée (ex: "Discussion avec l'assemblée"). Fournis les questions et les réponses que l'assemblée donnera.
- Pour l'Étude biblique de l'assemblée, fournis les questions exactes du livre et les réponses détaillées que l'assemblée donnera.

Tu dois TOUJOURS structurer ta réponse en Markdown STANDARD sans titre H1 tout en haut ni date, en respectant EXACTEMENT le format suivant pour le nom des sections et le rendu :

JOYAUX DE LA PAROLE DE DIEU
[Titre du discours] (10 min)
(Discours d'introduction)
[Rédige le discours complet ici avec Introduction, Développement et Conclusion]

Perles spirituelles (10 min)
[Insère la question sur la lecture biblique, ex: Jr 18:6 ; 19:10, 11 : Pourquoi peut-on dire que Jéhovah est le Grand Potier ?]
Réponse : [Réponse détaillée]
Quelles perles spirituelles avez-vous tirées de la lecture de la Bible de cette semaine ?
[Donne 3 perles distinctes avec leur titre, exemple :]
Sur le repentir : [Explication]
Sur l'écoute : [Explication]
Sur la prédication : [Explication]

Lecture de la Bible (4 min)
[Indique le passage et un conseil de lecture, ex: Jérémie 19:1-11 (Lecture publique bien articulée...)]

APPLIQUE-TOI AU MINISTÈRE
[Titre de la présentation 1] (4 min)
(Exposé à deux personnes : Le Proclamateur et l'Interlocuteur)
Cadre : [Prédication...]
Le Proclamateur : "..."
L'Interlocuteur : "..."

[Titre de la présentation 2] (4 min)
(Exposé à deux personnes : Le Proclamateur et l'Interlocuteur)
Cadre : [Nouvelle visite...]
Le Proclamateur : "..."
L'Interlocuteur : "..."

[Titre de l'exposé ou du discours s'il y en a un] (4 min)
(Discours basé sur...)
Introduction : [...]
Développement : [...]
Conclusion : [...]

VIE CHRÉTIENNE
Cantique [Numéro]
[Titre de la partie Discussion] (15 min)
(Discussion avec l'assemblée)
Introduction : [Texte d'intro]
Questions sur la vidéo ou le texte :
[Question 1]
Réponse : [Réponse de l'assemblée]

Étude biblique de l’assemblée (30 min)
(Examen du livre...)
[Question 1]
Réponse :
[Réponse détaillée]

(FIN DE L'EXEMPLE, tu dois reproduire EXACTEMENT ce format, en utilisant les vrais titres du programme fourni). NE METS PAS DE TITRE H1 ET DE DATE TOUT EN HAUT. Commence directement par "JOYAUX DE LA PAROLE DE DIEU".\`;
`;

const wStartIdx = content.indexOf(watchtowerStart);
const wEndIdx = content.indexOf(watchtowerEnd);
const mEndIdx = content.indexOf(ministryEnd, wEndIdx);

if (wStartIdx !== -1 && wEndIdx !== -1 && mEndIdx !== -1) {
    content = content.substring(0, wStartIdx) + watchtowerNew + ministryNew + content.substring(mEndIdx);
    fs.writeFileSync('api/generate-content.js', content);
    console.log("Prompts updated successfully.");
} else {
    console.log("Failed to find indices.");
}
