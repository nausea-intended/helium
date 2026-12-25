import React from 'react';
import { Braces, Check, Copy, Download, RotateCcw, Search } from 'lucide-react';
import { HeliumLogo } from './HeliumLogo';
import { ActivityPrefs, ActivityStatusMode, formatElapsed } from '../lib/collab';
import { buildDiscordBridgeScript } from '../lib/discordBridge';
import { DEFAULT_SETTINGS, HeliumSettings } from '../lib/settings';
import { BUILT_IN_THEMES, ExtractedTheme } from '../lib/themes';

type Category = 'common' | 'appearance' | 'editor' | 'workbench' | 'files' | 'terminal' | 'activity' | 'mcp' | 'updates';

interface SettingsViewProps {
  settings: HeliumSettings;
  extensionThemes?: ExtractedTheme[];
  activityPrefs: ActivityPrefs;
  onChangeActivityPrefs: (prefs: ActivityPrefs) => void;
  activeFile: string | null;
  workspaceName: string | null;
  sessionStartedAt: number;
  onlineCount: number;
  onChange: <K extends keyof HeliumSettings>(key: K, value: HeliumSettings[K]) => void;
  onResetAll: () => void;
  onOpenJson: () => void;
  onOpenMcp: () => void;
  onOpenReleases: () => void;
  onOpenKeybindings: () => void;
}

interface SettingDef {
  key: keyof HeliumSettings;
  category: Exclude<Category, 'common' | 'activity' | 'mcp' | 'updates'>;
  common?: boolean;
  label: string;
  section: string;
  description: string;
  kind: 'checkbox' | 'number' | 'select';
  min?: number;
  max?: number;
  step?: number;
  options?: Array<{ value: string | number; label: string }>;
}

const SETTING_DEFS: SettingDef[] = [
  { key: 'fontSize', category: 'editor', common: true, section: 'Text Editor', label: 'Font Size', description: 'Controls the font size in pixels inside the code editor.', kind: 'number', min: 10, max: 24, step: 1 },
  {
    key: 'fontFamily', category: 'editor', common: true, section: 'Text Editor', label: 'Font Family', description: 'Controls the monospace font family used in the editor.', kind: 'select',
    options: [
      { value: 'JetBrains Mono', label: 'JetBrains Mono' },
      { value: 'Cascadia Code', label: 'Cascadia Code' },
      { value: 'Fira Code', label: 'Fira Code' },
      { value: 'Consolas', label: 'Consolas' },
      { value: 'monospace', label: 'System Monospace' },
    ],
  },
  { key: 'lineHeight', category: 'editor', section: 'Text Editor', label: 'Line Height', description: 'Multiplier applied to font size for editor line spacing.', kind: 'number', min: 1.2, max: 2.0, step: 0.05 },
  {
    key: 'tabSize', category: 'editor', common: true, section: 'Text Editor', label: 'Tab Size', description: 'The number of spaces a tab is equal to.', kind: 'select',
    options: [{ value: 2, label: '2' }, { value: 4, label: '4' }, { value: 8, label: '8' }],
  },
  { key: 'wordWrap', category: 'editor', common: true, section: 'Text Editor', label: 'Word Wrap', description: 'Controls how long lines wrap inside the editor viewport.', kind: 'checkbox' },
  { key: 'minimap', category: 'editor', common: true, section: 'Text Editor', label: 'Minimap: Enabled', description: 'Controls whether the miniature code overview is shown.', kind: 'checkbox' },
  {
    key: 'lineNumbers', category: 'editor', section: 'Text Editor', label: 'Line Numbers', description: 'Controls the display of line numbers in the editor gutter.', kind: 'select',
    options: [{ value: 'on', label: 'on' }, { value: 'off', label: 'off' }],
  },
  { key: 'autoCloseBrackets', category: 'editor', section: 'Text Editor', label: 'Auto Closing Brackets', description: 'Automatically insert closing brackets and quotes while typing.', kind: 'checkbox' },
  { key: 'autoIndent', category: 'editor', section: 'Text Editor', label: 'Auto Indent', description: 'Preserve indentation level automatically on new lines.', kind: 'checkbox' },
  {
    key: 'cursorStyle', category: 'editor', section: 'Text Editor', label: 'Cursor Style', description: 'Controls the visual style of the editor caret.', kind: 'select',
    options: [{ value: 'line', label: 'line' }, { value: 'block', label: 'block' }, { value: 'underline', label: 'underline' }],
  },
  {
    key: 'renderWhitespace', category: 'editor', section: 'Text Editor', label: 'Render Whitespace', description: 'Controls whether editor renders whitespace characters.', kind: 'select',
    options: [{ value: 'none', label: 'none' }, { value: 'boundary', label: 'boundary' }, { value: 'all', label: 'all' }],
  },
  { key: 'bracketPairColorization', category: 'editor', section: 'Text Editor', label: 'Bracket Pair Colorization', description: 'Colorize matching bracket pairs inside the code editor.', kind: 'checkbox' },
  { key: 'scrollBeyondLastLine', category: 'editor', section: 'Text Editor', label: 'Scroll Beyond Last Line', description: 'Allows scrolling past the final line of a file.', kind: 'checkbox' },

  { key: 'showWelcomeOnStartup', category: 'workbench', common: true, section: 'Workbench', label: 'Startup Editor: Welcome', description: 'Show the Welcome tab automatically when launching Helium.', kind: 'checkbox' },
  { key: 'showBreadcrumbs', category: 'workbench', section: 'Workbench', label: 'Breadcrumbs: Enabled', description: 'Show the file path breadcrumb bar above the editor.', kind: 'checkbox' },
  { key: 'showStatusBar', category: 'workbench', section: 'Workbench', label: 'Status Bar: Visible', description: 'Controls visibility of the bottom status bar.', kind: 'checkbox' },
  {
    key: 'activityBarPosition', category: 'workbench', section: 'Workbench', label: 'Activity Bar: Location', description: 'Place the primary activity bar on the left or right edge.', kind: 'select',
    options: [{ value: 'left', label: 'left' }, { value: 'right', label: 'right' }],
  },

  {
    key: 'autoSave', category: 'files', common: true, section: 'Files', label: 'Auto Save', description: 'Automatically save edited files after a short delay.', kind: 'select',
    options: [{ value: 'off', label: 'off' }, { value: 'afterDelay', label: 'afterDelay' }],
  },
  { key: 'autoSaveDelay', category: 'files', section: 'Files', label: 'Auto Save Delay', description: 'Delay in milliseconds before a dirty file is auto-saved.', kind: 'number', min: 300, max: 5000, step: 100 },
  {
    key: 'eol', category: 'files', section: 'Files', label: 'End of Line (Eol)', description: 'Default line ending label displayed in the status bar.', kind: 'select',
    options: [{ value: 'LF', label: 'LF' }, { value: 'CRLF', label: 'CRLF' }],
  },
  { key: 'trimTrailingWhitespace', category: 'files', section: 'Files', label: 'Trim Trailing Whitespace', description: 'Strip trailing spaces from lines on save.', kind: 'checkbox' },
  { key: 'insertFinalNewline', category: 'files', section: 'Files', label: 'Insert Final Newline', description: 'Ensure files end with a single newline on save.', kind: 'checkbox' },

  { key: 'terminalFontSize', category: 'terminal', section: 'Terminal', label: 'Font Size', description: 'Controls the font size in pixels in the integrated terminal.', kind: 'number', min: 10, max: 20, step: 1 },
  { key: 'terminalCursorBlink', category: 'terminal', section: 'Terminal', label: 'Cursor Blinking', description: 'Controls whether the terminal cursor blinks.', kind: 'checkbox' },
];

const CATEGORIES: Array<{ id: Category; label: string }> = [
  { id: 'common', label: 'Commonly Used' },
  { id: 'appearance', label: 'Theme & Appearance' },
  { id: 'editor', label: 'Text Editor' },
  { id: 'workbench', label: 'Workbench' },
  { id: 'files', label: 'Files' },
  { id: 'terminal', label: 'Terminal' },
  { id: 'activity', label: 'Activity & Presence' },
  { id: 'mcp', label: 'MCP Servers' },
  { id: 'updates', label: 'Updates & Releases' },
];

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  extensionThemes = [],
  activityPrefs,
  onChangeActivityPrefs,
  activeFile,
  workspaceName,
  sessionStartedAt,
  onlineCount,
  onChange,
  onResetAll,
  onOpenJson,
  onOpenMcp,
  onOpenReleases,
  onOpenKeybindings,
}) => {
  const [category, setCategory] = React.useState<Category>('common');
  const [query, setQuery] = React.useState('');
  const [copiedPresence, setCopiedPresence] = React.useState(false);
  const [copiedCommand, setCopiedCommand] = React.useState(false);
  const [tickNow, setTickNow] = React.useState(() => Date.now());

  React.useEffect(() => {
    const t = window.setInterval(() => setTickNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, []);

  const allDefs = React.useMemo<SettingDef[]>(() => {
    const themeOptions = [
      ...BUILT_IN_THEMES.map((t) => ({ value: t.id, label: t.label })),
      ...extensionThemes.map((t) => ({ value: t.id, label: `${t.label} (Extension)` })),
    ];
    return [
      {
        key: 'theme',
        category: 'appearance' as unknown as Exclude<Category, 'common' | 'activity' | 'mcp' | 'updates'>,
        common: true,
        section: 'Workbench',
        label: 'Color Theme',
        description: 'Choose a built-in theme or any color theme loaded from installed Open VSX extensions.',
        kind: 'select',
        options: themeOptions,
      },
      ...SETTING_DEFS,
    ];
  }, [extensionThemes]);

  const filtered = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    return allDefs.filter((def) => {
      if (q) {
        return (
          def.label.toLowerCase().includes(q) ||
          def.description.toLowerCase().includes(q) ||
          def.section.toLowerCase().includes(q) ||
          String(def.key).toLowerCase().includes(q)
        );
      }
      if (category === 'common') return Boolean(def.common);
      return String(def.category) === category;
    });
  }, [allDefs, category, query]);

  return (
    <div className="h-full flex flex-col bg-[#1F1F1F] text-[#CCCCCC] overflow-hidden">
      {/* Search Header */}
      <div className="shrink-0 px-8 pt-6 pb-4 border-b border-[#2B2B2B] space-y-3">
        <div className="flex items-center justify-between gap-4 max-w-5xl mx-auto">
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 text-[#9D9D9D] absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search settings"
              className="w-full pl-8 pr-3 py-1.5 bg-[#313131] border border-[#3C3C3C] focus:border-[#0078D4] outline-none text-[13px] text-white placeholder:text-[#9D9D9D]"
            />
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onOpenJson}
              title="Open Settings (JSON)"
              className="px-2.5 py-1.5 bg-[#313131] hover:bg-[#3E3E42] text-xs text-[#CCCCCC] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Braces className="w-3.5 h-3.5" />
              JSON
            </button>
            <button
              type="button"
              onClick={onResetAll}
              title="Reset all settings to defaults"
              className="px-2.5 py-1.5 bg-[#313131] hover:bg-[#3E3E42] text-xs text-[#CCCCCC] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset
            </button>
          </div>
        </div>
      </div>

      {/* Category Sidebar + Settings Body */}
      <div className="flex-1 flex overflow-hidden max-w-5xl w-full mx-auto">
        <nav className="w-52 shrink-0 py-4 pr-4 pl-8 border-r border-[#252526] overflow-y-auto space-y-0.5 hidden sm:block">
          {CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => {
                setQuery('');
                setCategory(cat.id);
              }}
              className={`w-full px-2.5 py-1.5 text-left text-[13px] rounded-[3px] cursor-pointer ${
                !query && category === cat.id
                  ? 'bg-[#04395E] text-white'
                  : 'text-[#CCCCCC] hover:bg-[#2A2D2E]'
              }`}
            >
              {cat.label}
            </button>
          ))}
          <button
            type="button"
            onClick={onOpenKeybindings}
            className="w-full px-2.5 py-1.5 mt-3 text-left text-[13px] rounded-[3px] text-[#3794FF] hover:bg-[#2A2D2E] cursor-pointer"
          >
            Keyboard Shortcuts
          </button>
        </nav>

        <div className="flex-1 overflow-y-auto px-8 py-5 space-y-1">
          {!query && category === 'activity' ? (
            <div className="space-y-5 max-w-2xl">
              {/* Live Discord-style Rich Presence preview card */}
              <div className="p-4 bg-[#1E1F22] border border-[#2B2D31] rounded-md space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold tracking-wide text-[#949BA4]">
                    LIVE ACTIVITY PREVIEW
                  </span>
                  <span className="text-[10px] text-[#8A8A8A]">Discord-style card</span>
                </div>
                <div className="flex items-center gap-3.5">
                  <div className="relative w-14 h-14 rounded-lg bg-[#2B2D31] flex items-center justify-center shrink-0">
                    <HeliumLogo className="w-10 h-10" />
                    <span
                      className={`w-3.5 h-3.5 rounded-full border-[3px] border-[#1E1F22] absolute -bottom-0.5 -right-0.5 ${
                        !activityPrefs.enabled
                          ? 'bg-[#80848E]'
                          : activityPrefs.status === 'idle'
                            ? 'bg-[#CCA700]'
                            : activityPrefs.status === 'debugging'
                              ? 'bg-[#F48771]'
                              : 'bg-[#23A55A]'
                      }`}
                    />
                  </div>
                  <div className="min-w-0 leading-snug">
                    <div className="text-[14px] font-semibold text-white">Helium</div>
                    <div className="text-[12px] text-[#DBDEE1] truncate">
                      {activityPrefs.enabled
                        ? activityPrefs.showFile && activeFile
                          ? `${activityPrefs.status === 'reviewing' ? 'Reviewing' : activityPrefs.status === 'debugging' ? 'Debugging' : 'Editing'} ${activeFile.split('/').pop()}`
                          : activityPrefs.customNote || 'In Helium workspace'
                        : 'Activity hidden'}
                    </div>
                    {activityPrefs.enabled && activityPrefs.showWorkspace && workspaceName && (
                      <div className="text-[12px] text-[#B5BAC1] truncate">
                        Workspace: {workspaceName} ({onlineCount} of {Math.max(onlineCount, 1)})
                      </div>
                    )}
                    {activityPrefs.enabled && activityPrefs.showElapsed && (
                      <div className="text-[11px] text-[#949BA4] tabular-nums">
                        {formatElapsed(tickNow - sessionStartedAt)} elapsed
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <div className="p-5 bg-[#252526] border border-[#2B2B2B] space-y-3 text-xs">
                <h2 className="text-sm font-medium text-white">Presence Controls &amp; Privacy</h2>
                <label className="flex items-center justify-between gap-3 cursor-pointer">
                  <span>Show live activity card</span>
                  <input
                    type="checkbox"
                    checked={activityPrefs.enabled}
                    onChange={(e) => onChangeActivityPrefs({ ...activityPrefs, enabled: e.target.checked })}
                    className="accent-[#0078D4]"
                  />
                </label>
                <label className="flex items-center justify-between gap-3">
                  <span>Status mode</span>
                  <select
                    value={activityPrefs.status}
                    onChange={(e) => onChangeActivityPrefs({ ...activityPrefs, status: e.target.value as ActivityStatusMode })}
                    className="px-2 py-1 bg-[#313131] border border-[#3C3C3C] text-xs text-white"
                  >
                    <option value="coding">Coding</option>
                    <option value="debugging">Debugging</option>
                    <option value="reviewing">Reviewing</option>
                    <option value="idle">Idle</option>
                  </select>
                </label>
                <label className="flex items-center justify-between gap-3 cursor-pointer">
                  <span>Show active file name</span>
                  <input
                    type="checkbox"
                    checked={activityPrefs.showFile}
                    onChange={(e) => onChangeActivityPrefs({ ...activityPrefs, showFile: e.target.checked })}
                    className="accent-[#0078D4]"
                  />
                </label>
                <label className="flex items-center justify-between gap-3 cursor-pointer">
                  <span>Show workspace name</span>
                  <input
                    type="checkbox"
                    checked={activityPrefs.showWorkspace}
                    onChange={(e) => onChangeActivityPrefs({ ...activityPrefs, showWorkspace: e.target.checked })}
                    className="accent-[#0078D4]"
                  />
                </label>
                <label className="flex items-center justify-between gap-3 cursor-pointer">
                  <span>Show elapsed timer</span>
                  <input
                    type="checkbox"
                    checked={activityPrefs.showElapsed}
                    onChange={(e) => onChangeActivityPrefs({ ...activityPrefs, showElapsed: e.target.checked })}
                    className="accent-[#0078D4]"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[#CCCCCC]">Fallback / custom status note</span>
                  <input
                    type="text"
                    value={activityPrefs.customNote}
                    onChange={(e) => onChangeActivityPrefs({ ...activityPrefs, customNote: e.target.value.slice(0, 60) })}
                    placeholder="Building something cool"
                    className="w-full px-2.5 py-1.5 bg-[#313131] border border-[#3C3C3C] focus:border-[#0078D4] outline-none text-xs text-white"
                  />
                </label>
              </div>

              <div className="p-5 bg-[#252526] border border-[#2B2B2B] space-y-3 text-xs">
                <div>
                  <h2 className="text-sm font-medium text-white">Local Discord Rich Presence Bridge</h2>
                  <p className="text-[11px] text-[#9D9D9D] mt-1 leading-relaxed">
                    Browsers can&apos;t connect directly to Discord&apos;s desktop IPC pipe, so Helium exposes your live
                    presence at the local endpoint below for a desktop helper or companion bridge.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <code className="flex-1 px-2.5 py-1.5 bg-[#1F1F1F] border border-[#3C3C3C] font-mono text-[11px] text-[#9CDCFE] truncate">
                    http://127.0.0.1:3000/api/presence
                  </code>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText('http://127.0.0.1:3000/api/presence');
                      setCopiedPresence(true);
                      window.setTimeout(() => setCopiedPresence(false), 1600);
                    }}
                    className="px-2.5 py-1.5 bg-[#313131] hover:bg-[#3E3E42] text-white inline-flex items-center gap-1 cursor-pointer shrink-0"
                  >
                    {copiedPresence ? <Check className="w-3.5 h-3.5 text-[#89D185]" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedPresence ? 'Copied' : 'Copy'}
                  </button>
                </div>
                <label className="block space-y-1">
                  <span className="text-[#CCCCCC]">Optional Discord Application Client ID</span>
                  <input
                    type="text"
                    value={activityPrefs.discordClientId}
                    onChange={(e) =>
                      onChangeActivityPrefs({
                        ...activityPrefs,
                        discordClientId: e.target.value.replace(/[^0-9]/g, '').slice(0, 24),
                      })
                    }
                    placeholder="123456789012345678"
                    className="w-full px-2.5 py-1.5 bg-[#313131] border border-[#3C3C3C] focus:border-[#0078D4] outline-none text-xs font-mono text-white"
                  />
                </label>

                <div className="pt-2 border-t border-[#323234] space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[#CCCCCC] font-medium">Automatic Desktop Bridge (Zero Dependencies)</span>
                    <button
                      type="button"
                      onClick={() => {
                        const presenceUrl =
                          typeof window !== 'undefined' && window.location?.origin
                            ? `${window.location.origin}/api/presence`
                            : 'http://127.0.0.1:3000/api/presence';
                        const script = buildDiscordBridgeScript({
                          clientId: activityPrefs.discordClientId,
                          presenceUrl,
                        });
                        const blob = new Blob([script], { type: 'text/javascript;charset=utf-8' });
                        const url = URL.createObjectURL(blob);
                        const a = document.createElement('a');
                        a.href = url;
                        a.download = 'discord-rpc-bridge.mjs';
                        document.body.appendChild(a);
                        a.click();
                        a.remove();
                        URL.revokeObjectURL(url);
                      }}
                      className="px-3 py-1.5 bg-[#0078D4] hover:bg-[#1F8AD2] text-white inline-flex items-center gap-1.5 font-medium cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download discord-rpc-bridge.mjs
                    </button>
                  </div>
                  <div className="flex items-center gap-2">
                    <code className="flex-1 px-2.5 py-1.5 bg-[#1F1F1F] border border-[#3C3C3C] font-mono text-[11px] text-[#CE9178] truncate">
                      {activityPrefs.discordClientId
                        ? 'node discord-rpc-bridge.mjs'
                        : 'DISCORD_CLIENT_ID=YOUR_APP_ID node discord-rpc-bridge.mjs'}
                    </code>
                    <button
                      type="button"
                      onClick={() => {
                        const cmd = activityPrefs.discordClientId
                          ? 'node discord-rpc-bridge.mjs'
                          : 'DISCORD_CLIENT_ID=YOUR_APP_ID node discord-rpc-bridge.mjs';
                        navigator.clipboard?.writeText(cmd);
                        setCopiedCommand(true);
                        window.setTimeout(() => setCopiedCommand(false), 1600);
                      }}
                      className="px-2.5 py-1.5 bg-[#313131] hover:bg-[#3E3E42] text-white inline-flex items-center gap-1 cursor-pointer shrink-0"
                    >
                      {copiedCommand ? <Check className="w-3.5 h-3.5 text-[#89D185]" /> : <Copy className="w-3.5 h-3.5" />}
                      {copiedCommand ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                  <p className="text-[11px] text-[#9D9D9D] leading-relaxed">
                    Create a Discord Developer Portal application once, copy its Application ID above (upload an image asset
                    named <span className="font-mono text-[#CCCCCC]">helium</span>), download the bridge, and run it —
                    Discord updates automatically whenever Helium is open. Want it to launch silently with no terminal?
                    Use the included <span className="font-mono text-[#CCCCCC]">desktop/</span> Electron wrapper.
                  </p>
                </div>
              </div>
            </div>
          ) : !query && category === 'mcp' ? (
            <div className="p-5 bg-[#252526] border border-[#2B2B2B] space-y-3">
              <h2 className="text-base font-medium text-white">Model Context Protocol (MCP)</h2>
              <p className="text-xs text-[#9D9D9D] leading-relaxed">
                Host Helium&apos;s built-in MCP server so external AI agents can read, write, and search your workspaces,
                and connect Helium to remote HTTP/SSE MCP servers.
              </p>
              <button
                type="button"
                onClick={onOpenMcp}
                className="px-4 py-1.5 bg-[#0078D4] hover:bg-[#1F8AD2] text-white text-xs font-medium cursor-pointer"
              >
                Open MCP Configuration
              </button>
            </div>
          ) : !query && category === 'updates' ? (
            <div className="p-5 bg-[#252526] border border-[#2B2B2B] space-y-3">
              <h2 className="text-base font-medium text-white">Updates &amp; GitHub Releases</h2>
              <p className="text-xs text-[#9D9D9D] leading-relaxed">
                Configure your GitHub repository to check for new Helium releases automatically on startup.
              </p>
              <button
                type="button"
                onClick={onOpenReleases}
                className="px-4 py-1.5 bg-[#0078D4] hover:bg-[#1F8AD2] text-white text-xs font-medium cursor-pointer"
              >
                Open Releases &amp; Updates
              </button>
            </div>
          ) : filtered.length === 0 ? (
            <p className="text-xs text-[#8A8A8A] py-8">No settings match &ldquo;{query}&rdquo;.</p>
          ) : (
            filtered.map((def) => {
              const modified = settings[def.key] !== DEFAULT_SETTINGS[def.key];
              const value = settings[def.key];
              return (
                <div
                  key={def.key}
                  className="py-3.5 px-3 hover:bg-[#2A2D2E]/45 border-b border-[#252526] flex flex-col gap-1.5"
                >
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <span className="text-[11px] text-[#9D9D9D]">{def.section}: </span>
                      <span className="text-[13px] font-semibold text-white">{def.label}</span>
                      {modified && (
                        <button
                          type="button"
                          onClick={() => onChange(def.key, DEFAULT_SETTINGS[def.key])}
                          title="Reset to default"
                          className="ml-2 text-[10px] text-[#3794FF] hover:underline cursor-pointer"
                        >
                          reset
                        </button>
                      )}
                    </div>
                  </div>
                  <p className="text-[12px] text-[#9D9D9D]">{def.description}</p>
                  <div className="pt-1">
                    {def.kind === 'checkbox' && (
                      <label className="inline-flex items-center gap-2 text-xs text-[#CCCCCC] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(value)}
                          onChange={(e) =>
                            onChange(def.key, e.target.checked as HeliumSettings[typeof def.key])
                          }
                          className="w-4 h-4 accent-[#0078D4]"
                        />
                        <span>{value ? 'Enabled' : 'Disabled'}</span>
                      </label>
                    )}
                    {def.kind === 'number' && (
                      <input
                        type="number"
                        min={def.min}
                        max={def.max}
                        step={def.step}
                        value={Number(value)}
                        onChange={(e) => {
                          const num = Number(e.target.value);
                          if (!Number.isNaN(num)) {
                            onChange(def.key, num as HeliumSettings[typeof def.key]);
                          }
                        }}
                        className="w-28 px-2.5 py-1 bg-[#313131] border border-[#3C3C3C] focus:border-[#0078D4] outline-none text-xs font-mono text-white tabular-nums"
                      />
                    )}
                    {def.kind === 'select' && (
                      <select
                        value={String(value)}
                        onChange={(e) => {
                          const raw = e.target.value;
                          const parsed = typeof DEFAULT_SETTINGS[def.key] === 'number' ? Number(raw) : raw;
                          onChange(def.key, parsed as HeliumSettings[typeof def.key]);
                        }}
                        className="w-56 px-2.5 py-1 bg-[#313131] border border-[#3C3C3C] focus:border-[#0078D4] outline-none text-xs text-white"
                      >
                        {def.options?.map((opt) => (
                          <option key={String(opt.value)} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
