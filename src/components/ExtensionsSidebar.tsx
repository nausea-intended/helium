import React from 'react';
import {
  AlertCircle,
  Blocks,
  Check,
  ExternalLink,
  Loader2,
  Power,
  Search,
  Trash2,
} from 'lucide-react';
import { ConfirmDialog } from './ConfirmDialog';

export interface MarketplaceExtension {
  id: string;
  namespace: string;
  name: string;
  displayName: string;
  description: string;
  version: string;
  downloadCount?: number;
  averageRating?: number | null;
  iconUrl?: string;
  downloadUrl?: string;
  openVsxUrl?: string;
}

export interface InstalledExtension extends MarketplaceExtension {
  enabled: boolean;
  installedAt: number;
  themeCount?: number;
  snippetCount?: number;
  languageCount?: number;
  commandCount?: number;
  viewCount?: number;
  settingCount?: number;
  hasWebview?: boolean;
  hasNodeMain?: boolean;
  extractionError?: string;
}

interface ExtensionsSidebarProps {
  onInstalledChange?: (count: number) => void;
  onAssetsChange?: () => void;
  onOpenExtension?: (ext: MarketplaceExtension & { installed?: boolean; enabled?: boolean }) => void;
  onOpenInstalledView?: (extId: string) => void;
}

function formatDownloads(n?: number): string {
  if (!n) return '';
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

const QUICK_QUERIES = ['cline', 'prettier', 'theme', 'python', 'rust'];

export const ExtensionsSidebar: React.FC<ExtensionsSidebarProps> = ({
  onInstalledChange,
  onAssetsChange,
  onOpenExtension,
  onOpenInstalledView,
}) => {
  const [query, setQuery] = React.useState('');
  const [tab, setTab] = React.useState<'marketplace' | 'installed'>('marketplace');
  const [results, setResults] = React.useState<MarketplaceExtension[]>([]);
  const [installed, setInstalled] = React.useState<InstalledExtension[]>([]);
  const [loading, setLoading] = React.useState(false);
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);
  const [pendingUninstall, setPendingUninstall] = React.useState<InstalledExtension | null>(null);

  const loadInstalled = React.useCallback(async () => {
    try {
      const res = await fetch('/api/extensions/installed');
      if (!res.ok) return;
      const data = await res.json();
      const list = Array.isArray(data.extensions) ? data.extensions : [];
      setInstalled(list);
      onInstalledChange?.(list.length);
    } catch {
      // ignore offline
    }
  }, [onInstalledChange]);

  const searchRegistry = React.useCallback(async (q: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/extensions/search?q=${encodeURIComponent(q)}&size=20`);
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Could not reach Open VSX Registry.');
        setResults([]);
        return;
      }
      setResults(Array.isArray(data.extensions) ? data.extensions : []);
    } catch {
      setError('Failed to connect to Open VSX Registry.');
      setResults([]);
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    loadInstalled();
    searchRegistry('theme');
  }, [loadInstalled, searchRegistry]);

  // Debounced live search
  React.useEffect(() => {
    if (tab !== 'marketplace') return;
    const handle = setTimeout(() => {
      searchRegistry(query.trim() || 'theme');
    }, 320);
    return () => clearTimeout(handle);
  }, [query, tab, searchRegistry]);

  const installedIds = React.useMemo(() => new Set(installed.map((e) => e.id)), [installed]);

  const handleInstall = async (ext: MarketplaceExtension) => {
    setBusyId(ext.id);
    setNotice(null);
    try {
      const res = await fetch('/api/extensions/install', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(ext),
      });
      const data = await res.json();
      if (res.ok) {
        const list: InstalledExtension[] = data.extensions || [];
        setInstalled(list);
        onInstalledChange?.(list.length);
        onAssetsChange?.();
        if (data.warning) setNotice(data.warning);
        const found = list.find((e) => e.id === ext.id);
        if (found) {
          if ((found.viewCount || 0) > 0 && found.enabled && onOpenInstalledView) {
            onOpenInstalledView(found.id);
          } else if (onOpenExtension) {
            onOpenExtension({ ...found, installed: true });
          }
        }
      } else {
        setNotice(data.error || 'Install failed.');
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleLoadAssets = async (ext: InstalledExtension) => {
    setBusyId(ext.id);
    setNotice(null);
    try {
      const res = await fetch(`/api/extensions/installed/${encodeURIComponent(ext.id)}/load-assets`, {
        method: 'POST',
      });
      const data = await res.json();
      if (res.ok) {
        setInstalled(data.extensions || []);
        onAssetsChange?.();
        if (data.warning) setNotice(data.warning);
      } else {
        setNotice(data.error || 'Could not extract extension package.');
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleToggle = async (ext: InstalledExtension) => {
    setBusyId(ext.id);
    try {
      const res = await fetch(`/api/extensions/installed/${encodeURIComponent(ext.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: !ext.enabled }),
      });
      if (res.ok) {
        const data = await res.json();
        setInstalled(data.extensions || []);
        onAssetsChange?.();
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleUninstall = async (id: string) => {
    setBusyId(id);
    try {
      const res = await fetch(`/api/extensions/installed/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        const data = await res.json();
        setInstalled(data.extensions || []);
        onInstalledChange?.((data.extensions || []).length);
        onAssetsChange?.();
      }
    } finally {
      setBusyId(null);
    }
  };

  const summarizeCounts = (ext: InstalledExtension): string => {
    const parts: string[] = [];
    if ((ext.themeCount || 0) > 0) parts.push(`${ext.themeCount} theme${ext.themeCount === 1 ? '' : 's'}`);
    if ((ext.snippetCount || 0) > 0) parts.push(`${ext.snippetCount} snippet${ext.snippetCount === 1 ? '' : 's'}`);
    if ((ext.commandCount || 0) > 0) parts.push(`${ext.commandCount} cmd`);
    if ((ext.viewCount || 0) > 0) parts.push(`${ext.viewCount} view${ext.viewCount === 1 ? '' : 's'}`);
    if ((ext.settingCount || 0) > 0) parts.push(`${ext.settingCount} cfg`);
    if ((ext.languageCount || 0) > 0) parts.push(`${ext.languageCount} lang`);
    return parts.join(' · ');
  };

  return (
    <div className="flex flex-col h-full bg-[#181818] text-[#CCCCCC]">
      <div className="px-4 h-[35px] flex items-center justify-between text-[11px] font-medium tracking-wide text-[#BBBBBB] shrink-0">
        <span>EXTENSIONS</span>
        <span className="text-[10px] text-[#8A8A8A]">Open VSX</span>
      </div>

      {/* Mode Switch */}
      <div className="px-3 pb-2 flex items-center gap-1 border-b border-[#2B2B2B]">
        <button
          type="button"
          onClick={() => setTab('marketplace')}
          className={`flex-1 py-1 text-[11px] cursor-pointer ${
            tab === 'marketplace'
              ? 'bg-[#313131] text-white'
              : 'text-[#9D9D9D] hover:bg-[#2A2D2E]'
          }`}
        >
          Marketplace
        </button>
        <button
          type="button"
          onClick={() => setTab('installed')}
          className={`flex-1 py-1 text-[11px] tabular-nums cursor-pointer ${
            tab === 'installed'
              ? 'bg-[#313131] text-white'
              : 'text-[#9D9D9D] hover:bg-[#2A2D2E]'
          }`}
        >
          Installed ({installed.length})
        </button>
      </div>

      {tab === 'marketplace' && (
        <div className="px-3 py-2 border-b border-[#2B2B2B] space-y-1.5">
          <div className="relative flex items-center">
            <Search className="w-3.5 h-3.5 text-[#8A8A8A] absolute left-2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search Open VSX Registry"
              className="w-full pl-7 pr-2 py-1 bg-[#313131] border border-[#3C3C3C] focus:border-[#0078D4] outline-none text-xs text-[#CCCCCC] placeholder:text-[#8A8A8A]"
            />
          </div>
          {!query.trim() && (
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] text-[#8A8A8A]">
              <span>Try:</span>
              {QUICK_QUERIES.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => setQuery(q)}
                  className="text-[#3794FF] hover:underline cursor-pointer"
                >
                  {q}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {notice && (
        <div className="px-3 py-2 bg-[#2D2316] border-b border-[#5A4420] text-[10.5px] text-[#E2C08D] flex items-start gap-1.5">
          <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
          <span className="flex-1 leading-snug">{notice}</span>
        </div>
      )}

      <div className="flex-1 overflow-y-auto divide-y divide-[#232323]">
        {tab === 'marketplace' ? (
          loading ? (
            <div className="py-10 flex flex-col items-center gap-2 text-xs text-[#9D9D9D]">
              <Loader2 className="w-4 h-4 animate-spin text-[#3794FF]" />
              <span>Searching Open VSX...</span>
            </div>
          ) : error ? (
            <div className="p-4 flex items-start gap-2 text-xs text-[#F14C4C]">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          ) : results.length === 0 ? (
            <p className="p-4 text-xs text-[#8A8A8A]">No matching extensions found.</p>
          ) : (
            results.map((ext) => {
              const isInst = installedIds.has(ext.id);
              const isBusy = busyId === ext.id;
              return (
                <div key={ext.id} className="p-3 hover:bg-[#2A2D2E]/60 transition-colors space-y-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      const inst = installed.find((i) => i.id === ext.id);
                      onOpenExtension?.(inst ? { ...inst, installed: true } : { ...ext, installed: false });
                    }}
                    className="w-full flex items-start gap-2.5 text-left cursor-pointer"
                  >
                    {ext.iconUrl ? (
                      <img
                        src={ext.iconUrl}
                        alt={ext.displayName}
                        referrerPolicy="no-referrer"
                        className="w-9 h-9 rounded-[4px] object-contain bg-[#252526] p-0.5 shrink-0"
                        onError={(e) => {
                          (e.currentTarget as HTMLImageElement).style.display = 'none';
                        }}
                      />
                    ) : (
                      <div className="w-9 h-9 rounded-[4px] bg-[#252526] flex items-center justify-center shrink-0">
                        <Blocks className="w-4 h-4 text-[#3794FF]" />
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[12px] font-medium text-white truncate">
                          {ext.displayName}
                        </span>
                        <span className="text-[10px] font-mono text-[#8A8A8A] shrink-0">
                          {ext.version}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#9D9D9D] line-clamp-2 leading-snug mt-0.5">
                        {ext.description}
                      </p>
                    </div>
                  </button>
                  <div className="flex items-center justify-between gap-2 pl-[46px]">
                    <span className="text-[10px] text-[#8A8A8A] truncate tabular-nums">
                      {ext.namespace}
                      {ext.downloadCount ? ` · ${formatDownloads(ext.downloadCount)}` : ''}
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {ext.openVsxUrl && (
                        <a
                          href={ext.openVsxUrl}
                          target="_blank"
                          rel="noreferrer"
                          title="Open on Open VSX"
                          className="p-1 text-[#8A8A8A] hover:text-white"
                        >
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                      {isInst ? (
                        <span className="inline-flex items-center gap-1 text-[10px] text-[#89D185] px-1.5 py-0.5">
                          <Check className="w-3 h-3" />
                          Installed
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleInstall(ext)}
                          className="px-2 py-0.5 bg-[#0078D4] hover:bg-[#1F8AD2] disabled:opacity-50 text-white text-[10px] font-medium cursor-pointer"
                        >
                          {isBusy ? 'Installing...' : 'Install'}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )
        ) : installed.length === 0 ? (
          <p className="p-4 text-xs text-[#8A8A8A]">
            No extensions installed yet. Switch to Marketplace to browse real open-source extensions from Open VSX.
          </p>
        ) : (
          installed.map((ext) => {
            const summary = summarizeCounts(ext);
            return (
              <div key={ext.id} className="p-3 hover:bg-[#2A2D2E]/60 space-y-2">
                <button
                  type="button"
                  onClick={() => onOpenExtension?.({ ...ext, installed: true })}
                  className="w-full flex items-start gap-2.5 text-left cursor-pointer"
                >
                  {ext.iconUrl ? (
                    <img
                      src={ext.iconUrl}
                      alt={ext.displayName}
                      referrerPolicy="no-referrer"
                      className={`w-8 h-8 rounded-[4px] object-contain bg-[#252526] p-0.5 shrink-0 ${
                        ext.enabled ? '' : 'opacity-45'
                      }`}
                    />
                  ) : (
                    <div className="w-8 h-8 rounded-[4px] bg-[#252526] flex items-center justify-center shrink-0">
                      <Blocks className="w-4 h-4 text-[#3794FF]" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="text-[12px] font-medium text-white truncate">{ext.displayName}</div>
                    <div className="text-[10px] text-[#8A8A8A] tabular-nums">
                      {ext.namespace} · v{ext.version} · {ext.enabled ? 'Enabled' : 'Disabled'}
                    </div>
                    {summary && (
                      <div className="text-[10px] text-[#9CDCFE] mt-0.5 truncate">{summary}</div>
                    )}
                    {ext.extractionError && (
                      <div className="text-[10px] text-[#F48771] mt-0.5 line-clamp-2">{ext.extractionError}</div>
                    )}
                  </div>
                </button>
                <div className="flex items-center justify-end gap-1.5">
                  <button
                    type="button"
                    disabled={busyId === ext.id}
                    onClick={() => handleLoadAssets(ext)}
                    title="Re-extract manifest, README, commands, settings, themes & snippets"
                    className="px-2 py-0.5 bg-[#313131] hover:bg-[#3E3E42] text-[10px] text-[#9CDCFE] cursor-pointer"
                  >
                    Reload
                  </button>
                  <button
                    type="button"
                    disabled={busyId === ext.id}
                    onClick={() => handleToggle(ext)}
                    className="inline-flex items-center gap-1 px-2 py-0.5 bg-[#313131] hover:bg-[#3E3E42] text-[10px] text-[#CCCCCC] cursor-pointer"
                  >
                    <Power className="w-3 h-3" />
                    {ext.enabled ? 'Disable' : 'Enable'}
                  </button>
                  <button
                    type="button"
                    disabled={busyId === ext.id}
                    onClick={() => setPendingUninstall(ext)}
                    className="inline-flex items-center gap-1 px-2 py-0.5 bg-[#313131] hover:bg-[#5A1D1D] text-[10px] text-[#CCCCCC] hover:text-white cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                    Remove
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      <ConfirmDialog
        open={Boolean(pendingUninstall)}
        title="Remove Extension"
        message={`Uninstall extension "${pendingUninstall?.displayName || pendingUninstall?.id || ''}"?`}
        detail="Its themes, snippets, and commands will be deactivated immediately."
        confirmLabel="Remove Extension"
        danger
        onCancel={() => setPendingUninstall(null)}
        onConfirm={() => {
          const target = pendingUninstall;
          setPendingUninstall(null);
          if (target) handleUninstall(target.id);
        }}
      />
    </div>
  );
};
