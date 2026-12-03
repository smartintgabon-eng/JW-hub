import {
  getAiClient,
  PRIMARY_FLASH_MODEL,
  FALLBACK_FLASH_MODEL,
  buildModelConfig,
  withRetryAndFallback,
} from './_lib/geminiClient.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ message: 'Method Not Allowed' });
  }

  try {
    const { colorName } = req.body || {};

    if (!colorName) {
      return res.status(400).json({ message: 'colorName is required' });
    }

    const ai = getAiClient();
    const prompt = `Donne-moi uniquement le code hexadécimal (format #RRGGBB) pour la couleur suivante : ${colorName}. Ne réponds rien d'autre, juste le code hexadécimal.`;

    const result = await withRetryAndFallback(
      () =>
        ai.models.generateContent({
          model: PRIMARY_FLASH_MODEL,
          contents: prompt,
          config: buildModelConfig(PRIMARY_FLASH_MODEL),
        }),
      () =>
        ai.models.generateContent({
          model: FALLBACK_FLASH_MODEL,
          contents: prompt,
          config: buildModelConfig(FALLBACK_FLASH_MODEL),
        })
    );

    const hex = result.text?.trim();
    return res.json({ hex });
  } catch (error) {
    console.warn('Color API Error:', error);
    return res.status(200).json({
      message: "Désolé, je n'ai pas pu récupérer cette information, veuillez réessayer.",
    });
  }
}
