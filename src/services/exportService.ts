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
}

const ALLOWED_PROXY_SUFFIXES = ['jw.org', 'jw-cdn.org', 'jw-cdn.com'];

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
  const cleaned = stripVideoThumbnailMarkdown(rawMd).replace(/\r\n/g, '\n');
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
  const blob = new Blob([bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer], {
    type: mimeType,
  });
  return await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Impossible de lire les données image.'));
    reader.readAsDataURL(blob);
  });
}

async function measureDataUrlDimensions(dataUrl: string): Promise<{ width: number; height: number }> {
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
      return { dataUrl, bytes, width: 640, height: 420 };
    }
    return { dataUrl, bytes, width: dims.width, height: dims.height };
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

function renderInlineMarkdownLocal(text = '', btnColor = '#4a70b5'): string {
  let s = escapeHtmlTextLocal(text);
  s = s.replace(
    /!\[([^\]]*)\]\((https?:\/\/[^)\s]+)\)/gi,
    (_, alt, url) => {
      if (isVideoOrBroadcastThumbnail(url, alt)) return '';
      return `<figure style="margin:16px 0;text-align:center;break-inside:avoid;page-break-inside:avoid;"><img src="${url}" alt="${alt}" style="max-width:100%;width:auto;height:auto;max-height:360px;object-fit:contain;border-radius:8px;border:1px solid #e4e4e7;display:block;margin:0 auto;" />${
        alt
          ? `<figcaption style="font-size:12px;color:#52525b;font-style:italic;margin-top:6px;overflow-wrap:break-word;word-break:normal;">${alt}</figcaption>`
          : ''
      }</figure>`;
    }
  );
  s = s.replace(
    /\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/gi,
    (_, label, url) =>
      `<a href="${url}" target="_blank" rel="noopener noreferrer" style="color:${btnColor};text-decoration:underline;overflow-wrap:anywhere;word-break:break-word;">${label}</a>`
  );
  s = s.replace(/\*\*\*([^*]+)\*\*\*/g, `<strong style="color:${btnColor};"><em>$1</em></strong>`);
  s = s.replace(/\*\*([^*]+)\*\*/g, `<strong style="color:${btnColor};">$1</strong>`);
  s = s.replace(/\*([^*]+)\*/g, '<em>$1</em>');
  s = s.replace(
    /`([^`]+)`/g,
    '<code style="background:#f4f4f5;padding:1px 5px;border-radius:4px;font-size:0.9em;overflow-wrap:break-word;">$1</code>'
  );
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
  const title = String(params.title || 'Étude JW Study').trim();
  const typeLabel = String(params.typeLabel || 'Étude Biblique').trim();
  const date = String(params.date || '').trim();
  const content = stripVideoThumbnailMarkdown(String(params.content || '').trim());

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
    `<div style="background:#ffffff;color:#18181b;font-family:Inter,Arial,Helvetica,sans-serif;line-height:1.65;word-break:normal;overflow-wrap:break-word;hyphens:none;">`,
    `<header style="border-bottom:3px solid ${btnColor};padding-bottom:14px;margin-bottom:22px;break-inside:avoid;page-break-inside:avoid;">`,
    typeLabel
      ? `<div style="display:inline-block;background:${btnColor};color:#ffffff;font-size:10px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;padding:4px 10px;border-radius:6px;margin-bottom:10px;">${escapeHtmlTextLocal(typeLabel)}</div>`
      : '',
    `<h1 style="margin:0 0 6px 0;font-size:26px;font-weight:800;color:${btnColor};line-height:1.25;break-after:avoid;page-break-after:avoid;">${escapeHtmlTextLocal(title)}</h1>`,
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

    if (line.startsWith('### ')) {
      flushLists();
      htmlParts.push(
        `<h3 style="margin:18px 0 8px 0;font-size:16px;font-weight:700;color:${btnColor};break-after:avoid;page-break-after:avoid;">${renderInlineMarkdownLocal(line.replace(/^###\s+/, ''), btnColor)}</h3>`
      );
    } else if (line.startsWith('## ')) {
      flushLists();
      htmlParts.push(
        `<h2 style="margin:22px 0 10px 0;font-size:19px;font-weight:800;color:${btnColor};border-bottom:1px solid ${btnColor};padding-bottom:4px;break-after:avoid;page-break-after:avoid;">${renderInlineMarkdownLocal(line.replace(/^##\s+/, ''), btnColor)}</h2>`
      );
    } else if (line.startsWith('# ')) {
      flushLists();
      htmlParts.push(
        `<h1 style="margin:20px 0 10px 0;font-size:22px;font-weight:800;color:${btnColor};break-after:avoid;page-break-after:avoid;">${renderInlineMarkdownLocal(line.replace(/^#\s+/, ''), btnColor)}</h1>`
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
    const cleanedContent = stripVideoThumbnailMarkdown(params.content || '');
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

function sanitizeVideoThumbnailsInHtml(innerHtml: string): string {
  const parser = new DOMParser();
  const doc = parser.parseFromString(innerHtml, 'text/html');
  const imgs = Array.from(doc.querySelectorAll('img'));
  for (const img of imgs) {
    const src = img.getAttribute('src') || '';
    const alt = img.getAttribute('alt') || '';
    const fig = img.closest('figure');
    const figCap = fig?.querySelector('figcaption')?.textContent || '';
    if (!src || isVideoOrBroadcastThumbnail(src, alt || figCap)) {
      if (fig) {
        fig.remove();
      } else {
        img.remove();
      }
    }
  }
  return doc.body.innerHTML;
}

function buildStandaloneWhiteHtmlDocument(
  innerHtml: string,
  title: string,
  btnColor: string,
  forWordDoc = false
): string {
  const safeColor = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(btnColor) ? btnColor : '#4a70b5';
  const safeTitle = String(title || 'JW Study')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

  const wordXml = forWordDoc
    ? `<!--[if gte mso 9]><xml><w:WordDocument><w:View>Print</w:View><w:Zoom>100</w:Zoom><w:DoNotOptimizeForBrowser/></w:WordDocument></xml><![endif]-->`
    : '';

  const wordSectionStyles = forWordDoc
    ? `
      @page WordSection1 { size: 210mm 297mm; margin: 16mm 14mm 16mm 14mm; mso-header-margin: 8mm; mso-footer-margin: 8mm; }
      div.WordSection1 { page: WordSection1; }
      p, li, div { mso-pagination: widow-orphan; }
      h1, h2, h3, h4 { mso-pagination: lines-together; page-break-after: avoid; break-after: avoid; }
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
        font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, Helvetica, sans-serif;
        line-height: 1.62;
        font-size: 13.5px;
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
      h1, h2, h3, h4 {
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
        if (!src || isVideoOrBroadcastThumbnail(src, alt)) {
          const fig = img.closest('figure');
          if (fig) fig.remove();
          else img.remove();
          return;
        }
        const asset = await fetchImageAssetForExport(src);
        if (asset?.dataUrl) {
          img.removeAttribute('crossorigin');
          img.setAttribute('src', asset.dataUrl);
          // Compute proportional display box so html2canvas never clips or distorts
          const maxRenderW = widthPx - 64;
          const maxRenderH = 340;
          const ratio = Math.min(1, maxRenderW / asset.width, maxRenderH / asset.height);
          const dispW = Math.max(80, Math.round(asset.width * ratio));
          const dispH = Math.max(50, Math.round(asset.height * ratio));
          img.style.width = `${dispW}px`;
          img.style.height = `${dispH}px`;
          img.style.maxWidth = '100%';
          img.style.objectFit = 'contain';
        } else {
          // Graceful fallback: replace unreachable image with clean text reference
          const fallbackDiv = iframeDoc.createElement('div');
          fallbackDiv.style.fontSize = '12px';
          fallbackDiv.style.color = '#52525b';
          fallbackDiv.style.fontStyle = 'italic';
          fallbackDiv.textContent = alt ? `Illustration : ${alt}` : 'Illustration (lien externe)';
          img.replaceWith(fallbackDiv);
        }
      })
    );
  }

  // Ensure all embedded/proxied images finish decoding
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
  // Resize iframe height to full document scroll height so no overflow is cropped
  const totalHeight = Math.max(1200, Math.ceil(rootEl.scrollHeight + 80));
  iframe.style.height = `${totalHeight}px`;

  return {
    iframe,
    iframeDoc,
    rootEl,
    cleanup: () => {
      if (iframe.parentNode) {
        iframe.parentNode.removeChild(iframe);
      }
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
  iframeDoc: Document,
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

  const splitTallTextBlockIntoLines = (el: Element, baseKeepNext: boolean) => {
    const range = iframeDoc.createRange();
    range.selectNodeContents(el);
    const rects = Array.from(range.getClientRects()).filter((r) => r.height > 1 && r.width > 1);
    if (rects.length === 0) {
      const rr = getRelRect(el);
      if (rr.height > 0.5) blocks.push({ top: rr.top, bottom: rr.bottom, keepWithNext: baseKeepNext });
      return;
    }

    // Group client rects into visual horizontal lines
    const sorted = rects.sort((a, b) => a.top - b.top);
    const lines: Array<{ top: number; bottom: number }> = [];
    for (const rect of sorted) {
      const relTop = Math.max(0, rect.top - rootRect.top);
      const relBot = Math.max(0, rect.bottom - rootRect.top);
      const last = lines[lines.length - 1];
      if (!last || relTop > last.bottom - 3) {
        lines.push({ top: relTop, bottom: relBot });
      } else {
        last.bottom = Math.max(last.bottom, relBot);
      }
    }

    for (let i = 0; i < lines.length; i++) {
      blocks.push({
        top: lines[i].top,
        bottom: lines[i].bottom,
        keepWithNext: i === lines.length - 1 ? baseKeepNext : false,
      });
    }
  };

  const visit = (el: Element) => {
    const tag = el.tagName.toLowerCase();
    const rr = getRelRect(el);
    if (rr.height <= 0.5) return;

    if (tag === 'header') {
      if (rr.height <= pageHeightPx * 0.85) {
        blocks.push({ top: rr.top, bottom: rr.bottom, keepWithNext: false });
      } else {
        Array.from(el.children).forEach(visit);
      }
      return;
    }

    if (tag === 'h1' || tag === 'h2' || tag === 'h3' || tag === 'h4' || tag === 'h5' || tag === 'h6') {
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
      const bodyRows = Array.from(el.querySelectorAll('tbody tr'));
      const rows = bodyRows.length > 0 ? bodyRows : Array.from(el.querySelectorAll('tr')).filter((r) => !r.closest('thead'));
      for (const tr of rows) {
        const trRect = getRelRect(tr);
        if (trRect.height <= 0.5) continue;
        blocks.push({
          top: trRect.top,
          bottom: trRect.bottom,
          keepWithNext: false,
          tableId: tId,
          theadTop,
          theadBottom,
        });
      }
      return;
    }

    if (tag === 'ul' || tag === 'ol') {
      const items = Array.from(el.children).filter((c) => c.tagName.toLowerCase() === 'li');
      if (items.length === 0) {
        blocks.push({ top: rr.top, bottom: rr.bottom, keepWithNext: false });
        return;
      }
      items.forEach((li) => {
        const liRect = getRelRect(li);
        if (liRect.height <= pageHeightPx * 0.9) {
          blocks.push({ top: liRect.top, bottom: liRect.bottom, keepWithNext: false });
        } else {
          splitTallTextBlockIntoLines(li, false);
        }
      });
      return;
    }

    if (tag === 'blockquote') {
      if (rr.height <= pageHeightPx * 0.85) {
        blocks.push({ top: rr.top, bottom: rr.bottom, keepWithNext: false });
      } else if (el.children.length > 0) {
        Array.from(el.children).forEach(visit);
      } else {
        splitTallTextBlockIntoLines(el, false);
      }
      return;
    }

    if (tag === 'p' || tag === 'li') {
      if (rr.height <= pageHeightPx * 0.9) {
        blocks.push({ top: rr.top, bottom: rr.bottom, keepWithNext: false });
      } else {
        splitTallTextBlockIntoLines(el, false);
      }
      return;
    }

    // Container element (div, section, article, main, etc.)
    const children = Array.from(el.children);
    if (children.length === 0) {
      if (rr.height <= pageHeightPx * 0.9) {
        blocks.push({ top: rr.top, bottom: rr.bottom, keepWithNext: false });
      } else {
        splitTallTextBlockIntoLines(el, false);
      }
    } else {
      children.forEach(visit);
    }
  };

  visit(rootEl);
  return blocks
    .filter((b) => b.bottom > b.top + 0.5)
    .sort((a, b) => a.top - b.top);
}

interface PdfPageSlice {
  startY: number;
  endY: number;
  repeatThead?: { top: number; bottom: number };
}

function computePdfPageSlices(
  blocks: PdfAtomicBlock[],
  totalDomHeight: number,
  maxPageHeightPx: number
): PdfPageSlice[] {
  if (blocks.length === 0 || totalDomHeight <= maxPageHeightPx) {
    return [{ startY: 0, endY: totalDomHeight }];
  }

  const slices: PdfPageSlice[] = [];
  let pageStart = 0;
  let pendingRepeatThead: { top: number; bottom: number } | undefined;

  const getAvailableHeight = () => {
    const theadH = pendingRepeatThead
      ? Math.max(0, pendingRepeatThead.bottom - pendingRepeatThead.top) + 4
      : 0;
    return Math.max(120, maxPageHeightPx - theadH);
  };

  let i = 0;
  while (i < blocks.length) {
    const blk = blocks[i];
    const nextBlk = i + 1 < blocks.length ? blocks[i + 1] : null;
    const availH = getAvailableHeight();

    // Exact midpoint before a block so descenders/borders are never clipped
    const prevBot = i > 0 ? blocks[i - 1].bottom : 0;
    const safeCutBefore =
      i > 0 && blk.top >= prevBot ? Math.floor((prevBot + blk.top) / 2) : Math.max(0, Math.floor(blk.top - 3));

    const usedWithBlk = blk.bottom - pageStart;
    const shouldBreakForKeepNext =
      blk.keepWithNext &&
      nextBlk !== null &&
      safeCutBefore > pageStart + 40 &&
      nextBlk.bottom - pageStart > availH;

    if ((usedWithBlk > availH && safeCutBefore > pageStart + 40) || shouldBreakForKeepNext) {
      slices.push({
        startY: pageStart,
        endY: safeCutBefore,
        repeatThead: pendingRepeatThead,
      });
      pageStart = safeCutBefore;

      // Repeat table header cleanly on the new page if breaking inside a table body
      if (
        blk.tableId &&
        !blk.isTableHeader &&
        blk.theadTop !== undefined &&
        blk.theadBottom !== undefined
      ) {
        pendingRepeatThead = { top: blk.theadTop, bottom: blk.theadBottom };
      } else {
        pendingRepeatThead = undefined;
      }
      continue;
    }

    // Extreme fallback: a single atomic block (e.g. giant image) exceeds a full page on its own
    if (usedWithBlk > availH && safeCutBefore <= pageStart + 40) {
      slices.push({
        startY: pageStart,
        endY: blk.bottom + 2,
        repeatThead: pendingRepeatThead,
      });
      pageStart = blk.bottom + 2;
      pendingRepeatThead = undefined;
    }

    i += 1;
  }

  if (pageStart < totalDomHeight - 2) {
    slices.push({
      startY: pageStart,
      endY: totalDomHeight,
      repeatThead: pendingRepeatThead,
    });
  }

  return slices.filter((s) => s.endY > s.startY + 1);
}

async function buildPaginatedPdfBlob(fullHtml: string): Promise<Blob> {
  const renderWidthPx = 720;
  const pageW = 210; // A4 mm
  const pageH = 297; // A4 mm
  const marginX = 12;
  const marginTop = 12;
  const marginBottom = 15; // reserves subtle footer area
  const contentW = pageW - marginX * 2;
  const contentH = pageH - marginTop - marginBottom;
  const pxPerMm = renderWidthPx / contentW;
  const maxPageHeightPx = Math.floor(contentH * pxPerMm);

  const { iframeDoc, rootEl, cleanup } = await createIsolatedIframe(fullHtml, renderWidthPx, true);
  try {
    const rootRect = rootEl.getBoundingClientRect();
    const totalDomHeight = Math.max(100, Math.ceil(rootRect.height));
    const atomicBlocks = collectAtomicPdfBlocks(rootEl, iframeDoc, maxPageHeightPx);
    const slices = computePdfPageSlices(atomicBlocks, totalDomHeight, maxPageHeightPx);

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

    const renderSliceToDataUrl = (srcTopPx: number, srcHeightPx: number): string => {
      const sy = Math.max(0, Math.floor(srcTopPx * scaleY));
      const sh = Math.max(1, Math.min(canvas.height - sy, Math.ceil(srcHeightPx * scaleY)));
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

    for (let idx = 0; idx < slices.length; idx++) {
      if (idx > 0) pdf.addPage();
      const slice = slices[idx];
      let cursorY = marginTop;

      // Repeat table header row neatly at the top of continuation pages
      if (slice.repeatThead && slice.repeatThead.bottom > slice.repeatThead.top + 1) {
        const thH = slice.repeatThead.bottom - slice.repeatThead.top;
        const thImg = renderSliceToDataUrl(slice.repeatThead.top, thH);
        const thMmH = (thH / renderWidthPx) * contentW;
        pdf.addImage(thImg, 'JPEG', marginX, cursorY, contentW, thMmH, undefined, 'FAST');
        cursorY += thMmH + 0.8;
      }

      const sliceH = Math.max(1, slice.endY - slice.startY);
      const sliceImg = renderSliceToDataUrl(slice.startY, sliceH);
      let drawW = contentW;
      let drawH = (sliceH / renderWidthPx) * contentW;
      let drawX = marginX;

      // Never clip an oversized single block (scale proportionally to fit remaining printable height)
      const remainH = pageH - marginBottom - cursorY;
      if (drawH > remainH && remainH > 20) {
        const shrink = remainH / drawH;
        drawW *= shrink;
        drawH = remainH;
        drawX = marginX + (contentW - drawW) / 2;
      }

      pdf.addImage(sliceImg, 'JPEG', drawX, cursorY, drawW, drawH, undefined, 'FAST');
    }

    // Subtle page numbering footer
    const totalPages = pdf.getNumberOfPages();
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8.5);
    pdf.setTextColor(113, 113, 122);
    for (let p = 1; p <= totalPages; p++) {
      pdf.setPage(p);
      pdf.text(`Page ${p} / ${totalPages}`, pageW / 2, pageH - 6.5, { align: 'center' });
    }

    return pdf.output('blob');
  } finally {
    cleanup();
  }
}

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
      const text = child.textContent || '';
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
      const label = (el.textContent || href || '').trim();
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
        results.push(
          new TextRun({
            text: label,
            color: accentHex,
            size: 22,
          })
        );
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

  // Pre-fetch article images concurrently for crisp embedded DOCX rendering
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

    if (tag === 'h1' || tag === 'h2' || tag === 'h3' || tag === 'h4') {
      const headingMap: Record<string, (typeof HeadingLevel)[keyof typeof HeadingLevel]> = {
        h1: HeadingLevel.HEADING_1,
        h2: HeadingLevel.HEADING_2,
        h3: HeadingLevel.HEADING_3,
        h4: HeadingLevel.HEADING_4,
      };
      const sizeMap: Record<string, number> = { h1: 36, h2: 29, h3: 25, h4: 23 };
      const text = (el.textContent || '').trim();
      if (!text) return;
      children.push(
        new Paragraph({
          heading: headingMap[tag],
          keepNext: true,
          keepLines: true,
          widowControl: true,
          spacing: { before: tag === 'h1' ? 180 : 240, after: 100 },
          border:
            tag === 'h2'
              ? { bottom: { color: accentHex, size: 8, style: BorderStyle.SINGLE, space: 4 } }
              : undefined,
          children: [
            new TextRun({
              text,
              bold: true,
              color: accentHex,
              size: sizeMap[tag] || 25,
            }),
          ],
        })
      );
      return;
    }

    if (tag === 'p') {
      const runs = parseInlineNodesToDocx(el, accentHex);
      if (runs.length === 0) return;
      const textLen = (el.textContent || '').trim().length;
      children.push(
        new Paragraph({
          children: runs,
          widowControl: true,
          keepLines: inQuote || textLen <= 280,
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
        children.push(
          new Paragraph({
            indent: { left: inQuote ? 520 : 340 },
            widowControl: true,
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
      const maxCols = Math.max(
        1,
        ...rows.map((tr) => tr.querySelectorAll('th, td').length)
      );
      const colWidthTwips = Math.floor(9600 / maxCols);
      const docxRows = rows.map((tr, rowIdx) => {
        const cells = Array.from(tr.querySelectorAll('th, td'));
        const isHeaderRow = Boolean(tr.closest('thead')) || (rowIdx === 0 && cells.some((c) => c.tagName.toLowerCase() === 'th'));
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
      const alt = captionEl?.textContent?.trim() || imgEl?.getAttribute('alt')?.trim() || 'Illustration';
      if (!src || isVideoOrBroadcastThumbnail(src, alt)) return;

      const loaded = imageCache.get(src);
      if (loaded && loaded.bytes.byteLength > 0) {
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
      } else if (/^https?:\/\//i.test(src)) {
        children.push(
          new Paragraph({
            keepLines: true,
            spacing: { before: 120, after: 120 },
            children: [
              new TextRun({ text: 'Illustration : ', bold: true, color: accentHex, size: 20 }),
              new ExternalHyperlink({
                link: src,
                children: [
                  new TextRun({ text: alt, color: accentHex, underline: {}, italics: true, size: 20 }),
                ],
              }),
            ],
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
      const text = (el.textContent || '').trim();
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

  const cleanedInnerHtml = sanitizeVideoThumbnailsInHtml(formatted.formattedHtml || '<div></div>');

  if (format === 'doc') {
    const fullDocHtml = buildStandaloneWhiteHtmlDocument(
      cleanedInnerHtml,
      title,
      formatted.btnColor,
      true
    );
    const wordDocHtml = `\ufeff${fullDocHtml}`;
    return {
      blob: new Blob([wordDocHtml], { type: mimeType }),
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
    const fullHtml = buildStandaloneWhiteHtmlDocument(
      cleanedInnerHtml,
      title,
      formatted.btnColor,
      false
    );
    const pdfBlob = await buildPaginatedPdfBlob(fullHtml);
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
