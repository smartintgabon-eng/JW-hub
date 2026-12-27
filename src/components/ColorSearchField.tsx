import React, { useState, useMemo, useRef, useEffect } from 'react';
import { Search, X, Loader2, Check } from 'lucide-react';
import {
  searchColors,
  getColorMeta,
  normalizeHex,
  ColorResultItem,
} from '../utils/colorSearch';

interface ColorSearchFieldProps {
  label: string;
  value: string;
  onChange: (hex: string) => void;
  placeholder?: string;
}

const ColorSearchField: React.FC<ColorSearchFieldProps> = ({
  label,
  value,
  onChange,
  placeholder = 'Nom (bleu, verde, cornflowerblue), #HEX, rgb() ou hsl()',
}) => {
  const [query, setQuery] = useState('');
  const [isOpen, setIsOpen] = useState(false);
  const [loadingRemote, setLoadingRemote] = useState(false);
  const [remoteError, setRemoteError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const currentMeta = useMemo(() => getColorMeta(value), [value]);
  const searchResponse = useMemo(() => searchColors(query, 16), [query]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const applyColor = (item: ColorResultItem) => {
    onChange(item.hex);
    setQuery('');
    setIsOpen(false);
    setRemoteError(null);
  };

  const handleRemoteFallback = async () => {
    const trimmed = query.trim();
    if (trimmed.length < 3) return;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoadingRemote(true);
    setRemoteError(null);
    try {
      const res = await fetch('/api/get-color', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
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
      const matchHex = String(data?.hex || '').match(/#?([0-9a-f]{3}|[0-9a-f]{6})\b/i);
      const normalized = matchHex ? normalizeHex(matchHex[0]) : null;
      if (normalized) {
        onChange(normalized);
        setQuery('');
        setIsOpen(false);
      } else {
        setRemoteError('Aucune nuance exacte trouvée. Essayez un nom général (ex. bleu, vert, rouge) ou un code #HEX.');
      }
    } catch (err: any) {
      if (err?.name === 'AbortError') return;
      setRemoteError('Impossible de compléter cette recherche pour le moment. Utilisez un nom du répertoire ou un code #HEX.');
    } finally {
      if (!controller.signal.aborted) {
        setLoadingRemote(false);
      }
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      setIsOpen(false);
      setQuery('');
      setRemoteError(null);
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      if (searchResponse.needsClarification) {
        // Keep the clarification grid open so user picks a shade explicitly
        setIsOpen(true);
        return;
      }
      if (searchResponse.exactMatch) {
        applyColor(searchResponse.exactMatch);
        return;
      }
      if (searchResponse.results.length > 0) {
        applyColor(searchResponse.results[0]);
        return;
      }
      if (query.trim().length >= 3) {
        handleRemoteFallback();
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
              setRemoteError(null);
            }}
            onKeyDown={handleKeyDown}
            placeholder={placeholder}
            aria-label={label}
            className="w-full bg-black/25 pl-10 pr-10 py-3.5 rounded-xl text-sm outline-none border border-white/10 focus:border-[var(--btn-color)] transition-all"
          />
          {loadingRemote ? (
            <Loader2
              size={16}
              className="absolute right-3.5 top-1/2 -translate-y-1/2 animate-spin opacity-60"
            />
          ) : (
            query && (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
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
            <p
              className={`text-xs font-bold ${
                searchResponse.needsClarification ? 'text-amber-300' : 'opacity-80'
              }`}
            >
              {searchResponse.prompt}
            </p>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              className="text-[10px] uppercase font-bold opacity-50 hover:opacity-100 px-2 py-1 rounded-md hover:bg-white/10 transition-all"
            >
              Fermer
            </button>
          </div>

          {searchResponse.results.length > 0 ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2 max-h-72 overflow-y-auto pr-1">
              {searchResponse.results.map((item) => {
                const isSelected = currentMeta.hex.toUpperCase() === item.hex.toUpperCase();
                return (
                  <button
                    key={`${item.id}_${item.hex}`}
                    type="button"
                    onClick={() => applyColor(item)}
                    className={`group flex flex-col text-left p-2 rounded-xl border transition-all ${
                      isSelected
                        ? 'border-[var(--btn-color)] bg-white/15'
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
            <div className="space-y-2.5 text-xs">
              <p className="opacity-65">
                Essayez un nom général (<em>bleu, vert, rouge, gris, beige, azul, green…</em>), un
                code HTML (<em>cornflowerblue, teal</em>) ou un code (<em>#2563EB, rgb(37,99,235)</em>).
              </p>
              {query.trim().length >= 3 && (
                <button
                  type="button"
                  onClick={handleRemoteFallback}
                  disabled={loadingRemote}
                  className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 font-bold text-xs transition-all flex items-center gap-2 disabled:opacity-50"
                >
                  {loadingRemote && <Loader2 size={14} className="animate-spin" />}
                  Rechercher cette nuance
                </button>
              )}
              {remoteError && (
                <p className="text-amber-300 text-[11px]">{remoteError}</p>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default ColorSearchField;
