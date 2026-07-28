import axios from 'axios';
async function test() {
  try {
    const res = await axios.post('http://localhost:3000/api/generate-content', {
      type: 'MINISTRY',
      input: `
20-26 juillet
1. JOYAUX DE LA PAROLE DE DIEU
Chant 5 Paroles d’introduction (1 min)
« Apprenons à bien nous conduire » (10 min)
Perles spirituelles (10 min)
Lecture de la Bible (4 min) : ( th leçon 5)
2. APPLIQUE-TOI AU MINISTÈRE
Vidéo de la première prise de contact (5 min) : ( th leçon 1)
Première prise de contact (3 min) : ( th leçon 2)
Nouvelle visite (5 min) : ( th leçon 16)
Cours biblique (5 min) : ( th leçon 12)
3. VIE CHRÉTIENNE
Chant 97
« Des parents qui aiment donnent le bon exemple » (15 min) : Discussion. ( lv chap. 14 par. 8-13)
Besoins de l’assemblée (5 min)
« Jéhovah donne le meilleur à ses serviteurs » (10 min) : Discussion. Par. 1-6. Vidéo. ( w20.08 p. 28-29 par. 1-6)
Étude biblique de l’assemblée (30 min) : ( rr chap. 19 par. 9-16 et encadré 19B)
Récapitulation et programme de la semaine prochaine (3 min) Chant 110`,
      settings: { language: 'fr' },
      themeTitle: "Cahier de Réunion"
    }, { responseType: 'text' });
    console.log("Snippet:", res.data);
  } catch (e) {
    console.log(e.message);
  }
}
test();
