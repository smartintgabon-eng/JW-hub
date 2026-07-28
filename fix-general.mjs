import fs from 'fs';
let content = fs.readFileSync('api/generate-content.js', 'utf8');

content = content.replace("4. OBLIGATOIRE : Commence TOUJOURS ta réponse par un UNIQUE grand titre (H1) reprenant le thème exact : \"# ${finalThemeTitle}\", suivi immédiatement sur la ligne suivante de la date du jour en italique : \"*${today}*\". N'écris ce titre et cette date qu'UNE SEULE FOIS au tout début.\n6. ATTENTION AUX QUESTIONS :", "4. OBLIGATOIRE : Commence TOUJOURS ta réponse par un UNIQUE grand titre (H1) reprenant le thème exact : \"# ${finalThemeTitle}\", suivi immédiatement sur la ligne suivante de la date du jour en italique : \"*${today}*\". N'écris ce titre et cette date qu'UNE SEULE FOIS au tout début.\n5. SI LE TEXTE SCRAPPÉ CONTIENT LA BALISE [IMAGE_URL: url], TU DOIS ABSOLUMENT AFFICHER CETTE IMAGE au tout début de ton texte (juste après la date) en utilisant le Markdown : ![Image de l'article](url).\n6. ATTENTION AUX QUESTIONS :");

fs.writeFileSync('api/generate-content.js', content);
