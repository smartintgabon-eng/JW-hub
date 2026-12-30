export type SocialPlatformId =
  | 'whatsapp'
  | 'facebook'
  | 'instagram'
  | 'x'
  | 'telegram'
  | 'threads'
  | 'linkedin'
  | 'sms'
  | 'phone';

export type InformalCriteriaId =
  | 'latest_news'
  | 'country_news'
  | 'world_news'
  | 'big_questions'
  | 'events'
  | 'custom_topic'
  | 'auto';

export interface SocialPlatformSpec {
  id: SocialPlatformId;
  name: string;
  maxChars: number;
  recommendedMax: number;
  maxLines: number;
  recommendedLines: number;
  previewCutoff?: number;
  maxHashtags?: number;
  emojiWeight?: number;
  isSms?: boolean;
  isPhone?: boolean;
  accentClass: string;
  shortCode: string;
}

export const SOCIAL_PLATFORMS: SocialPlatformSpec[] = [
  {
    id: 'whatsapp',
    name: 'WhatsApp',
    maxChars: 700,
    recommendedMax: 680,
    maxLines: 10,
    recommendedLines: 8,
    accentClass: 'text-emerald-400 border-emerald-400/40 bg-emerald-500/10',
    shortCode: 'WA',
  },
  {
    id: 'facebook',
    name: 'Facebook',
    maxChars: 63206,
    recommendedMax: 1400,
    maxLines: 24,
    recommendedLines: 18,
    previewCutoff: 477,
    accentClass: 'text-blue-400 border-blue-400/40 bg-blue-500/10',
    shortCode: 'FB',
  },
  {
    id: 'instagram',
    name: 'Instagram',
    maxChars: 2200,
    recommendedMax: 1600,
    maxLines: 18,
    recommendedLines: 14,
    previewCutoff: 125,
    maxHashtags: 5,
    accentClass: 'text-pink-400 border-pink-400/40 bg-pink-500/10',
    shortCode: 'IG',
  },
  {
    id: 'x',
    name: 'X',
    maxChars: 280,
    recommendedMax: 270,
    maxLines: 5,
    recommendedLines: 4,
    emojiWeight: 2,
    accentClass: 'text-zinc-200 border-zinc-400/40 bg-zinc-500/10',
    shortCode: 'X',
  },
  {
    id: 'telegram',
    name: 'Telegram',
    maxChars: 4096,
    recommendedMax: 1800,
    maxLines: 22,
    recommendedLines: 16,
    accentClass: 'text-sky-400 border-sky-400/40 bg-sky-500/10',
    shortCode: 'TG',
  },
  {
    id: 'threads',
    name: 'Threads',
    maxChars: 500,
    recommendedMax: 480,
    maxLines: 8,
    recommendedLines: 6,
    accentClass: 'text-neutral-200 border-neutral-400/40 bg-neutral-500/10',
    shortCode: 'TH',
  },
  {
    id: 'linkedin',
    name: 'LinkedIn',
    maxChars: 3000,
    recommendedMax: 1500,
    maxLines: 18,
    recommendedLines: 14,
    previewCutoff: 140,
    accentClass: 'text-cyan-400 border-cyan-400/40 bg-cyan-500/10',
    shortCode: 'IN',
  },
  {
    id: 'sms',
    name: 'SMS',
    maxChars: 160,
    recommendedMax: 155,
    maxLines: 3,
    recommendedLines: 2,
    isSms: true,
    accentClass: 'text-amber-400 border-amber-400/40 bg-amber-500/10',
    shortCode: 'SMS',
  },
  {
    id: 'phone',
    name: 'Appel téléphonique',
    maxChars: 2400,
    recommendedMax: 1800,
    maxLines: 20,
    recommendedLines: 15,
    isPhone: true,
    accentClass: 'text-violet-400 border-violet-400/40 bg-violet-500/10',
    shortCode: 'TEL',
  },
];

export function getPlatformSpec(id: SocialPlatformId): SocialPlatformSpec {
  return SOCIAL_PLATFORMS.find((p) => p.id === id) || SOCIAL_PLATFORMS[0];
}

// Strict GSM 03.38 basic + extended character sets
const GSM7_BASIC = new Set(
  "@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !\"#¤%&'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà"
);
const GSM7_EXTENDED = new Set('^{}\\[~]|€');

export interface PlatformTextMetrics {
  count: number;
  limit: number;
  isOverLimit: boolean;
  isOverRecommended: boolean;
  isOverPreviewCutoff: boolean;
  lineCount: number;
  lineLimit: number;
  isOverLineLimit: boolean;
  isOverRecommendedLines: boolean;
  encoding: 'GSM-7' | 'UCS-2' | 'standard';
  segments: number;
  hashtagCount: number;
  tooManyHashtags: boolean;
  estimatedSeconds?: number;
}

function countXWeightedLength(text: string): number {
  let count = 0;
  for (const ch of text) {
    const codePoint = ch.codePointAt(0) || 0;
    // Standard BMP emojis / symbols & non-BMP emojis count as 2 on X
    if (
      codePoint > 0xffff ||
      (codePoint >= 0x2600 && codePoint <= 0x27bf) ||
      (codePoint >= 0x1f000 && codePoint <= 0x1ffff)
    ) {
      count += 2;
    } else if (codePoint !== 0xfe0f && codePoint !== 0x200d) {
      count += 1;
    }
  }
  return count;
}

export function measurePlatformText(text: string, platformId: SocialPlatformId): PlatformTextMetrics {
  const spec = getPlatformSpec(platformId);
  const value = String(text || '');
  const trimmedForLines = value.trim();
  const lineCount = trimmedForLines ? trimmedForLines.split(/\r?\n/).length : 0;
  const lineLimit = spec.maxLines;
  const isOverLineLimit = lineCount > spec.maxLines;
  const isOverRecommendedLines = lineCount > spec.recommendedLines;
  const hashtagMatches = value.match(/#[\p{L}\p{N}_]+/gu);
  const hashtagCount = hashtagMatches ? hashtagMatches.length : 0;

  if (spec.isSms) {
    let isGsm7 = true;
    let gsmUnits = 0;
    for (const ch of value) {
      if (GSM7_BASIC.has(ch)) {
        gsmUnits += 1;
      } else if (GSM7_EXTENDED.has(ch)) {
        gsmUnits += 2;
      } else {
        isGsm7 = false;
        break;
      }
    }

    if (isGsm7) {
      const singleLimit = 160;
      const multiLimit = 153;
      const segments = gsmUnits === 0 ? 1 : gsmUnits <= singleLimit ? 1 : Math.ceil(gsmUnits / multiLimit);
      return {
        count: gsmUnits,
        limit: singleLimit,
        isOverLimit: gsmUnits > singleLimit,
        isOverRecommended: gsmUnits > singleLimit,
        isOverPreviewCutoff: false,
        lineCount,
        lineLimit,
        isOverLineLimit,
        isOverRecommendedLines,
        encoding: 'GSM-7',
        segments,
        hashtagCount,
        tooManyHashtags: false,
      };
    }

    const ucs2Count = Array.from(value).length;
    const singleLimit = 70;
    const multiLimit = 67;
    const segments = ucs2Count === 0 ? 1 : ucs2Count <= singleLimit ? 1 : Math.ceil(ucs2Count / multiLimit);
    return {
      count: ucs2Count,
      limit: singleLimit,
      isOverLimit: ucs2Count > singleLimit,
      isOverRecommended: ucs2Count > singleLimit,
      isOverPreviewCutoff: false,
      lineCount,
      lineLimit,
      isOverLineLimit,
      isOverRecommendedLines,
      encoding: 'UCS-2',
      segments,
      hashtagCount,
      tooManyHashtags: false,
    };
  }

  const count = spec.emojiWeight === 2 ? countXWeightedLength(value) : Array.from(value).length;
  const wordCount = value.trim() ? value.trim().split(/\s+/).length : 0;
  const estimatedSeconds = spec.isPhone ? Math.max(0, Math.round((wordCount / 135) * 60)) : undefined;
  return {
    count,
    limit: spec.maxChars,
    isOverLimit: count > spec.maxChars,
    isOverRecommended: count > spec.recommendedMax,
    isOverPreviewCutoff: Boolean(spec.previewCutoff && count > spec.previewCutoff),
    lineCount,
    lineLimit,
    isOverLineLimit,
    isOverRecommendedLines,
    encoding: 'standard',
    segments: 1,
    hashtagCount,
    tooManyHashtags: Boolean(spec.maxHashtags && hashtagCount > spec.maxHashtags),
    estimatedSeconds,
  };
}

export function buildPlatformShareUrl(platformId: SocialPlatformId, text: string): string | null {
  const encoded = encodeURIComponent(text);
  switch (platformId) {
    case 'whatsapp':
      return `https://wa.me/?text=${encoded}`;
    case 'telegram':
      return `https://t.me/share/url?text=${encoded}`;
    case 'x':
      return `https://twitter.com/intent/tweet?text=${encoded}`;
    case 'threads':
      return `https://www.threads.net/intent/post?text=${encoded}`;
    case 'sms':
      return `sms:?body=${encoded}`;
    case 'facebook':
    case 'instagram':
    case 'linkedin':
    default:
      return null;
  }
}
