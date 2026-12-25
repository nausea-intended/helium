import React from 'react';
import { Check, Copy, PlusCircle, Search } from 'lucide-react';
import { SDK_CATEGORIES, SDK_ENTRIES, SdkEntry } from '../lib/cyrin/sdkDocs';
import { highlightCode } from '../lib/cyrin/syntax';

interface SdkDrawerProps {
  onInsertSnippet: (snippet: string) => void;
  hasActiveEditor: boolean;
}

export const SdkDrawer: React.FC<SdkDrawerProps> = ({ onInsertSnippet, hasActiveEditor }) => {
  const [query, setQuery] = React.useState('');
  const [category, setCategory] = React.useState<'All' | SdkEntry['category']>('All');
  const [copiedId, setCopiedId] = React.useState<string | null>(null);

  const filtered = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    return SDK_ENTRIES.filter((entry) => {
      if (category !== 'All' && entry.category !== category) return false;
      if (!q) return true;
      return (
        entry.title.toLowerCase().includes(q) ||
        entry.signature.toLowerCase().includes(q) ||
        entry.summary.toLowerCase().includes(q) ||
        entry.snippet.toLowerCase().includes(q)
      );
    });
  }, [query, category]);

  const handleCopy = (entry: SdkEntry) => {
    navigator.clipboard?.writeText(entry.snippet).catch(() => {});
    setCopiedId(entry.id);
    setTimeout(() => setCopiedId((prev) => (prev === entry.id ? null : prev)), 1400);
  };

  return (
    <div className="h-full overflow-y-auto bg-[#1F1F1F] text-[#CCCCCC]">
      <div className="max-w-5xl mx-auto px-8 py-8 space-y-6">
        <div className="space-y-2">
          <h1 className="text-2xl font-semibold tracking-tight">Cyrin SDK Reference</h1>
          <p className="text-xs text-[#9D9D9D]">
            Searchable <span className="font-mono text-[#CCCCCC]">reverie-sdk</span> 3.0.0 API docs and copyable snippets for Canvas, Window, Files, Notifications, NetClient, Browser, and RVEF VM specs.
          </p>
        </div>

        {/* Search + Category Filter */}
        <div className="space-y-3">
          <div className="relative max-w-md">
            <Search className="w-4 h-4 text-[#6E7681] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search Canvas, NetClient, Browser, opcode..."
              className="w-full pl-9 pr-3 py-2 rounded-lg bg-[#252526] border border-[#2B2B2B] focus:border-[#0078D4] focus:outline-none text-sm text-[#CCCCCC] placeholder:text-[#6E7681]"
            />
          </div>

          <div className="flex flex-wrap gap-1.5">
            <FilterTab active={category === 'All'} onClick={() => setCategory('All')}>
              All
            </FilterTab>
            {SDK_CATEGORIES.map((cat) => (
              <FilterTab key={cat} active={category === cat} onClick={() => setCategory(cat)}>
                {cat}
              </FilterTab>
            ))}
          </div>
        </div>

        {/* Entries */}
        <div className="space-y-5">
          {filtered.length === 0 ? (
            <p className="text-sm text-[#8A8A8A] py-8">No SDK entries match your search.</p>
          ) : (
            filtered.map((entry) => {
              const lang = entry.snippet.trimStart().startsWith('{') ? 'json' : 'rust';
              return (
                <article
                  key={entry.id}
                  className="rounded-xl bg-[#252526] border border-[#2B2B2B] overflow-hidden"
                >
                  <div className="px-5 py-4 flex flex-wrap items-start justify-between gap-3 border-b border-[#2B2B2B]">
                    <div className="space-y-1 min-w-0">
                      <div className="text-xs text-[#8A8A8A]">{entry.category}</div>
                      <h2 className="text-base font-semibold text-[#CCCCCC]">{entry.title}</h2>
                      <div className="text-xs font-mono text-[#3794FF] break-all">{entry.signature}</div>
                      <p className="text-xs text-[#9D9D9D] pt-0.5">{entry.summary}</p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleCopy(entry)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#313131] hover:bg-[#3E3E42] border border-[#3C3C3C] text-xs font-medium cursor-pointer"
                      >
                        {copiedId === entry.id ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-[#34D399]" />
                            Copied
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            Copy
                          </>
                        )}
                      </button>
                      {hasActiveEditor && (
                        <button
                          type="button"
                          onClick={() => onInsertSnippet(entry.snippet)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#0078D4] hover:bg-[#1F8AD2] text-[#FFFFFF] text-xs font-semibold cursor-pointer"
                        >
                          <PlusCircle className="w-3.5 h-3.5" />
                          Insert
                        </button>
                      )}
                    </div>
                  </div>
                  <pre
                    className="p-4 bg-[#181818] font-mono text-xs leading-relaxed overflow-x-auto text-[#CCCCCC]"
                    dangerouslySetInnerHTML={{ __html: highlightCode(entry.snippet, lang) }}
                  />
                </article>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};

const FilterTab: React.FC<{ active: boolean; onClick: () => void; children: React.ReactNode }> = ({
  active,
  onClick,
  children,
}) => (
  <button
    type="button"
    onClick={onClick}
    className={`px-3 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
      active
        ? 'bg-[#04395E] text-[#FFFFFF] border border-[#0078D4]'
        : 'bg-[#252526] text-[#9D9D9D] border border-[#2B2B2B] hover:text-[#CCCCCC]'
    }`}
  >
    {children}
  </button>
);
