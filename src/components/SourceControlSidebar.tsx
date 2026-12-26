import React from 'react';
import {
  Archive,
  Check,
  Eye,
  GitBranch,
  History,
  Minus,
  Plus,
  RefreshCw,
  Undo2,
} from 'lucide-react';
import { ConfirmDialog } from './ConfirmDialog';

export interface GitChange {
  path: string;
  index: string;
  worktree: string;
  status: string;
}

export interface GitStatusPayload {
  isRepo: boolean;
  branch: string;
  branches: string[];
  changes: GitChange[];
}

interface GitCommitItem {
  hash: string;
  shortHash: string;
  author: string;
  date: string;
  message: string;
  refs: string[];
}

interface GitStashItem {
  ref: string;
  message: string;
  date: string;
}

interface SourceControlSidebarProps {
  workspaceName: string | null;
  status: GitStatusPayload;
  blameEnabled?: boolean;
  onToggleBlame?: () => void;
  onRefresh: () => void;
  onOpenDiff: (path: string, staged: boolean) => void;
  onNotify: (level: 'info' | 'ok' | 'warn' | 'error', msg: string) => void;
}

export const SourceControlSidebar: React.FC<SourceControlSidebarProps> = ({
  workspaceName,
  status,
  blameEnabled = false,
  onToggleBlame,
  onRefresh,
  onOpenDiff,
  onNotify,
}) => {
  const [message, setMessage] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [newBranchOpen, setNewBranchOpen] = React.useState(false);
  const [newBranchName, setNewBranchName] = React.useState('');
  const [subTab, setSubTab] = React.useState<'changes' | 'history' | 'stash'>('changes');
  const [commits, setCommits] = React.useState<GitCommitItem[]>([]);
  const [stashes, setStashes] = React.useState<GitStashItem[]>([]);
  const [stashMsg, setStashMsg] = React.useState('');
  const [pendingDiscardPath, setPendingDiscardPath] = React.useState<string | null>(null);

  const safeWs = workspaceName ? workspaceName.replace(/[^a-zA-Z0-9-_]/g, '-') : '';

  const staged = status.changes.filter((c) => c.index !== ' ' && c.index !== '?');
  const unstaged = status.changes.filter((c) => c.worktree !== ' ' || c.index === '?');

  const loadLog = React.useCallback(async () => {
    if (!safeWs || !status.isRepo) return;
    try {
      const res = await fetch(`/api/git/${encodeURIComponent(safeWs)}/log`);
      if (res.ok) {
        const data = await res.json();
        setCommits(Array.isArray(data.commits) ? data.commits : []);
      }
    } catch {
      // ignore
    }
  }, [safeWs, status.isRepo]);

  const loadStashes = React.useCallback(async () => {
    if (!safeWs || !status.isRepo) return;
    try {
      const res = await fetch(`/api/git/${encodeURIComponent(safeWs)}/stashes`);
      if (res.ok) {
        const data = await res.json();
        setStashes(Array.isArray(data.stashes) ? data.stashes : []);
      }
    } catch {
      // ignore
    }
  }, [safeWs, status.isRepo]);

  React.useEffect(() => {
    if (subTab === 'history') loadLog();
    if (subTab === 'stash') loadStashes();
  }, [subTab, loadLog, loadStashes, status.branch, status.changes.length]);

  const callGit = async (endpoint: string, body?: Record<string, unknown>) => {
    if (!safeWs) return false;
    setBusy(true);
    try {
      const res = await fetch(`/api/git/${encodeURIComponent(safeWs)}/${endpoint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body || {}),
      });
      const data = await res.json();
      if (!res.ok) {
        onNotify('error', data.error || `Git ${endpoint} failed.`);
        return false;
      }
      onRefresh();
      if (subTab === 'history') loadLog();
      if (subTab === 'stash') loadStashes();
      return true;
    } catch {
      onNotify('error', `Git ${endpoint} failed.`);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleCommit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!message.trim()) return;
    const ok = await callGit('commit', { message: message.trim() });
    if (ok) {
      onNotify('ok', `Committed: ${message.trim()}`);
      setMessage('');
    }
  };

  const handleCreateBranch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newBranchName.trim()) return;
    const ok = await callGit('checkout', { branch: newBranchName.trim(), create: true });
    if (ok) {
      onNotify('ok', `Switched to new branch ${newBranchName.trim()}`);
      setNewBranchName('');
      setNewBranchOpen(false);
    }
  };

  const handleStash = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await callGit('stash', { message: stashMsg.trim() || undefined });
    if (ok) {
      onNotify('ok', 'Saved working changes to stash.');
      setStashMsg('');
    }
  };

  if (!workspaceName) {
    return (
      <div className="flex flex-col h-full">
        <div className="px-4 h-[35px] flex items-center text-[11px] font-medium tracking-wide text-[#BBBBBB]">
          SOURCE CONTROL
        </div>
        <p className="p-4 text-xs text-[#8A8A8A]">Open or create a workspace to use Git.</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full bg-[#181818] text-[#CCCCCC]">
      <div className="px-4 h-[35px] flex items-center justify-between text-[11px] font-medium tracking-wide text-[#BBBBBB] shrink-0">
        <span>SOURCE CONTROL</span>
        <div className="flex items-center gap-0.5">
          {status.isRepo && onToggleBlame && (
            <button
              type="button"
              onClick={onToggleBlame}
              title="Toggle inline Git blame on active file"
              className={`p-1 cursor-pointer ${
                blameEnabled ? 'bg-[#04395E] text-white' : 'hover:bg-[#2A2D2E] text-[#CCCCCC]'
              }`}
            >
              <Eye className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              onRefresh();
              if (subTab === 'history') loadLog();
              if (subTab === 'stash') loadStashes();
            }}
            title="Refresh Git status"
            className="p-1 hover:bg-[#2A2D2E] text-[#CCCCCC] cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {!status.isRepo ? (
        <div className="p-4 space-y-3 text-xs text-[#9D9D9D]">
          <p>The folder &ldquo;{workspaceName}&rdquo; does not currently have a Git repository.</p>
          <button
            type="button"
            disabled={busy}
            onClick={() => callGit('init')}
            className="w-full py-1.5 px-3 bg-[#0078D4] hover:bg-[#1F8AD2] text-white text-xs font-medium cursor-pointer"
          >
            Initialize Repository
          </button>
        </div>
      ) : (
        <div className="flex-1 flex flex-col overflow-hidden">
          {/* Branch Bar */}
          <div className="px-3 py-2 border-y border-[#2B2B2B] space-y-2">
            <div className="flex items-center gap-1.5">
              <GitBranch className="w-3.5 h-3.5 text-[#3794FF] shrink-0" />
              <select
                value={status.branch}
                onChange={(e) => callGit('checkout', { branch: e.target.value })}
                className="flex-1 min-w-0 px-1.5 py-1 bg-[#313131] border border-[#3C3C3C] text-[11px] text-white outline-none"
              >
                {status.branches.map((b) => (
                  <option key={b} value={b}>{b}</option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => setNewBranchOpen((v) => !v)}
                title="Create branch"
                className="p-1 bg-[#313131] hover:bg-[#3E3E42] text-[#CCCCCC] cursor-pointer"
              >
                <Plus className="w-3 h-3" />
              </button>
            </div>
            {newBranchOpen && (
              <form onSubmit={handleCreateBranch} className="flex items-center gap-1">
                <input
                  autoFocus
                  value={newBranchName}
                  onChange={(e) => setNewBranchName(e.target.value)}
                  placeholder="feat/my-branch"
                  className="flex-1 min-w-0 px-2 py-1 bg-[#313131] border border-[#0078D4] text-[11px] font-mono text-white outline-none"
                />
                <button type="submit" className="px-2 py-1 bg-[#0078D4] text-white text-[11px] cursor-pointer">
                  Go
                </button>
              </form>
            )}
          </div>

          {/* Sub-tabs */}
          <div className="px-3 py-1.5 flex items-center gap-1 border-b border-[#2B2B2B] text-[11px]">
            <button
              type="button"
              onClick={() => setSubTab('changes')}
              className={`flex-1 py-1 cursor-pointer ${
                subTab === 'changes' ? 'bg-[#313131] text-white' : 'text-[#9D9D9D] hover:bg-[#2A2D2E]'
              }`}
            >
              Changes
            </button>
            <button
              type="button"
              onClick={() => setSubTab('history')}
              className={`flex-1 py-1 inline-flex items-center justify-center gap-1 cursor-pointer ${
                subTab === 'history' ? 'bg-[#313131] text-white' : 'text-[#9D9D9D] hover:bg-[#2A2D2E]'
              }`}
            >
              <History className="w-3 h-3" />
              History
            </button>
            <button
              type="button"
              onClick={() => setSubTab('stash')}
              className={`flex-1 py-1 inline-flex items-center justify-center gap-1 cursor-pointer ${
                subTab === 'stash' ? 'bg-[#313131] text-white' : 'text-[#9D9D9D] hover:bg-[#2A2D2E]'
              }`}
            >
              <Archive className="w-3 h-3" />
              Stash
            </button>
          </div>

          {subTab === 'changes' ? (
            <>
              {/* Commit Form */}
              <form onSubmit={handleCommit} className="p-3 space-y-2 border-b border-[#2B2B2B]">
                <textarea
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  rows={2}
                  placeholder="Message (commit staged changes)"
                  className="w-full p-2 bg-[#313131] border border-[#3C3C3C] focus:border-[#0078D4] outline-none text-xs text-white placeholder:text-[#8A8A8A] resize-none"
                />
                <button
                  type="submit"
                  disabled={busy || !message.trim() || staged.length === 0}
                  className="w-full py-1.5 px-3 bg-[#0078D4] hover:bg-[#1F8AD2] disabled:opacity-45 text-white text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                  Commit
                </button>
              </form>

              {/* Lists */}
              <div className="flex-1 overflow-y-auto py-1">
                {staged.length > 0 && (
                  <div className="mb-2">
                    <div className="px-3 py-1 flex items-center justify-between text-[11px] font-semibold text-[#BBBBBB]">
                      <span>STAGED CHANGES ({staged.length})</span>
                      <button
                        type="button"
                        onClick={() => callGit('unstage', { all: true })}
                        title="Unstage All"
                        className="p-0.5 hover:bg-[#2A2D2E] cursor-pointer"
                      >
                        <Minus className="w-3 h-3" />
                      </button>
                    </div>
                    {staged.map((c) => (
                      <div
                        key={`staged-${c.path}`}
                        className="group pl-3 pr-2 h-[23px] flex items-center justify-between gap-2 text-[12px] hover:bg-[#2A2D2E]"
                      >
                        <button
                          type="button"
                          onClick={() => onOpenDiff(c.path, true)}
                          className="flex-1 min-w-0 truncate text-left text-[#89D185] cursor-pointer"
                        >
                          {c.path}
                        </button>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => callGit('unstage', { path: c.path })}
                            title="Unstage"
                            className="opacity-0 group-hover:opacity-100 p-0.5 hover:text-white cursor-pointer"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <span className="text-[10px] font-mono text-[#89D185] font-semibold">{c.index}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <div>
                  <div className="px-3 py-1 flex items-center justify-between text-[11px] font-semibold text-[#BBBBBB]">
                    <span>CHANGES ({unstaged.length})</span>
                    {unstaged.length > 0 && (
                      <button
                        type="button"
                        onClick={() => callGit('stage', { all: true })}
                        title="Stage All"
                        className="p-0.5 hover:bg-[#2A2D2E] cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                  {unstaged.length === 0 ? (
                    <p className="px-3 py-2 text-xs text-[#8A8A8A]">Working tree clean.</p>
                  ) : (
                    unstaged.map((c) => (
                      <div
                        key={`work-${c.path}`}
                        className="group pl-3 pr-2 h-[23px] flex items-center justify-between gap-2 text-[12px] hover:bg-[#2A2D2E]"
                      >
                        <button
                          type="button"
                          onClick={() => onOpenDiff(c.path, false)}
                          className="flex-1 min-w-0 truncate text-left text-[#E2C08D] cursor-pointer"
                        >
                          {c.path}
                        </button>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => setPendingDiscardPath(c.path)}
                            title="Discard Changes"
                            className="opacity-0 group-hover:opacity-100 p-0.5 hover:text-[#F14C4C] cursor-pointer"
                          >
                            <Undo2 className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => callGit('stage', { path: c.path })}
                            title="Stage"
                            className="opacity-0 group-hover:opacity-100 p-0.5 hover:text-white cursor-pointer"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                          <span
                            className={`text-[10px] font-mono font-semibold ${
                              c.status === 'U' ? 'text-[#89D185]' : c.status === 'D' ? 'text-[#F14C4C]' : 'text-[#E2C08D]'
                            }`}
                          >
                            {c.status}
                          </span>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </>
          ) : subTab === 'history' ? (
            <div className="flex-1 overflow-y-auto divide-y divide-[#232323]">
              {commits.length === 0 ? (
                <p className="p-4 text-xs text-[#8A8A8A]">No commits yet.</p>
              ) : (
                commits.map((c) => (
                  <div key={c.hash} className="px-3 py-2 space-y-0.5 hover:bg-[#2A2D2E]/60">
                    <div className="text-[12px] text-white leading-snug">{c.message}</div>
                    <div className="flex items-center justify-between gap-2 text-[10px] text-[#8A8A8A] tabular-nums">
                      <span className="truncate">
                        <span className="font-mono text-[#9CDCFE]">{c.shortHash}</span> · {c.author}
                      </span>
                      <span className="shrink-0">{c.date}</span>
                    </div>
                  </div>
                ))
              )}
            </div>
          ) : (
            <div className="flex-1 flex flex-col overflow-hidden">
              <form onSubmit={handleStash} className="p-3 space-y-2 border-b border-[#2B2B2B]">
                <input
                  type="text"
                  value={stashMsg}
                  onChange={(e) => setStashMsg(e.target.value)}
                  placeholder="Optional stash message"
                  className="w-full px-2 py-1.5 bg-[#313131] border border-[#3C3C3C] focus:border-[#0078D4] outline-none text-xs text-white"
                />
                <button
                  type="submit"
                  disabled={busy || status.changes.length === 0}
                  className="w-full py-1.5 bg-[#313131] hover:bg-[#3E3E42] disabled:opacity-45 text-xs text-white cursor-pointer"
                >
                  Stash Changes
                </button>
              </form>
              <div className="flex-1 overflow-y-auto divide-y divide-[#232323]">
                {stashes.length === 0 ? (
                  <p className="p-4 text-xs text-[#8A8A8A]">No stashes saved.</p>
                ) : (
                  stashes.map((st) => (
                    <div key={st.ref} className="px-3 py-2 flex items-center justify-between gap-2 hover:bg-[#2A2D2E]/60">
                      <div className="min-w-0">
                        <div className="text-[11px] text-white truncate">{st.message}</div>
                        <div className="text-[10px] text-[#8A8A8A] font-mono">
                          {st.ref} · {st.date}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => callGit('stash-pop', { ref: st.ref })}
                        className="px-2 py-0.5 bg-[#0078D4] hover:bg-[#1F8AD2] text-white text-[10px] shrink-0 cursor-pointer"
                      >
                        Pop
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(pendingDiscardPath)}
        title="Discard Uncommitted Changes"
        message={`Discard all uncommitted changes in "${pendingDiscardPath || ''}"?`}
        detail="Your working tree edits to this file will be permanently lost."
        confirmLabel="Discard Changes"
        danger
        onCancel={() => setPendingDiscardPath(null)}
        onConfirm={() => {
          const target = pendingDiscardPath;
          setPendingDiscardPath(null);
          if (target) callGit('discard', { path: target });
        }}
      />
    </div>
  );
};
