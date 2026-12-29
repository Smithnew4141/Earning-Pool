import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Check, ChevronDown, Search, X } from 'lucide-react';

export interface SearchableOption {
  value: string;
  label: string;
  sublabel?: string;
  badge?: string;
  searchText?: string;
}

interface SearchableSelectProps {
  value: string;
  options: SearchableOption[];
  onChange: (value: string) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  ariaLabel?: string;
  buttonClassName?: string;
  dropdownTitle?: string;
  filterTabs?: readonly string[];
  activeFilterTab?: string;
  onChangeFilterTab?: (tab: string) => void;
  getOptionTab?: (opt: SearchableOption) => string | undefined;
  align?: 'left' | 'right';
  prefix?: ReactNode;
  noTranslateButton?: boolean;
  noTranslateDropdown?: boolean;
}

export function SearchableSelect({
  value,
  options,
  onChange,
  placeholder = 'Select...',
  searchPlaceholder = 'Search...',
  ariaLabel,
  buttonClassName,
  dropdownTitle,
  filterTabs,
  activeFilterTab,
  onChangeFilterTab,
  getOptionTab,
  align = 'left',
  prefix,
  noTranslateButton = false,
  noTranslateDropdown = false,
}: SearchableSelectProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const selected = useMemo(
    () => options.find((o) => o.value === value) || null,
    [options, value]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return options.filter((o) => {
      if (
        filterTabs &&
        activeFilterTab &&
        activeFilterTab !== 'All' &&
        getOptionTab
      ) {
        const optTab = getOptionTab(o);
        if (optTab && optTab !== activeFilterTab && optTab !== 'Global') {
          return false;
        }
      }
      if (!q) return true;
      const hay = `${o.value} ${o.label} ${o.sublabel || ''} ${o.badge || ''} ${o.searchText || ''}`.toLowerCase();
      return hay.includes(q);
    });
  }, [options, query, filterTabs, activeFilterTab, getOptionTab]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    const id = setTimeout(() => inputRef.current?.focus(), 40);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
      clearTimeout(id);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        aria-label={ariaLabel || placeholder}
        aria-expanded={open}
        onClick={() => {
          setOpen((v) => !v);
          setQuery('');
        }}
        className={
          buttonClassName ||
          'w-full min-h-[42px] px-3 py-2 text-xs font-bold bg-[#07060A] border border-slate-700 hover:border-[#C5912C]/70 text-white rounded-xl flex items-center justify-between gap-2 cursor-pointer transition-colors'
        }
      >
        <span
          className={`flex items-center gap-1.5 min-w-0 truncate ${noTranslateButton ? 'notranslate' : ''}`}
          translate={noTranslateButton ? 'no' : undefined}
        >
          {prefix}
          {selected?.badge && (
            <span className="font-mono text-[#FDE08D] shrink-0">{selected.badge}</span>
          )}
          <span className="truncate">{selected ? selected.label : placeholder}</span>
        </span>
        <ChevronDown className={`w-3.5 h-3.5 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div
          className={`absolute z-50 mt-1.5 w-[min(92vw,340px)] bg-[#0C0D12] border border-[#C5912C]/55 rounded-2xl shadow-2xl overflow-hidden ${
            align === 'right' ? 'right-0' : 'left-0'
          }`}
        >
          <div className="p-2.5 border-b border-slate-800 space-y-2">
            {dropdownTitle && (
              <div className="flex items-center justify-between px-1">
                <span className="text-[11px] font-bold text-[#F5D377] uppercase tracking-wider">
                  {dropdownTitle}
                </span>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="text-slate-400 hover:text-white cursor-pointer"
                  aria-label="Close selector"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={searchPlaceholder}
                className="w-full min-h-[36px] pl-8 pr-7 py-1.5 text-xs bg-[#07060A] border border-slate-700 rounded-xl text-white placeholder:text-slate-500 focus:outline-none focus:border-[#EAB308]"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                  aria-label="Clear search"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>

            {filterTabs && filterTabs.length > 0 && onChangeFilterTab && (
              <div className="flex gap-1 overflow-x-auto no-scrollbar pb-0.5">
                {filterTabs.map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => onChangeFilterTab(tab)}
                    className={`px-2 py-1 rounded-lg text-[10px] font-bold whitespace-nowrap cursor-pointer transition-colors ${
                      activeFilterTab === tab
                        ? 'bg-[#EAB308] text-slate-950'
                        : 'bg-[#161820] text-slate-300 hover:text-white'
                    }`}
                  >
                    {tab}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div
            className={`max-h-64 overflow-y-auto divide-y divide-slate-800/60 ${noTranslateDropdown ? 'notranslate' : ''}`}
            translate={noTranslateDropdown ? 'no' : undefined}
          >
            {filtered.length === 0 ? (
              <div className="px-3 py-6 text-center text-xs text-slate-400">
                No matching option found.
              </div>
            ) : (
              filtered.map((opt) => {
                const isSelected = opt.value === value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => {
                      onChange(opt.value);
                      setOpen(false);
                    }}
                    className={`w-full text-left px-3 py-2.5 flex items-center justify-between gap-2 text-xs hover:bg-white/5 cursor-pointer transition-colors ${
                      isSelected ? 'bg-[#0E3F2C]/60' : ''
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {opt.badge && (
                        <span className="min-w-[32px] px-1.5 py-0.5 rounded bg-[#181A22] border border-slate-700/80 text-[10px] font-mono font-bold text-[#FDE08D] text-center shrink-0">
                          {opt.badge}
                        </span>
                      )}
                      <div className="min-w-0">
                        <div className="font-semibold text-white truncate">{opt.label}</div>
                        {opt.sublabel && (
                          <div className="text-[10px] text-slate-400 truncate">{opt.sublabel}</div>
                        )}
                      </div>
                    </div>
                    {isSelected && <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
