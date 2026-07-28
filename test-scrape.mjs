import axios from 'axios';
import * as cheerio from 'cheerio';

async function test() {
  const url = 'https://www.jw.org/fr/biblioth%C3%A8que/revues/tour-de-garde-etude-mai-2026/Envisages-tu-de-faire-des-%C3%A9tudes-Prends-de-sages-d%C3%A9cisions/';
  try {
    const response = await axios.get(url);
    const $ = cheerio.load(response.data);
    const jwContentNodes = $('#articleArticle, .syn-body, article');
    let content = '';
    jwContentNodes.find('p').each((index, element) => {
      content += $(element).text().trim() + '\n';
    });
    console.log("Scraped length:", content.length);
    console.log("Snippet:", content.substring(0, 500));
    
    // image
    const img = $('article, main, #article').find('img').first();
    console.log("Image src:", img.attr('src'));
    
    // figure image
    const figImg = $('figure img').first();
    console.log("Figure image src:", figImg.attr('src'));
  } catch (e) {
    console.error(e.message);
  }
}
test();
