import {
  COLOR_CATALOG,
  COLOR_FAMILIES,
  MOOD_FILTERS,
  ColorEntry,
  ColorFamilyDefinition,
  MoodFilterDefinition,
} from '../data/colorCatalog';

export interface ColorResultItem {
  id: string;
  hex: string;
  nameFr: string;
  nameEn: string;
  nameEs: string;
  htmlName?: string;
  rgb: string;
  hsl: string;
  luminance: number;
  isExactCode?: boolean;
  closestNameFr?: string;
}

export interface ColorSearchResponse {
  mode: 'empty' | 'exact_code' | 'clarification' | 'matches' | 'none';
  needsClarification: boolean;
  prompt: string;
  results: ColorResultItem[];
  exactMatch?: ColorResultItem;
}

export function normalizeColorText(input: string): string {
  return String(input || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/['’\-_/.,;:()]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

export function hexToRgbTuple(hex: string): [number, number, number] {
  const clean = normalizeHex(hex) || '#000000';
  const r = parseInt(clean.slice(1, 3), 16);
  const g = parseInt(clean.slice(3, 5), 16);
  const b = parseInt(clean.slice(5, 7), 16);
  return [r, g, b];
}

export function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (n: number) => clampByte(n).toString(16).padStart(2, '0').toUpperCase();
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

export function hexToHslString(hex: string): string {
  const [rRaw, gRaw, bRaw] = hexToRgbTuple(hex);
  const r = rRaw / 255;
  const g = gRaw / 255;
  const b = bRaw / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (delta !== 0) {
    s = delta / (1 - Math.abs(2 * l - 1));
    if (max === r) h = ((g - b) / delta) % 6;
    else if (max === g) h = (b - r) / delta + 2;
    else h = (r - g) / delta + 4;
    h = Math.round(h * 60);
    if (h < 0) h += 360;
  }
  return `hsl(${h}, ${Math.round(s * 100)}%, ${Math.round(l * 100)}%)`;
}

export function hexToRgbString(hex: string): string {
  const [r, g, b] = hexToRgbTuple(hex);
  return `rgb(${r}, ${g}, ${b})`;
}

export function getColorLuminance(hex: string): number {
  const [r, g, b] = hexToRgbTuple(hex);
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
}

export function hslToHex(hRaw: number, sRaw: number, lRaw: number): string {
  const h = ((hRaw % 360) + 360) % 360;
  const s = Math.max(0, Math.min(100, sRaw)) / 100;
  const l = Math.max(0, Math.min(100, lRaw)) / 100;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  let r = 0;
  let g = 0;
  let b = 0;
  if (h < 60) [r, g, b] = [c, x, 0];
  else if (h < 120) [r, g, b] = [x, c, 0];
  else if (h < 180) [r, g, b] = [0, c, x];
  else if (h < 240) [r, g, b] = [0, x, c];
  else if (h < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  return rgbToHex((r + m) * 255, (g + m) * 255, (b + m) * 255);
}

export function normalizeHex(input: string): string | null {
  const raw = String(input || '').trim().replace(/^#/, '');
  if (!/^[0-9a-f]+$/i.test(raw)) return null;
  if (raw.length === 3 || raw.length === 4) {
    const r = raw[0] + raw[0];
    const g = raw[1] + raw[1];
    const b = raw[2] + raw[2];
    return `#${r}${g}${b}`.toUpperCase();
  }
  if (raw.length === 6 || raw.length === 8) {
    return `#${raw.slice(0, 6)}`.toUpperCase();
  }
  return null;
}

export function parseCssColorCode(input: string): string | null {
  const trimmed = String(input || '').trim();
  if (!trimmed) return null;

  // Hex with # or bare 3/6/8-digit hex containing at least one digit or explicit #
  if (trimmed.startsWith('#')) {
    const hex = normalizeHex(trimmed);
    if (hex) return hex;
  } else if (/^[0-9a-f]{3}$|^[0-9a-f]{6}$|^[0-9a-f]{8}$/i.test(trimmed)) {
    // Avoid mistaking 3-letter words like "red" (contains non-hex) or "bad"/"cab" if exact HTML/word? Only treat as hex when it has a digit or is 6 chars
    if (/\d/.test(trimmed) || trimmed.length === 6) {
      const hex = normalizeHex(trimmed);
      if (hex) return hex;
    }
  }

  // rgb(r, g, b) / rgba(r, g, b, a) / modern space syntax
  const rgbMatch = trimmed.match(
    /^rgba?\(\s*(\d{1,3})\s*[,\s]\s*(\d{1,3})\s*[,\s]\s*(\d{1,3})(?:\s*[,/]\s*[\d.]+%?)?\s*\)$/i
  );
  if (rgbMatch) {
    const r = Number(rgbMatch[1]);
    const g = Number(rgbMatch[2]);
    const b = Number(rgbMatch[3]);
    if (r <= 255 && g <= 255 && b <= 255) {
      return rgbToHex(r, g, b);
    }
  }

  // hsl(h, s%, l%) / hsla(h, s%, l%, a)
  const hslMatch = trimmed.match(
    /^hsla?\(\s*(-?\d+(?:\.\d+)?)(?:deg)?\s*[,\s]\s*(\d{1,3}(?:\.\d+)?)%\s*[,\s]\s*(\d{1,3}(?:\.\d+)?)%(?:\s*[,/]\s*[\d.]+%?)?\s*\)$/i
  );
  if (hslMatch) {
    return hslToHex(Number(hslMatch[1]), Number(hslMatch[2]), Number(hslMatch[3]));
  }

  return null;
}

interface IndexedColor {
  entry: ColorEntry;
  item: ColorResultItem;
  normFr: string;
  normEn: string;
  normEs: string;
  normHtml: string;
  normAliases: string[];
  allTokens: string[];
  searchBlob: string;
  rgbTuple: [number, number, number];
}

function toResultItem(entry: ColorEntry): ColorResultItem {
  return {
    id: entry.id,
    hex: entry.hex,
    nameFr: entry.nameFr,
    nameEn: entry.nameEn,
    nameEs: entry.nameEs,
    htmlName: entry.htmlName,
    rgb: hexToRgbString(entry.hex),
    hsl: hexToHslString(entry.hex),
    luminance: getColorLuminance(entry.hex),
  };
}

// Pre-built indexes for sub-millisecond search
const INDEXED_COLORS: IndexedColor[] = COLOR_CATALOG.map((entry) => {
  const normFr = normalizeColorText(entry.nameFr);
  const normEn = normalizeColorText(entry.nameEn);
  const normEs = normalizeColorText(entry.nameEs);
  const normHtml = entry.htmlName ? entry.htmlName.toLowerCase() : '';
  const normAliases = (entry.aliases || []).map(normalizeColorText);
  const tagWords = (entry.tags || []).map(normalizeColorText);
  const rawBlob = [normFr, normEn, normEs, normHtml, ...normAliases, ...tagWords].join(' ');
  const tokenSet = new Set(rawBlob.split(' ').filter(Boolean));
  return {
    entry,
    item: toResultItem(entry),
    normFr,
    normEn,
    normEs,
    normHtml,
    normAliases,
    allTokens: Array.from(tokenSet),
    searchBlob: rawBlob,
    rgbTuple: hexToRgbTuple(entry.hex),
  };
});

const HEX_TO_INDEXED = new Map<string, IndexedColor>();
const HTML_NAME_TO_INDEXED = new Map<string, IndexedColor>();

for (const idx of INDEXED_COLORS) {
  if (idx.normHtml) {
    HTML_NAME_TO_INDEXED.set(idx.normHtml, idx);
  }
  const existing = HEX_TO_INDEXED.get(idx.entry.hex);
  if (!existing || (!existing.entry.htmlName && idx.entry.htmlName)) {
    HEX_TO_INDEXED.set(idx.entry.hex, idx);
  }
}

const FAMILY_TRIGGER_MAP = new Map<string, ColorFamilyDefinition>();
for (const fam of COLOR_FAMILIES) {
  for (const trig of fam.triggers) {
    FAMILY_TRIGGER_MAP.set(normalizeColorText(trig), fam);
  }
}

const MOOD_TRIGGER_MAP = new Map<string, MoodFilterDefinition>();
for (const mood of MOOD_FILTERS) {
  for (const trig of mood.triggers) {
    MOOD_TRIGGER_MAP.set(normalizeColorText(trig), mood);
  }
}

export function getClosestNamedColor(hex: string): ColorResultItem | null {
  const norm = normalizeHex(hex);
  if (!norm) return null;
  const exact = HEX_TO_INDEXED.get(norm);
  if (exact) return exact.item;

  const [r, g, b] = hexToRgbTuple(norm);
  let best: IndexedColor | null = null;
  let bestDist = Infinity;
  for (const idx of INDEXED_COLORS) {
    const dr = r - idx.rgbTuple[0];
    const dg = g - idx.rgbTuple[1];
    const db = b - idx.rgbTuple[2];
    const dist = dr * dr + dg * dg + db * db;
    if (dist < bestDist) {
      bestDist = dist;
      best = idx;
    }
  }
  return best ? best.item : null;
}

export function getColorMeta(hex: string): ColorResultItem {
  const norm = normalizeHex(hex) || '#4A70B5';
  const exact = HEX_TO_INDEXED.get(norm);
  if (exact) {
    return exact.item;
  }
  const closest = getClosestNamedColor(norm);
  return {
    id: `custom_${norm.slice(1)}`,
    hex: norm,
    nameFr: closest ? `Proche de ${closest.nameFr}` : `Couleur ${norm}`,
    nameEn: closest ? `Near ${closest.nameEn}` : norm,
    nameEs: closest ? `Cerca de ${closest.nameEs}` : norm,
    rgb: hexToRgbString(norm),
    hsl: hexToHslString(norm),
    luminance: getColorLuminance(norm),
    isExactCode: true,
    closestNameFr: closest?.nameFr,
  };
}

function resolveShadesLightToDark(hexList: string[]): ColorResultItem[] {
  const items: ColorResultItem[] = [];
  const seen = new Set<string>();
  for (const rawHex of hexList) {
    const hex = normalizeHex(rawHex);
    if (!hex || seen.has(hex)) continue;
    seen.add(hex);
    items.push(getColorMeta(hex));
  }
  return items.sort((a, b) => b.luminance - a.luminance);
}

function isCloseEdit(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  if (a.length < 4 || b.length < 4) return false;
  let diffs = 0;
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i++;
      j++;
    } else {
      diffs++;
      if (diffs > 1) return false;
      if (a.length > b.length) i++;
      else if (b.length > a.length) j++;
      else {
        i++;
        j++;
      }
    }
  }
  if (i < a.length || j < b.length) diffs++;
  return diffs <= 1;
}

function findNearestByHex(hex: string, limit = 8): ColorResultItem[] {
  const [r, g, b] = hexToRgbTuple(hex);
  const scored = INDEXED_COLORS.map((idx) => {
    const dr = r - idx.rgbTuple[0];
    const dg = g - idx.rgbTuple[1];
    const db = b - idx.rgbTuple[2];
    return { idx, dist: dr * dr + dg * dg + db * db };
  }).sort((a, b2) => a.dist - b2.dist);

  const seen = new Set<string>([hex.toUpperCase()]);
  const out: ColorResultItem[] = [];
  for (const s of scored) {
    if (seen.has(s.idx.entry.hex)) continue;
    seen.add(s.idx.entry.hex);
    out.push(s.idx.item);
    if (out.length >= limit) break;
  }
  return out;
}

export function searchColors(rawQuery: string, limit = 16): ColorSearchResponse {
  const trimmed = String(rawQuery || '').trim();
  if (!trimmed) {
    return {
      mode: 'empty',
      needsClarification: false,
      prompt: '',
      results: [],
    };
  }

  // 1. Exact HEX / RGB / RGBA / HSL / HSLA code
  const parsedHex = parseCssColorCode(trimmed);
  if (parsedHex) {
    const meta = getColorMeta(parsedHex);
    const nearby = findNearestByHex(parsedHex, 8);
    return {
      mode: 'exact_code',
      needsClarification: false,
      prompt: `Code reconnu : ${meta.hex} (${meta.rgb})`,
      exactMatch: { ...meta, isExactCode: true },
      results: [{ ...meta, isExactCode: true }, ...nearby],
    };
  }

  // 2. Partial HEX prefix search (e.g. "#4a7", "#ff8")
  if (trimmed.startsWith('#') && /^#[0-9a-f]{1,5}$/i.test(trimmed)) {
    const prefix = trimmed.toUpperCase();
    const matches: ColorResultItem[] = [];
    const seen = new Set<string>();
    for (const idx of INDEXED_COLORS) {
      if (idx.entry.hex.startsWith(prefix) && !seen.has(idx.entry.hex)) {
        seen.add(idx.entry.hex);
        matches.push(idx.item);
        if (matches.length >= limit) break;
      }
    }
    return {
      mode: matches.length > 0 ? 'matches' : 'none',
      needsClarification: false,
      prompt: matches.length > 0 ? `Codes commençant par ${prefix}` : `Aucun code trouvé pour ${prefix}`,
      results: matches,
    };
  }

  const norm = normalizeColorText(trimmed);
  if (!norm) {
    return {
      mode: 'empty',
      needsClarification: false,
      prompt: '',
      results: [],
    };
  }

  const compactHtml = norm.replace(/\s+/g, '');
  const tokens = norm.split(' ').filter(Boolean);

  // 3. Single-word broad family trigger (e.g. "bleu", "blue", "azul", "vert", "rose", "gris"...)
  //    Ask the user to specify the shade with 12–16 light→dark choices!
  if (tokens.length === 1) {
    const fam = FAMILY_TRIGGER_MAP.get(tokens[0]);
    if (fam) {
      const shades = resolveShadesLightToDark(fam.shades);
      return {
        mode: 'clarification',
        needsClarification: true,
        prompt: `Précisez la nuance de ${fam.labelFr} souhaitée (${shades.length} choix du clair au foncé) :`,
        results: shades,
      };
    }

    const mood = MOOD_TRIGGER_MAP.get(tokens[0]);
    if (mood) {
      const shades = resolveShadesLightToDark(mood.shades);
      return {
        mode: 'clarification',
        needsClarification: true,
        prompt: `Précisez la teinte ${mood.labelFr} souhaitée (${shades.length} choix du clair au foncé) :`,
        results: shades,
      };
    }

    // 4. Exact HTML/CSS single-token name (e.g. "cornflowerblue", "rebeccapurple", "aliceblue")
    const exactHtml = HTML_NAME_TO_INDEXED.get(compactHtml);
    if (exactHtml) {
      const sameFamily = INDEXED_COLORS.filter(
        (c) => c.entry.family === exactHtml.entry.family && c.entry.hex !== exactHtml.entry.hex
      )
        .slice(0, 7)
        .map((c) => c.item);
      const uniqueNearby: ColorResultItem[] = [];
      const seen = new Set<string>([exactHtml.entry.hex]);
      for (const item of sameFamily) {
        if (!seen.has(item.hex)) {
          seen.add(item.hex);
          uniqueNearby.push(item);
        }
      }
      return {
        mode: 'exact_code',
        needsClarification: false,
        prompt: `Nom HTML/CSS officiel : ${exactHtml.entry.htmlName}`,
        exactMatch: exactHtml.item,
        results: [exactHtml.item, ...uniqueNearby],
      };
    }
  }

  // 5. Ranked fuzzy & multi-word search across FR / EN / ES / HTML names / aliases / tags
  const scored: Array<{ idx: IndexedColor; score: number }> = [];

  for (const idx of INDEXED_COLORS) {
    let score = 0;

    if (idx.normHtml && idx.normHtml === compactHtml) {
      score = 1200;
    } else if (idx.normFr === norm || idx.normEn === norm || idx.normEs === norm) {
      score = 1100;
    } else if (idx.normAliases.some((a) => a === norm)) {
      score = 950;
    } else if (
      idx.normFr.startsWith(norm) ||
      idx.normEn.startsWith(norm) ||
      idx.normEs.startsWith(norm) ||
      (idx.normHtml && idx.normHtml.startsWith(compactHtml))
    ) {
      score = 780;
    } else if (idx.normAliases.some((a) => a.startsWith(norm))) {
      score = 650;
    } else if (tokens.every((t) => idx.searchBlob.includes(t))) {
      score = 500 + tokens.length * 40;
      if (idx.normFr.includes(norm) || idx.normEn.includes(norm) || idx.normEs.includes(norm)) {
        score += 120;
      }
      if (tokens.every((t) => idx.allTokens.includes(t))) {
        score += 90;
      }
    } else if (tokens.length === 1 && tokens[0].length >= 4) {
      const t = tokens[0];
      if (idx.allTokens.some((tok) => tok.startsWith(t))) {
        score = 320;
      } else if (idx.allTokens.some((tok) => isCloseEdit(t, tok))) {
        score = 220;
      }
    } else if (tokens.length > 1) {
      let matchedTokens = 0;
      for (const t of tokens) {
        if (idx.searchBlob.includes(t)) {
          matchedTokens++;
        } else if (t.length >= 4 && idx.allTokens.some((tok) => isCloseEdit(t, tok))) {
          matchedTokens += 0.7;
        }
      }
      if (matchedTokens >= tokens.length * 0.6) {
        score = Math.round(180 * (matchedTokens / tokens.length));
      }
    }

    if (score > 0) {
      // Slight boost for official HTML names and exact family tie-breaker
      if (idx.entry.htmlName) score += 10;
      scored.push({ idx, score });
    }
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return b.idx.item.luminance - a.idx.item.luminance;
  });

  const results: ColorResultItem[] = [];
  const seenHex = new Set<string>();
  for (const s of scored) {
    if (seenHex.has(s.idx.entry.hex)) continue;
    seenHex.add(s.idx.entry.hex);
    results.push(s.idx.item);
    if (results.length >= limit) break;
  }

  if (results.length === 0) {
    return {
      mode: 'none',
      needsClarification: false,
      prompt: `Aucune couleur locale exacte trouvée pour « ${trimmed} ».`,
      results: [],
    };
  }

  return {
    mode: 'matches',
    needsClarification: false,
    prompt: `${results.length} nuance${results.length > 1 ? 's' : ''} trouvée${results.length > 1 ? 's' : ''} :`,
    results,
  };
}
