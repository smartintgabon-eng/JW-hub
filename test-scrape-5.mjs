import axios from 'axios';
import * as cheerio from 'cheerio';

async function test() {
  const url = 'https://www.jw.org/fr/biblioth%C3%A8que/revues/tour-de-garde-etude-mai-2026/Envisages-tu-de-faire-des-%C3%A9tudes-Prends-de-sages-d%C3%A9cisions/';
  try {
    const response = await axios.get(url);
    const html = response.data;
    const $ = cheerio.load(html);
    let articleContent = '';
    const jwContentNodes = $('.docSubContent, #article, main');
    if (jwContentNodes.length > 0) {
        jwContentNodes.first().find('p').each((index, element) => {
            articleContent += $(element).text().trim() + '\n\n';
        });
    }
    console.log("Extracted content length:", articleContent.length);
    console.log("Snippet:", articleContent.substring(0, 400));
  } catch (e) {
    console.error(e.message);
  }
}
test();
