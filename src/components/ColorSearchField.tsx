import React, { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import { Search, X, Loader2, Check, Globe, RotateCw } from 'lucide-react';
import {
  searchColors,
  getColorMeta,
  normalizeHex,
  normalizeColorText,
  getSavedCustomColors,
  saveCustomColor,
  ColorResultItem,
} from '../utils/colorSearch';

interface ColorSearchFieldProps {
  label: string;
  value: string;
  onChange: (hex: string) => void;
  placeholder?: string;
}

const CLIENT_TIMEOUT_MS = 4000;
const AUTO_LOOKUP_DEBOUNCE_MS = 300;

const ColorSearchField: React.FC<ColorSearchFieldProps> = ({
  label,
  value,
  onChange,
  placeholder = 'Nom (bleu azur, azul, cornflowerblue), #HEX, rgb() ou hsl()',
}) => {
  const [query, setQuery] = useState('');
  const [isOpen, setIsOpen] = useState(false);
  const [loadingRemote, setLoadingRemote] = useState(false);
  const [remoteError, setRemoteError] = useState<string | null>(null);
  const [customColors, setCustomColors] = useState<ColorResultItem[]>([]);
  const [onlineResult, setOnlineResult] = useState<ColorResultItem | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const requestIdRef = useRef(0);
  // Only store keys that completed successfully (not aborted)
  const resolvedQueriesRef = useRef<Set<string>>(new Set());

  const cancelPendingRequest = useCallback(() => {
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    requestIdRef.current += 1;
    setLoadingRemote(false);
  }, []);

  // Load persisted custom colors only on mount to prevent hydration mismatch
  useEffect(() => {
    setCustomColors(getSavedCustomColors());
    return () => {
      cancelPendingRequest();
    };
  }, [cancelPendingRequest]);

  const currentMeta = useMemo(() => {
    const normValue = normalizeHex(value);
    const savedMatch = normValue
      ? customColors.find((c) => c.hex.toUpperCase() === normValue.toUpperCase())
      : undefined;
    return savedMatch || getColorMeta(value);
  }, [value, customColors]);

  const searchResponse = useMemo(
    () => searchColors(query, 16, customColors),
    [query, customColors]
  );

  const performOnlineLookup = useCallback(async (rawTerm: string, autoMode: boolean) => {
    const trimmed = rawTerm.trim();
    if (trimmed.length < 3) return;
    const normKey = normalizeColorText(trimmed);
    if (autoMode && resolvedQueriesRef.current.has(normKey)) {
      setLoadingRemote(false);
      return;
    }

    cancelPendingRequest();
    const myRequestId = requestIdRef.current;
    const controller = new AbortController();
    abortRef.current = controller;

    let timedOut = false;
    timeoutRef.current = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, CLIENT_TIMEOUT_MS);

    setLoadingRemote(true);
    setRemoteError(null);

    try {
      const res = await fetch('/api/get-color', {
        method: 'POST',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ colorName: trimmed }),
        signal: controller.signal,
      });
      if (!res.ok) {
        throw new Error('Recherche indisponible');
      }
      const raw = await res.text();
      if (raw.trim().toLowerCase().startsWith('<')) {
        throw new Error('Réponse invalide');
      }
      const data = JSON.parse(raw);

      if (requestIdRef.current !== myRequestId) return;

      const matchHex = String(data?.hex || '').match(/#?([0-9a-f]{6}|[0-9a-f]{3})\b/i);
      const normalized = matchHex ? normalizeHex(matchHex[0]) : null;

      if (normalized) {
        const displayName = String(data?.name || trimmed).trim() || trimmed;
        resolvedQueriesRef.current.add(normKey);
        const saved = saveCustomColor(normalized, displayName);
        if (saved) {
          setCustomColors(getSavedCustomColors());
          setOnlineResult(saved);
          if (!autoMode) {
            onChange(saved.hex);
            setQuery('');
            setIsOpen(false);
          }
        }
      } else {
        setRemoteError(
          'Aucune nuance exacte trouvée. Essayez un nom général (ex. bleu, vert, rouge) ou un code #HEX.'
        );
      }
    } catch (err: any) {
      if (requestIdRef.current !== myRequestId) return;
      if (timedOut) {
        setRemoteError(
          'Recherche trop longue (4 s dépassées). Cliquez sur « Réessayer » ou choisissez une nuance proche.'
        );
      } else if (err?.name !== 'AbortError') {
        setRemoteError(
          'Recherche momentanément indisponible. Réessayez ou utilisez un code #HEX.'
        );
      }
    } finally {
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
        timeoutRef.current = null;
      }
      if (requestIdRef.current === myRequestId) {
        abortRef.current = null;
        setLoadingRemote(false);
      }
    }
  }, [cancelPendingRequest, onChange]);

  // Auto-trigger fast lookup after 300ms pause when a 2+ word precise color name is missing locally
  useEffect(() => {
    setOnlineResult(null);
    setRemoteError(null);
    if (!isOpen || !searchResponse.shouldLookupOnline) {
      cancelPendingRequest();
      return;
    }

    const normKey = normalizeColorText(query);
    if (resolvedQueriesRef.current.has(normKey)) {
      cancelPendingRequest();
      return;
    }

    const timer = setTimeout(() => {
      performOnlineLookup(query, true);
    }, AUTO_LOOKUP_DEBOUNCE_MS);

    return () => {
      clearTimeout(timer);
      cancelPendingRequest();
    };
  }, [query, isOpen, searchResponse.shouldLookupOnline, performOnlineLookup, cancelPendingRequest]);

  const combinedResults = useMemo(() => {
    if (!onlineResult) return searchResponse.results;
    const normOnline = normalizeColorText(onlineResult.nameFr);
    const rest = searchResponse.results.filter(
      (item) =>
        !(
          item.hex.toUpperCase() === onlineResult.hex.toUpperCase() &&
          normalizeColorText(item.nameFr) === normOnline
        )
    );
    return [onlineResult, ...rest];
  }, [onlineResult, searchResponse.results]);

  const applyColor = (item: ColorResultItem) => {
    cancelPendingRequest();
    onChange(item.hex);
    setQuery('');
    setOnlineResult(null);
    setIsOpen(false);
    setRemoteError(null);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      cancelPendingRequest();
      setIsOpen(false);
      setQuery('');
      setOnlineResult(null);
      setRemoteError(null);
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      if (searchResponse.needsClarification) {
        setIsOpen(true);
        return;
      }
      if (onlineResult) {
        applyColor(onlineResult);
        return;
      }
      if (searchResponse.exactMatch) {
        applyColor(searchResponse.exactMatch);
        return;
      }
      if (searchResponse.hasExactNameMatch && combinedResults.length > 0) {
        applyColor(combinedResults[0]);
        return;
      }
      if (searchResponse.shouldLookupOnline) {
        performOnlineLookup(query, false);
        return;
      }
      if (combinedResults.length > 0) {
        applyColor(combinedResults[0]);
        return;
      }
      if (query.trim().length >= 3) {
        performOnlineLookup(query, false);
      }
    }
  };

  const showPanel = isOpen && query.trim().length > 0;
  const safePickerValue = /^#[0-9a-f]{6}$/i.test(currentMeta.hex) ? currentMeta.hex : '#4A70B5';

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between px-1">
        <label className="text-[10px] font-black uppercase opacity-50 tracking-widest">
          {label}
        </label>
        <div className="flex items-center gap-2 text-[11px] opacity-75">
          <span className="font-bold truncate max-w-[150px]">{currentMeta.nameFr}</span>
          <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-white/10">
            {currentMeta.hex}
          </span>
          {currentMeta.htmlName && (
            <span className="hidden sm:inline font-mono text-[10px] px-1.5 py-0.5 rounded bg-white/5 opacity-80">
              {currentMeta.htmlName}
            </span>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2.5">
        <div className="relative flex-1">
          <Search
            size={16}
            className="absolute left-3.5 top-1/2 -translate-y-1/2 opacity-40 pointer-events-none"
          />
          <input
            type="text"
            value={query}
            onFocus={() => setIsOpen(true)}
            onChange={(e) => {
              setQuery(e.target.value);
              setIsOpen(true);
            }}
            onKeyDown={handleKeyDown}
            placeholder={placeholder}
            aria-label={label}
            className="w-full bg-black/25 pl-10 pr-10 py-3.5 rounded-xl text-sm outline-none border border-white/10 focus:border-[var(--btn-color)] transition-all"
          />
          {loadingRemote ? (
            <Loader2
              size={16}
              className="absolute right-3.5 top-1/2 -translate-y-1/2 animate-spin opacity-70"
            />
          ) : (
            query && (
              <button
                type="button"
                onClick={() => {
                  cancelPendingRequest();
                  setQuery('');
                  setOnlineResult(null);
                  setRemoteError(null);
                }}
                aria-label="Effacer la recherche"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-lg hover:bg-white/10 opacity-60 hover:opacity-100 transition-all"
              >
                <X size={14} />
              </button>
            )
          )}
        </div>

        {/* Interactive color swatch + native color picker */}
        <label
          title={`Choisir librement (${currentMeta.hex})`}
          className="relative w-12 h-12 rounded-xl border border-white/20 shadow-inner cursor-pointer shrink-0 overflow-hidden hover:scale-105 transition-transform"
          style={{ backgroundColor: safePickerValue }}
        >
          <input
            type="color"
            value={safePickerValue}
            onChange={(e) => {
              const hex = normalizeHex(e.target.value);
              if (hex) onChange(hex);
            }}
            className="sr-only"
            aria-label={`Sélecteur direct pour ${label}`}
          />
        </label>
      </div>

      {/* Instant results & shade clarification panel */}
      {showPanel && (
        <div className="p-3.5 bg-black/40 rounded-2xl border border-white/10 space-y-3 animate-in fade-in slide-in-from-top-1 duration-150">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              {loadingRemote && (
                <Loader2 size={13} className="animate-spin shrink-0 opacity-80" />
              )}
              <p
                className={`text-xs font-bold truncate ${
                  searchResponse.needsClarification
                    ? 'text-amber-300'
                    : onlineResult
                      ? 'text-emerald-300'
                      : 'opacity-80'
                }`}
              >
                {loadingRemote
                  ? `Recherche rapide de « ${query.trim()} »…`
                  : onlineResult
                    ? `Nuance précise trouvée et mémorisée en tête :`
                    : searchResponse.prompt}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                cancelPendingRequest();
                setIsOpen(false);
              }}
              className="text-[10px] uppercase font-bold opacity-50 hover:opacity-100 px-2 py-1 rounded-md hover:bg-white/10 transition-all shrink-0"
            >
              Fermer
            </button>
          </div>

          {remoteError && (
            <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-amber-500/10 border border-amber-400/25 text-xs text-amber-200">
              <span className="leading-snug">{remoteError}</span>
              <button
                type="button"
                onClick={() => performOnlineLookup(query, false)}
                disabled={loadingRemote}
                className="shrink-0 px-2.5 py-1 rounded-lg bg-amber-400/20 hover:bg-amber-400/30 font-bold text-[11px] flex items-center gap-1 transition-all"
              >
                <RotateCw size={11} /> Réessayer
              </button>
            </div>
          )}

          {combinedResults.length > 0 ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2 max-h-72 overflow-y-auto pr-1">
              {combinedResults.map((item) => {
                const isSelected = currentMeta.hex.toUpperCase() === item.hex.toUpperCase();
                return (
                  <button
                    key={`${item.id}_${item.hex}`}
                    type="button"
                    onClick={() => applyColor(item)}
                    className={`group flex flex-col text-left p-2 rounded-xl border transition-all ${
                      isSelected
                        ? 'border-[var(--btn-color)] bg-white/15'
                        : item.isCustom
                          ? 'border-emerald-400/35 bg-emerald-500/10 hover:bg-emerald-500/20'
                          : 'border-white/10 bg-white/[0.04] hover:bg-white/10 hover:border-white/25'
                    }`}
                  >
                    <div
                      className="relative w-full h-9 rounded-lg border border-white/20 shadow-inner mb-1.5 flex items-center justify-center"
                      style={{ backgroundColor: item.hex }}
                    >
                      {isSelected && (
                        <span className="p-0.5 rounded-full bg-black/60 text-white">
                          <Check size={12} />
                        </span>
                      )}
                      {item.isCustom && !isSelected && (
                        <span className="absolute top-1 right-1 px-1 py-0.5 rounded bg-black/65 text-[8px] font-bold text-white flex items-center gap-0.5">
                          <Globe size={8} /> Mémorisée
                        </span>
                      )}
                    </div>
                    <span className="text-[11px] font-bold leading-tight truncate w-full">
                      {item.nameFr}
                    </span>
                    <span className="text-[10px] font-mono opacity-65 leading-tight mt-0.5 truncate w-full">
                      {item.hex}
                    </span>
                    <span className="text-[9px] font-mono opacity-45 leading-tight truncate w-full">
                      {item.htmlName || item.rgb}
                    </span>
                  </button>
                );
              })}
            </div>
          ) : (
            !loadingRemote &&
            !remoteError && (
              <div className="space-y-2.5 text-xs">
                <p className="opacity-65">
                  Essayez un nom général (<em>bleu, vert, rouge, gris, beige, azul, green…</em>), un
                  code HTML (<em>cornflowerblue, teal</em>) ou un code (<em>#2563EB, rgb(37,99,235)</em>).
                </p>
                {query.trim().length >= 3 && (
                  <button
                    type="button"
                    onClick={() => performOnlineLookup(query, false)}
                    className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 font-bold text-xs transition-all flex items-center gap-2"
                  >
                    <Globe size={14} /> Rechercher cette nuance
                  </button>
                )}
              </div>
            )
          )}
        </div>
      )}
    </div>
  );
};

export default ColorSearchField;
