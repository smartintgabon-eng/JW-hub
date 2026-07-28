import axios from 'axios';
import * as cheerio from 'cheerio';

async function test() {
  const url = 'https://www.jw.org/fr/biblioth%C3%A8que/revues/tour-de-garde-etude-mai-2026/Envisages-tu-de-faire-des-%C3%A9tudes-Prends-de-sages-d%C3%A9cisions/';
  try {
    const response = await axios.get(url);
    const html = response.data;
    const $ = cheerio.load(html);
    let articleContent = '';
    const jwContentNodes = $('#articleArticle, .syn-body');
    if (jwContentNodes.length > 0) {
        jwContentNodes.find('p').each((index, element) => {
            articleContent += $(element).text().trim() + '\n\n';
        });
    }
    console.log("Extracted content length:", articleContent.length);
    if (articleContent.length === 0) {
      console.log("Failed to extract using #articleArticle, .syn-body");
      // Let's print out what classes might contain the text
      console.log("Body classes:", $('body').attr('class'));
      console.log("Main classes:", $('main').attr('class'));
      console.log("Article classes:", $('article').attr('class'));
      console.log("Look for paragraphs:", $('article p').length);
    }
  } catch (e) {
    console.error(e.message);
  }
}
test();
