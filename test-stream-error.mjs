import { GoogleGenAI } from '@google/genai';
const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
async function test() {
  try {
    const stream = await ai.models.generateContentStream({ model: 'gemini-pro-latest', contents: 'Hi' });
    console.log("Stream created successfully");
  } catch (e) {
    console.log("Pro Error caught:", e.message.substring(0, 50));
    try {
      const stream2 = await ai.models.generateContentStream({ model: 'gemini-flash-latest', contents: 'Hi' });
      console.log("Flash stream created successfully");
      for await (const chunk of stream2) {
        console.log("Flash chunk:", chunk.text);
      }
    } catch(e2) {
      console.log("Flash Error caught:", e2.message);
    }
  }
}
test();
