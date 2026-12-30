import React, { useEffect, useMemo, useState } from 'react';
import { ImageOff } from 'lucide-react';

const ALLOWED_JW_HOST_SUFFIXES = ['jw.org', 'jw-cdn.org', 'jw-cdn.com'];

export function isOfficialJwImageUrl(rawUrl?: string): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return ALLOWED_JW_HOST_SUFFIXES.some(
      (suffix) => host === suffix || host.endsWith(`.${suffix}`)
    );
  } catch {
    return false;
  }
}

export function buildImageCandidates(rawUrl?: string): string[] {
  const cleaned = String(rawUrl || '').trim();
  if (!cleaned) return [];
  if (cleaned.startsWith('data:') || cleaned.startsWith('/') || cleaned.startsWith('blob:')) {
    return [cleaned];
  }
  if (isOfficialJwImageUrl(cleaned)) {
    const encoded = encodeURIComponent(cleaned);
    // Prioritize server-side proxy to avoid mobile hotlink, Referer, and CDN blocks,
    // then direct URL, then one proxy retry on transient errors.
    return [
      `/api/image-proxy?url=${encoded}`,
      cleaned,
      `/api/image-proxy?url=${encoded}&r=1`,
    ];
  }
  return [cleaned];
}

interface ResilientImageProps {
  src?: string;
  alt?: string;
  className?: string;
  fallbackLabel?: string;
  variant?: 'preview' | 'figure';
}

const ResilientImage: React.FC<ResilientImageProps> = ({
  src,
  alt,
  className = '',
  fallbackLabel,
  variant = 'figure',
}) => {
  const candidates = useMemo(() => buildImageCandidates(src), [src]);
  const [attemptIndex, setAttemptIndex] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [exhausted, setExhausted] = useState(false);

  useEffect(() => {
    setAttemptIndex(0);
    setLoaded(false);
    setExhausted(candidates.length === 0);
  }, [src, candidates.length]);

  const currentSrc = !exhausted && attemptIndex < candidates.length ? candidates[attemptIndex] : '';
  const displayAlt = alt || fallbackLabel || '';

  const handleError = () => {
    if (attemptIndex + 1 < candidates.length) {
      setAttemptIndex((prev) => prev + 1);
      setLoaded(false);
    } else {
      setExhausted(true);
      setLoaded(false);
    }
  };

  if (variant === 'preview') {
    if (!currentSrc || exhausted) {
      return (
        <div
          className={`flex flex-col items-center justify-center rounded-2xl border border-white/10 bg-white/5 text-center p-3 ${className}`}
          aria-label={displayAlt}
        >
          <ImageOff size={24} className="opacity-35 mb-1" />
          {displayAlt && (
            <span className="text-[10px] leading-tight opacity-50 line-clamp-2">{displayAlt}</span>
          )}
        </div>
      );
    }

    return (
      <div className={`relative overflow-hidden rounded-2xl bg-white/5 shrink-0 ${className}`}>
        {!loaded && (
          <div className="absolute inset-0 animate-pulse bg-white/10" aria-hidden="true" />
        )}
        <img
          key={currentSrc}
          src={currentSrc}
          alt={displayAlt}
          loading="eager"
          decoding="async"
          referrerPolicy="no-referrer"
          onLoad={() => setLoaded(true)}
          onError={handleError}
          className={`w-full h-full object-cover transition-opacity duration-300 ${loaded ? 'opacity-100' : 'opacity-0'}`}
        />
      </div>
    );
  }

  // variant === 'figure' (used inside generated studies & history)
  if (!currentSrc || exhausted) {
    return (
      <div className="my-6 p-4 rounded-2xl border border-white/10 bg-white/5 flex items-center justify-center gap-2 text-xs opacity-70">
        <ImageOff size={16} className="shrink-0 opacity-60" />
        <span>{displayAlt}</span>
      </div>
    );
  }

  return (
    <figure className="my-6">
      <div className="relative flex justify-center items-center min-h-[120px] rounded-2xl bg-white/5 overflow-hidden">
        {!loaded && (
          <div className="absolute inset-0 animate-pulse bg-white/5" aria-hidden="true" />
        )}
        <img
          key={currentSrc}
          src={currentSrc}
          alt={displayAlt}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onLoad={() => setLoaded(true)}
          onError={handleError}
          className={`rounded-2xl shadow-lg max-h-[60vh] object-contain mx-auto transition-opacity duration-300 ${loaded ? 'opacity-100' : 'opacity-0'}`}
        />
      </div>
      {alt && (
        <figcaption className="text-center text-xs opacity-60 mt-2 italic">{alt}</figcaption>
      )}
    </figure>
  );
};

export default ResilientImage;
