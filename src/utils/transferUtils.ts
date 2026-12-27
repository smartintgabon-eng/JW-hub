import saveAs from 'file-saver';
import { GeneratedStudy, HistoryCategory } from '../types';
import { getHistory, saveToHistory } from './storage';
import { sanitizeFilenameBase } from '../services/exportService';

const TRANSFER_FORMAT = 'jw-study-transfer';
const TRANSFER_VERSION = 1;
const COMPACT_VERSION = 2;
const CODE_PREFIX = 'JWSTUDY1:';
const HASH_PREFIX = '#jwimport=';
const MAX_RECOMMENDED_LINK_LENGTH = 4000;

const CORRUPTED_LINK_MESSAGE =
  'Ce lien de transfert est incomplet ou a été modifié lors du partage (par exemple coupé par une messagerie). Demandez le fichier .jwstudy pour importer l’étude sans erreur.';

export interface JWStudyTransferPackage {
  format: typeof TRANSFER_FORMAT;
  version: typeof TRANSFER_VERSION;
  exportedAt: string;
  study: GeneratedStudy;
}

interface CompactStudyPayload {
  v: typeof COMPACT_VERSION;
  t: GeneratedStudy['type'];
  ti: string;
  c: string;
  d: string;
  u?: string;
  p?: string;
  pt?: string;
  cat?: HistoryCategory;
  ts: number;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function safeDecodeURIComponent(value: string): string {
  let result = value;
  for (let i = 0; i < 2; i++) {
    if (!/%[0-9a-f]{2}/i.test(result)) break;
    try {
      const decoded = decodeURIComponent(result);
      if (decoded === result) break;
      result = decoded;
    } catch {
      break;
    }
  }
  return result;
}

function sanitizeEncodedPayload(raw: string): string {
  let cleaned = String(raw || '').trim();
  // Remove trailing punctuation often attached by chat/mail apps
  cleaned = cleaned.replace(/[.,;:)>"'\]]+$/g, '');
  // Decode percent-encoding (e.g. %2E, %2B, %2F, %3D, %20) if messaging app altered the hash
  cleaned = safeDecodeURIComponent(cleaned);
  // Stop before any appended query/hash/tracking parameters
  cleaned = cleaned.split(/[&#?]/)[0];
  // Remove any whitespace/line breaks injected during copy/paste
  cleaned = cleaned.replace(/\s+/g, '');
  // Strip trailing punctuation again in case it was percent-encoded
  cleaned = cleaned.replace(/[.,;:)>"'\]]+$/g, '');
  return cleaned;
}

function base64UrlToBytes(b64url: string): Uint8Array {
  const cleaned = String(b64url || '')
    .replace(/\s+/g, '')
    .replace(/-/g, '+')
    .replace(/_/g, '/')
    .replace(/=+$/g, '');

  if (!cleaned || cleaned.length % 4 === 1 || !/^[A-Za-z0-9+/]+$/.test(cleaned)) {
    throw new Error(CORRUPTED_LINK_MESSAGE);
  }

  const padLen = (4 - (cleaned.length % 4)) % 4;
  let binary = '';
  try {
    binary = atob(cleaned + '='.repeat(padLen));
  } catch {
    throw new Error(CORRUPTED_LINK_MESSAGE);
  }

  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function compressUtf8(jsonText: string): Promise<string> {
  const encoder = new TextEncoder();
  const rawBytes = encoder.encode(jsonText);

  if (typeof CompressionStream !== 'undefined') {
    try {
      const cs = new CompressionStream('deflate-raw');
      const writer = cs.writable.getWriter();
      const readablePromise = new Response(cs.readable).arrayBuffer();
      const writePromise = (async () => {
        await writer.write(rawBytes);
        await writer.close();
      })();
      const [compressedBuf] = await Promise.all([readablePromise, writePromise]);
      const compressedBytes = new Uint8Array(compressedBuf);
      if (compressedBytes.length > 0 && compressedBytes.length < rawBytes.length) {
        return `z.${bytesToBase64Url(compressedBytes)}`;
      }
    } catch {
      // Fall back to uncompressed base64url
    }
  }
  return `p.${bytesToBase64Url(rawBytes)}`;
}

async function decompressUtf8(rawEncoded: string): Promise<string> {
  const encoded = sanitizeEncodedPayload(rawEncoded);
  if (!encoded) {
    throw new Error(CORRUPTED_LINK_MESSAGE);
  }

  const decoder = new TextDecoder();
  if (encoded.startsWith('z.')) {
    if (typeof DecompressionStream === 'undefined') {
      throw new Error(
        'Votre navigateur ne prend pas en charge la décompression du lien. Utilisez le fichier .jwstudy.'
      );
    }
    const bytes = base64UrlToBytes(encoded.slice(2));
    try {
      const ds = new DecompressionStream('deflate-raw');
      const writer = ds.writable.getWriter();
      const readablePromise = new Response(ds.readable).arrayBuffer();
      const writePromise = (async () => {
        await writer.write(bytes);
        await writer.close();
      })();
      const [buf] = await Promise.all([readablePromise, writePromise]);
      return decoder.decode(buf);
    } catch {
      throw new Error(CORRUPTED_LINK_MESSAGE);
    }
  }
  if (encoded.startsWith('p.')) {
    try {
      return decoder.decode(base64UrlToBytes(encoded.slice(2)));
    } catch {
      throw new Error(CORRUPTED_LINK_MESSAGE);
    }
  }
  try {
    return decoder.decode(base64UrlToBytes(encoded));
  } catch {
    throw new Error(CORRUPTED_LINK_MESSAGE);
  }
}

export async function copyTextSafely(text: string): Promise<boolean> {
  const value = String(text || '');
  if (!value) return false;

  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(value);
      return true;
    } catch {
      // Fall through to execCommand fallback (e.g. mobile/Safari async gesture loss)
    }
  }

  if (typeof document !== 'undefined') {
    const textarea = document.createElement('textarea');
    textarea.value = value;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.top = '-9999px';
    textarea.style.left = '-9999px';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    try {
      textarea.focus();
      textarea.select();
      textarea.setSelectionRange(0, value.length);
      return document.execCommand('copy');
    } catch {
      return false;
    } finally {
      if (textarea.parentNode) {
        textarea.parentNode.removeChild(textarea);
      }
    }
  }

  return false;
}

export function buildTransferPackage(study: GeneratedStudy): JWStudyTransferPackage {
  return {
    format: TRANSFER_FORMAT,
    version: TRANSFER_VERSION,
    exportedAt: new Date().toISOString(),
    study: {
      ...study,
      title: study.title || 'Étude JW Study',
      content: study.content || '',
      date: study.date || new Date().toISOString(),
      timestamp: study.timestamp || Date.now(),
    },
  };
}

export function buildCompactTransferPayload(study: GeneratedStudy): CompactStudyPayload {
  const compact: CompactStudyPayload = {
    v: COMPACT_VERSION,
    t: study.type,
    ti: String(study.title || 'Étude JW Study').trim(),
    c: String(study.content || '').trim(),
    d: String(study.date || new Date().toISOString()).trim(),
    ts: Number(study.timestamp) || Date.now(),
  };

  if (study.url && String(study.url).trim()) {
    compact.u = String(study.url).trim();
  }
  if (study.part && String(study.part).trim()) {
    compact.p = String(study.part).trim();
  }
  if (study.preachingType && String(study.preachingType).trim()) {
    compact.pt = String(study.preachingType).trim();
  }
  if (study.category) {
    compact.cat = study.category;
  }

  return compact;
}

export async function exportStudyPackageFile(
  study: GeneratedStudy
): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const pkg = buildTransferPackage(study);
  const json = JSON.stringify(pkg, null, 2);
  const filename = `${sanitizeFilenameBase(study.title)}.jwstudy`;
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });

  try {
    const file = new File([blob], filename, { type: 'application/json' });
    if (
      typeof navigator !== 'undefined' &&
      typeof navigator.share === 'function' &&
      typeof navigator.canShare === 'function' &&
      navigator.canShare({ files: [file] })
    ) {
      await navigator.share({
        title: `JW Study — ${study.title}`,
        text: `Étude prête à importer dans JW Study : ${study.title}`,
        files: [file],
      });
      return 'shared';
    }
  } catch (err: any) {
    if (err?.name === 'AbortError') return 'cancelled';
  }

  saveAs(blob, filename);
  return 'downloaded';
}

export async function createStudyTransferLink(study: GeneratedStudy): Promise<{
  url: string;
  isLong: boolean;
}> {
  const compact = buildCompactTransferPayload(study);
  const payload = await compressUtf8(JSON.stringify(compact));
  const baseUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}`
      : '';
  const url = `${baseUrl}${HASH_PREFIX}${payload}`;
  return {
    url,
    isLong: url.length > MAX_RECOMMENDED_LINK_LENGTH,
  };
}

export async function createStudyTransferCode(study: GeneratedStudy): Promise<{
  code: string;
  isLong: boolean;
}> {
  const compact = buildCompactTransferPayload(study);
  const payload = await compressUtf8(JSON.stringify(compact));
  const code = `${CODE_PREFIX}${payload}`;
  return {
    code,
    isLong: code.length > MAX_RECOMMENDED_LINK_LENGTH,
  };
}

const VALID_TYPES = new Set(['WATCHTOWER', 'MINISTRY', 'PREDICATION', 'RECHERCHES', 'DISCOURS']);

function inferCategory(study: Partial<GeneratedStudy>): HistoryCategory {
  if (study.category) return study.category;
  if (study.type === 'WATCHTOWER') return 'tour_de_garde';
  if (study.type === 'RECHERCHES') return 'recherches';
  if (study.type === 'DISCOURS') return 'discours_normal';
  if (study.type === 'PREDICATION' && study.preachingType) {
    return `predication_${study.preachingType}` as HistoryCategory;
  }
  return 'cahier_vie_et_ministere';
}

function validateAndNormalizeStudy(raw: any): GeneratedStudy {
  // Handle compact v2 format (used by links & copyable codes)
  if (raw && raw.v === COMPACT_VERSION && raw.t && raw.c) {
    const type = String(raw.t || '').toUpperCase();
    if (!VALID_TYPES.has(type)) {
      throw new Error("Type d'étude non reconnu dans le lien de transfert.");
    }
    const content = String(raw.c || '').trim();
    if (!content) {
      throw new Error("L'étude transférée ne contient aucun texte.");
    }
    const ts = Number(raw.ts) || Date.now();
    const preachingType = raw.pt ? String(raw.pt) : undefined;
    return {
      id: `import_${ts}_${Math.random().toString(36).slice(2, 6)}`,
      type: type as GeneratedStudy['type'],
      title: String(raw.ti || 'Étude importée').trim(),
      date: String(raw.d || new Date().toISOString()),
      url: raw.u ? String(raw.u) : undefined,
      content,
      timestamp: ts,
      part: raw.p ? String(raw.p) : undefined,
      preachingType: preachingType as GeneratedStudy['preachingType'],
      category: inferCategory({
        category: raw.cat as HistoryCategory | undefined,
        type: type as GeneratedStudy['type'],
        preachingType: preachingType as GeneratedStudy['preachingType'],
      }),
    };
  }

  // Handle v1 .jwstudy package and legacy links/codes
  const candidate =
    raw && raw.format === TRANSFER_FORMAT && raw.study ? raw.study : raw;

  if (!candidate || typeof candidate !== 'object') {
    throw new Error('Format de transfert JW Study invalide.');
  }
  const type = String(candidate.type || '').toUpperCase();
  if (!VALID_TYPES.has(type)) {
    throw new Error("Type d'étude non reconnu dans le fichier de transfert.");
  }
  const content = String(candidate.content || '').trim();
  if (!content) {
    throw new Error("L'étude transférée ne contient aucun texte.");
  }

  return {
    id: String(candidate.id || `import_${Date.now()}`),
    type: type as GeneratedStudy['type'],
    title: String(candidate.title || 'Étude importée').trim(),
    date: String(candidate.date || new Date().toISOString()),
    url: candidate.url,
    content,
    timestamp: Number(candidate.timestamp) || Date.now(),
    part: candidate.part,
    preachingType: candidate.preachingType,
    category: inferCategory({ ...candidate, type: type as GeneratedStudy['type'] }),
    rawSources: Array.isArray(candidate.rawSources) ? candidate.rawSources : undefined,
    aiExplanation: typeof candidate.aiExplanation === 'string' ? candidate.aiExplanation : undefined,
  };
}

function extractEncodedFromLink(rawInput: string): string | null {
  const candidates = [rawInput, safeDecodeURIComponent(rawInput)];
  for (const text of candidates) {
    const match = text.match(/(?:#|%23)?jwimport=([\s\S]+)/i);
    if (match && match[1]) {
      return match[1];
    }
  }
  return null;
}

export async function decodeStudyTransfer(rawInput: string): Promise<GeneratedStudy> {
  const trimmed = String(rawInput || '').trim();
  if (!trimmed) {
    throw new Error('Veuillez coller un lien, un code ou charger un fichier .jwstudy.');
  }

  let jsonStr = '';

  const linkEncoded = extractEncodedFromLink(trimmed);
  if (linkEncoded !== null) {
    jsonStr = await decompressUtf8(linkEncoded);
  } else if (trimmed.startsWith(CODE_PREFIX)) {
    const encoded = trimmed.slice(CODE_PREFIX.length);
    jsonStr = await decompressUtf8(encoded);
  } else if (trimmed.startsWith('{')) {
    jsonStr = trimmed;
  } else {
    throw new Error(
      'Format non reconnu. Collez un lien #jwimport=, un code JWSTUDY1: ou importez un fichier .jwstudy.'
    );
  }

  let parsed: any;
  try {
    parsed = JSON.parse(jsonStr);
  } catch {
    throw new Error(CORRUPTED_LINK_MESSAGE);
  }

  return validateAndNormalizeStudy(parsed);
}

export function importStudyIntoHistory(incoming: GeneratedStudy): GeneratedStudy {
  const existing = getHistory();
  const hasIdConflict = existing.some((s) => s.id === incoming.id && s.content !== incoming.content);
  const studyToSave: GeneratedStudy = hasIdConflict
    ? {
        ...incoming,
        id: `import_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      }
    : incoming;

  saveToHistory(studyToSave);
  return studyToSave;
}

export function extractHashImportPayload(hash: string): string | null {
  if (!hash) return null;
  if (/(?:#|%23)?jwimport=/i.test(hash)) return hash;
  const decoded = safeDecodeURIComponent(hash);
  if (/(?:#|%23)?jwimport=/i.test(decoded)) return decoded;
  return null;
}
