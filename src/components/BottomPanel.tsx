import React from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  Info,
  Play,
  Square,
  Trash2,
} from 'lucide-react';
import { Diagnostic } from '../lib/cyrin/formats';
import { VmRunResult } from '../lib/cyrin/erf';

export type BottomTab = 'output' | 'problems' | 'vm' | 'terminal';

export interface OutputLogEntry {
  id: string;
  time: string;
  level: 'info' | 'ok' | 'warn' | 'error';
  text: string;
  file?: string;
  line?: number;
}

interface BottomPanelProps {
  activeTab: BottomTab;
  onSelectTab: (tab: BottomTab) => void;
  height: number;
  onClose: () => void;
  logs: OutputLogEntry[];
  onClearLogs: () => void;
  diagnostics: Diagnostic[];
  onJumpToDiagnostic: (file: string, line: number) => void;
  lastBuildStatus: { ok: boolean; label: string; durationMs: number } | null;
  vmResult: VmRunResult | null;
  onRunVm: () => void;
  terminalLines: Array<{ kind: 'cmd' | 'out' | 'err' | 'ok'; text: string }>;
  onRunTerminalCommand: (cmd: string) => void;
  onStopTerminalCommand?: () => void;
  terminalRunning?: boolean;
  terminalCwd?: string;
  terminalWorkspace?: string;
  workspaceFiles?: string[];
  terminalFontSize?: number;
  terminalCursorBlink?: boolean;
  terminalBroadcasting?: boolean;
}

const TERM_HISTORY_KEY = 'helium_terminal_history_v1';
const BUILTIN_CMDS = [
  'help',
  'clear',
  'ls',
  'cat',
  'pwd',
  'cd',
  'echo',
  'grep',
  'find',
  'wc',
  'head',
  'tail',
  'node',
  'npm',
  'npx',
  'git',
  'git status',
  'git log',
  'git branch',
  'tsc',
  'python3',
  'cargo',
  'go',
  'rustc',
  'reverie-pack build',
];

function loadTermHistory(): string[] {
  try {
    const raw = localStorage.getItem(TERM_HISTORY_KEY);
    if (raw) {
      const arr = JSON.parse(raw);
      if (Array.isArray(arr)) return arr.filter((s): s is string => typeof s === 'string').slice(-80);
    }
  } catch {
    // ignore
  }
  return [];
}

function saveTermHistory(list: string[]): void {
  try {
    localStorage.setItem(TERM_HISTORY_KEY, JSON.stringify(list.slice(-80)));
  } catch {
    // ignore
  }
}

export const BottomPanel: React.FC<BottomPanelProps> = ({
  activeTab,
  onSelectTab,
  height,
  onClose,
  logs,
  onClearLogs,
  diagnostics,
  onJumpToDiagnostic,
  lastBuildStatus,
  vmResult,
  onRunVm,
  terminalLines,
  onRunTerminalCommand,
  onStopTerminalCommand,
  terminalRunning = false,
  terminalCwd = '.',
  terminalWorkspace = '',
  workspaceFiles = [],
  terminalFontSize = 12,
  terminalCursorBlink = true,
  terminalBroadcasting = false,
}) => {
  const [cmd, setCmd] = React.useState('');
  const [history, setHistory] = React.useState<string[]>(() => loadTermHistory());
  const [historyIdx, setHistoryIdx] = React.useState<number>(-1);
  const [draftBeforeHistory, setDraftBeforeHistory] = React.useState('');
  const logEndRef = React.useRef<HTMLDivElement | null>(null);
  const termEndRef = React.useRef<HTMLDivElement | null>(null);

  React.useEffect(() => {
    logEndRef.current?.scrollIntoView({ block: 'end' });
  }, [logs.length]);

  React.useEffect(() => {
    termEndRef.current?.scrollIntoView({ block: 'end' });
  }, [terminalLines.length, terminalLines[terminalLines.length - 1]?.text]);

  const count = diagnostics.length;

  const submitCommand = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = cmd.trim();
    if (!trimmed) return;
    const nextHist = [...history.filter((h) => h !== trimmed), trimmed].slice(-80);
    setHistory(nextHist);
    saveTermHistory(nextHist);
    setHistoryIdx(-1);
    setDraftBeforeHistory('');
    onRunTerminalCommand(trimmed);
    setCmd('');
  };

  const handleTermKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowUp') {
      if (history.length === 0) return;
      e.preventDefault();
      if (historyIdx === -1) {
        setDraftBeforeHistory(cmd);
        const nextIdx = history.length - 1;
        setHistoryIdx(nextIdx);
        setCmd(history[nextIdx]);
      } else if (historyIdx > 0) {
        const nextIdx = historyIdx - 1;
        setHistoryIdx(nextIdx);
        setCmd(history[nextIdx]);
      }
      return;
    }
    if (e.key === 'ArrowDown') {
      if (historyIdx === -1) return;
      e.preventDefault();
      if (historyIdx < history.length - 1) {
        const nextIdx = historyIdx + 1;
        setHistoryIdx(nextIdx);
        setCmd(history[nextIdx]);
      } else {
        setHistoryIdx(-1);
        setCmd(draftBeforeHistory);
      }
      return;
    }
    if (e.key === 'Tab') {
      e.preventDefault();
      const parts = cmd.split(/\s+/);
      const last = parts[parts.length - 1] || '';
      if (parts.length <= 1) {
        const match = BUILTIN_CMDS.find((c) => c.startsWith(last) && c !== last);
        if (match) setCmd(match);
      } else if (last) {
        const folders = Array.from(
          new Set(
            workspaceFiles.flatMap((p) => {
              const segs = p.split('/');
              const out: string[] = [];
              let cur = '';
              for (let i = 0; i < segs.length - 1; i++) {
                cur = cur ? `${cur}/${segs[i]}` : segs[i];
                out.push(cur);
              }
              return out;
            })
          )
        );
        const candidates = [...folders, ...workspaceFiles];
        const match = candidates.find((c) => c.toLowerCase().startsWith(last.toLowerCase()) && c !== last);
        if (match) {
          parts[parts.length - 1] = match;
          setCmd(parts.join(' '));
        }
      }
    }
  };

  const promptLabel = terminalWorkspace
    ? `helium:${terminalWorkspace}${terminalCwd && terminalCwd !== '.' ? `/${terminalCwd}` : ''}>`
    : 'helium>';

  return (
    <section
      style={{ height }}
      className="shrink-0 flex flex-col bg-[#181818] border-t border-[#2B2B2B]"
    >
      {/* Authentic VS Code Panel Tab Bar */}
      <div className="h-[34px] px-4 shrink-0 flex items-center justify-between border-b border-[#252526]">
        <div className="flex items-center gap-5 h-full">
          <TabButton active={activeTab === 'problems'} onClick={() => onSelectTab('problems')}>
            PROBLEMS{count > 0 ? ` (${count})` : ''}
          </TabButton>
          <TabButton active={activeTab === 'output'} onClick={() => onSelectTab('output')}>
            OUTPUT
          </TabButton>
          <TabButton active={activeTab === 'vm'} onClick={() => onSelectTab('vm')}>
            DEBUG CONSOLE
          </TabButton>
          <TabButton active={activeTab === 'terminal'} onClick={() => onSelectTab('terminal')}>
            TERMINAL{terminalBroadcasting ? ' · LIVE' : ''}
          </TabButton>
        </div>

        <div className="flex items-center gap-2">
          {lastBuildStatus && (
            <span
              className={`hidden sm:inline-flex items-center gap-1 text-[11px] tabular-nums mr-2 ${
                lastBuildStatus.ok ? 'text-[#89D185]' : 'text-[#F14C4C]'
              }`}
            >
              {lastBuildStatus.ok ? <CheckCircle2 className="w-3 h-3" /> : <AlertCircle className="w-3 h-3" />}
              {lastBuildStatus.label} · {lastBuildStatus.durationMs}ms
            </span>
          )}
          {activeTab === 'terminal' && terminalRunning && onStopTerminalCommand && (
            <button
              type="button"
              onClick={onStopTerminalCommand}
              title="Stop running command"
              className="inline-flex items-center gap-1 px-2 py-0.5 bg-[#5A1D1D] hover:bg-[#7A2424] text-[11px] text-white cursor-pointer"
            >
              <Square className="w-2.5 h-2.5 fill-current" />
              Stop
            </button>
          )}
          {activeTab === 'output' && (
            <button
              type="button"
              onClick={onClearLogs}
              title="Clear Output"
              className="p-1 hover:bg-[#2A2D2E] text-[#9D9D9D] hover:text-white cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            title="Close Panel"
            className="p-1 hover:bg-[#2A2D2E] text-[#9D9D9D] hover:text-white cursor-pointer"
          >
            <ChevronDown className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto px-4 py-2 font-mono text-[12px] leading-[1.55]">
        {activeTab === 'output' && (
          <div className="space-y-0.5">
            {logs.length === 0 ? (
              <p className="text-[#8A8A8A] font-sans text-xs py-2">No build output yet.</p>
            ) : (
              logs.map((entry) => {
                const color =
                  entry.level === 'ok'
                    ? 'text-[#89D185]'
                    : entry.level === 'error'
                    ? 'text-[#F14C4C]'
                    : entry.level === 'warn'
                    ? 'text-[#CCA700]'
                    : 'text-[#CCCCCC]';
                return (
                  <div key={entry.id} className="flex items-start gap-2.5">
                    <span className="text-[#6E7681] tabular-nums shrink-0">{entry.time}</span>
                    {entry.file && entry.line ? (
                      <button
                        type="button"
                        onClick={() => onJumpToDiagnostic(entry.file!, entry.line!)}
                        className={`${color} hover:underline text-left cursor-pointer`}
                      >
                        {entry.text}
                      </button>
                    ) : (
                      <span className={`${color} whitespace-pre-wrap`}>{entry.text}</span>
                    )}
                  </div>
                );
              })
            )}
            <div ref={logEndRef} />
          </div>
        )}

        {activeTab === 'problems' && (
          <div>
            {diagnostics.length === 0 ? (
              <p className="text-[#8A8A8A] font-sans text-xs py-2">
                No problems have been detected in the workspace.
              </p>
            ) : (
              <div className="divide-y divide-[#252526]">
                {diagnostics.map((d, i) => (
                  <button
                    key={`${d.file}-${d.line}-${i}`}
                    type="button"
                    onClick={() => onJumpToDiagnostic(d.file, d.line)}
                    className="w-full py-1.5 px-1 flex items-start gap-2 text-left hover:bg-[#2A2D2E] cursor-pointer"
                  >
                    {d.severity === 'error' ? (
                      <AlertCircle className="w-3.5 h-3.5 text-[#F14C4C] mt-0.5 shrink-0" />
                    ) : d.severity === 'warning' ? (
                      <AlertTriangle className="w-3.5 h-3.5 text-[#CCA700] mt-0.5 shrink-0" />
                    ) : (
                      <Info className="w-3.5 h-3.5 text-[#3794FF] mt-0.5 shrink-0" />
                    )}
                    <span className="text-[#CCCCCC] flex-1">{d.message}</span>
                    <span className="text-[#8A8A8A] tabular-nums shrink-0">
                      {d.file} [{d.line}, {d.column}]
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {activeTab === 'vm' && (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#252526]">
              <span className="font-sans text-xs text-[#9D9D9D]">
                Cyrin OS Stack VM (13 opcodes · 100,000 step limit)
              </span>
              <button
                type="button"
                onClick={onRunVm}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-[#0078D4] hover:bg-[#1F8AD2] text-white font-sans text-xs cursor-pointer"
              >
                <Play className="w-3 h-3" />
                Run app.erf
              </button>
            </div>
            {!vmResult ? (
              <p className="font-sans text-xs text-[#8A8A8A]">
                Run app.erf to inspect stdout, syscalls, stack state, and steps.
              </p>
            ) : (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2 text-[11px] tabular-nums">
                  <span className={vmResult.ok ? 'text-[#89D185]' : 'text-[#F14C4C]'}>
                    {vmResult.ok ? 'Exited cleanly' : `Error: ${vmResult.error}`}
                  </span>
                  <span className="text-[#6E7681]">·</span>
                  <span className="text-[#CCCCCC]">{vmResult.steps} steps</span>
                  <span className="text-[#6E7681]">·</span>
                  <span className="text-[#9CDCFE]">stack [{vmResult.stack.join(', ')}]</span>
                </div>
                {vmResult.output.length > 0 && (
                  <pre className="p-2.5 bg-[#1F1F1F] border border-[#2B2B2B] text-[#E6E6E6] whitespace-pre-wrap">
                    {vmResult.output.join('')}
                  </pre>
                )}
              </div>
            )}
          </div>
        )}

        {activeTab === 'terminal' && (
          <div className="flex flex-col h-full" style={{ fontSize: terminalFontSize }}>
            <div className="flex-1 space-y-0.5 pb-2">
              {terminalLines.map((tl, idx) => (
                <div
                  key={idx}
                  className={
                    tl.kind === 'cmd'
                      ? 'text-[#3794FF]'
                      : tl.kind === 'ok'
                      ? 'text-[#89D185]'
                      : tl.kind === 'err'
                      ? 'text-[#F14C4C] whitespace-pre-wrap'
                      : 'text-[#CCCCCC] whitespace-pre-wrap'
                  }
                >
                  {tl.text}
                </div>
              ))}
              <div ref={termEndRef} />
            </div>
            <form onSubmit={submitCommand} className="flex items-center gap-2 pt-1.5">
              <span className="text-[#89D185] shrink-0">{promptLabel}</span>
              <input
                type="text"
                value={cmd}
                onChange={(e) => {
                  setCmd(e.target.value);
                  setHistoryIdx(-1);
                }}
                onKeyDown={handleTermKeyDown}
                placeholder="cd | ls | node -v | git status | npm test | Tab complete | ↑/↓ history"
                style={{ fontSize: terminalFontSize, caretColor: terminalCursorBlink ? '#FFFFFF' : '#0078D4' }}
                className="flex-1 bg-transparent border-0 outline-none font-mono text-[#E6E6E6] placeholder:text-[#5F666D]"
              />
            </form>
          </div>
        )}
      </div>
    </section>
  );
};

const TabButton: React.FC<{ active: boolean; onClick: () => void; children: React.ReactNode }> = ({
  active,
  onClick,
  children,
}) => (
  <button
    type="button"
    onClick={onClick}
    className={`h-full text-[11px] tracking-wide whitespace-nowrap shrink-0 cursor-pointer border-b ${
      active
        ? 'text-[#FFFFFF] border-[#0078D4]'
        : 'text-[#9D9D9D] border-transparent hover:text-[#E6E6E6]'
    }`}
  >
    {children}
  </button>
);
