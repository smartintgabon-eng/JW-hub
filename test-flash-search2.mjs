import { GoogleGenAI } from '@google/genai';
const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
async function test() {
  try {
    const stream = await ai.models.generateContentStream({ 
      model: 'gemini-flash-latest', 
      contents: 'Hi',
      config: { tools: [{ googleSearch: {} }] }
    });
    for await (const chunk of stream) {}
  } catch(e2) {
    console.log("Flash Error caught:", e2.message);
  }
}
test();
