import fs from 'fs';
let content = fs.readFileSync('api/generate-content.js', 'utf8');

const targetStr = `3. VIE CHRÉTIENNE :
   - Pour les discussions (ex: vidéos, articles, besoins de l'assemblée) : ATTENTION, ce ne sont PAS des discours entre deux anciens, mais plutôt un frère qui discute avec toute l'assemblée, ce qui explique les questions dans cette partie. Repère la ou les questions EXACTES posées dans le programme et fournis la réponse en UTILISANT OBLIGATOIREMENT LE MODÈLE À TROIS PILIERS DÉCRIT CI-DESSUS.
   - Pour l'Étude biblique de l'assemblée : fournis les questions exactes du livre et les réponses détaillées en UTILISANT OBLIGATOIREMENT LE MODÈLE À TROIS PILIERS DÉCRIT CI-DESSUS POUR CHAQUE QUESTION.`;

const replaceStr = `3. VIE CHRÉTIENNE :
   - Pour les discussions avec l'assemblée (ex: vidéos, articles, besoins de l'assemblée) : ATTENTION, ce ne sont PAS des discours ni un dialogue entre deux anciens. Il s'agit d'un frère qui s'adresse à toute l'assemblée de manière interactive et pédagogique. Adopte un ton pédagogique, chaleureux, encourageant et interactif adapté à un frère s'adressant à l'assemblée. Repère la ou les questions EXACTES posées dans le programme et fournis la réponse en UTILISANT OBLIGATOIREMENT LE MODÈLE À TROIS PILIERS DÉCRIT CI-DESSUS. Les commentaires et applications de ces questions doivent refléter cette interaction pédagogique avec l'assemblée.
   - Pour l'Étude biblique de l'assemblée : fournis les questions exactes du livre et les réponses détaillées en UTILISANT OBLIGATOIREMENT LE MODÈLE À TROIS PILIERS DÉCRIT CI-DESSUS POUR CHAQUE QUESTION.`;

content = content.replace(targetStr, replaceStr);

fs.writeFileSync('api/generate-content.js', content);
console.log('Ministry prompt updated for Vie Chrétienne discussion.');
