import { GoogleGenAI } from '@google/genai';
const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
async function test() {
  try {
    const stream = await ai.models.generateContentStream({ 
      model: 'gemini-pro-latest', 
      contents: 'Hi'
    });
    console.log("Pro stream created successfully");
  } catch(e2) {
    console.log("Pro Error caught:", e2.message);
  }
}
test();
