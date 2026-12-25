import React from 'react';
import { Command, FileCode, Search } from 'lucide-react';

export interface PaletteItem {
  id: string;
  label: string;
  hint?: string;
  category?: string;
  action: () => void;
}

interface CommandPaletteProps {
  mode: 'commands' | 'files';
  items: PaletteItem[];
  onClose: () => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({ mode, items, onClose }) => {
  const [query, setQuery] = React.useState('');
  const [selected, setSelected] = React.useState(0);
  const inputRef = React.useRef<HTMLInputElement | null>(null);

  React.useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const filtered = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (it) =>
        it.label.toLowerCase().includes(q) ||
        (it.category?.toLowerCase().includes(q) ?? false) ||
        (it.hint?.toLowerCase().includes(q) ?? false)
    );
  }, [items, query]);

  React.useEffect(() => {
    setSelected(0);
  }, [query]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelected((s) => Math.min(filtered.length - 1, s + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelected((s) => Math.max(0, s - 1));
    } else if (e.key === 'Enter' && filtered[selected]) {
      e.preventDefault();
      filtered[selected].action();
      onClose();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/45 flex items-start justify-center pt-[6vh] px-4"
      onMouseDown={onClose}
    >
      <div
        className="w-full max-w-xl rounded-md bg-[#252526] border border-[#3C3C3C] shadow-[0_8px_28px_rgba(0,0,0,0.55)] overflow-hidden"
        onMouseDown={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
      >
        <div className="flex items-center gap-2 px-2.5 py-2 border-b border-[#333333]">
          {mode === 'commands' ? (
            <Command className="w-3.5 h-3.5 text-[#3794FF] shrink-0" />
          ) : (
            <Search className="w-3.5 h-3.5 text-[#3794FF] shrink-0" />
          )}
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              mode === 'commands'
                ? 'Type a command to run...'
                : 'Search files by name...'
            }
            className="flex-1 bg-[#3C3C3C] px-2 py-1 border border-[#0078D4] outline-none text-[13px] text-[#E6E6E6] placeholder:text-[#9D9D9D]"
          />
        </div>

        <div className="max-h-80 overflow-y-auto py-1.5">
          {filtered.length === 0 ? (
            <p className="px-4 py-6 text-center text-xs text-[#76859C]">
              No matching {mode === 'commands' ? 'commands' : 'files'}.
            </p>
          ) : (
            filtered.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                onMouseEnter={() => setSelected(idx)}
                onClick={() => {
                  item.action();
                  onClose();
                }}
                className={`w-full px-3 py-1.5 flex items-center justify-between gap-4 text-left text-[13px] cursor-pointer ${
                  idx === selected
                    ? 'bg-[#04395E] text-white'
                    : 'text-[#CCCCCC] hover:bg-[#2A2D2E]'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  {mode === 'files' && <FileCode className="w-3.5 h-3.5 text-[#76859C] shrink-0" />}
                  <span className="truncate">{item.label}</span>
                  {item.category && (
                    <span className="text-[11px] text-[#76859C] shrink-0">· {item.category}</span>
                  )}
                </div>
                {item.hint && (
                  <span className="text-[11px] font-mono text-[#76859C] shrink-0">{item.hint}</span>
                )}
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
