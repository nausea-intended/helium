import React from 'react';
import {
  AlertCircle,
  AppWindow,
  Blocks,
  CheckCircle2,
  Command,
  ExternalLink,
  FileText,
  KeyRound,
  Layers,
  Loader2,
  Palette,
  Play,
  Power,
  RefreshCw,
  Settings2,
  Trash2,
  X,
} from 'lucide-react';
import {
  ExtractedCommand,
  ExtractedKeybinding,
  ExtractedLanguage,
  ExtractedSetting,
  ExtractedSnippet,
  ExtractedTheme,
  ExtractedView,
  ExtractedViewContainer,
} from '../lib/themes';

export interface ExtensionAssetsDetail {
  extensionId: string;
  themes: ExtractedTheme[];
  snippets: ExtractedSnippet[];
  languages: ExtractedLanguage[];
  commands: ExtractedCommand[];
  viewsContainers: ExtractedViewContainer[];
  views: ExtractedView[];
  configuration: ExtractedSetting[];
  keybindings: ExtractedKeybinding[];
  readme?: string;
  iconDataUrl?: string;
  hasNodeMain: boolean;
  hasWebview: boolean;
  activationEvents: string[];
  repositoryUrl?: string;
  publisher?: string;
  extractedAt?: number;
  vsixSizeBytes?: number;
  extractionError?: string;
}

interface ExtensionDetailMeta {
  id: string;
  namespace: string;
  name: string;
  displayName: string;
  description: string;
  version: string;
  iconUrl?: string;
  openVsxUrl?: string;
  enabled?: boolean;
  installed?: boolean;
}

interface ExtensionDetailViewProps {
  extension: ExtensionDetailMeta;
  extensionSettings: Record<string, unknown>;
  onUpdateSetting: (key: string, value: unknown) => void;
  onRunCommand: (cmd: ExtractedCommand) => void;
  onApplyTheme: (themeId: string) => void;
  onOpenView?: (viewId: string, containerId: string) => void;
  onToggleEnabled?: (id: string, enabled: boolean) => void;
  onReloadAssets?: (id: string) => Promise<void>;
  onUninstall?: (id: string) => void;
  onInstall?: () => Promise<void>;
  onClose?: () => void;
}

function formatBytes(n?: number): string {
  if (!n) return '';
  if (n >= 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  if (n >= 1024) return `${Math.round(n / 1024)} KB`;
  return `${n} B`;
}

/**
 * Safe lightweight Markdown renderer using React elements only (no raw HTML injection).
 */
function renderSafeInline(text: string): React.ReactNode[] {
  const tokens: React.ReactNode[] = [];
  const pattern = /(`[^`]+`|\*\*[^*]+\*\*|\[[^\]]+\]\((https?:\/\/[^\s)]+)\))/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;
  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      tokens.push(text.slice(lastIndex, match.index));
    }
    const raw = match[0];
    if (raw.startsWith('`') && raw.endsWith('`')) {
      tokens.push(
        <code key={key++} className="px-1 py-0.5 bg-[#252526] text-[#9CDCFE] rounded-[2px] font-mono text-[11px]">
          {raw.slice(1, -1)}
        </code>
      );
    } else if (raw.startsWith('**') && raw.endsWith('**')) {
      tokens.push(
        <strong key={key++} className="font-semibold text-white">
          {raw.slice(2, -2)}
        </strong>
      );
    } else if (raw.startsWith('[') && match[2]) {
      const label = raw.slice(1, raw.indexOf(']('));
      tokens.push(
        <a
          key={key++}
          href={match[2]}
          target="_blank"
          rel="noreferrer"
          className="text-[#3794FF] hover:underline"
        >
          {label}
        </a>
      );
    } else {
      tokens.push(raw);
    }
    lastIndex = pattern.lastIndex;
  }
  if (lastIndex < text.length) tokens.push(text.slice(lastIndex));
  return tokens;
}

const SafeReadme: React.FC<{ markdown: string }> = ({ markdown }) => {
  const blocks = React.useMemo(() => {
    // Strip HTML comments and simple badge image tags cleanly without rendering HTML
    const cleaned = markdown
      .replace(/<!--[\s\S]*?-->/g, '')
      .replace(/<[^>]+>/g, '');
    const lines = cleaned.split(/\r?\n/);
    const out: React.ReactNode[] = [];
    let i = 0;
    let key = 0;
    while (i < lines.length) {
      const line = lines[i];
      if (line.trim().startsWith('```')) {
        const codeLines: string[] = [];
        i += 1;
        while (i < lines.length && !lines[i].trim().startsWith('```')) {
          codeLines.push(lines[i]);
          i += 1;
        }
        i += 1;
        out.push(
          <pre
            key={key++}
            className="p-3 bg-[#181818] border border-[#2B2B2B] text-[11px] font-mono text-[#D4D4D4] overflow-x-auto leading-relaxed my-2"
          >
            {codeLines.join('\n')}
          </pre>
        );
        continue;
      }
      const trimmed = line.trim();
      if (!trimmed) {
        i += 1;
        continue;
      }
      if (/^#{1,4}\s+/.test(trimmed)) {
        const level = trimmed.match(/^(#+)/)?.[1].length || 2;
        const text = trimmed.replace(/^#{1,4}\s+/, '');
        const cls =
          level === 1
            ? 'text-lg font-medium text-white mt-4 mb-2 border-b border-[#2B2B2B] pb-1'
            : level === 2
            ? 'text-sm font-medium text-white mt-4 mb-1.5'
            : 'text-xs font-semibold text-[#E6E6E6] mt-3 mb-1';
        out.push(
          <div key={key++} className={cls}>
            {renderSafeInline(text)}
          </div>
        );
        i += 1;
        continue;
      }
      if (/^[-*]\s+/.test(trimmed)) {
        const items: string[] = [];
        while (i < lines.length && /^[-*]\s+/.test(lines[i].trim())) {
          items.push(lines[i].trim().replace(/^[-*]\s+/, ''));
          i += 1;
        }
        out.push(
          <ul key={key++} className="list-disc pl-5 space-y-1 text-xs text-[#CCCCCC] my-1.5">
            {items.map((it, idx) => (
              <li key={idx}>{renderSafeInline(it)}</li>
            ))}
          </ul>
        );
        continue;
      }
      if (/^!\[[^\]]*\]\([^)]+\)$/.test(trimmed)) {
        i += 1;
        continue;
      }
      if (/^---+$/.test(trimmed)) {
        out.push(<hr key={key++} className="border-[#2B2B2B] my-3" />);
        i += 1;
        continue;
      }
      out.push(
        <p key={key++} className="text-xs text-[#CCCCCC] leading-relaxed my-1.5">
          {renderSafeInline(trimmed)}
        </p>
      );
      i += 1;
    }
    return out;
  }, [markdown]);

  return <div className="space-y-0.5">{blocks}</div>;
};

type DetailTab = 'overview' | 'commands' | 'settings' | 'contributions';

export const ExtensionDetailView: React.FC<ExtensionDetailViewProps> = ({
  extension,
  extensionSettings,
  onUpdateSetting,
  onRunCommand,
  onApplyTheme,
  onOpenView,
  onToggleEnabled,
  onReloadAssets,
  onUninstall,
  onInstall,
  onClose,
}) => {
  const [tab, setTab] = React.useState<DetailTab>('overview');
  const [assets, setAssets] = React.useState<ExtensionAssetsDetail | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [settingFilter, setSettingFilter] = React.useState('');

  const fetchAssets = React.useCallback(async () => {
    if (!extension.installed) {
      setAssets(null);
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(`/api/extensions/assets/${encodeURIComponent(extension.id)}`);
      if (res.ok) {
        const data = await res.json();
        setAssets(data.assets || null);
      } else {
        setAssets(null);
      }
    } catch {
      setAssets(null);
    } finally {
      setLoading(false);
    }
  }, [extension.id, extension.installed]);

  React.useEffect(() => {
    fetchAssets();
  }, [fetchAssets]);

  const handleReload = async () => {
    if (!onReloadAssets) return;
    setBusy(true);
    try {
      await onReloadAssets(extension.id);
      await fetchAssets();
    } finally {
      setBusy(false);
    }
  };

  const handleInstallClick = async () => {
    if (!onInstall) return;
    setBusy(true);
    try {
      await onInstall();
    } finally {
      setBusy(false);
    }
  };

  const iconSrc = assets?.iconDataUrl || extension.iconUrl;
  const filteredSettings = React.useMemo(() => {
    const q = settingFilter.trim().toLowerCase();
    const list = assets?.configuration || [];
    if (!q) return list;
    return list.filter(
      (s) =>
        s.key.toLowerCase().includes(q) ||
        (s.description || '').toLowerCase().includes(q)
    );
  }, [assets?.configuration, settingFilter]);

  const primaryView = assets?.views?.[0] || null;
  const isRuntimeExtension = Boolean(assets?.hasNodeMain || assets?.hasWebview);

  const totalContribs =
    (assets?.themes.length || 0) +
    (assets?.snippets.length || 0) +
    (assets?.languages.length || 0) +
    (assets?.views.length || 0) +
    (assets?.keybindings.length || 0);

  return (
    <div className="h-full overflow-y-auto bg-[#1F1F1F] text-[#CCCCCC]">
      <div className="max-w-4xl mx-auto px-8 py-6 space-y-5">
        {/* Header */}
        <div className="flex items-start gap-4 pb-4 border-b border-[#2B2B2B]">
          {iconSrc ? (
            <img
              src={iconSrc}
              alt={extension.displayName}
              referrerPolicy="no-referrer"
              className="w-16 h-16 rounded-[6px] object-contain bg-[#252526] p-1.5 shrink-0 border border-[#2B2B2B]"
            />
          ) : (
            <div className="w-16 h-16 rounded-[6px] bg-[#252526] border border-[#2B2B2B] flex items-center justify-center shrink-0">
              <Blocks className="w-7 h-7 text-[#3794FF]" />
            </div>
          )}

          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-baseline gap-2 min-w-0">
                <h1 className="text-xl font-medium text-white truncate">{extension.displayName}</h1>
                <span className="text-xs font-mono text-[#8A8A8A] shrink-0">v{extension.version}</span>
              </div>
              {onClose && (
                <button
                  type="button"
                  onClick={onClose}
                  title="Close extension page"
                  className="p-1 text-[#8A8A8A] hover:text-white hover:bg-[#2A2D2E] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
            <div className="text-xs text-[#9D9D9D]">
              <span className="font-mono text-[#CCCCCC]">{extension.id}</span>
              {assets?.vsixSizeBytes ? ` · ${formatBytes(assets.vsixSizeBytes)}` : ''}
              {extension.installed ? (extension.enabled ? ' · Enabled' : ' · Disabled') : ' · Marketplace'}
            </div>
            <p className="text-xs text-[#CCCCCC] leading-relaxed">{extension.description}</p>

            <div className="flex flex-wrap items-center gap-2 pt-2">
              {!extension.installed && onInstall && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleInstallClick}
                  className="px-3 py-1 bg-[#0078D4] hover:bg-[#1F8AD2] disabled:opacity-50 text-white text-xs font-medium cursor-pointer"
                >
                  {busy ? 'Installing...' : 'Install'}
                </button>
              )}
              {extension.installed && onReloadAssets && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleReload}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-[#313131] hover:bg-[#3E3E42] text-xs text-white cursor-pointer"
                >
                  <RefreshCw className={`w-3 h-3 ${busy ? 'animate-spin' : ''}`} />
                  Re-extract VSIX
                </button>
              )}
              {extension.installed && onToggleEnabled && (
                <button
                  type="button"
                  onClick={() => onToggleEnabled(extension.id, !extension.enabled)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-[#313131] hover:bg-[#3E3E42] text-xs text-[#CCCCCC] cursor-pointer"
                >
                  <Power className="w-3 h-3" />
                  {extension.enabled ? 'Disable' : 'Enable'}
                </button>
              )}
              {extension.installed && onUninstall && (
                <button
                  type="button"
                  onClick={() => onUninstall(extension.id)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-[#313131] hover:bg-[#5A1D1D] text-xs text-[#CCCCCC] hover:text-white cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                  Uninstall
                </button>
              )}
              {extension.openVsxUrl && (
                <a
                  href={extension.openVsxUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 px-2 py-1 text-xs text-[#3794FF] hover:underline"
                >
                  Open VSX <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>
          </div>
        </div>

        {/* Extraction warning / error */}
        {assets?.extractionError && (
          <div className="p-3 bg-[#2D1F1F] border border-[#5A2D2D] flex items-start gap-2.5 text-xs text-[#F48771]">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <div className="font-medium text-white">VSIX extraction notice</div>
              <div>{assets.extractionError}</div>
            </div>
          </div>
        )}

        {/* Live VS Code Extension Runtime status + Launch View */}
        {extension.installed && isRuntimeExtension && (
          <div className="p-4 bg-[#252526] border border-[#2B2B2B] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0 flex-1">
              <CheckCircle2 className="w-4 h-4 text-[#89D185] shrink-0 mt-0.5" />
              <div className="space-y-0.5 text-xs">
                <div className="font-medium text-white">Running in Helium Extension Host</div>
                <p className="text-[#9D9D9D] leading-relaxed">
                  Extension entry point and VS Code APIs are active locally with access to your workspace, settings, secrets, and commands.
                </p>
              </div>
            </div>
            {primaryView && onOpenView && (
              <button
                type="button"
                onClick={() => onOpenView(primaryView.id, primaryView.containerId)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#0078D4] hover:bg-[#1F8AD2] text-white text-xs font-medium shrink-0 cursor-pointer"
              >
                <AppWindow className="w-3.5 h-3.5" />
                Open {extension.displayName} View
              </button>
            )}
          </div>
        )}

        {/* Tabs */}
        <div className="flex items-center gap-5 border-b border-[#2B2B2B] text-xs">
          <button
            type="button"
            onClick={() => setTab('overview')}
            className={`pb-2 border-b-2 inline-flex items-center gap-1.5 cursor-pointer ${
              tab === 'overview' ? 'border-[#0078D4] text-white' : 'border-transparent text-[#9D9D9D] hover:text-white'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            Details
          </button>
          <button
            type="button"
            onClick={() => setTab('commands')}
            className={`pb-2 border-b-2 inline-flex items-center gap-1.5 tabular-nums cursor-pointer ${
              tab === 'commands' ? 'border-[#0078D4] text-white' : 'border-transparent text-[#9D9D9D] hover:text-white'
            }`}
          >
            <Command className="w-3.5 h-3.5" />
            Commands ({assets?.commands.length || 0})
          </button>
          <button
            type="button"
            onClick={() => setTab('settings')}
            className={`pb-2 border-b-2 inline-flex items-center gap-1.5 tabular-nums cursor-pointer ${
              tab === 'settings' ? 'border-[#0078D4] text-white' : 'border-transparent text-[#9D9D9D] hover:text-white'
            }`}
          >
            <Settings2 className="w-3.5 h-3.5" />
            Settings ({assets?.configuration.length || 0})
          </button>
          <button
            type="button"
            onClick={() => setTab('contributions')}
            className={`pb-2 border-b-2 inline-flex items-center gap-1.5 tabular-nums cursor-pointer ${
              tab === 'contributions'
                ? 'border-[#0078D4] text-white'
                : 'border-transparent text-[#9D9D9D] hover:text-white'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            Contributions ({totalContribs})
          </button>
        </div>

        {loading ? (
          <div className="py-10 flex items-center gap-2 text-xs text-[#9D9D9D]">
            <Loader2 className="w-4 h-4 animate-spin text-[#3794FF]" />
            Loading extension package details...
          </div>
        ) : !extension.installed ? (
          <div className="p-6 bg-[#252526] border border-[#2B2B2B] text-xs text-[#9D9D9D] space-y-2">
            <p>Install this extension to download its VSIX package and inspect its full README, commands, settings, themes, snippets, and languages.</p>
          </div>
        ) : tab === 'overview' ? (
          <div className="space-y-4">
            {/* Compact stats row */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              {[
                ['Themes', assets?.themes.length || 0],
                ['Snippets', assets?.snippets.length || 0],
                ['Languages', assets?.languages.length || 0],
                ['Commands', assets?.commands.length || 0],
                ['Settings', assets?.configuration.length || 0],
              ].map(([label, val]) => (
                <div key={String(label)} className="px-3 py-2 bg-[#252526] border border-[#2B2B2B]">
                  <div className="text-[10px] text-[#8A8A8A] uppercase tracking-wide">{label}</div>
                  <div className="text-sm font-mono text-white tabular-nums mt-0.5">{val}</div>
                </div>
              ))}
            </div>

            {assets?.readme ? (
              <div className="p-5 bg-[#181818] border border-[#2B2B2B]">
                <SafeReadme markdown={assets.readme} />
              </div>
            ) : (
              <div className="p-5 bg-[#252526] border border-[#2B2B2B] text-xs text-[#8A8A8A]">
                No README.md was found inside this VSIX package. Click &ldquo;Re-extract VSIX&rdquo; above to retry extraction.
              </div>
            )}
          </div>
        ) : tab === 'commands' ? (
          <div className="divide-y divide-[#2B2B2B] bg-[#252526] border border-[#2B2B2B]">
            {(assets?.commands.length || 0) === 0 ? (
              <div className="p-5 text-xs text-[#8A8A8A]">This extension does not declare any commands.</div>
            ) : (
              assets!.commands.map((cmd) => (
                <div key={cmd.command} className="px-4 py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-xs text-white truncate">
                      {cmd.category ? <span className="text-[#9D9D9D]">{cmd.category}: </span> : null}
                      {cmd.title}
                    </div>
                    <div className="text-[11px] font-mono text-[#8A8A8A] truncate">{cmd.command}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onRunCommand(cmd)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#313131] hover:bg-[#0078D4] text-[11px] text-white shrink-0 cursor-pointer"
                  >
                    <Play className="w-3 h-3" />
                    Run
                  </button>
                </div>
              ))
            )}
          </div>
        ) : tab === 'settings' ? (
          <div className="space-y-3">
            {(assets?.configuration.length || 0) > 0 && (
              <input
                type="text"
                value={settingFilter}
                onChange={(e) => setSettingFilter(e.target.value)}
                placeholder="Filter extension settings..."
                className="w-full px-3 py-1.5 bg-[#313131] border border-[#3C3C3C] focus:border-[#0078D4] outline-none text-xs text-white"
              />
            )}
            <div className="divide-y divide-[#2B2B2B] bg-[#252526] border border-[#2B2B2B]">
              {filteredSettings.length === 0 ? (
                <div className="p-5 text-xs text-[#8A8A8A]">No matching settings declared by this extension.</div>
              ) : (
                filteredSettings.map((s) => {
                  const val = s.key in extensionSettings ? extensionSettings[s.key] : s.default;
                  return (
                    <div key={s.key} className="p-4 flex flex-wrap items-start justify-between gap-4">
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="text-xs font-mono text-[#9CDCFE]">{s.key}</div>
                        {s.description && (
                          <div className="text-[11px] text-[#9D9D9D] leading-snug">{s.description}</div>
                        )}
                      </div>
                      <div className="shrink-0">
                        {s.type === 'boolean' ? (
                          <input
                            type="checkbox"
                            checked={Boolean(val)}
                            onChange={(e) => onUpdateSetting(s.key, e.target.checked)}
                            className="w-4 h-4 accent-[#0078D4] cursor-pointer"
                          />
                        ) : Array.isArray(s.enum) && s.enum.length > 0 ? (
                          <select
                            value={String(val ?? s.enum[0])}
                            onChange={(e) => onUpdateSetting(s.key, e.target.value)}
                            className="px-2 py-1 bg-[#313131] border border-[#3C3C3C] text-xs text-white outline-none"
                          >
                            {s.enum.map((opt) => (
                              <option key={String(opt)} value={String(opt)}>
                                {String(opt)}
                              </option>
                            ))}
                          </select>
                        ) : s.type === 'number' || s.type === 'integer' ? (
                          <input
                            type="number"
                            value={val === undefined || val === null ? '' : Number(val)}
                            onChange={(e) => onUpdateSetting(s.key, Number(e.target.value))}
                            className="w-28 px-2 py-1 bg-[#313131] border border-[#3C3C3C] text-xs font-mono text-white outline-none"
                          />
                        ) : (
                          <input
                            type="text"
                            value={typeof val === 'object' ? JSON.stringify(val) : String(val ?? '')}
                            onChange={(e) => onUpdateSetting(s.key, e.target.value)}
                            className="w-56 px-2 py-1 bg-[#313131] border border-[#3C3C3C] text-xs font-mono text-white outline-none"
                          />
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Themes */}
            {(assets?.themes.length || 0) > 0 && (
              <section className="bg-[#252526] border border-[#2B2B2B]">
                <div className="px-4 py-2 border-b border-[#2B2B2B] text-xs font-medium text-white flex items-center gap-1.5">
                  <Palette className="w-3.5 h-3.5 text-[#3794FF]" />
                  Color Themes ({assets!.themes.length})
                </div>
                <div className="divide-y divide-[#2B2B2B]">
                  {assets!.themes.map((t) => (
                    <div key={t.id} className="px-4 py-2 flex items-center justify-between text-xs">
                      <span className="text-[#CCCCCC]">{t.label}</span>
                      <button
                        type="button"
                        onClick={() => onApplyTheme(t.id)}
                        className="px-2.5 py-1 bg-[#313131] hover:bg-[#0078D4] text-[11px] text-white cursor-pointer"
                      >
                        Apply Theme
                      </button>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Views */}
            {(assets?.views.length || 0) > 0 && (
              <section className="bg-[#252526] border border-[#2B2B2B]">
                <div className="px-4 py-2 border-b border-[#2B2B2B] text-xs font-medium text-white">
                  Views &amp; Containers ({assets!.views.length})
                </div>
                <div className="divide-y divide-[#2B2B2B]">
                  {assets!.views.map((v) => (
                    <div key={`${v.containerId}:${v.id}`} className="px-4 py-2 flex items-center justify-between text-xs">
                      <span className="text-[#CCCCCC]">{v.name}</span>
                      <span className="font-mono text-[11px] text-[#8A8A8A]">{v.containerId}</span>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Languages */}
            {(assets?.languages.length || 0) > 0 && (
              <section className="bg-[#252526] border border-[#2B2B2B]">
                <div className="px-4 py-2 border-b border-[#2B2B2B] text-xs font-medium text-white">
                  Languages ({assets!.languages.length})
                </div>
                <div className="divide-y divide-[#2B2B2B]">
                  {assets!.languages.map((l) => (
                    <div key={l.id} className="px-4 py-2 flex items-center justify-between gap-3 text-xs">
                      <span className="font-mono text-[#DCDCAA]">{l.id}</span>
                      <span className="font-mono text-[11px] text-[#9D9D9D] truncate">
                        {[...l.extensions, ...l.filenames].join(', ') || l.aliases.join(', ')}
                      </span>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Keybindings */}
            {(assets?.keybindings.length || 0) > 0 && (
              <section className="bg-[#252526] border border-[#2B2B2B]">
                <div className="px-4 py-2 border-b border-[#2B2B2B] text-xs font-medium text-white flex items-center gap-1.5">
                  <KeyRound className="w-3.5 h-3.5 text-[#DCDCAA]" />
                  Keybindings ({assets!.keybindings.length})
                </div>
                <div className="divide-y divide-[#2B2B2B]">
                  {assets!.keybindings.map((kb, idx) => (
                    <div key={`${kb.command}-${idx}`} className="px-4 py-2 flex items-center justify-between gap-3 text-xs">
                      <span className="font-mono text-[#CCCCCC] truncate">{kb.command}</span>
                      <kbd className="px-1.5 py-0.5 bg-[#181818] border border-[#3C3C3C] text-[10px] font-mono text-[#9CDCFE]">
                        {kb.key}
                      </kbd>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Snippets summary */}
            {(assets?.snippets.length || 0) > 0 && (
              <section className="bg-[#252526] border border-[#2B2B2B]">
                <div className="px-4 py-2 border-b border-[#2B2B2B] text-xs font-medium text-white">
                  Snippets ({assets!.snippets.length})
                </div>
                <div className="divide-y divide-[#2B2B2B] max-h-60 overflow-y-auto">
                  {assets!.snippets.slice(0, 60).map((sn, idx) => (
                    <div key={`${sn.language}-${sn.name}-${idx}`} className="px-4 py-1.5 flex items-center justify-between text-xs">
                      <span className="text-[#CCCCCC] truncate">{sn.name}</span>
                      <span className="font-mono text-[11px] text-[#89D185] shrink-0">
                        {Array.isArray(sn.prefix) ? sn.prefix[0] : sn.prefix} ({sn.language})
                      </span>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {totalContribs === 0 && (
              <div className="p-5 bg-[#252526] border border-[#2B2B2B] text-xs text-[#8A8A8A]">
                No themes, snippets, languages, views, or keybindings were declared by this extension.
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
