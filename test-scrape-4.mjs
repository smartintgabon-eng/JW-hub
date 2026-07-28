import axios from 'axios';
import * as cheerio from 'cheerio';

async function test() {
  const url = 'https://www.jw.org/fr/biblioth%C3%A8que/revues/tour-de-garde-etude-mai-2026/Envisages-tu-de-faire-des-%C3%A9tudes-Prends-de-sages-d%C3%A9cisions/';
  try {
    const response = await axios.get(url);
    const html = response.data;
    const $ = cheerio.load(html);
    const jwContentNodes = $('#articleArticle, .syn-body');
    console.log("jwContentNodes length:", jwContentNodes.length);
    console.log("Paragraphs inside jwContentNodes:", jwContentNodes.find('p').length);
    
    // What if we just use article or .docSubContent?
    console.log("Paragraphs in .docSubContent:", $('.docSubContent p').length);
    console.log("Paragraphs in main:", $('main p').length);
    console.log("Paragraphs in #article:", $('#article p').length);
  } catch (e) {
    console.error(e.message);
  }
}
test();
