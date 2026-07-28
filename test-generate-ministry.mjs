import axios from 'axios';
async function test() {
  try {
    const res = await axios.post('http://localhost:3000/api/generate-content', {
      type: 'MINISTRY',
      input: `JOYAUX DE LA PAROLE DE DIEU
La guérison spirituelle est toujours possible
(10 min)
Jéhovah a exhorté le peuple de Juda à abandonner ses mauvaises pratiques...
2. Perles spirituelles
(10 min)
Jr 18:6 ; 19:10, 11 : Pourquoi peut-on dire que Jéhovah est le Grand Potier ?`,
      settings: { language: 'fr' }
    }, { responseType: 'text' });
    console.log("Success! Length:", res.data?.length);
    console.log("Snippet:", res.data?.substring(0, 500));
  } catch (e) {
    console.log(e.message);
  }
}
test();
