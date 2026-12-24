import { GeneratedStudy } from '../types';

const EXCLUDED_HEADING_RE =
  /^(sommaire|table des mati[èe]res|tableau synth[ée]tique|sources?|r[ée]f[ée]rences?|fiche pratique|conclusion|diagnostic)\b/i;

const TRAILING_MEDIA_HEADING_RE =
  /^##\s+(?:accompagnements?\s*&\s*m[ée]dias(?:\s+officiels)?|ressources?\s*&\s*m[ée]dias(?:\s+associ[ée]s)?|accompagnements?\s*&\s*ressources?|images?\s*&\s*analyse\s+visuelle(?:\s+d[ée]taill[ée]e)?|vid[ée]os?\s*(?:jw\.org)?\s*(?:associ[ée]es|officiels)?)\s*$/i;

const MEDIA_STOP_HEADING_RE =
  /^(?:##\s+sources?\b|>\s*\*\*fiche pratique|diagnostic\s*:)/i;

interface ExtractedMediaItem {
  kind: 'image' | 'video' | 'citation';
  raw: string;
  label: string;
  tokens: Set<string>;
}

const STOP_WORDS = new Set([
  'les', 'des', 'une', 'dans', 'pour', 'sur', 'par', 'aux', 'avec', 'sans',
  'plus', 'tout', 'tous', 'toute', 'toutes', 'etre', 'avoir', 'faire', 'comme',
  'cette', 'sont', 'mais', 'elle', 'nous', 'vous', 'leur', 'leurs', 'ainsi',
  'donc', 'chez', 'vers', 'sous', 'entre', 'dont', 'quoi', 'quand', 'comment',
  'illustration', 'image', 'video', 'videos', 'officielle', 'officiel', 'associee',
  'associes', 'jw', 'org', 'mp4', 'telecharger', 'the', 'and', 'for', 'with',
  'from', 'that', 'this', 'para', 'con', 'los', 'las', 'una', 'por',
]);

function normalizeText(value = ''): string {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function tokenize(value = ''): Set<string> {
  const words = normalizeText(value)
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !STOP_WORDS.has(w));
  return new Set(words);
}

function extractMediaItemsFromSection(sectionText: string): {
  items: ExtractedMediaItem[];
  leftoverLines: string[];
} {
  const lines = sectionText.split('\n');
  const items: ExtractedMediaItem[] = [];
  const leftoverLines: string[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) continue;
    // Skip trailing sub-headings like "### Vidéos JW.org associées"
    if (/^###\s+(?:vid[ée]os?|images?|articles?|ressources?|liens?)/i.test(trimmed)) {
      continue;
    }

    // Markdown image: ![caption](url)
    const imgMatch = trimmed.match(/^!\[([^\]]*)\]\((https?:\/\/[^)\s]+)\)/i);
    if (imgMatch) {
      const caption = imgMatch[1]?.trim() || 'Illustration';
      const blockParts = [trimmed];
      // Keep immediately following non-heading short analysis paragraph attached to the image
      let lookAhead = i + 1;
      while (lookAhead < lines.length) {
        const nextTrim = lines[lookAhead].trim();
        if (!nextTrim) {
          lookAhead++;
          if (blockParts.length > 1) break;
          continue;
        }
        if (
          nextTrim.startsWith('#') ||
          nextTrim.startsWith('![') ||
          /^[-*]\s+\[/.test(nextTrim) ||
          nextTrim.startsWith('>')
        ) {
          break;
        }
        blockParts.push(nextTrim);
        i = lookAhead;
        lookAhead++;
        // Attach at most 2 short description lines per image
        if (blockParts.length >= 3) break;
      }

      const rawBlock = blockParts.join('\n\n');
      items.push({
        kind: 'image',
        raw: rawBlock,
        label: caption,
        tokens: tokenize(`${caption} ${blockParts.slice(1).join(' ')}`),
      });
      continue;
    }

    // Bullet video/article link: - [Title](url) ...
    const bulletLinkMatch = trimmed.match(/^[-*]\s+\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)(.*)$/i);
    if (bulletLinkMatch) {
      const title = bulletLinkMatch[1]?.trim() || 'Ressource';
      const rest = bulletLinkMatch[3]?.trim() || '';
      const isVideo = /video|vidéo|mp4|télécharger|\(\d+:\d+\)|lank=/i.test(`${trimmed}`);
      items.push({
        kind: isVideo ? 'video' : 'citation',
        raw: isVideo
          ? `> **Vidéo associée :** [${title}](${bulletLinkMatch[2]})${rest ? ` ${rest}` : ''}`
          : `> **Article lié :** [${title}](${bulletLinkMatch[2]})${rest ? ` ${rest}` : ''}`,
        label: title,
        tokens: tokenize(`${title} ${rest}`),
      });
      continue;
    }

    leftoverLines.push(line);
  }

  return { items, leftoverLines };
}

function findBodySections(bodyLines: string[]): Array<{
  title: string;
  startLine: number;
  endLine: number;
  tokens: Set<string>;
}> {
  const headings: Array<{ title: string; startLine: number; level: number }> = [];
  for (let i = 0; i < bodyLines.length; i++) {
    const m = bodyLines[i].match(/^(#{2,3})\s+(.+)$/);
    if (!m) continue;
    const level = m[1].length;
    const title = m[2].replace(/\*/g, '').trim();
    if (EXCLUDED_HEADING_RE.test(normalizeText(title))) continue;
    headings.push({ title, startLine: i, level });
  }

  // Prefer ### sub-sections if there are at least 2 (specific questions / talks / points)
  const h3Sections = headings.filter((h) => h.level === 3);
  const chosen = h3Sections.length >= 2 ? h3Sections : headings;
  if (chosen.length === 0) return [];

  return chosen.map((h, idx) => {
    const nextStart =
      idx + 1 < chosen.length
        ? chosen[idx + 1].startLine
        : bodyLines.length;
    const contentText = bodyLines.slice(h.startLine, nextStart).join(' ');
    return {
      title: h.title,
      startLine: h.startLine,
      endLine: nextStart,
      tokens: tokenize(contentText),
    };
  });
}

function scoreSectionMatch(itemTokens: Set<string>, sectionTokens: Set<string>): number {
  let score = 0;
  itemTokens.forEach((tok) => {
    if (sectionTokens.has(tok)) {
      score += tok.length >= 6 ? 3 : 2;
    } else if (tok.length >= 5) {
      const prefix = tok.slice(0, 5);
      for (const sTok of sectionTokens) {
        if (sTok.startsWith(prefix)) {
          score += 1;
          break;
        }
      }
    }
  });
  return score;
}

/**
 * Automatically redistributes trailing grouped media/image/video/article blocks
 * into the most relevant body sections for saved studies WITHOUT calling AI.
 * Leaves RECHERCHES layout strictly unchanged.
 */
export function redistributeMediaInline(study?: Pick<GeneratedStudy, 'type' | 'content'> | null): string {
  const original = String(study?.content || '');
  if (!original || study?.type === 'RECHERCHES') {
    return original;
  }

  const lines = original.split('\n');
  const mediaBlocks: Array<{ start: number; end: number }> = [];

  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (!TRAILING_MEDIA_HEADING_RE.test(trimmed)) continue;

    // Locate end of this media block (next major ## heading, Fiche Pratique, Sources, or Diagnostic)
    let end = lines.length;
    for (let j = i + 1; j < lines.length; j++) {
      const jt = lines[j].trim();
      if (MEDIA_STOP_HEADING_RE.test(jt) || (/^##\s+/.test(jt) && !TRAILING_MEDIA_HEADING_RE.test(jt))) {
        end = j;
        break;
      }
    }
    mediaBlocks.push({ start: i, end });
    i = end - 1;
  }

  if (mediaBlocks.length === 0) {
    return original;
  }

  const extractedItems: ExtractedMediaItem[] = [];
  const keepLine = new Array<boolean>(lines.length).fill(true);

  for (const block of mediaBlocks) {
    const sliceText = lines.slice(block.start + 1, block.end).join('\n');
    const { items } = extractMediaItemsFromSection(sliceText);
    if (items.length === 0) continue;

    extractedItems.push(...items);
    for (let k = block.start; k < block.end; k++) {
      keepLine[k] = false;
    }
  }

  if (extractedItems.length === 0) {
    return original;
  }

  const bodyLines = lines.filter((_, idx) => keepLine[idx]);

  // Separate trailing footer (Fiche Pratique / Sources / Diagnostic) so media never lands after Sources
  let bodyCutoff = bodyLines.length;
  for (let i = 0; i < bodyLines.length; i++) {
    const trimmed = bodyLines[i].trim();
    if (MEDIA_STOP_HEADING_RE.test(trimmed)) {
      bodyCutoff = i;
      break;
    }
  }

  const mainBody = bodyLines.slice(0, bodyCutoff);
  const trailingFooter = bodyLines.slice(bodyCutoff);
  const sections = findBodySections(mainBody);

  if (sections.length === 0) {
    // No clear sections to attach into — keep original untouched to avoid losing content
    return original;
  }

  const insertionsByLine = new Map<number, string[]>();
  const usedCounts = new Array<number>(sections.length).fill(0);

  extractedItems.forEach((item, itemIdx) => {
    let bestIdx = -1;
    let bestScore = -1;

    for (let sIdx = 0; sIdx < sections.length; sIdx++) {
      const kwScore = scoreSectionMatch(item.tokens, sections[sIdx].tokens);
      const balancePenalty = usedCounts[sIdx] * 1.5;
      const adjusted = kwScore - balancePenalty;
      if (kwScore > 0 && adjusted > bestScore) {
        bestScore = adjusted;
        bestIdx = sIdx;
      }
    }

    if (bestIdx === -1) {
      // Spread evenly across the body sections in reading order
      const proportionalIdx = Math.min(
        sections.length - 1,
        Math.floor((itemIdx / Math.max(1, extractedItems.length)) * sections.length)
      );
      bestIdx = proportionalIdx;
    }

    usedCounts[bestIdx] += 1;
    const insertAt = sections[bestIdx].endLine;
    const existing = insertionsByLine.get(insertAt) || [];
    existing.push(item.raw);
    insertionsByLine.set(insertAt, existing);
  });

  // Insert from bottom to top to keep indices valid
  const sortedInsertPoints = Array.from(insertionsByLine.entries()).sort((a, b) => b[0] - a[0]);
  const updatedMain = [...mainBody];

  for (const [lineIdx, chunks] of sortedInsertPoints) {
    updatedMain.splice(lineIdx, 0, '', ...chunks.flatMap((c) => [c, '']));
  }

  return [...updatedMain, ...trailingFooter]
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
