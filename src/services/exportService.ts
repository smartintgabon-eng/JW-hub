import saveAs from 'file-saver';
import html2pdf from 'html2pdf.js';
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
  const response = await fetch('/api/format-export', {
    method: 'POST',
    cache: 'no-store',
    credentials: 'same-origin',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    signal: params.signal,
    body: JSON.stringify({
      title: params.title,
      type: params.type,
      typeLabel: params.typeLabel,
      date: params.date,
      content: params.content,
      format: params.format,
      btnColor: params.btnColor || '#4a70b5',
      language: params.language || 'fr',
    }),
  });

  const rawText = await response.text();
  if (isHtmlResponse(rawText, response.headers.get('content-type'))) {
    throw new Error(
      `Réponse HTML inattendue du serveur (${response.status}). Veuillez réessayer.`
    );
  }

  let parsed: any = null;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error(`Réponse JSON invalide du serveur (${response.status}).`);
  }

  if (!response.ok || parsed?.error) {
    throw new Error(String(parsed?.message || `Erreur serveur (${response.status}).`));
  }

  return {
    ok: true,
    format: params.format,
    formattedHtml: parsed?.formattedHtml || '',
    formattedMarkdown: parsed?.formattedMarkdown || '',
    btnColor: parsed?.btnColor || params.btnColor || '#4a70b5',
    usedFallback: Boolean(parsed?.usedFallback),
  };
}

function buildStandaloneWhiteHtmlDocument(innerHtml: string, title: string, btnColor: string): string {
  const safeColor = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(btnColor) ? btnColor : '#4a70b5';
  const safeTitle = String(title || 'JW Study')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

  return `<!DOCTYPE html>
<html lang="fr">
  <head>
    <meta charset="utf-8" />
    <title>${safeTitle}</title>
    <style>
      @page { size: A4; margin: 16mm; }
      html, body {
        margin: 0;
        padding: 0;
        background: #ffffff !important;
        color: #18181b !important;
        font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, Helvetica, sans-serif;
        line-height: 1.6;
        font-size: 14px;
      }
      #export-root {
        background: #ffffff;
        color: #18181b;
        padding: 28px 34px;
        max-width: 794px;
        margin: 0 auto;
        box-sizing: border-box;
      }
      h1, h2, h3, h4 { color: ${safeColor}; break-after: avoid; page-break-after: avoid; }
      blockquote { break-inside: avoid; page-break-inside: avoid; }
      figure { break-inside: avoid; page-break-inside: avoid; margin: 16px 0; text-align: center; }
      img { max-width: 100%; height: auto; border-radius: 8px; }
      table { width: 100%; border-collapse: collapse; margin: 14px 0; }
      th { background: ${safeColor}; color: #ffffff; }
      th, td { border: 1px solid #d4d4d8; padding: 8px 10px; vertical-align: top; }
      a { color: ${safeColor}; text-decoration: underline; word-break: break-word; }
      p, li { color: #18181b; }
    </style>
  </head>
  <body>
    <div id="export-root">${innerHtml}</div>
  </body>
</html>`;
}

async function createIsolatedIframe(fullHtml: string, widthPx = 794): Promise<{
  iframe: HTMLIFrameElement;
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

  // Wait briefly for images (with timeout so unreachable CORS images never hang export)
  const imgs = Array.from(iframeDoc.querySelectorAll('img'));
  if (imgs.length > 0) {
    await Promise.race([
      Promise.all(
        imgs.map(
          (img) =>
            new Promise<void>((resolve) => {
              img.setAttribute('crossorigin', 'anonymous');
              img.setAttribute('referrerpolicy', 'no-referrer');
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
  return {
    iframe,
    rootEl,
    cleanup: () => {
      if (iframe.parentNode) {
        iframe.parentNode.removeChild(iframe);
      }
    },
  };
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

function buildDocxFromFormattedHtml(formattedHtml: string, btnColor: string): Document {
  const accentHex = hexWithoutHash(btnColor);
  const parser = new DOMParser();
  const parsedDoc = parser.parseFromString(formattedHtml, 'text/html');
  const root = parsedDoc.body.firstElementChild || parsedDoc.body;
  const children: Array<Paragraph | Table> = [];

  const visitBlock = (el: Element, inQuote = false) => {
    const tag = el.tagName.toLowerCase();

    if (tag === 'h1' || tag === 'h2' || tag === 'h3' || tag === 'h4') {
      const headingMap: Record<string, (typeof HeadingLevel)[keyof typeof HeadingLevel]> = {
        h1: HeadingLevel.HEADING_1,
        h2: HeadingLevel.HEADING_2,
        h3: HeadingLevel.HEADING_3,
        h4: HeadingLevel.HEADING_4,
      };
      const sizeMap: Record<string, number> = { h1: 38, h2: 30, h3: 26, h4: 24 };
      const text = (el.textContent || '').trim();
      if (!text) return;
      children.push(
        new Paragraph({
          heading: headingMap[tag],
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
              size: sizeMap[tag] || 26,
            }),
          ],
        })
      );
      return;
    }

    if (tag === 'p') {
      const runs = parseInlineNodesToDocx(el, accentHex);
      if (runs.length === 0) return;
      children.push(
        new Paragraph({
          children: runs,
          spacing: { after: 90 },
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
            spacing: { after: 60 },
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
              spacing: { before: 100, after: 100 },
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
      const docxRows = rows.map((tr) => {
        const cells = Array.from(tr.querySelectorAll('th, td'));
        return new TableRow({
          children: cells.map((cell) => {
            const isHeader = cell.tagName.toLowerCase() === 'th';
            const runs = parseInlineNodesToDocx(cell, isHeader ? 'FFFFFF' : accentHex, {
              bold: isHeader,
              color: isHeader ? 'FFFFFF' : '18181B',
            });
            return new TableCell({
              shading: isHeader
                ? { type: ShadingType.CLEAR, color: 'auto', fill: accentHex }
                : undefined,
              borders: {
                top: { style: BorderStyle.SINGLE, size: 4, color: isHeader ? accentHex : 'D4D4D8' },
                bottom: { style: BorderStyle.SINGLE, size: 4, color: isHeader ? accentHex : 'D4D4D8' },
                left: { style: BorderStyle.SINGLE, size: 4, color: isHeader ? accentHex : 'D4D4D8' },
                right: { style: BorderStyle.SINGLE, size: 4, color: isHeader ? accentHex : 'D4D4D8' },
              },
              children: [new Paragraph({ children: runs, spacing: { before: 60, after: 60 } })],
            });
          }),
        });
      });
      children.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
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
      if (src && /^https?:\/\//i.test(src)) {
        children.push(
          new Paragraph({
            spacing: { before: 120, after: 120 },
            children: [
              new TextRun({ text: 'Illustration : ', bold: true, color: accentHex, size: 20 }),
              new ExternalHyperlink({
                link: src,
                children: [new TextRun({ text: alt, color: accentHex, underline: {}, italics: true, size: 20 })],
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

    // Container tags: div, section, article, header, footer, main
    const childEls = Array.from(el.children);
    if (childEls.length === 0) {
      const text = (el.textContent || '').trim();
      if (text) {
        children.push(
          new Paragraph({
            children: [new TextRun({ text, color: '18181B', size: 22 })],
            spacing: { after: 80 },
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
            margin: { top: 720, bottom: 720, left: 720, right: 720 },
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
    const mdText = formatted.formattedMarkdown || '';
    return {
      blob: new Blob([mdText], { type: mimeType }),
      filename,
      mimeType,
    };
  }

  const innerHtml = formatted.formattedHtml || '<div></div>';
  const fullHtml = buildStandaloneWhiteHtmlDocument(innerHtml, title, formatted.btnColor);

  if (format === 'doc') {
    const wordDocHtml = `\ufeff${fullHtml.replace(
      '<html lang="fr">',
      '<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40" lang="fr">'
    )}`;
    return {
      blob: new Blob([wordDocHtml], { type: mimeType }),
      filename,
      mimeType,
    };
  }

  if (format === 'docx') {
    const doc = buildDocxFromFormattedHtml(innerHtml, formatted.btnColor);
    const blob = await Packer.toBlob(doc);
    return { blob, filename, mimeType };
  }

  if (format === 'pdf') {
    const { rootEl, cleanup } = await createIsolatedIframe(fullHtml, 794);
    try {
      const worker = html2pdf()
        .set({
          margin: 12,
          filename,
          image: { type: 'jpeg', quality: 0.96 },
          html2canvas: {
            scale: 2,
            useCORS: true,
            allowTaint: false,
            backgroundColor: '#ffffff',
            logging: false,
          },
          jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
        })
        .from(rootEl);

      const pdfBlob: Blob = await worker.outputPdf('blob');
      return { blob: pdfBlob, filename, mimeType };
    } finally {
      cleanup();
    }
  }

  // format === 'jpg'
  const { rootEl, cleanup } = await createIsolatedIframe(fullHtml, 900);
  try {
    const canvas = await html2canvas(rootEl, {
      scale: 2,
      useCORS: true,
      allowTaint: false,
      backgroundColor: '#ffffff',
      logging: false,
      windowWidth: 900,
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

  downloadExportBlob(blob, filename);
  return 'downloaded';
}
