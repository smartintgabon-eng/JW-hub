import saveAs from 'file-saver';
import jsPDF from 'jspdf';
import html2canvas from 'html2canvas';
import {
  Document,
  Paragraph,
  TextRun,
  Packer,
  HeadingLevel,
  ExternalHyperlink,
  Table,
  TableRow,
  TableCell,
  WidthType,
  BorderStyle,
  ShadingType,
  TableLayoutType,
  ImageRun,
  AlignmentType,
} from 'docx';

export type ExportFormat = 'pdf' | 'doc' | 'docx' | 'md' | 'jpg';

export interface FormattedExportResult {
  ok: boolean;
  format: ExportFormat;
  formattedHtml?: string;
  formattedMarkdown?: string;
  btnColor: string;
  usedFallback?: boolean;
}

interface LoadedExportImage {
  dataUrl: string;
  bytes: Uint8Array;
  width: number;
  height: number;
  mimeType: string;
}

const ALLOWED_PROXY_SUFFIXES = ['jw.org', 'jw-cdn.org', 'jw-cdn.com'];

export function normalizeTypographicSpaces(text = ''): string {
  return String(text || '')
    .replace(/[\u00A0\u202F\u2009\u2007]/g, ' ')
    .replace(/(?:\u200B|\u200C|\u200D|\uFEFF)/g, '');
}

export function stripDiagnosticLines(text = ''): string {
  return String(text || '')
    .replace(/^[ \t]*\*?\*?Diagnostic\s*:?\*?\*?\s*\[[^\]]*\][ \t]*\.?[ \t]*$/gim, '')
    .replace(/^[ \t]*Diagnostic\s*:\s*(?:Lien Direct|Cache|Recherche|Synthèse)[^\n]*$/gim, '');
}

export function isVideoOrBroadcastThumbnail(imgUrl = '', caption = ''): boolean {
  const lower = String(imgUrl || '').toLowerCase();
  const capLower = String(caption || '').toLowerCase();
  if (!lower) return false;
  if (
    /(?:^|[/_.-])(?:jwb(?:cov|vod|ai|nws)?|pub-jwb|osg)(?:[/_.-]|$)/i.test(lower) ||
    lower.includes('tv.jw.org') ||
    lower.includes('/mediaitems/') ||
    lower.includes('/thumbnail') ||
    /\/img\/p\/50\d{6,}\//i.test(lower) ||
    /\/50\d{6,}_univ_/i.test(lower)
  ) {
    return true;
  }
  if (
    capLower.includes('vignette officielle') ||
    capLower.includes('aperçu vidéo') ||
    capLower.includes('video thumbnail') ||
    capLower.includes('jw broadcasting') ||
    capLower.includes('jw télédiffusion')
  ) {
    return true;
  }
  return false;
}

function stripVideoThumbnailMarkdown(md = ''): string {
  return String(md || '').replace(
    /!\[([^\]]*)\]\((https?:\/\/[^)\s]+)\)/gi,
    (match, alt, url) => (isVideoOrBroadcastThumbnail(url, alt) ? '' : match)
  );
}

function normalizeMarkdownForExport(rawMd = ''): string {
  const cleaned = stripDiagnosticLines(
    stripVideoThumbnailMarkdown(normalizeTypographicSpaces(rawMd))
  ).replace(/\r\n/g, '\n');
  const lines = cleaned.split('\n');
  const out: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trimEnd();
    const trimmed = line.trim();
    const prevTrimmed = out.length > 0 ? out[out.length - 1].trim() : '';

    const isHeading = /^#{1,6}\s+/.test(trimmed);
    const isStandaloneImg = /^!\[[^\]]*\]\(https?:\/\/[^)\s]+\)$/.test(trimmed);
    const isHr = /^---+$/.test(trimmed);

    if ((isHeading || isStandaloneImg || isHr) && prevTrimmed !== '') {
      out.push('');
    }
    out.push(line);
    const nextTrimmed = i + 1 < lines.length ? lines[i + 1].trim() : '';
    if ((isHeading || isStandaloneImg || isHr) && nextTrimmed !== '') {
      out.push('');
    }
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

function normalizeTextForVectorPdf(text = ''): string {
  return normalizeTypographicSpaces(text)
    .replace(/\u0153/g, 'oe')
    .replace(/\u0152/g, 'OE')
    .replace(/[\u2018\u2019\u201A]/g, "'")
    .replace(/[\u201C\u201D\u201E]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/\u2212/g, '-')
    .replace(/\u2022/g, '-')
    .replace(/\u2039/g, '<')
    .replace(/\u203A/g, '>')
    .replace(/\u20AC/g, 'EUR');
}

function hasNonLatin1Characters(text = ''): boolean {
  const normalized = normalizeTextForVectorPdf(text);
  // Allow standard ASCII (tab, LF, CR, 0x20-0x7E) and Latin-1 Supplement (0xA0-0xFF, incl. French accents & « »)
  for (let i = 0; i < normalized.length; i++) {
    const code = normalized.charCodeAt(i);
    const ok =
      code === 9 ||
      code === 10 ||
      code === 13 ||
      (code >= 0x20 && code <= 0x7e) ||
      (code >= 0xa0 && code <= 0xff);
    if (!ok) return true;
  }
  return false;
}

function isOfficialProxyableImageUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(String(rawUrl || '').trim());
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return ALLOWED_PROXY_SUFFIXES.some(
      (suffix) => host === suffix || host.endsWith(`.${suffix}`)
    );
  } catch {
    return false;
  }
}

async function bytesToDataUrl(bytes: Uint8Array, mimeType: string): Promise<string> {
  const blob = new Blob(
    [bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer],
    { type: mimeType }
  );
  return await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Impossible de lire les données image.'));
    reader.readAsDataURL(blob);
  });
}

async function measureDataUrlDimensions(
  dataUrl: string
): Promise<{ width: number; height: number }> {
  return await new Promise((resolve) => {
    const img = new Image();
    const timer = setTimeout(() => resolve({ width: 0, height: 0 }), 2500);
    img.onload = () => {
      clearTimeout(timer);
      resolve({ width: img.naturalWidth || 0, height: img.naturalHeight || 0 });
    };
    img.onerror = () => {
      clearTimeout(timer);
      resolve({ width: 0, height: 0 });
    };
    img.src = dataUrl;
  });
}

async function fetchImageAssetForExport(rawUrl: string): Promise<LoadedExportImage | null> {
  if (!rawUrl || !/^https:\/\//i.test(rawUrl)) return null;
  if (isVideoOrBroadcastThumbnail(rawUrl)) return null;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 6500);
  try {
    const targetUrl = isOfficialProxyableImageUrl(rawUrl)
      ? `/api/image-proxy?url=${encodeURIComponent(rawUrl)}`
      : rawUrl;

    const response = await fetch(targetUrl, {
      method: 'GET',
      cache: 'default',
      signal: controller.signal,
    });
    if (!response.ok) return null;

    const contentType = String(response.headers.get('content-type') || 'image/jpeg')
      .split(';')[0]
      .trim()
      .toLowerCase();
    if (!contentType.startsWith('image/') || contentType === 'image/svg+xml') {
      return null;
    }

    const arrayBuf = await response.arrayBuffer();
    if (!arrayBuf || arrayBuf.byteLength === 0) return null;

    const bytes = new Uint8Array(arrayBuf);
    const dataUrl = await bytesToDataUrl(bytes, contentType);
    const dims = await measureDataUrlDimensions(dataUrl);
    if (dims.width <= 0 || dims.height <= 0) {
      return null;
    }
    return { dataUrl, bytes, width: dims.width, height: dims.height, mimeType: contentType };
  } catch {
    return null;
  } finally {
    clearTimeout(timeoutId);
  }
}

export function sanitizeFilenameBase(title = 'etude_jw_study'): string {
  const cleaned = String(title || 'etude_jw_study')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64);
  return cleaned || 'etude_jw_study';
}

export function buildExportFilename(title: string, format: ExportFormat): string {
  return `${sanitizeFilenameBase(title)}.${format}`;
}

export function getExportMimeType(format: ExportFormat): string {
  switch (format) {
    case 'pdf':
      return 'application/pdf';
    case 'doc':
      return 'application/msword;charset=utf-8';
    case 'docx':
      return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    case 'md':
      return 'text/markdown;charset=utf-8';
    case 'jpg':
      return 'image/jpeg';
  }
}

const isHtmlResponse = (text: string, contentType?: string | null): boolean => {
  const lower = text.trim().toLowerCase();
  return (
    Boolean(contentType?.toLowerCase().includes('text/html')) ||
    lower.startsWith('<!doctype') ||
    lower.startsWith('<html')
  );
};

function escapeHtmlTextLocal(text = ''): string {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function normalizeHexColorLocal(input: string, fallback = '#4a70b5'): string {
  const val = String(input || '').trim();
  if (!/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(val)) return fallback;
  if (val.length === 4) {
    return `#${val[1]}${val[1]}${val[2]}${val[2]}${val[3]}${val[3]}`.toLowerCase();
  }
  return val.toLowerCase();
}

function hexToRgb(hex: string, fallback: [number, number, number] = [74, 112, 181]): [number, number, number] {
  const clean = normalizeHexColorLocal(hex, '#4a70b5').slice(1);
  if (clean.length !== 6) return fallback;
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);
  if (!Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b)) return fallback;
  return [r, g, b];
}

function renderInlineMarkdownLocal(text = '', btnColor = '#4a70b5'): string {
  let s = escapeHtmlTextLocal(normalizeTypographicSpaces(text));
  s = s.replace(
    /!\[([^\]]*)\]\((https?:\/\/[^)\s]+)\)/gi,
    (_, alt, url) => {
      if (isVideoOrBroadcastThumbnail(url, alt)) return '';
      return `<figure style="margin:14px 0;text-align:center;break-inside:avoid;page-break-inside:avoid;"><img src="${url}" alt="${alt}" style="max-width:100%;width:auto;height:auto;max-height:360px;object-fit:contain;border-radius:8px;border:1px solid #e4e4e7;display:block;margin:0 auto;" />${
        alt
          ? `<figcaption style="font-size:12px;color:#52525b;font-style:italic;margin-top:6px;overflow-wrap:break-word;word-break:normal;">${alt}</figcaption>`
          : ''
      }</figure>`;
    }
  );
  // Protect links and inline code so characters inside URLs never disturb bold/italic parsing
  const tokens: string[] = [];
  const protect = (html: string) => {
    const id = `@@EXPTOK${tokens.length}@@`;
    tokens.push(html);
    return id;
  };
  s = s.replace(
    /\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/gi,
    (_, label, url) =>
      protect(
        `<a href="${url}" target="_blank" rel="noopener noreferrer" style="color:${btnColor};text-decoration:underline;overflow-wrap:anywhere;word-break:break-word;">${label}</a>`
      )
  );
  s = s.replace(
    /`([^`]+)`/g,
    (_, code) =>
      protect(
        `<code style="background:#f4f4f5;padding:1px 5px;border-radius:4px;font-size:0.9em;overflow-wrap:break-word;">${code}</code>`
      )
  );
  // Nested bold + italic
  s = s.replace(/\*\*\*([\s\S]+?)\*\*\*/g, `<strong style="color:${btnColor};"><em>$1</em></strong>`);
  s = s.replace(/\*\*([\s\S]+?)\*\*/g, `<strong style="color:${btnColor};">$1</strong>`);
  s = s.replace(/(^|[\s([«"'])(\*)([^*\s][^*\n]*?[^*\s]|[^*\s])\*($|[\s).,;:!?\]»"'])/g, '$1<em>$3</em>$4');
  s = s.replace(/\*([^*\n]+?)\*/g, '<em>$1</em>');
  s = s.replace(/@@EXPTOK(\d+)@@/g, (_, idx) => tokens[Number(idx)] || '');
  return s;
}

export function buildLocalFormattedExport(params: {
  title: string;
  typeLabel: string;
  date: string;
  content: string;
  format: ExportFormat;
  btnColor: string;
}): FormattedExportResult {
  const btnColor = normalizeHexColorLocal(params.btnColor, '#4a70b5');
  const title = normalizeTypographicSpaces(String(params.title || 'Étude JW Study').trim());
  const typeLabel = normalizeTypographicSpaces(String(params.typeLabel || 'Étude Biblique').trim());
  const date = normalizeTypographicSpaces(String(params.date || '').trim());
  const content = stripDiagnosticLines(
    stripVideoThumbnailMarkdown(normalizeTypographicSpaces(String(params.content || '').trim()))
  );

  if (params.format === 'md') {
    return {
      ok: true,
      format: 'md',
      formattedMarkdown: normalizeMarkdownForExport(
        `# ${title}\n*${typeLabel}${date ? ` — ${date}` : ''}*\n\n${content}`
      ),
      btnColor,
      usedFallback: true,
    };
  }

  const lines = content.split('\n');
  const htmlParts: string[] = [
    `<div style="background:#ffffff;color:#18181b;font-family:Arial,Helvetica,sans-serif;line-height:1.62;word-break:normal;overflow-wrap:break-word;hyphens:none;">`,
    `<header style="border-bottom:3px solid ${btnColor};padding-bottom:14px;margin-bottom:20px;break-inside:avoid;page-break-inside:avoid;">`,
    typeLabel
      ? `<div style="display:inline-block;background:${btnColor};color:#ffffff;font-size:10px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;padding:4px 10px;border-radius:6px;margin-bottom:10px;">${escapeHtmlTextLocal(typeLabel)}</div>`
      : '',
    `<h1 style="margin:0 0 6px 0;font-size:24px;font-weight:800;color:${btnColor};line-height:1.25;break-after:avoid;page-break-after:avoid;">${escapeHtmlTextLocal(title)}</h1>`,
    date ? `<p style="margin:0;font-size:12px;color:#71717a;">${escapeHtmlTextLocal(date)}</p>` : '',
    `</header>`,
  ];

  let inUl = false;
  let inOl = false;
  let inTable = false;
  let tableHeaderDone = false;
  let blockquoteLines: string[] = [];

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
      `<blockquote style="margin:14px 0;padding:12px 16px;background:#f8fafc;border-left:4px solid ${btnColor};border-radius:6px;color:#18181b;break-inside:avoid;page-break-inside:avoid;word-break:normal;overflow-wrap:break-word;">${blockquoteLines
        .map((l) => `<p style="margin:4px 0;">${renderInlineMarkdownLocal(l, btnColor)}</p>`)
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
      if (/^\|[\s:|-]+\|$/.test(line)) continue;
      const cells = line.slice(1, -1).split('|').map((c) => c.trim());
      if (!inTable) {
        htmlParts.push(
          '<table style="width:100%;table-layout:fixed;border-collapse:collapse;margin:14px 0;font-size:13px;">'
        );
        inTable = true;
        tableHeaderDone = false;
      }
      if (!tableHeaderDone) {
        htmlParts.push(
          `<thead><tr style="break-inside:avoid;page-break-inside:avoid;">${cells
            .map(
              (c) =>
                `<th style="background:${btnColor};color:#ffffff;text-align:left;padding:8px 10px;border:1px solid ${btnColor};font-weight:700;word-break:normal;overflow-wrap:break-word;">${renderInlineMarkdownLocal(c, '#ffffff')}</th>`
            )
            .join('')}</tr></thead><tbody>`
        );
        tableHeaderDone = true;
      } else {
        htmlParts.push(
          `<tr style="break-inside:avoid;page-break-inside:avoid;">${cells
            .map(
              (c) =>
                `<td style="padding:8px 10px;border:1px solid #e4e4e7;vertical-align:top;color:#18181b;word-break:normal;overflow-wrap:break-word;">${renderInlineMarkdownLocal(c, btnColor)}</td>`
            )
            .join('')}</tr>`
        );
      }
      continue;
    } else {
      flushTable();
    }

    const headingMatch = line.match(/^(#{1,6})\s+(.+)$/);
    if (headingMatch) {
      flushLists();
      const lvl = headingMatch[1].length;
      const hText = renderInlineMarkdownLocal(headingMatch[2].trim(), btnColor);
      const sizeMap: Record<number, string> = {
        1: '22px',
        2: '18px',
        3: '15.5px',
        4: '14.5px',
        5: '13.5px',
        6: '13px',
      };
      const borderCss = lvl === 2 ? `border-bottom:1px solid ${btnColor};padding-bottom:4px;` : '';
      const marginTop = lvl <= 2 ? '20px' : '14px';
      htmlParts.push(
        `<h${lvl} style="margin:${marginTop} 0 8px 0;font-size:${sizeMap[lvl] || '14px'};font-weight:700;color:${btnColor};${borderCss}break-after:avoid;page-break-after:avoid;">${hText}</h${lvl}>`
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
        `<li style="margin:4px 0;color:#18181b;break-inside:avoid;page-break-inside:avoid;">${renderInlineMarkdownLocal(line.replace(/^[-*o]\s+/, ''), btnColor)}</li>`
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
        `<li style="margin:4px 0;color:#18181b;break-inside:avoid;page-break-inside:avoid;">${renderInlineMarkdownLocal(line.replace(/^\d+\.\s+/, ''), btnColor)}</li>`
      );
    } else if (/^---+$/.test(line)) {
      flushLists();
      htmlParts.push(`<hr style="border:none;border-top:1px solid #e4e4e7;margin:18px 0;" />`);
    } else {
      flushLists();
      const rendered = renderInlineMarkdownLocal(line, btnColor);
      if (rendered.startsWith('<figure')) {
        htmlParts.push(rendered);
      } else if (rendered.trim()) {
        htmlParts.push(`<p style="margin:0 0 10px 0;color:#18181b;">${rendered}</p>`);
      }
    }
  }

  flushLists();
  flushBlockquote();
  flushTable();
  htmlParts.push('</div>');

  return {
    ok: true,
    format: params.format,
    formattedHtml: htmlParts.join('\n'),
    btnColor,
    usedFallback: true,
  };
}

export async function requestGeminiFormattedExport(params: {
  title: string;
  type: string;
  typeLabel: string;
  date: string;
  content: string;
  format: ExportFormat;
  btnColor: string;
  language: string;
  signal?: AbortSignal;
}): Promise<FormattedExportResult> {
  const timeoutController = new AbortController();
  const timeoutId = setTimeout(() => timeoutController.abort(), 25000);
  const onParentAbort = () => timeoutController.abort();

  if (params.signal) {
    if (params.signal.aborted) {
      clearTimeout(timeoutId);
      const abortErr = new Error('Annulé');
      abortErr.name = 'AbortError';
      throw abortErr;
    }
    params.signal.addEventListener('abort', onParentAbort, { once: true });
  }

  try {
    const cleanedContent = stripDiagnosticLines(
      stripVideoThumbnailMarkdown(normalizeTypographicSpaces(params.content || ''))
    );
    const response = await fetch('/api/format-export', {
      method: 'POST',
      cache: 'no-store',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      signal: timeoutController.signal,
      body: JSON.stringify({
        title: params.title,
        type: params.type,
        typeLabel: params.typeLabel,
        date: params.date,
        content: cleanedContent,
        format: params.format,
        btnColor: params.btnColor || '#4a70b5',
        language: params.language || 'fr',
      }),
    });

    const rawText = await response.text();
    if (isHtmlResponse(rawText, response.headers.get('content-type'))) {
      return buildLocalFormattedExport(params);
    }

    let parsed: any = null;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      return buildLocalFormattedExport(params);
    }

    if (!response.ok || parsed?.error) {
      return buildLocalFormattedExport(params);
    }

    const hasExpectedPayload =
      params.format === 'md'
        ? Boolean(parsed?.formattedMarkdown)
        : Boolean(parsed?.formattedHtml);

    if (!hasExpectedPayload) {
      return buildLocalFormattedExport(params);
    }

    return {
      ok: true,
      format: params.format,
      formattedHtml: parsed?.formattedHtml || '',
      formattedMarkdown: parsed?.formattedMarkdown
        ? normalizeMarkdownForExport(parsed.formattedMarkdown)
        : '',
      btnColor: normalizeHexColorLocal(parsed?.btnColor || params.btnColor, '#4a70b5'),
      usedFallback: Boolean(parsed?.usedFallback),
    };
  } catch (err: any) {
    if (params.signal?.aborted) {
      throw err;
    }
    return buildLocalFormattedExport(params);
  } finally {
    clearTimeout(timeoutId);
    if (params.signal) {
      params.signal.removeEventListener('abort', onParentAbort);
    }
  }
}

function sanitizeExportDomForAllFormats(innerHtml: string, btnColor: string): string {
  const safeColor = normalizeHexColorLocal(btnColor, '#4a70b5');
  const parser = new DOMParser();
  const doc = parser.parseFromString(normalizeTypographicSpaces(innerHtml), 'text/html');

  // 1. Remove video/broadcast thumbnail images entirely
  Array.from(doc.querySelectorAll('img')).forEach((img) => {
    const src = img.getAttribute('src') || '';
    const alt = img.getAttribute('alt') || '';
    const fig = img.closest('figure');
    const figCap = fig?.querySelector('figcaption')?.textContent || '';
    if (!src || isVideoOrBroadcastThumbnail(src, alt || figCap)) {
      if (fig) fig.remove();
      else img.remove();
    }
  });

  // 2. Remove leaked technical Diagnostic lines
  Array.from(doc.querySelectorAll('p, div, li, span')).forEach((el) => {
    if (el.children.length > 1) return;
    const txt = (el.textContent || '').trim();
    if (
      /^Diagnostic\s*:\s*\[[^\]]*\]\.?$/i.test(txt) ||
      /^Diagnostic\s*:\s*(?:Lien Direct|Cache|Recherche|Synthèse)/i.test(txt)
    ) {
      el.remove();
    }
  });

  // 3. Upgrade leaked raw Markdown headings inside <p> (e.g. <p>#### Heading</p>) into real <h4>-<h6>
  Array.from(doc.querySelectorAll('p')).forEach((p) => {
    const firstText = (p.textContent || '').trim();
    const m = firstText.match(/^(#{1,6})\s+/);
    if (m) {
      const lvl = Math.min(6, Math.max(1, m[1].length));
      const newH = doc.createElement(`h${lvl}`);
      newH.innerHTML = p.innerHTML.replace(/^\s*#{1,6}\s+/, '');
      newH.setAttribute(
        'style',
        `color:${safeColor};font-weight:700;margin:14px 0 6px 0;break-after:avoid;page-break-after:avoid;`
      );
      p.replaceWith(newH);
    }
  });

  // 4. Clean stray raw *...* italic markers inside leaf text nodes when missed by upstream formatter
  Array.from(doc.querySelectorAll('p, li, td, th, h1, h2, h3, h4, h5, h6, figcaption')).forEach(
    (el) => {
      if (el.children.length === 0) {
        const raw = el.textContent || '';
        if (raw.includes('*')) {
          let html = escapeHtmlTextLocal(raw);
          html = html.replace(/\*\*([^*\n]+?)\*\*/g, `<strong style="color:${safeColor};">$1</strong>`);
          html = html.replace(/\*([^*\n]+?)\*/g, '<em>$1</em>');
          if (html !== escapeHtmlTextLocal(raw)) {
            el.innerHTML = html;
          }
        }
      }
    }
  );

  // 5. Remove empty figures left without an image
  Array.from(doc.querySelectorAll('figure')).forEach((fig) => {
    if (!fig.querySelector('img')) {
      fig.remove();
    }
  });

  return doc.body.innerHTML;
}

function buildStandaloneWhiteHtmlDocument(
  innerHtml: string,
  title: string,
  btnColor: string,
  forWordDoc = false
): string {
  const safeColor = normalizeHexColorLocal(btnColor, '#4a70b5');
  const safeTitle = escapeHtmlTextLocal(title || 'JW Study');

  const wordXml = forWordDoc
    ? `<!--[if gte mso 9]><xml><w:WordDocument><w:View>Print</w:View><w:Zoom>100</w:Zoom><w:DoNotOptimizeForBrowser/></w:WordDocument></xml><![endif]-->`
    : '';

  const wordSectionStyles = forWordDoc
    ? `
      @page WordSection1 { size: 210mm 297mm; margin: 16mm 14mm 16mm 14mm; mso-header-margin: 8mm; mso-footer-margin: 8mm; }
      div.WordSection1 { page: WordSection1; }
      p, li, div { mso-pagination: widow-orphan; }
      h1, h2, h3, h4, h5, h6 { mso-pagination: lines-together; page-break-after: avoid; break-after: avoid; }
    `
    : '';

  return `<!DOCTYPE html>
<html${
    forWordDoc
      ? ' xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40"'
      : ''
  } lang="fr">
  <head>
    <meta charset="utf-8" />
    <title>${safeTitle}</title>
    ${wordXml}
    <style>
      @page { size: A4; margin: 16mm 14mm; }
      ${wordSectionStyles}
      *, *::before, *::after { box-sizing: border-box; }
      html, body {
        margin: 0;
        padding: 0;
        background: #ffffff !important;
        color: #18181b !important;
        font-family: Arial, Helvetica, sans-serif;
        line-height: 1.6;
        font-size: 13.5px;
        word-spacing: 0.04em;
        letter-spacing: 0;
        word-break: normal;
        overflow-wrap: break-word;
        hyphens: none;
        -webkit-hyphens: none;
      }
      #export-root {
        background: #ffffff;
        color: #18181b;
        padding: ${forWordDoc ? '0' : '22px 24px'};
        max-width: 720px;
        width: 100%;
        margin: 0 auto;
        box-sizing: border-box;
      }
      header, .export-header { break-inside: avoid; page-break-inside: avoid; }
      h1, h2, h3, h4, h5, h6 {
        color: ${safeColor};
        break-after: avoid;
        page-break-after: avoid;
        break-inside: avoid;
        page-break-inside: avoid;
        word-break: normal;
        overflow-wrap: break-word;
      }
      blockquote {
        break-inside: avoid;
        page-break-inside: avoid;
        word-break: normal;
        overflow-wrap: break-word;
      }
      figure {
        break-inside: avoid;
        page-break-inside: avoid;
        margin: 14px 0;
        text-align: center;
      }
      figcaption {
        font-size: 11.5px;
        color: #52525b;
        font-style: italic;
        margin-top: 6px;
        line-height: 1.45;
        word-break: normal;
        overflow-wrap: break-word;
      }
      img {
        max-width: 100%;
        width: auto;
        height: auto;
        max-height: 360px;
        object-fit: contain;
        border-radius: 6px;
        display: block;
        margin: 0 auto;
      }
      table {
        width: 100%;
        table-layout: fixed;
        border-collapse: collapse;
        margin: 14px 0;
      }
      thead { display: table-header-group; }
      tr { break-inside: avoid; page-break-inside: avoid; }
      th { background: ${safeColor}; color: #ffffff; text-align: left; }
      th, td {
        border: 1px solid #d4d4d8;
        padding: 7px 9px;
        vertical-align: top;
        word-break: normal;
        overflow-wrap: break-word;
      }
      a {
        color: ${safeColor};
        text-decoration: underline;
        overflow-wrap: anywhere;
        word-break: break-word;
      }
      p, li {
        color: #18181b;
        orphans: 3;
        widows: 3;
        word-break: normal;
        overflow-wrap: break-word;
      }
      li { break-inside: avoid; page-break-inside: avoid; }
      hr { border: none; border-top: 1px solid #e4e4e7; margin: 16px 0; }
    </style>
  </head>
  <body>
    <div id="export-root"${forWordDoc ? ' class="WordSection1"' : ''}>${innerHtml}</div>
  </body>
</html>`;
}

// ==================== NATIVE VECTOR PDF ENGINE (jsPDF) ====================

interface StyledRun {
  text: string;
  bold: boolean;
  italic: boolean;
  code?: boolean;
  color: [number, number, number];
  href?: string;
}

interface PdfWordToken {
  text: string;
  isSpace: boolean;
  bold: boolean;
  italic: boolean;
  code?: boolean;
  color: [number, number, number];
  href?: string;
}

interface WrappedLine {
  tokens: PdfWordToken[];
  width: number;
}

function isShortSectionLabelText(text: string): boolean {
  const clean = text.trim();
  if (!clean || clean.length > 90) return false;
  if (clean.endsWith(':')) return true;
  if (/^(?:réponses?|réponse détaillée|commentaires|applications|script du discours|analyse visuelle|cadre|objectif|à retenir)\b/i.test(clean)) {
    return true;
  }
  return false;
}

function parseInlineRunsFromDom(
  node: Node,
  accentRgb: [number, number, number],
  defaultRgb: [number, number, number] = [24, 24, 27],
  inherited: { bold?: boolean; italic?: boolean; code?: boolean; color?: [number, number, number]; href?: string } = {}
): StyledRun[] {
  const runs: StyledRun[] = [];
  node.childNodes.forEach((child) => {
    if (child.nodeType === Node.TEXT_NODE) {
      const txt = normalizeTextForVectorPdf(child.textContent || '').replace(/\s+/g, ' ');
      if (txt) {
        runs.push({
          text: txt,
          bold: Boolean(inherited.bold),
          italic: Boolean(inherited.italic),
          code: Boolean(inherited.code),
          color: inherited.color || defaultRgb,
          href: inherited.href,
        });
      }
      return;
    }
    if (child.nodeType !== Node.ELEMENT_NODE) return;
    const el = child as HTMLElement;
    const tag = el.tagName.toLowerCase();

    if (tag === 'br') {
      runs.push({
        text: '\n',
        bold: Boolean(inherited.bold),
        italic: Boolean(inherited.italic),
        color: inherited.color || defaultRgb,
      });
      return;
    }

    if (tag === 'strong' || tag === 'b') {
      runs.push(
        ...parseInlineRunsFromDom(el, accentRgb, defaultRgb, {
          ...inherited,
          bold: true,
          color: inherited.color && inherited.href ? inherited.color : defaultRgb === accentRgb ? defaultRgb : accentRgb,
        })
      );
      return;
    }

    if (tag === 'em' || tag === 'i') {
      runs.push(
        ...parseInlineRunsFromDom(el, accentRgb, defaultRgb, {
          ...inherited,
          italic: true,
        })
      );
      return;
    }

    if (tag === 'code') {
      runs.push(
        ...parseInlineRunsFromDom(el, accentRgb, defaultRgb, {
          ...inherited,
          code: true,
        })
      );
      return;
    }

    if (tag === 'a') {
      const href = el.getAttribute('href') || '';
      const validHref = /^https?:\/\//i.test(href) ? href : undefined;
      runs.push(
        ...parseInlineRunsFromDom(el, accentRgb, defaultRgb, {
          ...inherited,
          color: defaultRgb[0] === 255 && defaultRgb[1] === 255 ? [255, 255, 255] : accentRgb,
          href: validHref,
        })
      );
      return;
    }

    runs.push(...parseInlineRunsFromDom(el, accentRgb, defaultRgb, inherited));
  });
  return runs;
}

function getFontStyleName(bold: boolean, italic: boolean): 'normal' | 'bold' | 'italic' | 'bolditalic' {
  if (bold && italic) return 'bolditalic';
  if (bold) return 'bold';
  if (italic) return 'italic';
  return 'normal';
}

function runsToWordTokens(runs: StyledRun[]): PdfWordToken[] {
  const tokens: PdfWordToken[] = [];
  for (const run of runs) {
    if (run.text === '\n') {
      tokens.push({
        text: '\n',
        isSpace: false,
        bold: run.bold,
        italic: run.italic,
        color: run.color,
      });
      continue;
    }
    const parts = run.text.split(/(\s+)/);
    for (const part of parts) {
      if (!part) continue;
      if (/^\s+$/.test(part)) {
        // Collapse consecutive spaces into a single clean word space
        if (tokens.length > 0 && !tokens[tokens.length - 1].isSpace && tokens[tokens.length - 1].text !== '\n') {
          tokens.push({
            text: ' ',
            isSpace: true,
            bold: run.bold,
            italic: run.italic,
            color: run.color,
            href: run.href,
          });
        }
      } else {
        tokens.push({
          text: part,
          isSpace: false,
          bold: run.bold,
          italic: run.italic,
          code: run.code,
          color: run.color,
          href: run.href,
        });
      }
    }
  }
  while (tokens.length > 0 && tokens[0].isSpace) tokens.shift();
  while (tokens.length > 0 && tokens[tokens.length - 1].isSpace) tokens.pop();
  return tokens;
}

function measureTokenWidth(pdf: jsPDF, token: PdfWordToken, fontSize: number): number {
  pdf.setFont('helvetica', getFontStyleName(token.bold, token.italic));
  pdf.setFontSize(token.code ? Math.max(7.5, fontSize - 0.7) : fontSize);
  return pdf.getTextWidth(token.text);
}

function splitLongTokenToFit(pdf: jsPDF, token: PdfWordToken, fontSize: number, maxWidth: number): PdfWordToken[] {
  const w = measureTokenWidth(pdf, token, fontSize);
  if (w <= maxWidth || token.text.length <= 2) return [token];
  const chunks: PdfWordToken[] = [];
  let buf = '';
  for (const ch of token.text) {
    const next = buf + ch;
    const nw = measureTokenWidth(pdf, { ...token, text: next }, fontSize);
    if (nw > maxWidth && buf.length > 0) {
      chunks.push({ ...token, text: buf });
      buf = ch;
    } else {
      buf = next;
    }
  }
  if (buf) chunks.push({ ...token, text: buf });
  return chunks;
}

function wrapRunsToLines(
  pdf: jsPDF,
  runs: StyledRun[],
  fontSize: number,
  maxWidth: number
): WrappedLine[] {
  const rawTokens = runsToWordTokens(runs);
  if (rawTokens.length === 0) return [];

  const lines: WrappedLine[] = [];
  let current: PdfWordToken[] = [];
  let currentWidth = 0;

  const pushCurrentLine = () => {
    while (current.length > 0 && current[current.length - 1].isSpace) {
      const removed = current.pop()!;
      currentWidth -= measureTokenWidth(pdf, removed, fontSize);
    }
    if (current.length > 0) {
      lines.push({ tokens: current, width: Math.max(0, currentWidth) });
    }
    current = [];
    currentWidth = 0;
  };

  for (const rawTok of rawTokens) {
    if (rawTok.text === '\n') {
      pushCurrentLine();
      continue;
    }
    if (rawTok.isSpace) {
      if (current.length === 0) continue;
      const sw = measureTokenWidth(pdf, rawTok, fontSize);
      if (currentWidth + sw <= maxWidth) {
        current.push(rawTok);
        currentWidth += sw;
      }
      continue;
    }

    const pieceList = splitLongTokenToFit(pdf, rawTok, fontSize, maxWidth);
    for (const piece of pieceList) {
      const pw = measureTokenWidth(pdf, piece, fontSize);
      if (current.length > 0 && currentWidth + pw > maxWidth) {
        pushCurrentLine();
      }
      current.push(piece);
      currentWidth += pw;
    }
  }
  pushCurrentLine();
  return lines;
}

function drawWrappedLines(
  pdf: jsPDF,
  lines: WrappedLine[],
  startX: number,
  startY: number,
  fontSize: number,
  lineHeightMm: number,
  align: 'left' | 'center' = 'left',
  boxWidth = 0
): number {
  let y = startY;
  for (const line of lines) {
    let x = startX;
    if (align === 'center' && boxWidth > line.width) {
      x = startX + (boxWidth - line.width) / 2;
    }
    for (const tok of line.tokens) {
      const tw = measureTokenWidth(pdf, tok, fontSize);
      if (!tok.isSpace) {
        const effSize = tok.code ? Math.max(7.5, fontSize - 0.7) : fontSize;
        pdf.setFont('helvetica', getFontStyleName(tok.bold, tok.italic));
        pdf.setFontSize(effSize);
        if (tok.code) {
          pdf.setFillColor(244, 244, 245);
          pdf.roundedRect(x - 0.5, y - fontSize * 0.31, tw + 1, fontSize * 0.43, 0.6, 0.6, 'F');
        }
        pdf.setTextColor(tok.color[0], tok.color[1], tok.color[2]);
        pdf.text(tok.text, x, y);
        if (tok.href) {
          pdf.setDrawColor(tok.color[0], tok.color[1], tok.color[2]);
          pdf.setLineWidth(0.16);
          pdf.line(x, y + 0.55, x + tw, y + 0.55);
          pdf.link(x, y - fontSize * 0.33, Math.max(2, tw), fontSize * 0.45, { url: tok.href });
        }
      }
      x += tw;
    }
    y += lineHeightMm;
  }
  return y;
}

async function buildVectorPdfBlob(cleanedInnerHtml: string, btnColor: string): Promise<Blob> {
  const accentRgb = hexToRgb(btnColor);
  const darkRgb: [number, number, number] = [24, 24, 27];
  const mutedRgb: [number, number, number] = [82, 82, 91];
  const borderRgb: [number, number, number] = [212, 212, 216];
  const lightBgRgb: [number, number, number] = [248, 250, 252];

  const parser = new DOMParser();
  const parsedDoc = parser.parseFromString(cleanedInnerHtml, 'text/html');
  const root = parsedDoc.body.firstElementChild || parsedDoc.body;

  // Pre-fetch verified article images (silently skip any unreachable image so zero duplicate captions appear)
  const imageCache = new Map<string, LoadedExportImage | null>();
  const allImgs = Array.from(root.querySelectorAll('img'));
  await Promise.all(
    allImgs.map(async (img) => {
      const src = img.getAttribute('src') || '';
      const alt = img.getAttribute('alt') || '';
      if (!src || isVideoOrBroadcastThumbnail(src, alt) || imageCache.has(src)) return;
      imageCache.set(src, await fetchImageAssetForExport(src));
    })
  );

  const pdf = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });
  const pageW = 210;
  const pageH = 297;
  const marginX = 15;
  const marginTop = 16;
  const marginBottom = 17;
  const contentW = pageW - marginX * 2;
  const maxY = pageH - marginBottom;

  let cursorY = marginTop;

  const ensureSpace = (neededMm: number) => {
    if (cursorY > marginTop + 0.5 && cursorY + neededMm > maxY) {
      pdf.addPage();
      cursorY = marginTop;
    }
  };

  const renderHeader = (el: Element) => {
    const h1 = el.querySelector('h1');
    const badgeEl = el.querySelector('div');
    const dateEl = el.querySelector('p');
    const badgeText = badgeEl && badgeEl !== h1 ? normalizeTextForVectorPdf((badgeEl.textContent || '').trim()).toUpperCase() : '';
    const titleText = normalizeTextForVectorPdf((h1?.textContent || el.textContent || '').trim());
    const dateText = normalizeTextForVectorPdf((dateEl?.textContent || '').trim());

    const titleLines = titleText
      ? wrapRunsToLines(pdf, [{ text: titleText, bold: true, italic: false, color: accentRgb }], 19, contentW)
      : [];
    const totalH = (badgeText ? 7.5 : 0) + titleLines.length * 7.8 + (dateText ? 5.5 : 0) + 6;
    ensureSpace(totalH);

    if (badgeText) {
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(7.5);
      const bw = Math.min(contentW, pdf.getTextWidth(badgeText) + 6);
      pdf.setFillColor(accentRgb[0], accentRgb[1], accentRgb[2]);
      pdf.roundedRect(marginX, cursorY, bw, 5.2, 1.3, 1.3, 'F');
      pdf.setTextColor(255, 255, 255);
      pdf.text(badgeText, marginX + 3, cursorY + 3.6);
      cursorY += 8.5;
    }
    if (titleLines.length > 0) {
      cursorY = drawWrappedLines(pdf, titleLines, marginX, cursorY + 3.5, 19, 7.6);
      cursorY += 0.5;
    }
    if (dateText) {
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(8.8);
      pdf.setTextColor(113, 113, 122);
      pdf.text(dateText, marginX, cursorY + 1);
      cursorY += 4.2;
    }
    pdf.setDrawColor(accentRgb[0], accentRgb[1], accentRgb[2]);
    pdf.setLineWidth(0.75);
    pdf.line(marginX, cursorY, marginX + contentW, cursorY);
    cursorY += 7;
  };

  const renderHeading = (el: Element, level: number) => {
    const rawRuns = parseInlineRunsFromDom(el, accentRgb, accentRgb, { bold: true, color: accentRgb });
    const sizes: Record<number, number> = { 1: 15.5, 2: 13.2, 3: 11.4, 4: 10.6, 5: 10.0, 6: 9.6 };
    const fontSize = sizes[level] || 10.4;
    const lineH = fontSize * 0.45 + 0.8;
    const lines = wrapRunsToLines(pdf, rawRuns, fontSize, contentW);
    if (lines.length === 0) return;

    const topGap = level <= 2 ? 5.2 : 3.4;
    const blockH = lines.length * lineH + (level === 2 ? 2.6 : 1.8);
    // Keep heading strictly attached to at least 2 lines of following content (never orphaned!)
    const keepBuffer = blockH + 14;
    if (cursorY > marginTop + 0.5 && cursorY + topGap + keepBuffer > maxY) {
      pdf.addPage();
      cursorY = marginTop;
    } else if (cursorY > marginTop + 0.5) {
      cursorY += topGap;
    }

    cursorY = drawWrappedLines(pdf, lines, marginX, cursorY + fontSize * 0.34, fontSize, lineH);
    if (level === 2) {
      pdf.setDrawColor(accentRgb[0], accentRgb[1], accentRgb[2]);
      pdf.setLineWidth(0.35);
      pdf.line(marginX, cursorY - 1.3, marginX + contentW, cursorY - 1.3);
      cursorY += 2.2;
    } else {
      cursorY += 0.9;
    }
  };

  const renderParagraph = (el: Element, indentMm = 0, extraBottomMm = 2.6, bgBox = false) => {
    const runs = parseInlineRunsFromDom(el, accentRgb, darkRgb);
    const fontSize = 9.7;
    const lineH = 4.65;
    const availW = contentW - indentMm * (bgBox ? 1.4 : 1);
    const lines = wrapRunsToLines(pdf, runs, fontSize, availW);
    if (lines.length === 0) return;

    const fullText = normalizeTextForVectorPdf((el.textContent || '').trim());
    const isLabel = isShortSectionLabelText(fullText);

    if (lines.length <= 4 || isLabel) {
      const needed = lines.length * lineH + (isLabel ? 11 : 1);
      ensureSpace(needed);
      drawWrappedLines(pdf, lines, marginX + indentMm, cursorY + 3.2, fontSize, lineH);
      cursorY += lines.length * lineH + extraBottomMm;
      return;
    }

    // Long paragraph: flow smoothly line-by-line across pages (never cutting any word!)
    for (let i = 0; i < lines.length; i++) {
      ensureSpace(lineH + 1);
      drawWrappedLines(pdf, [lines[i]], marginX + indentMm, cursorY + 3.2, fontSize, lineH);
      cursorY += lineH;
    }
    cursorY += extraBottomMm;
  };

  const renderList = (el: Element, ordered: boolean, indentMm = 4.5) => {
    const items = Array.from(el.children).filter((c) => c.tagName.toLowerCase() === 'li');
    const fontSize = 9.6;
    const lineH = 4.6;
    const availW = contentW - indentMm - 1;

    items.forEach((li, idx) => {
      const runs = parseInlineRunsFromDom(li, accentRgb, darkRgb);
      const lines = wrapRunsToLines(pdf, runs, fontSize, availW);
      if (lines.length === 0) return;

      const fullText = normalizeTextForVectorPdf((li.textContent || '').trim());
      const isLabel = isShortSectionLabelText(fullText);
      const itemH = lines.length * lineH;

      // Bullet/number and its first line (or whole short item / label) ALWAYS stay together!
      const minKeepH =
        isLabel
          ? itemH + 10
          : lines.length <= 4
            ? itemH + 1
            : lineH * 2 + 1;
      ensureSpace(minKeepH);

      const drawMarker = (yLine: number) => {
        if (ordered) {
          pdf.setFont('helvetica', 'bold');
          pdf.setFontSize(fontSize);
          pdf.setTextColor(accentRgb[0], accentRgb[1], accentRgb[2]);
          pdf.text(`${idx + 1}.`, marginX + 0.5, yLine);
        } else {
          pdf.setFillColor(accentRgb[0], accentRgb[1], accentRgb[2]);
          pdf.circle(marginX + 1.8, yLine - 1.0, 0.72, 'F');
        }
      };

      for (let lIdx = 0; lIdx < lines.length; lIdx++) {
        if (lIdx > 0 && cursorY + lineH > maxY) {
          pdf.addPage();
          cursorY = marginTop;
        }
        const yText = cursorY + 3.2;
        if (lIdx === 0) drawMarker(yText);
        drawWrappedLines(pdf, [lines[lIdx]], marginX + indentMm, yText, fontSize, lineH);
        cursorY += lineH;
      }
      cursorY += 1.4;
    });
    cursorY += 1.4;
  };

  const renderBlockquote = (el: Element) => {
    const padX = 4.5;
    const padY = 3.2;
    const innerW = contentW - padX * 2;
    const fontSize = 9.4;
    const lineH = 4.5;

    const pEls = Array.from(el.querySelectorAll('p'));
    const paraBlocks: WrappedLine[][] =
      pEls.length > 0
        ? pEls
            .map((p) => wrapRunsToLines(pdf, parseInlineRunsFromDom(p, accentRgb, darkRgb), fontSize, innerW))
            .filter((ls) => ls.length > 0)
        : [wrapRunsToLines(pdf, parseInlineRunsFromDom(el, accentRgb, darkRgb), fontSize, innerW)].filter(
            (ls) => ls.length > 0
          );

    if (paraBlocks.length === 0) return;
    const totalLines = paraBlocks.reduce((acc, ls) => acc + ls.length, 0);
    const totalBoxH = totalLines * lineH + Math.max(0, paraBlocks.length - 1) * 1.6 + padY * 2;

    if (totalBoxH <= maxY - marginTop - 4) {
      ensureSpace(totalBoxH + 2);
      const boxTop = cursorY + 1;
      pdf.setFillColor(lightBgRgb[0], lightBgRgb[1], lightBgRgb[2]);
      pdf.roundedRect(marginX, boxTop, contentW, totalBoxH, 1.5, 1.5, 'F');
      pdf.setFillColor(accentRgb[0], accentRgb[1], accentRgb[2]);
      pdf.rect(marginX, boxTop, 1.4, totalBoxH, 'F');

      let yInner = boxTop + padY + 3.0;
      for (let i = 0; i < paraBlocks.length; i++) {
        yInner = drawWrappedLines(pdf, paraBlocks[i], marginX + padX + 0.5, yInner, fontSize, lineH);
        if (i < paraBlocks.length - 1) yInner += 1.6;
      }
      cursorY = boxTop + totalBoxH + 3.5;
    } else {
      // Very tall blockquote: flow paragraph by paragraph with left accent bar
      paraBlocks.forEach((lines) => {
        const segH = lines.length * lineH + 2.6;
        ensureSpace(segH);
        pdf.setFillColor(lightBgRgb[0], lightBgRgb[1], lightBgRgb[2]);
        pdf.rect(marginX, cursorY, contentW, segH, 'F');
        pdf.setFillColor(accentRgb[0], accentRgb[1], accentRgb[2]);
        pdf.rect(marginX, cursorY, 1.4, segH, 'F');
        drawWrappedLines(pdf, lines, marginX + padX + 0.5, cursorY + 3.4, fontSize, lineH);
        cursorY += segH;
      });
      cursorY += 3;
    }
  };

  const renderTable = (el: Element) => {
    const allRows = Array.from(el.querySelectorAll('tr'));
    if (allRows.length === 0) return;

    const headerRows = Array.from(el.querySelectorAll('thead tr'));
    const headerRow =
      headerRows[0] ||
      allRows.find((r) => r.querySelectorAll('th').length > 0 && r.querySelectorAll('td').length === 0) ||
      null;
    const bodyRows = allRows.filter((r) => r !== headerRow);

    const numCols = Math.max(1, ...allRows.map((tr) => tr.querySelectorAll('th, td').length));
    // Give slightly wider share to last column when 3+ columns (e.g. "Idée Directrice")
    const colWidths: number[] =
      numCols === 3
        ? [contentW * 0.28, contentW * 0.28, contentW * 0.44]
        : Array.from({ length: numCols }, () => contentW / numCols);

    const padX = 2.6;
    const padY = 2.3;
    const fontSize = 8.8;
    const lineH = 4.05;

    const measureRow = (tr: Element, isHeader: boolean) => {
      const cells = Array.from(tr.querySelectorAll('th, td'));
      const cellLines: WrappedLine[][] = [];
      let maxLines = 1;
      for (let c = 0; c < numCols; c++) {
        const cell = cells[c];
        const txtRgb: [number, number, number] = isHeader ? [255, 255, 255] : darkRgb;
        const runs = cell
          ? parseInlineRunsFromDom(cell, isHeader ? [255, 255, 255] : accentRgb, txtRgb, {
              bold: isHeader,
              color: isHeader ? [255, 255, 255] : undefined,
            })
          : [];
        const lines = wrapRunsToLines(pdf, runs, fontSize, Math.max(12, colWidths[c] - padX * 2));
        cellLines.push(lines);
        if (lines.length > maxLines) maxLines = lines.length;
      }
      return { cellLines, rowH: maxLines * lineH + padY * 2 };
    };

    const drawRow = (
      measured: { cellLines: WrappedLine[][]; rowH: number },
      isHeader: boolean
    ) => {
      let x = marginX;
      for (let c = 0; c < numCols; c++) {
        const cw = colWidths[c];
        if (isHeader) {
          pdf.setFillColor(accentRgb[0], accentRgb[1], accentRgb[2]);
          pdf.setDrawColor(accentRgb[0], accentRgb[1], accentRgb[2]);
          pdf.setLineWidth(0.2);
          pdf.rect(x, cursorY, cw, measured.rowH, 'FD');
        } else {
          pdf.setFillColor(255, 255, 255);
          pdf.setDrawColor(borderRgb[0], borderRgb[1], borderRgb[2]);
          pdf.setLineWidth(0.18);
          pdf.rect(x, cursorY, cw, measured.rowH, 'FD');
        }
        drawWrappedLines(pdf, measured.cellLines[c], x + padX, cursorY + padY + 2.75, fontSize, lineH);
        x += cw;
      }
      cursorY += measured.rowH;
    };

    cursorY += 1.5;
    const measuredHeader = headerRow ? measureRow(headerRow, true) : null;
    const measuredFirstBody = bodyRows.length > 0 ? measureRow(bodyRows[0], false) : null;

    if (measuredHeader) {
      const keepHeaderAndFirst = measuredHeader.rowH + (measuredFirstBody?.rowH || 0);
      ensureSpace(keepHeaderAndFirst + 1);
      drawRow(measuredHeader, true);
    }

    bodyRows.forEach((tr, idx) => {
      const measured = idx === 0 && measuredFirstBody ? measuredFirstBody : measureRow(tr, false);
      if (cursorY > marginTop + 0.5 && cursorY + measured.rowH > maxY) {
        pdf.addPage();
        cursorY = marginTop;
        // Automatically repeat styled header row cleanly on continuation page
        if (measuredHeader) {
          drawRow(measuredHeader, true);
        }
      }
      drawRow(measured, false);
    });
    cursorY += 4.0;
  };

  const renderFigureOrImg = (el: Element) => {
    const isImg = el.tagName.toLowerCase() === 'img';
    const imgEl = isImg ? el : el.querySelector('img');
    if (!imgEl) return;
    const src = imgEl.getAttribute('src') || '';
    const loaded = imageCache.get(src);
    // If image could not be loaded, hide the ENTIRE block (image + caption) cleanly!
    if (!loaded || !loaded.dataUrl || loaded.width <= 0 || loaded.height <= 0) {
      return;
    }

    const capEl = isImg ? null : el.querySelector('figcaption');
    const capText = normalizeTextForVectorPdf(
      (capEl?.textContent || imgEl.getAttribute('alt') || '').trim()
    );
    const capLines = capText
      ? wrapRunsToLines(pdf, [{ text: capText, bold: false, italic: true, color: mutedRgb }], 8.6, contentW - 12)
      : [];
    const capH = capLines.length > 0 ? capLines.length * 3.9 + 2.5 : 0;

    // Fit image proportionally inside comfortable printable box without clipping
    const maxImgW = Math.min(contentW - 10, 148);
    const maxImgH = Math.min(92, maxY - marginTop - capH - 8);
    const ratio = Math.min(maxImgW / loaded.width, maxImgH / loaded.height);
    const imgW = Math.max(20, loaded.width * ratio);
    const imgH = Math.max(15, loaded.height * ratio);

    const totalH = imgH + capH + 4;
    ensureSpace(totalH);

    cursorY += 1.5;
    const imgX = marginX + (contentW - imgW) / 2;
    const imgFormat = loaded.mimeType.includes('png') ? 'PNG' : 'JPEG';
    try {
      pdf.addImage(loaded.dataUrl, imgFormat, imgX, cursorY, imgW, imgH, undefined, 'FAST');
      pdf.setDrawColor(228, 228, 231);
      pdf.setLineWidth(0.2);
      pdf.rect(imgX, cursorY, imgW, imgH);
    } catch {
      return;
    }
    cursorY += imgH + 2.2;

    if (capLines.length > 0) {
      cursorY = drawWrappedLines(pdf, capLines, marginX + 6, cursorY + 2.4, 8.6, 3.9, 'center', contentW - 12);
    }
    cursorY += 2.6;
  };

  const visit = (el: Element) => {
    const tag = el.tagName.toLowerCase();
    if (tag === 'header') {
      renderHeader(el);
      return;
    }
    if (/^h[1-6]$/.test(tag)) {
      renderHeading(el, Number(tag[1]));
      return;
    }
    if (tag === 'figure' || tag === 'img') {
      renderFigureOrImg(el);
      return;
    }
    if (tag === 'blockquote') {
      renderBlockquote(el);
      return;
    }
    if (tag === 'table') {
      renderTable(el);
      return;
    }
    if (tag === 'ul') {
      renderList(el, false);
      return;
    }
    if (tag === 'ol') {
      renderList(el, true);
      return;
    }
    if (tag === 'hr') {
      ensureSpace(6);
      cursorY += 2;
      pdf.setDrawColor(228, 228, 231);
      pdf.setLineWidth(0.25);
      pdf.line(marginX, cursorY, marginX + contentW, cursorY);
      cursorY += 4;
      return;
    }
    if (tag === 'p') {
      renderParagraph(el);
      return;
    }

    const childEls = Array.from(el.children);
    if (childEls.length === 0) {
      const txt = normalizeTextForVectorPdf((el.textContent || '').trim());
      if (txt) renderParagraph(el);
    } else {
      childEls.forEach(visit);
    }
  };

  visit(root);

  // Subtle vector page numbering footer
  const totalPages = pdf.getNumberOfPages();
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8.5);
  pdf.setTextColor(113, 113, 122);
  for (let p = 1; p <= totalPages; p++) {
    pdf.setPage(p);
    pdf.text(`Page ${p} / ${totalPages}`, pageW / 2, pageH - 7.5, { align: 'center' });
  }

  return pdf.output('blob');
}

// ==================== NON-LATIN FALLBACK RASTER ENGINE ====================

async function createIsolatedIframe(
  fullHtml: string,
  widthPx = 720,
  replaceImagesWithProxy = true
): Promise<{
  iframe: HTMLIFrameElement;
  iframeDoc: Document;
  rootEl: HTMLElement;
  cleanup: () => void;
}> {
  const iframe = document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.position = 'fixed';
  iframe.style.left = '-10000px';
  iframe.style.top = '0';
  iframe.style.width = `${widthPx}px`;
  iframe.style.height = '1200px';
  iframe.style.border = '0';
  iframe.style.background = '#ffffff';
  document.body.appendChild(iframe);

  const iframeDoc = iframe.contentDocument || iframe.contentWindow?.document;
  if (!iframeDoc) {
    document.body.removeChild(iframe);
    throw new Error("Impossible d'initialiser le moteur de rendu d'export.");
  }

  iframeDoc.open();
  iframeDoc.write(fullHtml);
  iframeDoc.close();

  const imgs = Array.from(iframeDoc.querySelectorAll('img'));
  if (imgs.length > 0 && replaceImagesWithProxy) {
    await Promise.all(
      imgs.map(async (img) => {
        const src = img.getAttribute('src') || '';
        const alt = img.getAttribute('alt') || '';
        const fig = img.closest('figure');
        if (!src || isVideoOrBroadcastThumbnail(src, alt)) {
          if (fig) fig.remove();
          else img.remove();
          return;
        }
        const asset = await fetchImageAssetForExport(src);
        if (asset?.dataUrl) {
          img.removeAttribute('crossorigin');
          img.setAttribute('src', asset.dataUrl);
          const maxRenderW = widthPx - 64;
          const maxRenderH = 340;
          const ratio = Math.min(1, maxRenderW / asset.width, maxRenderH / asset.height);
          img.style.width = `${Math.max(80, Math.round(asset.width * ratio))}px`;
          img.style.height = `${Math.max(50, Math.round(asset.height * ratio))}px`;
          img.style.maxWidth = '100%';
          img.style.objectFit = 'contain';
        } else {
          // Hide unavailable image AND its caption cleanly (no duplicate italic text!)
          if (fig) fig.remove();
          else img.remove();
        }
      })
    );
  }

  const finalImgs = Array.from(iframeDoc.querySelectorAll('img'));
  if (finalImgs.length > 0) {
    await Promise.race([
      Promise.all(
        finalImgs.map(
          (img) =>
            new Promise<void>((resolve) => {
              if (img.complete) return resolve();
              img.addEventListener('load', () => resolve(), { once: true });
              img.addEventListener('error', () => resolve(), { once: true });
            })
        )
      ),
      new Promise<void>((resolve) => setTimeout(resolve, 2500)),
    ]);
  }

  const rootEl = iframeDoc.getElementById('export-root') || iframeDoc.body;
  iframe.style.height = `${Math.max(1200, Math.ceil(rootEl.scrollHeight + 80))}px`;

  return {
    iframe,
    iframeDoc,
    rootEl,
    cleanup: () => {
      if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
    },
  };
}

interface PdfAtomicBlock {
  top: number;
  bottom: number;
  keepWithNext: boolean;
  tableId?: number;
  isTableHeader?: boolean;
  theadTop?: number;
  theadBottom?: number;
}

function collectAtomicPdfBlocks(
  rootEl: HTMLElement,
  pageHeightPx: number
): PdfAtomicBlock[] {
  const rootRect = rootEl.getBoundingClientRect();
  const blocks: PdfAtomicBlock[] = [];
  let tableSeq = 0;

  const getRelRect = (el: Element) => {
    const r = el.getBoundingClientRect();
    return {
      top: Math.max(0, r.top - rootRect.top),
      bottom: Math.max(0, r.bottom - rootRect.top),
      height: r.height,
    };
  };

  const visit = (el: Element) => {
    const tag = el.tagName.toLowerCase();
    const rr = getRelRect(el);
    if (rr.height <= 0.5) return;

    if (tag === 'header') {
      blocks.push({ top: rr.top, bottom: rr.bottom, keepWithNext: false });
      return;
    }
    if (/^h[1-6]$/.test(tag)) {
      blocks.push({ top: rr.top, bottom: rr.bottom, keepWithNext: true });
      return;
    }
    if (tag === 'figure' || tag === 'img' || tag === 'hr') {
      blocks.push({ top: rr.top, bottom: rr.bottom, keepWithNext: false });
      return;
    }
    if (tag === 'table') {
      tableSeq += 1;
      const tId = tableSeq;
      const thead = el.querySelector('thead');
      let theadTop: number | undefined;
      let theadBottom: number | undefined;
      if (thead) {
        const thRect = getRelRect(thead);
        if (thRect.height > 0.5) {
          theadTop = thRect.top;
          theadBottom = thRect.bottom;
          blocks.push({
            top: thRect.top,
            bottom: thRect.bottom,
            keepWithNext: true,
            tableId: tId,
            isTableHeader: true,
            theadTop,
            theadBottom,
          });
        }
      }
      const rows = Array.from(el.querySelectorAll('tbody tr'));
      (rows.length > 0 ? rows : Array.from(el.querySelectorAll('tr')).filter((r) => !r.closest('thead'))).forEach((tr) => {
        const trRect = getRelRect(tr);
        if (trRect.height > 0.5) {
          blocks.push({
            top: trRect.top,
            bottom: trRect.bottom,
            keepWithNext: false,
            tableId: tId,
            theadTop,
            theadBottom,
          });
        }
      });
      return;
    }
    if (tag === 'ul' || tag === 'ol') {
      Array.from(el.children)
        .filter((c) => c.tagName.toLowerCase() === 'li')
        .forEach((li) => {
          const lr = getRelRect(li);
          if (lr.height > 0.5) {
            blocks.push({
              top: lr.top,
              bottom: lr.bottom,
              keepWithNext: isShortSectionLabelText((li.textContent || '').trim()),
            });
          }
        });
      return;
    }
    if (tag === 'blockquote' && rr.height <= pageHeightPx * 0.85) {
      blocks.push({ top: rr.top, bottom: rr.bottom, keepWithNext: false });
      return;
    }
    if (tag === 'p' || tag === 'li') {
      blocks.push({
        top: rr.top,
        bottom: rr.bottom,
        keepWithNext: isShortSectionLabelText((el.textContent || '').trim()),
      });
      return;
    }
    const children = Array.from(el.children);
    if (children.length === 0) {
      blocks.push({ top: rr.top, bottom: rr.bottom, keepWithNext: false });
    } else {
      children.forEach(visit);
    }
  };

  visit(rootEl);
  return blocks.filter((b) => b.bottom > b.top + 0.5).sort((a, b) => a.top - b.top);
}

async function buildRasterPdfBlobForNonLatin(fullHtml: string): Promise<Blob> {
  const renderWidthPx = 720;
  const pageW = 210;
  const pageH = 297;
  const marginX = 12;
  const marginTop = 12;
  const marginBottom = 15;
  const contentW = pageW - marginX * 2;
  const contentH = pageH - marginTop - marginBottom;
  const maxPageHeightPx = Math.floor(contentH * (renderWidthPx / contentW));

  const { rootEl, cleanup } = await createIsolatedIframe(fullHtml, renderWidthPx, true);
  try {
    const rootRect = rootEl.getBoundingClientRect();
    const totalDomHeight = Math.max(100, Math.ceil(rootRect.height));
    const blocks = collectAtomicPdfBlocks(rootEl, maxPageHeightPx);

    const slices: Array<{ startY: number; endY: number; repeatThead?: { top: number; bottom: number } }> = [];
    let pageStart = 0;
    let pendingThead: { top: number; bottom: number } | undefined;

    for (let i = 0; i < blocks.length; i++) {
      const blk = blocks[i];
      const nextBlk = i + 1 < blocks.length ? blocks[i + 1] : null;
      const theadH = pendingThead ? pendingThead.bottom - pendingThead.top + 4 : 0;
      const availH = Math.max(120, maxPageHeightPx - theadH);
      const prevBot = i > 0 ? blocks[i - 1].bottom : 0;
      const safeCut = i > 0 && blk.top >= prevBot ? Math.floor((prevBot + blk.top) / 2) : Math.max(0, Math.floor(blk.top - 3));
      const breakForKeep = blk.keepWithNext && nextBlk !== null && safeCut > pageStart + 40 && nextBlk.bottom - pageStart > availH;

      if ((blk.bottom - pageStart > availH && safeCut > pageStart + 40) || breakForKeep) {
        slices.push({ startY: pageStart, endY: safeCut, repeatThead: pendingThead });
        pageStart = safeCut;
        pendingThead = blk.tableId && !blk.isTableHeader && blk.theadTop !== undefined && blk.theadBottom !== undefined
          ? { top: blk.theadTop, bottom: blk.theadBottom }
          : undefined;
      }
    }
    if (pageStart < totalDomHeight - 2) {
      slices.push({ startY: pageStart, endY: totalDomHeight, repeatThead: pendingThead });
    }

    const canvas = await html2canvas(rootEl, {
      scale: 2,
      useCORS: true,
      allowTaint: false,
      backgroundColor: '#ffffff',
      logging: false,
      windowWidth: renderWidthPx,
      height: totalDomHeight,
    });

    const scaleY = canvas.height / totalDomHeight;
    const pdf = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });

    const renderSlice = (topPx: number, hPx: number) => {
      const sy = Math.max(0, Math.floor(topPx * scaleY));
      const sh = Math.max(1, Math.min(canvas.height - sy, Math.ceil(hPx * scaleY)));
      const off = document.createElement('canvas');
      off.width = canvas.width;
      off.height = sh;
      const ctx = off.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, off.width, off.height);
        ctx.drawImage(canvas, 0, sy, canvas.width, sh, 0, 0, canvas.width, sh);
      }
      return off.toDataURL('image/jpeg', 0.94);
    };

    slices.forEach((sl, idx) => {
      if (idx > 0) pdf.addPage();
      let y = marginTop;
      if (sl.repeatThead && sl.repeatThead.bottom > sl.repeatThead.top + 1) {
        const thH = sl.repeatThead.bottom - sl.repeatThead.top;
        const thMm = (thH / renderWidthPx) * contentW;
        pdf.addImage(renderSlice(sl.repeatThead.top, thH), 'JPEG', marginX, y, contentW, thMm, undefined, 'FAST');
        y += thMm + 0.8;
      }
      const sH = Math.max(1, sl.endY - sl.startY);
      let drawW = contentW;
      let drawH = (sH / renderWidthPx) * contentW;
      let drawX = marginX;
      const remainH = pageH - marginBottom - y;
      if (drawH > remainH && remainH > 20) {
        const ratio = remainH / drawH;
        drawW *= ratio;
        drawH = remainH;
        drawX = marginX + (contentW - drawW) / 2;
      }
      pdf.addImage(renderSlice(sl.startY, sH), 'JPEG', drawX, y, drawW, drawH, undefined, 'FAST');
    });

    const totalPages = pdf.getNumberOfPages();
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8.5);
    pdf.setTextColor(113, 113, 122);
    for (let p = 1; p <= totalPages; p++) {
      pdf.setPage(p);
      pdf.text(`Page ${p} / ${totalPages}`, pageW / 2, pageH - 7.5, { align: 'center' });
    }
    return pdf.output('blob');
  } finally {
    cleanup();
  }
}

// ==================== DOCX BUILDER ====================

function hexWithoutHash(hex: string, fallback = '4a70b5'): string {
  const clean = String(hex || '').replace('#', '').trim();
  if (/^[0-9a-f]{6}$/i.test(clean)) return clean.toUpperCase();
  if (/^[0-9a-f]{3}$/i.test(clean)) {
    return `${clean[0]}${clean[0]}${clean[1]}${clean[1]}${clean[2]}${clean[2]}`.toUpperCase();
  }
  return fallback.toUpperCase();
}

type InlineChild = TextRun | ExternalHyperlink;

function parseInlineNodesToDocx(
  parentNode: Node,
  accentHex: string,
  inheritedStyle: { bold?: boolean; italics?: boolean; color?: string } = {}
): InlineChild[] {
  const results: InlineChild[] = [];
  const defaultColor = inheritedStyle.color || '18181B';

  parentNode.childNodes.forEach((child) => {
    if (child.nodeType === Node.TEXT_NODE) {
      const text = normalizeTypographicSpaces(child.textContent || '');
      if (text) {
        results.push(
          new TextRun({
            text,
            bold: inheritedStyle.bold,
            italics: inheritedStyle.italics,
            color: defaultColor,
            size: 22,
          })
        );
      }
      return;
    }

    if (child.nodeType !== Node.ELEMENT_NODE) return;
    const el = child as HTMLElement;
    const tag = el.tagName.toLowerCase();

    if (tag === 'br') {
      results.push(new TextRun({ break: 1 }));
      return;
    }

    if (tag === 'a') {
      const href = el.getAttribute('href') || '';
      const label = normalizeTypographicSpaces((el.textContent || href || '').trim());
      if (/^https?:\/\//i.test(href) && label) {
        results.push(
          new ExternalHyperlink({
            link: href,
            children: [
              new TextRun({
                text: label,
                color: accentHex,
                underline: {},
                size: 22,
                bold: inheritedStyle.bold,
                italics: inheritedStyle.italics,
              }),
            ],
          })
        );
      } else if (label) {
        results.push(new TextRun({ text: label, color: accentHex, size: 22 }));
      }
      return;
    }

    if (tag === 'strong' || tag === 'b') {
      results.push(
        ...parseInlineNodesToDocx(el, accentHex, {
          ...inheritedStyle,
          bold: true,
          color: inheritedStyle.color || accentHex,
        })
      );
      return;
    }

    if (tag === 'em' || tag === 'i') {
      results.push(
        ...parseInlineNodesToDocx(el, accentHex, {
          ...inheritedStyle,
          italics: true,
        })
      );
      return;
    }

    results.push(...parseInlineNodesToDocx(el, accentHex, inheritedStyle));
  });

  return results;
}

async function buildDocxFromFormattedHtml(formattedHtml: string, btnColor: string): Promise<Document> {
  const accentHex = hexWithoutHash(btnColor);
  const parser = new DOMParser();
  const parsedDoc = parser.parseFromString(formattedHtml, 'text/html');
  const root = parsedDoc.body.firstElementChild || parsedDoc.body;
  const children: Array<Paragraph | Table> = [];

  const imageCache = new Map<string, LoadedExportImage | null>();
  const allImgs = Array.from(root.querySelectorAll('img'));
  await Promise.all(
    allImgs.map(async (img) => {
      const src = img.getAttribute('src') || '';
      const alt = img.getAttribute('alt') || '';
      if (!src || isVideoOrBroadcastThumbnail(src, alt) || imageCache.has(src)) return;
      imageCache.set(src, await fetchImageAssetForExport(src));
    })
  );

  const visitBlock = (el: Element, inQuote = false) => {
    const tag = el.tagName.toLowerCase();

    if (/^h[1-6]$/.test(tag)) {
      const headingMap: Record<string, (typeof HeadingLevel)[keyof typeof HeadingLevel]> = {
        h1: HeadingLevel.HEADING_1,
        h2: HeadingLevel.HEADING_2,
        h3: HeadingLevel.HEADING_3,
        h4: HeadingLevel.HEADING_4,
        h5: HeadingLevel.HEADING_5,
        h6: HeadingLevel.HEADING_6,
      };
      const sizeMap: Record<string, number> = { h1: 36, h2: 29, h3: 25, h4: 23, h5: 22, h6: 21 };
      const text = normalizeTypographicSpaces((el.textContent || '').trim());
      if (!text) return;
      children.push(
        new Paragraph({
          heading: headingMap[tag],
          keepNext: true,
          keepLines: true,
          widowControl: true,
          spacing: { before: tag === 'h1' ? 180 : 220, after: 95 },
          border:
            tag === 'h2'
              ? { bottom: { color: accentHex, size: 8, style: BorderStyle.SINGLE, space: 4 } }
              : undefined,
          children: [
            new TextRun({
              text,
              bold: true,
              color: accentHex,
              size: sizeMap[tag] || 24,
            }),
          ],
        })
      );
      return;
    }

    if (tag === 'p') {
      const runs = parseInlineNodesToDocx(el, accentHex);
      if (runs.length === 0) return;
      const plain = (el.textContent || '').trim();
      const isLabel = isShortSectionLabelText(plain);
      children.push(
        new Paragraph({
          children: runs,
          widowControl: true,
          keepNext: isLabel,
          keepLines: inQuote || isLabel || plain.length <= 280,
          spacing: { after: 95, line: 276 },
          indent: inQuote ? { left: 320 } : undefined,
          border: inQuote
            ? { left: { color: accentHex, size: 18, style: BorderStyle.SINGLE, space: 10 } }
            : undefined,
          shading: inQuote
            ? { type: ShadingType.CLEAR, color: 'auto', fill: 'F8FAFC' }
            : undefined,
        })
      );
      return;
    }

    if (tag === 'ul' || tag === 'ol') {
      Array.from(el.children).forEach((li, idx) => {
        if (li.tagName.toLowerCase() !== 'li') return;
        const prefix = tag === 'ol' ? `${idx + 1}. ` : '• ';
        const runs = parseInlineNodesToDocx(li, accentHex);
        const plain = (li.textContent || '').trim();
        children.push(
          new Paragraph({
            indent: { left: inQuote ? 520 : 340 },
            widowControl: true,
            keepNext: isShortSectionLabelText(plain),
            keepLines: true,
            spacing: { after: 65, line: 264 },
            children: [
              new TextRun({ text: prefix, bold: true, color: accentHex, size: 22 }),
              ...runs,
            ],
          })
        );
      });
      return;
    }

    if (tag === 'blockquote') {
      const subElements = Array.from(el.children);
      if (subElements.length === 0) {
        const runs = parseInlineNodesToDocx(el, accentHex);
        if (runs.length > 0) {
          children.push(
            new Paragraph({
              children: runs,
              indent: { left: 320 },
              widowControl: true,
              keepLines: true,
              spacing: { before: 100, after: 100, line: 264 },
              border: { left: { color: accentHex, size: 18, style: BorderStyle.SINGLE, space: 10 } },
              shading: { type: ShadingType.CLEAR, color: 'auto', fill: 'F8FAFC' },
            })
          );
        }
      } else {
        subElements.forEach((child) => visitBlock(child, true));
      }
      return;
    }

    if (tag === 'table') {
      const rows = Array.from(el.querySelectorAll('tr'));
      if (rows.length === 0) return;
      const maxCols = Math.max(1, ...rows.map((tr) => tr.querySelectorAll('th, td').length));
      const colWidthTwips = Math.floor(9600 / maxCols);
      const docxRows = rows.map((tr, rowIdx) => {
        const cells = Array.from(tr.querySelectorAll('th, td'));
        const isHeaderRow =
          Boolean(tr.closest('thead')) ||
          (rowIdx === 0 && cells.some((c) => c.tagName.toLowerCase() === 'th'));
        return new TableRow({
          cantSplit: true,
          tableHeader: isHeaderRow,
          children: cells.map((cell) => {
            const isHeader = cell.tagName.toLowerCase() === 'th' || isHeaderRow;
            const runs = parseInlineNodesToDocx(cell, isHeader ? 'FFFFFF' : accentHex, {
              bold: isHeader,
              color: isHeader ? 'FFFFFF' : '18181B',
            });
            return new TableCell({
              width: { size: colWidthTwips, type: WidthType.DXA },
              shading: isHeader
                ? { type: ShadingType.CLEAR, color: 'auto', fill: accentHex }
                : undefined,
              borders: {
                top: { style: BorderStyle.SINGLE, size: 4, color: isHeader ? accentHex : 'D4D4D8' },
                bottom: { style: BorderStyle.SINGLE, size: 4, color: isHeader ? accentHex : 'D4D4D8' },
                left: { style: BorderStyle.SINGLE, size: 4, color: isHeader ? accentHex : 'D4D4D8' },
                right: { style: BorderStyle.SINGLE, size: 4, color: isHeader ? accentHex : 'D4D4D8' },
              },
              children: [
                new Paragraph({
                  children: runs,
                  widowControl: true,
                  spacing: { before: 65, after: 65, line: 250 },
                }),
              ],
            });
          }),
        });
      });
      children.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          layout: TableLayoutType.FIXED,
          columnWidths: Array.from({ length: maxCols }, () => colWidthTwips),
          rows: docxRows,
        })
      );
      children.push(new Paragraph({ text: '', spacing: { after: 100 } }));
      return;
    }

    if (tag === 'figure' || tag === 'img') {
      const imgEl = tag === 'img' ? el : el.querySelector('img');
      const captionEl = tag === 'figure' ? el.querySelector('figcaption') : null;
      const src = imgEl?.getAttribute('src') || '';
      const alt = normalizeTypographicSpaces(
        captionEl?.textContent?.trim() || imgEl?.getAttribute('alt')?.trim() || ''
      );
      if (!src || isVideoOrBroadcastThumbnail(src, alt)) return;

      const loaded = imageCache.get(src);
      // Hide unavailable image AND its caption cleanly (no duplicate italic lines!)
      if (!loaded || loaded.bytes.byteLength === 0) return;

      const maxW = 460;
      const maxH = 310;
      const ratio = Math.min(1, maxW / loaded.width, maxH / loaded.height);
      const w = Math.max(80, Math.round(loaded.width * ratio));
      const h = Math.max(50, Math.round(loaded.height * ratio));
      children.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          keepNext: Boolean(alt),
          keepLines: true,
          spacing: { before: 140, after: alt ? 40 : 120 },
          children: [
            new ImageRun({
              data: loaded.bytes,
              transformation: { width: w, height: h },
            }),
          ],
        })
      );
      if (alt) {
        children.push(
          new Paragraph({
            alignment: AlignmentType.CENTER,
            widowControl: true,
            keepLines: true,
            spacing: { after: 120 },
            children: [new TextRun({ text: alt, italics: true, color: '52525B', size: 19 })],
          })
        );
      }
      return;
    }

    if (tag === 'hr') {
      children.push(
        new Paragraph({
          spacing: { before: 120, after: 120 },
          border: { bottom: { color: 'E4E4E7', size: 6, style: BorderStyle.SINGLE, space: 1 } },
        })
      );
      return;
    }

    const childEls = Array.from(el.children);
    if (childEls.length === 0) {
      const text = normalizeTypographicSpaces((el.textContent || '').trim());
      if (text) {
        children.push(
          new Paragraph({
            widowControl: true,
            children: [new TextRun({ text, color: '18181B', size: 22 })],
            spacing: { after: 80, line: 270 },
          })
        );
      }
    } else {
      childEls.forEach((child) => visitBlock(child, inQuote));
    }
  };

  visitBlock(root);

  if (children.length === 0) {
    children.push(
      new Paragraph({
        children: [new TextRun({ text: parsedDoc.body.textContent || '', color: '18181B', size: 22 })],
      })
    );
  }

  return new Document({
    background: { color: 'FFFFFF' },
    sections: [
      {
        properties: {
          page: {
            size: { width: 11906, height: 16838 }, // A4 portrait
            margin: { top: 850, bottom: 850, left: 850, right: 850 },
          },
        },
        children,
      },
    ],
  });
}

// ==================== PUBLIC EXPORT ENTRY ====================

export async function buildExportBlob(
  formatted: FormattedExportResult,
  title: string
): Promise<{ blob: Blob; filename: string; mimeType: string }> {
  const format = formatted.format;
  const filename = buildExportFilename(title, format);
  const mimeType = getExportMimeType(format);

  if (format === 'md') {
    const mdText = normalizeMarkdownForExport(formatted.formattedMarkdown || '');
    return {
      blob: new Blob([mdText], { type: mimeType }),
      filename,
      mimeType,
    };
  }

  const cleanedInnerHtml = sanitizeExportDomForAllFormats(
    formatted.formattedHtml || '<div></div>',
    formatted.btnColor
  );

  if (format === 'doc') {
    const fullDocHtml = buildStandaloneWhiteHtmlDocument(
      cleanedInnerHtml,
      title,
      formatted.btnColor,
      true
    );
    return {
      blob: new Blob([`\ufeff${fullDocHtml}`], { type: mimeType }),
      filename,
      mimeType,
    };
  }

  if (format === 'docx') {
    const doc = await buildDocxFromFormattedHtml(cleanedInnerHtml, formatted.btnColor);
    const blob = await Packer.toBlob(doc);
    return { blob, filename, mimeType };
  }

  if (format === 'pdf') {
    // Use native crisp vector PDF whenever all text glyphs are supported by WinAnsi (French, EN, ES, etc.)
    const plainParser = new DOMParser();
    const plainText = plainParser.parseFromString(cleanedInnerHtml, 'text/html').body.textContent || '';
    if (!hasNonLatin1Characters(plainText)) {
      const pdfBlob = await buildVectorPdfBlob(cleanedInnerHtml, formatted.btnColor);
      return { blob: pdfBlob, filename, mimeType };
    }
    // Non-Latin scripts (Arabic, Urdu, CJK, Hindi, Bengali, Cyrillic, extended African diacritics):
    // use safe system-font html2canvas renderer with explicit word-spacing and zero duplicate captions.
    const fullHtml = buildStandaloneWhiteHtmlDocument(
      cleanedInnerHtml,
      title,
      formatted.btnColor,
      false
    );
    const pdfBlob = await buildRasterPdfBlobForNonLatin(fullHtml);
    return { blob: pdfBlob, filename, mimeType };
  }

  // format === 'jpg' (single continuous image canvas, no page breaks)
  const fullHtml = buildStandaloneWhiteHtmlDocument(
    cleanedInnerHtml,
    title,
    formatted.btnColor,
    false
  );
  const { rootEl, cleanup } = await createIsolatedIframe(fullHtml, 900, true);
  try {
    const rootRect = rootEl.getBoundingClientRect();
    const canvas = await html2canvas(rootEl, {
      scale: 2,
      useCORS: true,
      allowTaint: false,
      backgroundColor: '#ffffff',
      logging: false,
      windowWidth: 900,
      height: Math.max(200, Math.ceil(rootRect.height)),
    });
    const jpgBlob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('Échec de la génération JPG.'))),
        'image/jpeg',
        0.92
      );
    });
    return { blob: jpgBlob, filename, mimeType };
  } finally {
    cleanup();
  }
}

export function downloadExportBlob(blob: Blob, filename: string): void {
  saveAs(blob, filename);
}

export async function shareExportBlob(
  blob: Blob,
  filename: string,
  title: string
): Promise<'shared' | 'downloaded' | 'cancelled'> {
  try {
    const file = new File([blob], filename, { type: blob.type || 'application/octet-stream' });
    if (
      typeof navigator !== 'undefined' &&
      typeof navigator.share === 'function' &&
      typeof navigator.canShare === 'function' &&
      navigator.canShare({ files: [file] })
    ) {
      await navigator.share({
        title,
        text: title,
        files: [file],
      });
      return 'shared';
    }
  } catch (err: any) {
    if (err?.name === 'AbortError') {
      return 'cancelled';
    }
  }
  saveAs(blob, filename);
  return 'downloaded';
}
