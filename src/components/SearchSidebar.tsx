import React from 'react';
import { ChevronDown, ChevronRight, FileCode, Search } from 'lucide-react';
import { ProjectWorkspace } from '../lib/cyrin/workspace';

interface SearchSidebarProps {
  workspace: ProjectWorkspace | null;
  onJumpToMatch: (path: string, line: number) => void;
}

interface FileMatchGroup {
  path: string;
  matches: Array<{ line: number; text: string }>;
}

export const SearchSidebar: React.FC<SearchSidebarProps> = ({ workspace, onJumpToMatch }) => {
  const [query, setQuery] = React.useState('');
  const [caseSensitive, setCaseSensitive] = React.useState(false);
  const [collapsed, setCollapsed] = React.useState<Record<string, boolean>>({});

  const groups: FileMatchGroup[] = React.useMemo(() => {
    const q = query.trim();
    if (!q || !workspace) return [];
    const needle = caseSensitive ? q : q.toLowerCase();
    const out: FileMatchGroup[] = [];

    for (const file of workspace.files) {
      if (file.binaryBase64) continue;
      const lines = file.content.split('\n');
      const hits: Array<{ line: number; text: string }> = [];
      for (let i = 0; i < lines.length; i++) {
        const hay = caseSensitive ? lines[i] : lines[i].toLowerCase();
        if (hay.includes(needle)) {
          hits.push({ line: i + 1, text: lines[i].trim() });
          if (hits.length >= 40) break;
        }
      }
      if (hits.length > 0) out.push({ path: file.path, matches: hits });
    }
    return out;
  }, [query, caseSensitive, workspace]);

  const totalHits = groups.reduce((acc, g) => acc + g.matches.length, 0);

  return (
    <div className="flex flex-col h-full bg-[#181818] text-[#CCCCCC]">
      <div className="px-4 h-[35px] flex items-center text-[11px] font-medium tracking-wide text-[#BBBBBB] shrink-0">
        SEARCH
      </div>
      <div className="px-3 pb-3 space-y-2 border-b border-[#2B2B2B]">
        <div className="relative flex items-center">
          <Search className="w-3.5 h-3.5 text-[#8A8A8A] absolute left-2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search"
            className="w-full pl-7 pr-8 py-1 bg-[#313131] border border-[#3C3C3C] focus:border-[#0078D4] outline-none text-xs text-[#CCCCCC] placeholder:text-[#8A8A8A]"
          />
          <button
            type="button"
            onClick={() => setCaseSensitive((v) => !v)}
            title="Match Case"
            className={`absolute right-1 px-1 py-0.5 text-[10px] font-mono cursor-pointer ${
              caseSensitive ? 'bg-[#0078D4]/40 text-white' : 'text-[#9D9D9D] hover:text-white'
            }`}
          >
            Aa
          </button>
        </div>
        {query.trim() && (
          <div className="text-[11px] text-[#9D9D9D] tabular-nums">
            {totalHits} result{totalHits === 1 ? '' : 's'} in {groups.length} file{groups.length === 1 ? '' : 's'}
          </div>
        )}
      </div>

      <div className="flex-1 overflow-y-auto py-1">
        {query.trim() && groups.length === 0 ? (
          <p className="px-4 py-4 text-xs text-[#8A8A8A]">No results found.</p>
        ) : (
          groups.map((g) => {
            const isClosed = collapsed[g.path];
            return (
              <div key={g.path}>
                <button
                  type="button"
                  onClick={() => setCollapsed((p) => ({ ...p, [g.path]: !p[g.path] }))}
                  className="w-full px-2 py-1 flex items-center justify-between text-xs hover:bg-[#2A2D2E] cursor-pointer"
                >
                  <span className="flex items-center gap-1 min-w-0">
                    {isClosed ? (
                      <ChevronRight className="w-3.5 h-3.5 shrink-0 text-[#9D9D9D]" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5 shrink-0 text-[#9D9D9D]" />
                    )}
                    <FileCode className="w-3.5 h-3.5 shrink-0 text-[#519ABA]" />
                    <span className="truncate font-mono text-[11px]">{g.path}</span>
                  </span>
                  <span className="text-[10px] text-[#9D9D9D] tabular-nums shrink-0 ml-2">
                    {g.matches.length}
                  </span>
                </button>
                {!isClosed && (
                  <div className="pb-1">
                    {g.matches.map((m, i) => (
                      <button
                        key={`${g.path}-${m.line}-${i}`}
                        type="button"
                        onClick={() => onJumpToMatch(g.path, m.line)}
                        className="w-full pl-7 pr-3 py-0.5 flex items-center gap-2 text-left text-[11px] font-mono text-[#BBBBBB] hover:bg-[#2A2D2E] cursor-pointer"
                      >
                        <span className="text-[#6E7681] w-6 text-right shrink-0 tabular-nums">{m.line}</span>
                        <span className="truncate">{m.text}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
