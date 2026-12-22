import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Search, X } from 'lucide-react';
import { Person } from '../data/names';

interface NameSearchProps {
  people: readonly Person[];
  selectedIndex: number | null;
  occurrenceIndex: number;
  occurrenceCount: number;
  onSelectPerson: (personIndex: number) => void;
  onCycleOccurrence: (delta: number) => void;
  onClear: () => void;
}

export function NameSearch({
  people,
  selectedIndex,
  occurrenceIndex,
  occurrenceCount,
  onSelectPerson,
  onCycleOccurrence,
  onClear,
}: NameSearchProps) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [activeResult, setActiveResult] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) {
      return people.slice(0, 8).map((person, index) => ({ person, index }));
    }
    const list: Array<{ person: Person; index: number }> = [];
    for (let i = 0; i < people.length; i++) {
      if (people[i].name.toLowerCase().includes(q)) {
        list.push({ person: people[i], index: i });
        if (list.length >= 12) break;
      }
    }
    return list;
  }, [people, query]);

  useEffect(() => {
    setActiveResult(0);
  }, [query]);

  // Close dropdown on outside click
  useEffect(() => {
    const onPointerDown = (e: PointerEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    return () => window.removeEventListener('pointerdown', onPointerDown);
  }, []);

  // Keyboard shortcut "/" to focus search
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === '/' &&
        document.activeElement !== inputRef.current &&
        !(document.activeElement instanceof HTMLInputElement)
      ) {
        e.preventDefault();
        inputRef.current?.focus();
        setOpen(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const selectedPerson =
    selectedIndex !== null ? people[selectedIndex] : null;

  const handlePick = (idx: number) => {
    const p = people[idx];
    if (!p) return;
    setQuery(p.name);
    setOpen(false);
    onSelectPerson(idx);
    inputRef.current?.blur();
  };

  const handleClear = () => {
    setQuery('');
    setOpen(false);
    onClear();
  };

  return (
    <div
      ref={containerRef}
      className="pointer-events-auto fixed top-11 left-1/2 z-30 w-[min(90vw,340px)] -translate-x-1/2 sm:top-4 sm:w-[320px]"
    >
      <div className="flex items-center gap-1.5 rounded-full border border-white/12 bg-[#0d0b12]/80 px-3 py-1.5 text-xs text-white/90 shadow-[0_8px_28px_rgba(0,0,0,0.55)] backdrop-blur-xl focus-within:border-pink-300/40">
        <Search className="h-3.5 w-3.5 shrink-0 text-pink-200/75" />
        <input
          ref={inputRef}
          type="text"
          value={query}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
            if (selectedIndex !== null) {
              onClear();
            }
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setOpen(true);
              setActiveResult((prev) =>
                matches.length ? (prev + 1) % matches.length : 0,
              );
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setOpen(true);
              setActiveResult((prev) =>
                matches.length
                  ? (prev - 1 + matches.length) % matches.length
                  : 0,
              );
            } else if (e.key === 'Enter' && matches[activeResult]) {
              e.preventDefault();
              handlePick(matches[activeResult].index);
            } else if (e.key === 'Escape') {
              setOpen(false);
              inputRef.current?.blur();
            }
          }}
          placeholder="Find a friend's name..."
          aria-label="Search for a friend's name on the portrait"
          className="min-w-0 flex-1 bg-transparent text-xs text-[#FFF8F2] placeholder-white/45 focus:outline-none"
        />

        {/* Occurrence cycler when a friend is highlighted */}
        {selectedPerson && occurrenceCount > 1 && (
          <div className="flex shrink-0 items-center gap-0.5 border-l border-white/15 pl-1.5 text-[10px] font-mono text-amber-200/90">
            <button
              type="button"
              onClick={() => onCycleOccurrence(-1)}
              aria-label="Previous occurrence on portrait"
              className="rounded p-0.5 hover:bg-white/10"
            >
              <ChevronLeft className="h-3 w-3" />
            </button>
            <span className="tabular-nums">
              {(occurrenceIndex % occurrenceCount) + 1}/{occurrenceCount}
            </span>
            <button
              type="button"
              onClick={() => onCycleOccurrence(1)}
              aria-label="Next occurrence on portrait"
              className="rounded p-0.5 hover:bg-white/10"
            >
              <ChevronRight className="h-3 w-3" />
            </button>
          </div>
        )}

        {(query || selectedPerson) && (
          <button
            type="button"
            onClick={handleClear}
            aria-label="Clear name search"
            className="shrink-0 rounded-full p-0.5 text-white/60 transition-colors hover:bg-white/10 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {/* Autocomplete dropdown */}
      {open && (
        <ul
          role="listbox"
          aria-label="Matching names"
          className="mt-1.5 max-h-56 overflow-y-auto rounded-2xl border border-white/12 bg-[#0e0c14]/92 p-1.5 text-xs shadow-2xl backdrop-blur-xl"
        >
          {matches.length === 0 ? (
            <li className="px-3 py-2 text-center text-white/45">
              No matching name found
            </li>
          ) : (
            matches.map(({ person, index }, i) => {
              const isActive = i === activeResult;
              const isSelected = index === selectedIndex;
              return (
                <li key={person.id}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => handlePick(index)}
                    onMouseEnter={() => setActiveResult(i)}
                    className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-left transition-colors ${
                      isActive || isSelected
                        ? 'bg-pink-400/15 text-[#FFF8F2]'
                        : 'text-white/75 hover:bg-white/5'
                    }`}
                  >
                    <span className="truncate font-medium">{person.name}</span>
                    <span className="ml-2 shrink-0 font-mono text-[10px] text-white/35">
                      #{index + 1}
                    </span>
                  </button>
                </li>
              );
            })
          )}
        </ul>
      )}
    </div>
  );
}
