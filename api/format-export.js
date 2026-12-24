export const maxDuration = 60;
import sanitizeHtml from 'sanitize-html';
import {
  getAiClient,
  PRIMARY_FLASH_MODEL,
  FALLBACK_FLASH_MODEL,
  SECONDARY_FALLBACK_FLASH_MODEL,
  buildModelConfig,
  withRetryAndFallback,
  getSafeProxyHttpStatus,
  formatGeminiUserError,
} from './_lib/geminiClient.js';

const HEX_COLOR_RE = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;

function normalizeHexColor(input, fallback = '#4a70b5') {
  const val = String(input || '').trim();
  if (!HEX_COLOR_RE.test(val)) return fallback;
  if (val.length === 4) {
    return `#${val[1]}${val[1]}${val[2]}${val[2]}${val[3]}${val[3]}`.toLowerCase();
  }
  return val.toLowerCase();
}

function escapeHtmlText(text = '') {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeHref(rawUrl = '') {
  const trimmed = String(rawUrl || '').trim();
  return /^https?:\/\//i.test(trimmed) ? trimmed : '';
}

function renderInlineMarkdown(text = '', btnColor = '#4a70b5') {
  let s = escapeHtmlText(text);
  // Images
  s = s.replace(
    /!\[([^\]]*)\]\((https?:\/\/[^)\s]+)\)/gi,
    (_, alt, url) =>
      `<figure style="margin:16px 0;text-align:center;"><img src="${url}" alt="${alt}" style="max-width:100%;max-height:380px;border-radius:10px;border:1px solid #e4e4e7;display:block;margin:0 auto;" />${
        alt
          ? `<figcaption style="font-size:12px;color:#52525b;font-style:italic;margin-top:6px;">${alt}</figcaption>`
          : ''
      }</figure>`
  );
  // Links
  s = s.replace(
    /\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/gi,
    (_, label, url) =>
      `<a href="${url}" target="_blank" rel="noopener noreferrer" style="color:${btnColor};text-decoration:underline;">${label}</a>`
  );
  // Bold + italic
  s = s.replace(/\*\*\*([^*]+)\*\*\*/g, `<strong style="color:${btnColor};"><em>$1</em></strong>`);
  // Bold
  s = s.replace(/\*\*([^*]+)\*\*/g, `<strong style="color:${btnColor};">$1</strong>`);
  // Italic
  s = s.replace(/\*([^*]+)\*/g, '<em>$1</em>');
  // Inline code
  s = s.replace(/`([^`]+)`/g, '<code style="background:#f4f4f5;padding:1px 5px;border-radius:4px;font-size:0.9em;">$1</code>');
  return s;
}

function buildFallbackFormattedHtml({ title, typeLabel, date, content, btnColor }) {
  const lines = String(content || '').split('\n');
  const htmlParts = [
    `<div style="background:#ffffff;color:#18181b;font-family:Inter,Arial,Helvetica,sans-serif;line-height:1.65;">`,
    `<header style="border-bottom:3px solid ${btnColor};padding-bottom:14px;margin-bottom:22px;">`,
    typeLabel
      ? `<div style="display:inline-block;background:${btnColor};color:#ffffff;font-size:10px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;padding:4px 10px;border-radius:6px;margin-bottom:10px;">${escapeHtmlText(typeLabel)}</div>`
      : '',
    `<h1 style="margin:0 0 6px 0;font-size:26px;font-weight:800;color:${btnColor};line-height:1.2;">${escapeHtmlText(title)}</h1>`,
    date ? `<p style="margin:0;font-size:12px;color:#71717a;">${escapeHtmlText(date)}</p>` : '',
    `</header>`,
  ];

  let inUl = false;
  let inOl = false;
  let inTable = false;
  let tableHeaderDone = false;
  let blockquoteLines = [];

  const flushLists = () => {
    if (inUl) {
      htmlParts.push('</ul>');
      inUl = false;
    }
    if (inOl) {
      htmlParts.push('</ol>');
      inOl = false;
    }
  };

  const flushBlockquote = () => {
    if (blockquoteLines.length === 0) return;
    htmlParts.push(
      `<blockquote style="margin:14px 0;padding:12px 16px;background:#f8fafc;border-left:4px solid ${btnColor};border-radius:6px;color:#18181b;">${blockquoteLines
        .map((l) => `<p style="margin:4px 0;">${renderInlineMarkdown(l, btnColor)}</p>`)
        .join('')}</blockquote>`
    );
    blockquoteLines = [];
  };

  const flushTable = () => {
    if (!inTable) return;
    htmlParts.push('</tbody></table>');
    inTable = false;
    tableHeaderDone = false;
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      flushLists();
      flushBlockquote();
      flushTable();
      continue;
    }

    if (line.startsWith('> ')) {
      flushLists();
      flushTable();
      blockquoteLines.push(line.replace(/^>\s*/, ''));
      continue;
    } else {
      flushBlockquote();
    }

    if (line.startsWith('|') && line.endsWith('|')) {
      flushLists();
      if (/^\|[\s:|-]+\|$/.test(line)) {
        continue;
      }
      const cells = line
        .slice(1, -1)
        .split('|')
        .map((c) => c.trim());
      if (!inTable) {
        htmlParts.push(
          '<table style="width:100%;border-collapse:collapse;margin:14px 0;font-size:13px;">'
        );
        inTable = true;
        tableHeaderDone = false;
      }
      if (!tableHeaderDone) {
        htmlParts.push(
          `<thead><tr>${cells
            .map(
              (c) =>
                `<th style="background:${btnColor};color:#ffffff;text-align:left;padding:8px 10px;border:1px solid ${btnColor};font-weight:700;">${renderInlineMarkdown(c, '#ffffff')}</th>`
            )
            .join('')}</tr></thead><tbody>`
        );
        tableHeaderDone = true;
      } else {
        htmlParts.push(
          `<tr>${cells
            .map(
              (c) =>
                `<td style="padding:8px 10px;border:1px solid #e4e4e7;vertical-align:top;color:#18181b;">${renderInlineMarkdown(c, btnColor)}</td>`
            )
            .join('')}</tr>`
        );
      }
      continue;
    } else {
      flushTable();
    }

    if (line.startsWith('### ')) {
      flushLists();
      htmlParts.push(
        `<h3 style="margin:18px 0 8px 0;font-size:16px;font-weight:700;color:${btnColor};">${renderInlineMarkdown(line.replace(/^###\s+/, ''), btnColor)}</h3>`
      );
    } else if (line.startsWith('## ')) {
      flushLists();
      htmlParts.push(
        `<h2 style="margin:22px 0 10px 0;font-size:19px;font-weight:800;color:${btnColor};border-bottom:1px solid ${btnColor};padding-bottom:4px;">${renderInlineMarkdown(line.replace(/^##\s+/, ''), btnColor)}</h2>`
      );
    } else if (line.startsWith('# ')) {
      flushLists();
      htmlParts.push(
        `<h1 style="margin:20px 0 10px 0;font-size:22px;font-weight:800;color:${btnColor};">${renderInlineMarkdown(line.replace(/^#\s+/, ''), btnColor)}</h1>`
      );
    } else if (/^[-*o]\s+/.test(line)) {
      if (inOl) {
        htmlParts.push('</ol>');
        inOl = false;
      }
      if (!inUl) {
        htmlParts.push('<ul style="margin:6px 0 12px 20px;padding:0;">');
        inUl = true;
      }
      htmlParts.push(
        `<li style="margin:4px 0;color:#18181b;">${renderInlineMarkdown(line.replace(/^[-*o]\s+/, ''), btnColor)}</li>`
      );
    } else if (/^\d+\.\s+/.test(line)) {
      if (inUl) {
        htmlParts.push('</ul>');
        inUl = false;
      }
      if (!inOl) {
        htmlParts.push('<ol style="margin:6px 0 12px 20px;padding:0;">');
        inOl = true;
      }
      htmlParts.push(
        `<li style="margin:4px 0;color:#18181b;">${renderInlineMarkdown(line.replace(/^\d+\.\s+/, ''), btnColor)}</li>`
      );
    } else if (/^---+$/.test(line)) {
      flushLists();
      htmlParts.push(`<hr style="border:none;border-top:1px solid #e4e4e7;margin:18px 0;" />`);
    } else {
      flushLists();
      const rendered = renderInlineMarkdown(line, btnColor);
      if (rendered.startsWith('<figure')) {
        htmlParts.push(rendered);
      } else {
        htmlParts.push(`<p style="margin:0 0 10px 0;color:#18181b;">${rendered}</p>`);
      }
    }
  }

  flushLists();
  flushBlockquote();
  flushTable();
  htmlParts.push('</div>');
  return htmlParts.join('\n');
}

function sanitizeExportHtml(rawHtml = '') {
  const cleaned = String(rawHtml || '')
    .replace(/^```(?:html)?\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();

  return sanitizeHtml(cleaned, {
    allowedTags: [
      'div', 'section', 'article', 'header', 'footer', 'main',
      'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
      'p', 'br', 'hr', 'span', 'strong', 'b', 'em', 'i', 'u', 'code', 'pre',
      'ul', 'ol', 'li', 'blockquote',
      'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td',
      'figure', 'figcaption', 'img', 'a',
    ],
    allowedAttributes: {
      '*': ['style', 'class'],
      a: ['href', 'target', 'rel'],
      img: ['src', 'alt', 'width', 'height'],
      th: ['colspan', 'rowspan', 'align'],
      td: ['colspan', 'rowspan', 'align'],
    },
    allowedSchemes: ['http', 'https'],
    allowedSchemesByTag: {
      img: ['http', 'https'],
      a: ['http', 'https'],
    },
    transformTags: {
      a: (tagName, attribs) => {
        const href = safeHref(attribs.href);
        return {
          tagName,
          attribs: {
            ...attribs,
            ...(href ? { href } : {}),
            target: '_blank',
            rel: 'noopener noreferrer',
          },
        };
      },
    },
    allowedStyles: {
      '*': {
        color: [/.*/],
        background: [/.*/],
        'background-color': [/.*/],
        'font-size': [/.*/],
        'font-weight': [/.*/],
        'font-style': [/.*/],
        'font-family': [/.*/],
        'line-height': [/.*/],
        'letter-spacing': [/.*/],
        'text-align': [/.*/],
        'text-transform': [/.*/],
        'text-decoration': [/.*/],
        margin: [/.*/],
        'margin-top': [/.*/],
        'margin-bottom': [/.*/],
        'margin-left': [/.*/],
        'margin-right': [/.*/],
        padding: [/.*/],
        'padding-top': [/.*/],
        'padding-bottom': [/.*/],
        'padding-left': [/.*/],
        'padding-right': [/.*/],
        border: [/.*/],
        'border-top': [/.*/],
        'border-bottom': [/.*/],
        'border-left': [/.*/],
        'border-right': [/.*/],
        'border-radius': [/.*/],
        'border-collapse': [/.*/],
        display: [/.*/],
        width: [/.*/],
        'max-width': [/.*/],
        'max-height': [/.*/],
        'vertical-align': [/.*/],
        'page-break-inside': [/.*/],
        'break-inside': [/.*/],
      },
    },
  });
}

function stripMarkdownFences(text = '') {
  return String(text || '')
    .replace(/^```(?:markdown|md)?\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: true, message: 'Method Not Allowed' });
  }

  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');

  try {
    const body = req.body || {};
    const title = String(body.title || 'Étude JW Study').trim().slice(0, 240);
    const type = String(body.type || '').trim();
    const typeLabel = String(body.typeLabel || type || 'Étude Biblique').trim().slice(0, 80);
    const date = String(body.date || '').trim().slice(0, 80);
    const content = String(body.content || '').trim();
    const format = String(body.format || 'pdf').trim().toLowerCase();
    const btnColor = normalizeHexColor(body.btnColor, '#4a70b5');
    const language = ['fr', 'en', 'es'].includes(body.language) ? body.language : 'fr';

    if (!content) {
      return res.status(400).json({ error: true, message: 'Contenu vide à exporter.' });
    }

    const ai = getAiClient();
    const contentSlice = content.slice(0, 45000);

    if (format === 'md') {
      const mdPrompt = `Tu es un expert en mise en page éditoriale Markdown (GFM).
Reformate proprement le document ci-dessous pour l'export en fichier Markdown prêt à lire et partager.

CONSIGNES STRICTES :
- Langue : ${language}
- Thème / Couleur d'accent de l'application (indiquée en commentaire d'en-tête uniquement) : ${btnColor} (fond blanc).
- CONSERVE 100 % du texte, des versets, des cantiques, des citations exactes, des tableaux, des images (\`![alt](url)\`) et des liens (\`[titre](url)\`) à leur emplacement exact — ne supprime JAMAIS aucune section ni aucun média !
- Améliore uniquement la lisibilité Markdown (espacement, hiérarchie H1/H2/H3, encadrés \`>\`, tableaux propres).
- Renvoie UNIQUEMENT le Markdown brut final, sans bloc \`\`\`markdown ni commentaire introductif.

DOCUMENT :
Titre : ${title}
Catégorie : ${typeLabel}
Date : ${date}

${contentSlice}`;

      try {
        const mdRes = await withRetryAndFallback(
          () =>
            ai.models.generateContent({
              model: PRIMARY_FLASH_MODEL,
              contents: mdPrompt,
              config: buildModelConfig(PRIMARY_FLASH_MODEL),
            }),
          () =>
            ai.models.generateContent({
              model: FALLBACK_FLASH_MODEL,
              contents: mdPrompt,
              config: buildModelConfig(FALLBACK_FLASH_MODEL),
            }),
          {
            retries: 2,
            secondaryFallbackFn: () =>
              ai.models.generateContent({
                model: SECONDARY_FALLBACK_FLASH_MODEL,
                contents: mdPrompt,
                config: buildModelConfig(SECONDARY_FALLBACK_FLASH_MODEL),
              }),
          }
        );

        const formattedMarkdown = stripMarkdownFences(mdRes?.text || '') || content;
        return res.json({
          ok: true,
          format: 'md',
          formattedMarkdown,
          btnColor,
          usedFallback: false,
        });
      } catch {
        return res.json({
          ok: true,
          format: 'md',
          formattedMarkdown: `# ${title}\n*${typeLabel}${date ? ` — ${date}` : ''}*\n\n${content}`,
          btnColor,
          usedFallback: true,
        });
      }
    }

    const htmlPrompt = `Tu es un designer éditorial expert. Transforme le contenu Markdown ci-dessous en un **fragment HTML sémantique élégant** prêt à être exporté en **${format.toUpperCase()}**.

PALETTE & DESIGN OBLIGATOIRES :
- **Fond STRICTEMENT BLANC (#ffffff)** et texte principal sombre très lisible (#18181b).
- **Couleur d'accent principale (couleur de bouton choisie par l'utilisateur) : ${btnColor}**
  Utilise **${btnColor}** de façon harmonieuse pour :
  - le bandeau ou la ligne d'en-tête et le badge de catégorie (\`background:${btnColor};color:#ffffff\`)
  - les titres \`h1\`, \`h2\`, \`h3\` et les soulignements de section
  - les mots importants \`<strong>\`
  - les bordures gauches des encadrés \`<blockquote>\` (avec fond très léger \`#f8fafc\`)
  - les en-têtes de tableaux \`<th>\` (\`background:${btnColor};color:#ffffff\`)
  - les liens \`<a>\`
- Utilise UNIQUEMENT des **styles CSS inline** (\`style="..."\`) compatibles PDF/DOC/DOCX/JPG (aucune classe Tailwind, aucun \`<style>\`, aucun \`<script>\`, aucun \`<html>\`/\`<body>\`).
- Langue : ${language}.

RÈGLE ABSOLUE DE FIDÉLITÉ :
- **CONSERVE 100 % du contenu original** (chaque question, chaque réponse, chaque extrait « ... », chaque verset, chaque cantique d'ouverture/fin avec son lien et sa formule, chaque image \`<img src="..." alt="..." />\`, chaque lien vidéo/article, chaque tableau et les Sources).
- **Laisse chaque image, vidéo et citation à l'emplacement exact** où elle apparaît dans le texte (ne les regroupe JAMAIS à la fin).
- Renvoie UNIQUEMENT le fragment HTML commençant par \`<div style="background:#ffffff;...">\` et finissant par \`</div>\`, sans bloc \`\`\`html ni commentaire.

MÉTADONNÉES :
- Titre : ${title}
- Catégorie : ${typeLabel}
- Date : ${date}

CONTENU SOURCE :
${contentSlice}`;

    try {
      const htmlRes = await withRetryAndFallback(
        () =>
          ai.models.generateContent({
            model: PRIMARY_FLASH_MODEL,
            contents: htmlPrompt,
            config: buildModelConfig(PRIMARY_FLASH_MODEL),
          }),
        () =>
          ai.models.generateContent({
            model: FALLBACK_FLASH_MODEL,
            contents: htmlPrompt,
            config: buildModelConfig(FALLBACK_FLASH_MODEL),
          }),
        {
          retries: 2,
          secondaryFallbackFn: () =>
            ai.models.generateContent({
              model: SECONDARY_FALLBACK_FLASH_MODEL,
              contents: htmlPrompt,
              config: buildModelConfig(SECONDARY_FALLBACK_FLASH_MODEL),
            }),
        }
      );

      const sanitized = sanitizeExportHtml(htmlRes?.text || '');
      if (!sanitized || sanitized.length < 40) {
        throw new Error('Empty HTML from Gemini');
      }

      return res.json({
        ok: true,
        format,
        formattedHtml: sanitized,
        btnColor,
        usedFallback: false,
      });
    } catch (genErr) {
      console.log('format-export Gemini fallback used:', genErr?.message || genErr);
      const fallbackHtml = sanitizeExportHtml(
        buildFallbackFormattedHtml({ title, typeLabel, date, content, btnColor })
      );
      return res.json({
        ok: true,
        format,
        formattedHtml: fallbackHtml,
        btnColor,
        usedFallback: true,
      });
    }
  } catch (error) {
    const status = getSafeProxyHttpStatus(error);
    return res.status(status).json({
      error: true,
      message: formatGeminiUserError(error),
    });
  }
}
