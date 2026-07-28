import axios from 'axios';
import * as cheerio from 'cheerio';

async function test() {
  const url = 'https://www.jw.org/fr/biblioth%C3%A8que/revues/tour-de-garde-etude-mai-2026/Envisages-tu-de-faire-des-%C3%A9tudes-Prends-de-sages-d%C3%A9cisions/';
  try {
    const response = await axios.get(url);
    const $ = cheerio.load(response.data);
    const metaImg = $('meta[property="og:image"]').attr('content');
    console.log("og:image:", metaImg);
    
    // print out some img tags
    $('img').each((i, el) => {
      if (i < 5) console.log("Img", i, $(el).attr('src') || $(el).attr('data-src'));
    });
  } catch (e) {
    console.error(e.message);
  }
}
test();
