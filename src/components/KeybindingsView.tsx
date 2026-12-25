import React from 'react';
import { Keyboard, RotateCcw, Search } from 'lucide-react';
import {
  KEYBINDING_DEFS,
  KeybindingMap,
  formatEventCombo,
} from '../lib/keybindings';

interface KeybindingsViewProps {
  bindings: KeybindingMap;
  onUpdate: (id: string, combo: string) => void;
  onResetAll: () => void;
}

export const KeybindingsView: React.FC<KeybindingsViewProps> = ({
  bindings,
  onUpdate,
  onResetAll,
}) => {
  const [query, setQuery] = React.useState('');
  const [recordingId, setRecordingId] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!recordingId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Escape') {
        setRecordingId(null);
        return;
      }
      const combo = formatEventCombo(e);
      if (combo) {
        onUpdate(recordingId, combo);
        setRecordingId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [recordingId, onUpdate]);

  const counts = React.useMemo(() => {
    const map = new Map<string, number>();
    for (const val of Object.values(bindings)) {
      const k = val.toLowerCase();
      if (!k) continue;
      map.set(k, (map.get(k) || 0) + 1);
    }
    return map;
  }, [bindings]);

  const filtered = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return KEYBINDING_DEFS;
    return KEYBINDING_DEFS.filter(
      (d) =>
        d.command.toLowerCase().includes(q) ||
        d.category.toLowerCase().includes(q) ||
        (bindings[d.id] || '').toLowerCase().includes(q)
    );
  }, [query, bindings]);

  return (
    <div className="h-full flex flex-col bg-[#1F1F1F] text-[#CCCCCC] overflow-hidden">
      <div className="shrink-0 px-8 pt-6 pb-4 border-b border-[#2B2B2B]">
        <div className="max-w-4xl mx-auto flex items-center gap-3">
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 text-[#9D9D9D] absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search keybindings (command or key)..."
              className="w-full pl-8 pr-3 py-1.5 bg-[#313131] border border-[#3C3C3C] focus:border-[#0078D4] outline-none text-[13px] text-white"
            />
          </div>
          <button
            type="button"
            onClick={onResetAll}
            className="px-3 py-1.5 bg-[#313131] hover:bg-[#3E3E42] text-xs text-[#CCCCCC] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset All
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-8 py-4">
        <div className="max-w-4xl mx-auto">
          <div className="grid grid-cols-12 px-3 py-2 text-[11px] font-semibold text-[#9D9D9D] border-b border-[#2B2B2B]">
            <div className="col-span-6">Command</div>
            <div className="col-span-4">Keybinding</div>
            <div className="col-span-2 text-right">Action</div>
          </div>
          <div className="divide-y divide-[#252526]">
            {filtered.map((def) => {
              const current = bindings[def.id] || def.defaultKey;
              const modified = current !== def.defaultKey;
              const conflict = (counts.get(current.toLowerCase()) || 0) > 1;
              const isRecording = recordingId === def.id;
              return (
                <div
                  key={def.id}
                  className="grid grid-cols-12 items-center px-3 py-2.5 text-[12px] hover:bg-[#2A2D2E]/50"
                >
                  <div className="col-span-6 pr-3">
                    <span className="text-[#9D9D9D]">{def.category}: </span>
                    <span className="text-white">{def.command}</span>
                  </div>
                  <div className="col-span-4 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setRecordingId(def.id)}
                      className={`px-2 py-0.5 rounded-[3px] font-mono text-[11px] border cursor-pointer ${
                        isRecording
                          ? 'bg-[#0078D4] text-white border-[#3794FF]'
                          : conflict
                          ? 'bg-[#5A1D1D] text-[#F48771] border-[#F14C4C]'
                          : 'bg-[#252526] text-[#E6E6E6] border-[#3C3C3C] hover:border-[#0078D4]'
                      }`}
                    >
                      {isRecording ? 'Press desired keys...' : current}
                    </button>
                    {conflict && !isRecording && (
                      <span className="text-[10px] text-[#F14C4C]">Conflict</span>
                    )}
                  </div>
                  <div className="col-span-2 flex items-center justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={() => setRecordingId(def.id)}
                      title="Change keybinding"
                      className="p-1 hover:bg-[#313131] text-[#9D9D9D] hover:text-white cursor-pointer"
                    >
                      <Keyboard className="w-3.5 h-3.5" />
                    </button>
                    {modified && (
                      <button
                        type="button"
                        onClick={() => onUpdate(def.id, def.defaultKey)}
                        title="Reset to default"
                        className="p-1 hover:bg-[#313131] text-[#3794FF] cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
