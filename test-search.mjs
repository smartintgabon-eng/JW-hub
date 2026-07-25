import axios from 'axios';
async function run() {
  try {
    const res = await axios.post('http://localhost:3000/api/search-content', {
      questionOrSubject: "Que dit la bible sur les jeunes ?"
    });
    console.log(res.data);
  } catch (e) {
    console.error(e.response?.data || e.message);
  }
}
run();
