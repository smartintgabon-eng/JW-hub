import axios from 'axios';
async function test() {
  try {
    const res = await axios.post('http://localhost:3000/api/generate-content', {
      type: 'WATCHTOWER',
      input: `Envisages-tu de faire des études ? Prends de sages décisions !
« L’homme prudent surveille chacun de ses pas » (PROV. 14:15).
EN BREF
Nous verrons à quels éléments et à quels principes bibliques il nous faut réfléchir quand nous devons prendre des décisions concernant la question des études.
1-2. a) Quelles décisions les jeunes ont-ils à prendre ? b) Que désigne le terme « études » ? (voir la note « Pour bien comprendre »).
Tes réponses
 « QUEL métier aimerais-tu faire quand tu seras grand ? » Si tu es jeune, on t’a certainement posé cette question de nombreuses fois. Le service à plein temps est la plus belle carrière que tu puisses choisir. Mais il te faudra aussi gagner ta vie (2 Thess. 3:10). Sans doute que tu as déjà réfléchi au genre de métier que tu pourrais exercer plus tard.
2 Généralement guidés par leurs parents, certains jeunes choisissent de faire des études a après leur scolarité obligatoire pour trouver plus facilement un travail. Tu t’es peut-être demandé si tu dois faire des études et, si oui, lesquelles. Cet article mentionne des principes bibliques qui peuvent t’aider dans ta réflexion. Et une réflexion menée avec sagesse débouche sur de sages décisions. Même si cet article s’adresse principalement aux jeunes, il peut être utile à tout chrétien qui envisage de suivre une formation. Les principes cités peuvent aider les parents à guider leurs enfants.
DEVRAIS-TU FAIRE DES ÉTUDES ?
3. Pourquoi certains chrétiens envisagent-ils d’aller au-delà de la scolarité obligatoire ?
Ta réponse
3 Dans certains pays, il n’est pas nécessaire d’aller au-delà de la scolarité obligatoire pour être en mesure de gagner convenablement sa vie. Dans d’autres pays, une formation supplémentaire peut permettre à quelqu’un de trouver un emploi mieux payé ou d’avoir de meilleurs horaires de travail. Et une telle formation peut donner à un chrétien la possibilité de consacrer davantage de temps au ministère ou à d’autres activités spirituelles. Cela dit, faire des études va forcément exiger de lui des sacrifices et lui valoir des difficultés.`,
      settings: { language: 'fr' },
      themeTitle: "Envisages-tu de faire des études ?"
    }, { responseType: 'text' });
    console.log("Snippet:", res.data);
  } catch (e) {
    console.log(e.message);
  }
}
test();
