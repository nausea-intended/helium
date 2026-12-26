/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Blocks,
  BookOpen,
  Camera,
  CheckCircle2,
  Columns2,
  Download,
  Eye,
  FileCode,
  FileJson,
  FilePlus,
  FileText,
  Files,
  FolderOpen,
  FolderPlus,
  GitBranch,
  Hammer,
  Image as ImageIcon,
  Keyboard,
  Package,
  Palette,
  PanelBottom,
  PanelLeft,
  Play,
  Plug,
  Save,
  Search,
  Settings,
  ShieldCheck,
  Tag,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { WelcomeView } from './components/WelcomeView';
import { MonacoCodeEditor, MonacoDiffView, ExternalEditPatch, GitBlameLine, McpLiveCursor } from './components/MonacoCodeEditor';
import { ExplorerSidebar } from './components/ExplorerSidebar';
import { FilePreview } from './components/FilePreview';
import { SourceControlSidebar, GitStatusPayload } from './components/SourceControlSidebar';
import { SearchSidebar } from './components/SearchSidebar';
import { ExtensionsSidebar, MarketplaceExtension } from './components/ExtensionsSidebar';
import { ExtensionDetailView } from './components/ExtensionDetailView';
import { ExtensionWebviewFrame } from './components/ExtensionWebviewFrame';
import { ReleasesView } from './components/ReleasesView';
import { compareSemver, DesktopUpdateState, getHeliumDesktop } from './lib/releases';
import { SplashScreen } from './components/SplashScreen';
import { BottomPanel, BottomTab, OutputLogEntry } from './components/BottomPanel';
import { CommandPalette, PaletteItem } from './components/CommandPalette';
import { SettingsView } from './components/SettingsView';
import { KeybindingsView } from './components/KeybindingsView';
import { McpView, McpApprovalItem } from './components/McpView';
import { ImageStudio } from './components/ImageStudio';
import { BinaryInspector, InspectableArtifact } from './components/BinaryInspector';
import { SdkDrawer } from './components/SdkDrawer';
import { ExtensionKitView } from './components/ExtensionKitView';
import { CollabSidebar } from './components/CollabSidebar';
import { HeliumLogo } from './components/HeliumLogo';
import { ConfirmDialog } from './components/ConfirmDialog';
import { ErrorBoundary } from './components/ErrorBoundary';
import {
  ActivityPrefs,
  CollabAuditEntry,
  CollabBanEntry,
  CollabChatMessage,
  CollabKnockRequest,
  CollabLineComment,
  CollabMember,
  CollabPendingShare,
  CollabRoomSettings,
  CollabRoomSnapshot,
  CollabSnapshotMeta,
  LocalCursorPrefs,
  RemoteCursorDisplay,
  buildAppCursorCss,
  extractInviteP2p,
  extractInviteServer,
  extractInviteToken,
  extractRoomCode,
  getCollabWsUrl,
  getEventsWsUrl,
  getUrlCollabCode,
  getUrlCollabP2p,
  getUrlCollabServer,
  getUrlCollabToken,
  loadActivityPrefs,
  loadCollabClientKey,
  loadCollabCursorPrefs,
  loadCollabName,
  loadCollabServerUrl,
  loadMcpCursorColor,
  normalizeCollabWsUrl,
  resolveFolderAccess,
  saveActivityPrefs,
  saveCollabCursorPrefs,
  saveCollabName,
  saveCollabServerUrl,
  saveMcpCursorColor,
} from './lib/collab';
import { CollabSocketLike, P2pGuestSocket, P2pHostBridge } from './lib/p2pCollab';
import { CollabCrdtManager } from './lib/collabCrdt';
import { DEFAULT_SETTINGS, HeliumSettings, loadSettings, saveSettings } from './lib/settings';
import {
  BUILT_IN_THEMES,
  ExtractedCommand,
  ExtractedLanguage,
  ExtractedSnippet,
  ExtractedTheme,
  ExtractedView,
  ExtractedViewContainer,
  applyWorkbenchTheme,
} from './lib/themes';
import {
  KeybindingMap,
  getDefaultKeybindings,
  loadKeybindings,
  matchesCombo,
  saveKeybindings,
} from './lib/keybindings';
import {
  CAPABILITIES,
  Diagnostic,
  base64ToBytes,
  bytesToBase64,
  downloadBytes,
  formatBytes,
  toHex,
  verifyReverieHeader,
} from './lib/cyrin/formats';
import { buildErfFromJson, parseErf, runErfInVm, VmRunResult } from './lib/cyrin/erf';
import { buildIrfFromManifest, parseIrf } from './lib/cyrin/irf';
import { APP_TEMPLATES, TemplateId, createWorkspaceFromTemplate } from './lib/cyrin/templates';
import {
  ProjectWorkspace,
  WorkspaceFile,
  buildZipArchive,
  detectLanguage,
  languageLabel,
  loadActiveWorkspaceId,
  loadWorkspaces,
  saveActiveWorkspaceId,
  saveWorkspaces,
} from './lib/cyrin/workspace';

type SidebarView = 'explorer' | 'search' | 'scm' | 'collab' | 'packages' | 'run' | 'extensions' | 'extView';

const SPECIAL_TABS = {
  home: '__helium_home__',
  images: '__helium_images__',
  inspector: '__helium_inspector__',
  sdk: '__helium_sdk__',
  extension: '__helium_extension__',
  releases: '__helium_releases__',
  settings: '__helium_settings__',
  keybindings: '__helium_keybindings__',
  mcp: '__helium_mcp__',
} as const;

const PREVIEW_PREFIX = '__preview__:';
const DIFF_PREFIX = '__diff__:';
const EXT_PREFIX = '__ext__:';
const EXT_PANEL_PREFIX = '__extpanel__:';
const LAYOUT_KEY = 'helium_layout_v1';
// Desktop/favicon squircle stays in index.html; in-app UI uses <HeliumLogo /> without squircle background.

const isImageFile = (path: string) => /\.(png|jpg|jpeg|webp|gif|bmp|ico)$/i.test(path);
const isPreviewableDoc = (path: string) => /\.(md|markdown|html|htm|svg)$/i.test(path);

interface RemoteMcpServerSummary {
  id: string;
  name: string;
  status?: string;
  tools?: Array<{ name: string; description?: string }>;
}

interface DiffTabData {
  path: string;
  original: string;
  modified: string;
  label?: string;
}

interface SavedLayoutState {
  openTabs?: string[];
  activeTab?: string;
  splitPath?: string | null;
  sidebarOpen?: boolean;
  sidebarView?: SidebarView;
  panelOpen?: boolean;
  panelHeight?: number;
  panelTab?: BottomTab;
}

function loadSavedLayout(): SavedLayoutState {
  try {
    const raw = localStorage.getItem(LAYOUT_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as SavedLayoutState;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function nowTime(): string {
  return new Date().toLocaleTimeString([], { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function fileIcon(path: string): React.ReactNode {
  const lower = path.toLowerCase();
  if (lower.endsWith('.json') || lower.endsWith('.jsonc')) return <FileJson className="w-3.5 h-3.5 text-[#CBCB41] shrink-0" />;
  if (lower.endsWith('.rs')) return <FileCode className="w-3.5 h-3.5 text-[#CE9178] shrink-0" />;
  if (lower.endsWith('.ts') || lower.endsWith('.tsx')) return <FileCode className="w-3.5 h-3.5 text-[#519ABA] shrink-0" />;
  if (lower.endsWith('.js') || lower.endsWith('.jsx')) return <FileCode className="w-3.5 h-3.5 text-[#DCDCAA] shrink-0" />;
  if (lower.endsWith('.md')) return <FileText className="w-3.5 h-3.5 text-[#519ABA] shrink-0" />;
  if (lower.endsWith('.erf') || lower.endsWith('.irf')) return <Package className="w-3.5 h-3.5 text-[#89D185] shrink-0" />;
  if (isImageFile(lower) || lower.endsWith('.svg') || lower.endsWith('.wpd')) {
    return <ImageIcon className="w-3.5 h-3.5 text-[#C586C0] shrink-0" />;
  }
  return <FileText className="w-3.5 h-3.5 text-[#9D9D9D] shrink-0" />;
}

function syncFileToDisk(workspaceName: string, file: WorkspaceFile): void {
  const safeWs = workspaceName.replace(/[^a-zA-Z0-9-_]/g, '-');
  fetch(`/api/workspaces/${encodeURIComponent(safeWs)}/file`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(
      file.binaryBase64
        ? { path: file.path, binaryBase64: file.binaryBase64 }
        : { path: file.path, content: file.content }
    ),
  }).catch(() => {});
}

function deleteFileFromDisk(workspaceName: string, relPath: string): void {
  const safeWs = workspaceName.replace(/[^a-zA-Z0-9-_]/g, '-');
  fetch(`/api/workspaces/${encodeURIComponent(safeWs)}/file?path=${encodeURIComponent(relPath)}`, {
    method: 'DELETE',
  }).catch(() => {});
}

function isSpecialTab(id: string): boolean {
  return (
    Object.values(SPECIAL_TABS).includes(id as (typeof SPECIAL_TABS)[keyof typeof SPECIAL_TABS]) ||
    id.startsWith(PREVIEW_PREFIX) ||
    id.startsWith(DIFF_PREFIX) ||
    id.startsWith(EXT_PREFIX) ||
    id.startsWith(EXT_PANEL_PREFIX)
  );
}

export default function App() {
  const initialLayout = React.useMemo(() => loadSavedLayout(), []);
  const [showSplash, setShowSplash] = React.useState(true);
  const [workspaces, setWorkspaces] = React.useState<ProjectWorkspace[]>(() => loadWorkspaces());
  const [activeWsId, setActiveWsId] = React.useState<string>(() => {
    const saved = loadActiveWorkspaceId();
    const initial = loadWorkspaces();
    if (saved && initial.some((w) => w.id === saved)) return saved;
    return initial[0]?.id || '';
  });

  // Live config & auto-update preferences
  const [currentVersion, setCurrentVersion] = React.useState('1.1.1');
  const [releaseRepo, setReleaseRepo] = React.useState('nausea-intended/helium');
  const [autoCheckUpdates, setAutoCheckUpdates] = React.useState(true);
  const [autoDownloadUpdates, setAutoDownloadUpdates] = React.useState(true);
  const [includePrereleases, setIncludePrereleases] = React.useState(false);
  const [updateTag, setUpdateTag] = React.useState<string | null>(null);
  const [desktopUpdateState, setDesktopUpdateState] = React.useState<DesktopUpdateState | null>(null);
  const [installedExtCount, setInstalledExtCount] = React.useState(0);
  const [pendingConfirm, setPendingConfirm] = React.useState<{
    title: string;
    message: string;
    detail?: string;
    confirmLabel?: string;
    danger?: boolean;
    onConfirm: () => void;
  } | null>(null);

  // Open VSX full extracted contributions & persisted extension settings
  const [extensionThemes, setExtensionThemes] = React.useState<ExtractedTheme[]>([]);
  const [extensionSnippets, setExtensionSnippets] = React.useState<ExtractedSnippet[]>([]);
  const [extensionLanguages, setExtensionLanguages] = React.useState<ExtractedLanguage[]>([]);
  const [extensionCommands, setExtensionCommands] = React.useState<ExtractedCommand[]>([]);
  const [extensionViewContainers, setExtensionViewContainers] = React.useState<ExtractedViewContainer[]>([]);
  const [extensionViews, setExtensionViews] = React.useState<ExtractedView[]>([]);
  const [activeExtContainerId, setActiveExtContainerId] = React.useState<string | null>(null);
  const [activeExtViewByContainer, setActiveExtViewByContainer] = React.useState<Record<string, string>>({});
  const [extToast, setExtToast] = React.useState<{
    id: number;
    level: 'info' | 'warn' | 'error';
    message: string;
    url?: string;
  } | null>(null);
  const toastTimerRef = React.useRef<number | null>(null);
  const showExtToast = React.useCallback((level: 'info' | 'warn' | 'error', message: string, url?: string) => {
    setExtToast({ id: Date.now(), level, message, url });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setExtToast(null);
    }, url ? 12000 : 5000);
  }, []);
  const handleExtOpenExternal = React.useCallback((rawUrl: string) => {
    try {
      const parsed = new URL(rawUrl);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:' && parsed.protocol !== 'mailto:') return;
      const safeHref = parsed.href;
      const desktop = getHeliumDesktop();
      if (desktop?.openExternal) {
        desktop.openExternal(safeHref).catch(() => {});
        showExtToast('info', `Opened ${parsed.hostname || safeHref}`, safeHref);
        return;
      }
      showExtToast('info', `Open external link: ${parsed.hostname || safeHref}`, safeHref);
    } catch {
      // ignore invalid URL
    }
  }, [showExtToast]);
  const [extWebviewPanels, setExtWebviewPanels] = React.useState<
    Record<string, { extId: string; targetKind: 'view' | 'panel'; targetId: string; title: string }>
  >({});
  const [extensionSettings, setExtensionSettings] = React.useState<Record<string, unknown>>({});
  const [extMetaMap, setExtMetaMap] = React.useState<
    Record<string, MarketplaceExtension & { installed?: boolean; enabled?: boolean }>
  >({});

  // Connected external MCP servers, live approvals, and animated Delta cursor
  const [mcpServers, setMcpServers] = React.useState<RemoteMcpServerSummary[]>([]);
  const [mcpApprovals, setMcpApprovals] = React.useState<McpApprovalItem[]>([]);
  const [mcpLiveCursor, setMcpLiveCursor] = React.useState<McpLiveCursor | null>(null);
  const [mcpCursorColor, setMcpCursorColor] = React.useState<string>(() => loadMcpCursorColor());

  // Full persisted editor settings & keybindings
  const [settings, setSettings] = React.useState<HeliumSettings>(() => loadSettings());
  const [keybindings, setKeybindings] = React.useState<KeybindingMap>(() => loadKeybindings());

  const [sidebarView, setSidebarView] = React.useState<SidebarView>(
    () => (initialLayout.sidebarView === 'extView' ? 'explorer' : initialLayout.sidebarView || 'explorer')
  );
  const [sidebarOpen, setSidebarOpen] = React.useState<boolean>(() =>
    typeof initialLayout.sidebarOpen === 'boolean' ? initialLayout.sidebarOpen : true
  );
  const [openTabs, setOpenTabs] = React.useState<string[]>(() => {
    if (Array.isArray(initialLayout.openTabs) && initialLayout.openTabs.length > 0) {
      return initialLayout.openTabs.filter(
        (t) => !t.startsWith(DIFF_PREFIX) && !t.startsWith(EXT_PREFIX) && !t.startsWith(EXT_PANEL_PREFIX)
      );
    }
    return loadSettings().showWelcomeOnStartup ? [SPECIAL_TABS.home] : [];
  });
  const [activeTab, setActiveTab] = React.useState<string>(() => {
    if (
      typeof initialLayout.activeTab === 'string' &&
      !initialLayout.activeTab.startsWith(DIFF_PREFIX) &&
      !initialLayout.activeTab.startsWith(EXT_PREFIX) &&
      !initialLayout.activeTab.startsWith(EXT_PANEL_PREFIX)
    ) {
      return initialLayout.activeTab;
    }
    return loadSettings().showWelcomeOnStartup ? SPECIAL_TABS.home : '';
  });
  const [splitPath, setSplitPath] = React.useState<string | null>(() => initialLayout.splitPath ?? null);
  const [dragTabId, setDragTabId] = React.useState<string | null>(null);
  const [diffTabs, setDiffTabs] = React.useState<Record<string, DiffTabData>>({});
  const [emptyFolders, setEmptyFolders] = React.useState<string[]>([]);

  // Git source control & inline blame state
  const [gitStatus, setGitStatus] = React.useState<GitStatusPayload>({
    isRepo: false,
    branch: '',
    branches: [],
    changes: [],
  });
  const [blameEnabled, setBlameEnabled] = React.useState(false);
  const [blameLines, setBlameLines] = React.useState<GitBlameLine[]>([]);

  const [panelOpen, setPanelOpen] = React.useState<boolean>(() =>
    typeof initialLayout.panelOpen === 'boolean' ? initialLayout.panelOpen : true
  );
  const [panelTab, setPanelTab] = React.useState<BottomTab>(() => initialLayout.panelTab || 'output');
  const [panelHeight, setPanelHeight] = React.useState<number>(() =>
    typeof initialLayout.panelHeight === 'number'
      ? Math.max(120, Math.min(600, initialLayout.panelHeight))
      : 210
  );
  const [terminalRunning, setTerminalRunning] = React.useState(false);
  const [terminalCwd, setTerminalCwd] = React.useState('.');
  const activeTermRunIdRef = React.useRef<string | null>(null);
  const [externalEditPatch, setExternalEditPatch] = React.useState<ExternalEditPatch | null>(null);
  const [knockingState, setKnockingState] = React.useState<{ code: string; name: string } | null>(null);

  const [openMenu, setOpenMenu] = React.useState<string | null>(null);
  const [grantedCaps, setGrantedCaps] = React.useState<number>(0b111111);

  const [logs, setLogs] = React.useState<OutputLogEntry[]>([]);
  const [diagnostics, setDiagnostics] = React.useState<Diagnostic[]>([]);
  const [lastBuildStatus, setLastBuildStatus] = React.useState<{
    ok: boolean;
    label: string;
    durationMs: number;
  } | null>(null);
  const [vmResult, setVmResult] = React.useState<VmRunResult | null>(null);
  const [terminalLines, setTerminalLines] = React.useState<
    Array<{ kind: 'cmd' | 'out' | 'err' | 'ok'; text: string }>
  >([
    { kind: 'out', text: 'Helium integrated terminal — type "help" for available commands.' },
  ]);

  const [findToken, setFindToken] = React.useState<{ mode: 'find' | 'replace'; token: number } | null>(null);
  const [cursor, setCursor] = React.useState({ line: 1, col: 1 });
  const [paletteMode, setPaletteMode] = React.useState<'commands' | 'files' | null>(null);
  const [jumpToLine, setJumpToLine] = React.useState<{ line: number; token: number } | null>(null);
  const [externalInsert, setExternalInsert] = React.useState<{ text: string; token: number } | null>(null);
  const [newEntryMode, setNewEntryMode] = React.useState<'file' | 'folder' | null>(null);
  const [newEntryName, setNewEntryName] = React.useState('');

  const [artifacts, setArtifacts] = React.useState<Record<string, Uint8Array>>({});
  const importInputRef = React.useRef<HTMLInputElement | null>(null);
  const folderInputRef = React.useRef<HTMLInputElement | null>(null);

  // Real-time collaboration state (server-authoritative over WebSocket)
  const [collabRoom, setCollabRoom] = React.useState<CollabRoomSnapshot | null>(null);
  const [collabConn, setCollabConn] = React.useState<'idle' | 'connecting' | 'connected' | 'reconnecting'>('idle');
  const [collabName, setCollabName] = React.useState<string>(() => loadCollabName());
  const [collabServerUrl, setCollabServerUrl] = React.useState<string>(() => loadCollabServerUrl());
  const [activeCollabServer, setActiveCollabServer] = React.useState<string>(() => loadCollabServerUrl());
  const [collabClientKey] = React.useState<string>(() => loadCollabClientKey());
  const [cursorPrefs, setCursorPrefs] = React.useState<LocalCursorPrefs>(() => loadCollabCursorPrefs());
  const [showAllCursors, setShowAllCursors] = React.useState(true);
  const [hiddenCursorIds, setHiddenCursorIds] = React.useState<string[]>([]);
  const [activityPrefs, setActivityPrefs] = React.useState<ActivityPrefs>(() => loadActivityPrefs());
  const [sessionStartedAt] = React.useState<number>(() => Date.now());
  const [collabError, setCollabError] = React.useState<string | null>(null);
  const [watchingId, setWatchingId] = React.useState<string | null>(null);
  const [unreadChat, setUnreadChat] = React.useState(0);
  const [p2pPeerId, setP2pPeerId] = React.useState<string | null>(null);
  const [p2pStatus, setP2pStatus] = React.useState<'idle' | 'connecting' | 'ready' | 'error'>('idle');
  const collabWsRef = React.useRef<CollabSocketLike | null>(null);
  const collabWsUrlRef = React.useRef<string>('');
  const openCallbacksRef = React.useRef<Array<(ws: CollabSocketLike) => void>>([]);
  const p2pBridgeRef = React.useRef<P2pHostBridge | null>(null);
  const activeP2pTargetRef = React.useRef<string>('');
  const crdtRef = React.useRef<CollabCrdtManager>(new CollabCrdtManager());
  const collabRoomRef = React.useRef<CollabRoomSnapshot | null>(null);
  collabRoomRef.current = collabRoom;
  const collabNameRef = React.useRef(collabName);
  collabNameRef.current = collabName;
  const collabServerUrlRef = React.useRef(collabServerUrl);
  collabServerUrlRef.current = collabServerUrl;
  const activeCollabServerRef = React.useRef(activeCollabServer);
  activeCollabServerRef.current = activeCollabServer;
  const cursorPrefsRef = React.useRef(cursorPrefs);
  cursorPrefsRef.current = cursorPrefs;
  const sidebarViewRef = React.useRef(sidebarView);
  sidebarViewRef.current = sidebarView;
  const sidebarOpenRef = React.useRef(sidebarOpen);
  sidebarOpenRef.current = sidebarOpen;
  const watchingIdRef = React.useRef(watchingId);
  watchingIdRef.current = watchingId;
  const reconnectTimerRef = React.useRef<number | null>(null);
  const reconnectAttemptRef = React.useRef(0);
  const intentionalCloseRef = React.useRef(false);
  const lastRoomCodeRef = React.useRef<string | null>(null);
  const lastSelfIdRef = React.useRef<string | null>(null);
  const editThrottleRef = React.useRef<Record<string, number>>({});
  const editPendingRef = React.useRef<Record<string, string>>({});
  const editTimerRef = React.useRef<Record<string, number>>({});
  const cursorThrottleRef = React.useRef(0);
  const appCursorStyleElRef = React.useRef<HTMLStyleElement | null>(null);

  // Optionally apply the user's custom colored SVG cursor across the entire Helium app
  React.useEffect(() => {
    if (!cursorPrefs.applyToApp) {
      if (appCursorStyleElRef.current) {
        appCursorStyleElRef.current.remove();
        appCursorStyleElRef.current = null;
      }
      return;
    }
    if (!appCursorStyleElRef.current) {
      const el = document.createElement('style');
      el.dataset.heliumAppCursor = 'true';
      document.head.appendChild(el);
      appCursorStyleElRef.current = el;
    }
    const cursorCss = buildAppCursorCss(cursorPrefs.color, cursorPrefs.style);
    appCursorStyleElRef.current.textContent = `[data-helium-custom-cursor="true"], [data-helium-custom-cursor="true"] * { cursor: ${cursorCss} !important; }`;
  }, [cursorPrefs.applyToApp, cursorPrefs.color, cursorPrefs.style]);

  React.useEffect(() => {
    return () => {
      if (appCursorStyleElRef.current) {
        appCursorStyleElRef.current.remove();
        appCursorStyleElRef.current = null;
      }
    };
  }, []);

  const activeWs = React.useMemo(
    () => (activeWsId ? workspaces.find((w) => w.id === activeWsId) ?? null : null),
    [workspaces, activeWsId]
  );

  const safeWsName = activeWs ? activeWs.name.replace(/[^a-zA-Z0-9-_]/g, '-') : '';

  React.useEffect(() => {
    saveWorkspaces(workspaces);
  }, [workspaces]);

  React.useEffect(() => {
    saveActiveWorkspaceId(activeWs?.id ?? null);
  }, [activeWs?.id]);

  React.useEffect(() => {
    saveSettings(settings);
    applyWorkbenchTheme(settings.theme, extensionThemes);
  }, [settings, extensionThemes]);

  React.useEffect(() => {
    saveKeybindings(keybindings);
  }, [keybindings]);

  const updateSetting = React.useCallback(
    <K extends keyof HeliumSettings>(key: K, value: HeliumSettings[K]) => {
      setSettings((prev) => ({ ...prev, [key]: value }));
    },
    []
  );

  const refreshExtensionAssets = React.useCallback(() => {
    fetch('/api/extensions/assets')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!data) return;
        setExtensionThemes(Array.isArray(data.themes) ? data.themes : []);
        setExtensionSnippets(Array.isArray(data.snippets) ? data.snippets : []);
        setExtensionLanguages(Array.isArray(data.languages) ? data.languages : []);
        setExtensionCommands(Array.isArray(data.commands) ? data.commands : []);
        setExtensionViewContainers(Array.isArray(data.viewsContainers) ? data.viewsContainers : []);
        setExtensionViews(Array.isArray(data.views) ? data.views : []);
      })
      .catch(() => {});
    fetch('/api/extensions/installed')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (Array.isArray(data?.extensions)) {
          setInstalledExtCount(data.extensions.length);
          setExtMetaMap((prev) => {
            const next = { ...prev };
            for (const ext of data.extensions as Array<MarketplaceExtension & { enabled?: boolean }>) {
              next[ext.id] = { ...ext, installed: true, enabled: ext.enabled !== false };
            }
            return next;
          });
        }
      })
      .catch(() => {});
  }, []);

  const handleOpenExtensionDetail = React.useCallback(
    (ext: MarketplaceExtension & { installed?: boolean; enabled?: boolean }) => {
      setExtMetaMap((prev) => ({ ...prev, [ext.id]: ext }));
      const tabId = `${EXT_PREFIX}${ext.id}`;
      setOpenTabs((prev) => (prev.includes(tabId) ? prev : [...prev, tabId]));
      setActiveTab(tabId);
    },
    []
  );

  const handleOpenExtensionView = React.useCallback(
    (extId: string, containerId?: string) => {
      const targetContainer =
        containerId ||
        extensionViewContainers.find((vc) => vc.extensionId === extId && vc.location === 'activitybar')?.id;
      const hasMatchingView = targetContainer
        ? extensionViews.some((v) => v.extensionId === extId && v.containerId === targetContainer)
        : false;
      if (targetContainer && hasMatchingView) {
        setActiveExtContainerId(targetContainer);
        setSidebarView('extView');
        setSidebarOpen(true);
      } else {
        fetch('/api/extensions/assets')
          .then((r) => (r.ok ? r.json() : null))
          .then((data) => {
            const list = Array.isArray(data?.viewsContainers) ? (data.viewsContainers as ExtractedViewContainer[]) : [];
            const vc =
              (containerId ? list.find((c) => c.extensionId === extId && c.id === containerId) : undefined) ||
              list.find((c) => c.extensionId === extId && c.location === 'activitybar');
            if (vc) {
              setExtensionViewContainers(list);
              if (Array.isArray(data?.views)) setExtensionViews(data.views);
              setActiveExtContainerId(vc.id);
              setSidebarView('extView');
              setSidebarOpen(true);
            }
          })
          .catch(() => {});
      }
    },
    [extensionViewContainers, extensionViews]
  );

  const handleRunExtensionCommand = React.useCallback(
    async (extId: string, command: string, title?: string) => {
      try {
        const res = await fetch(`/api/extensions/runtime/${encodeURIComponent(extId)}/command`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ command, args: [] }),
        });
        const data = await res.json();
        if (!res.ok || data.ok === false) {
          setPanelOpen(true);
          setPanelTab('output');
          appendLog('error', `Command "${command}" failed: ${data.error || 'unknown error'}`);
        } else {
          appendLog('ok', `Executed ${title || command}`);
        }
      } catch (err) {
        appendLog('error', `Failed to run ${command}: ${err instanceof Error ? err.message : 'network error'}`);
      }
    },
    []
  );

  // Sync workspace/active file context to the VS Code Extension Host
  React.useEffect(() => {
    if (!safeWsName) return;
    const activeFileRel = activeTab && !isSpecialTab(activeTab) ? activeTab : undefined;
    const openFileList = openTabs.filter((t) => !isSpecialTab(t));
    fetch('/api/extensions/runtime/context', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        workspace: safeWsName,
        activeFile: activeFileRel,
        openFiles: openFileList,
      }),
    }).catch(() => {});
  }, [safeWsName, activeTab, openTabs]);

  const handleUpdateExtensionSetting = React.useCallback((key: string, value: unknown) => {
    setExtensionSettings((prev) => ({ ...prev, [key]: value }));
    fetch('/api/extensions/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key, value }),
    }).catch(() => {});
  }, []);

  const handleChangeMcpCursorColor = React.useCallback((color: string) => {
    setMcpCursorColor(color);
    saveMcpCursorColor(color);
  }, []);

  // Persist workspace layout preferences across reloads
  React.useEffect(() => {
    try {
      localStorage.setItem(
        LAYOUT_KEY,
        JSON.stringify({
          openTabs: openTabs.filter(
            (t) => !t.startsWith(DIFF_PREFIX) && !t.startsWith(EXT_PREFIX) && !t.startsWith(EXT_PANEL_PREFIX)
          ),
          activeTab:
            activeTab.startsWith(DIFF_PREFIX) || activeTab.startsWith(EXT_PREFIX) || activeTab.startsWith(EXT_PANEL_PREFIX)
              ? ''
              : activeTab,
          splitPath,
          sidebarOpen,
          sidebarView: sidebarView === 'extView' ? 'explorer' : sidebarView,
          panelOpen,
          panelHeight,
          panelTab,
        })
      );
    } catch {
      // ignore storage quota errors
    }
  }, [openTabs, activeTab, splitPath, sidebarOpen, sidebarView, panelOpen, panelHeight, panelTab]);

  const refreshGitStatus = React.useCallback(() => {
    if (!safeWsName) {
      setGitStatus({ isRepo: false, branch: '', branches: [], changes: [] });
      return;
    }
    fetch(`/api/git/${encodeURIComponent(safeWsName)}/status`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data && typeof data.isRepo === 'boolean') setGitStatus(data);
      })
      .catch(() => {});
  }, [safeWsName]);

  // Initial load: config, releases check, desktop updater, installed extensions, assets, MCP servers
  React.useEffect(() => {
    const desktop = getHeliumDesktop();
    let unsubscribeDesktop: (() => void) | null = null;
    if (desktop) {
      desktop.getAppVersion().then((v) => {
        if (v) setCurrentVersion(v);
      }).catch(() => {});
      desktop.getUpdateState().then((st) => {
        setDesktopUpdateState(st);
        if (st?.availableVersion && (st.status === 'available' || st.status === 'downloading' || st.status === 'downloaded')) {
          setUpdateTag(`v${st.availableVersion.replace(/^v/i, '')}`);
        }
      }).catch(() => {});
      unsubscribeDesktop = desktop.onUpdateState((st) => {
        setDesktopUpdateState(st);
        if (st?.availableVersion && (st.status === 'available' || st.status === 'downloading' || st.status === 'downloaded')) {
          const verTag = `v${st.availableVersion.replace(/^v/i, '')}`;
          setUpdateTag(verTag);
          if (st.status === 'downloaded') {
            showExtToast('info', `Helium ${verTag} downloaded and ready to install.`);
          }
        }
      });
    }

    fetch('/api/config')
      .then((r) => (r.ok ? r.json() : null))
      .then((cfg) => {
        if (!cfg) return;
        const ver = typeof cfg.currentVersion === 'string' ? cfg.currentVersion : '1.1.1';
        const repo = typeof cfg.releaseRepo === 'string' && cfg.releaseRepo.trim() ? cfg.releaseRepo : 'nausea-intended/helium';
        const auto = typeof cfg.autoCheckUpdates === 'boolean' ? cfg.autoCheckUpdates : true;
        const autoDownload = typeof cfg.autoDownloadUpdates === 'boolean' ? cfg.autoDownloadUpdates : true;
        const allowPre = typeof cfg.includePrereleases === 'boolean' ? cfg.includePrereleases : false;
        setCurrentVersion((prev) => (desktop ? prev : ver));
        setReleaseRepo(repo);
        setAutoCheckUpdates(auto);
        setAutoDownloadUpdates(autoDownload);
        setIncludePrereleases(allowPre);
        desktop?.setUpdateRepo(repo).catch(() => {});
        desktop?.setUpdatePrefs?.({
          autoCheckUpdates: auto,
          autoDownloadUpdates: autoDownload,
          includePrereleases: allowPre,
        }).catch(() => {});
        if (auto) {
          Promise.all([
            fetch('/api/releases').then((r) => (r.ok ? r.json() : null)),
            desktop ? desktop.getAppVersion().catch(() => ver) : Promise.resolve(ver),
          ])
            .then(([data, runningVer]) => {
              const list = Array.isArray(data?.releases) ? data.releases : [];
              const latest = allowPre
                ? list[0]
                : list.find((rel: { prerelease?: boolean }) => !rel.prerelease) || null;
              if (latest?.tagName && compareSemver(latest.tagName, runningVer || ver) > 0) {
                setUpdateTag(latest.tagName);
                showExtToast('info', `Helium ${latest.tagName} is available.`);
              }
            })
            .catch(() => {});
        }
      })
      .catch(() => {});

    fetch('/api/extensions/installed')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (Array.isArray(data?.extensions)) setInstalledExtCount(data.extensions.length);
      })
      .catch(() => {});

    fetch('/api/extensions/settings')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.settings && typeof data.settings === 'object') setExtensionSettings(data.settings);
      })
      .catch(() => {});

    refreshExtensionAssets();

    fetch('/api/mcp')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (Array.isArray(data?.servers)) setMcpServers(data.servers);
        if (Array.isArray(data?.approvals)) setMcpApprovals(data.approvals);
      })
      .catch(() => {});

    return () => {
      unsubscribeDesktop?.();
    };
  }, [refreshExtensionAssets]);

  const openFileTabRef = React.useRef<(path: string) => void>(() => {});

  // Live /ws/events subscription for Extension Host runtime, MCP cursor & approvals, and workspace disk changes
  React.useEffect(() => {
    let closed = false;
    let ws: WebSocket | null = null;
    let retryTimer: number | null = null;

    const connect = () => {
      if (closed) return;
      ws = new WebSocket(getEventsWsUrl());
      ws.onmessage = (ev) => {
        if (typeof ev.data !== 'string') return;
        try {
          const msg = JSON.parse(ev.data) as Record<string, unknown>;
          if (msg.type === 'mcp:approval' && Array.isArray(msg.approvals)) {
            setMcpApprovals(msg.approvals as McpApprovalItem[]);
          } else if (msg.type === 'mcp:cursor' && typeof msg.file === 'string') {
            const action =
              msg.action === 'write' || msg.action === 'delete' || msg.action === 'search'
                ? msg.action
                : 'read';
            setMcpLiveCursor({
              file: msg.file,
              line: typeof msg.line === 'number' ? msg.line : 1,
              tool: typeof msg.tool === 'string' ? msg.tool : 'mcp',
              action,
              token: Date.now(),
            });
          } else if (msg.type === 'ext:webview-message' || msg.type === 'ext:webview-html') {
            window.dispatchEvent(new CustomEvent('helium:ext-host-event', { detail: msg }));
          } else if (msg.type === 'ext:webview-panel-open' && typeof msg.panelId === 'string' && typeof msg.extId === 'string') {
            const tabId = `${EXT_PANEL_PREFIX}${msg.panelId}`;
            const title = typeof msg.title === 'string' && msg.title ? msg.title : String(msg.viewType || msg.extId);
            setExtWebviewPanels((prev) => ({
              ...prev,
              [tabId]: { extId: String(msg.extId), targetKind: 'panel', targetId: String(msg.panelId), title },
            }));
            setOpenTabs((prev) => (prev.includes(tabId) ? prev : [...prev, tabId]));
            setActiveTab(tabId);
          } else if (msg.type === 'ext:open-file' && typeof msg.path === 'string') {
            openFileTabRef.current(msg.path);
          } else if (msg.type === 'ext:open-diff' && typeof msg.path === 'string') {
            const tabId = `${DIFF_PREFIX}ext:${msg.path}`;
            setDiffTabs((prev) => ({
              ...prev,
              [tabId]: {
                path: String(msg.path),
                original: String(msg.original || ''),
                modified: String(msg.modified || ''),
                label: typeof msg.title === 'string' ? msg.title : undefined,
              },
            }));
            setOpenTabs((prev) => (prev.includes(tabId) ? prev : [...prev, tabId]));
            setActiveTab(tabId);
          } else if (msg.type === 'ext:log' && typeof msg.message === 'string') {
            const ch = typeof msg.channel === 'string' ? `[${msg.channel}] ` : '';
            const logText = msg.message.trimEnd();
            setLogs((prev) => [...prev.slice(-199), { id: `${Date.now()}-${Math.random()}`, time: nowTime(), level: 'info', text: `${ch}${logText}` }]);
          } else if (msg.type === 'ext:notification' && typeof msg.message === 'string') {
            const lvl = msg.level === 'error' ? 'error' : msg.level === 'warn' ? 'warn' : 'info';
            const noteText = msg.message;
            setLogs((prev) => [...prev.slice(-199), { id: `${Date.now()}-${Math.random()}`, time: nowTime(), level: lvl, text: noteText }]);
            showExtToast(lvl, noteText);
          } else if (msg.type === 'ext:open-external' && typeof msg.url === 'string') {
            handleExtOpenExternal(msg.url);
          } else if (msg.type === 'ext:clipboard-write' && typeof msg.text === 'string') {
            navigator.clipboard?.writeText(msg.text).catch(() => {});
            showExtToast('info', 'Copied to clipboard');
          } else if (msg.type === 'ext:diagnostics' && Array.isArray(msg.diagnostics)) {
            setDiagnostics(
              (msg.diagnostics as Array<{ path: string; line: number; col: number; message: string; severity: 'error' | 'warning' | 'info' }>).map((d) => ({
                file: d.path,
                line: d.line,
                column: d.col,
                message: d.message,
                severity: d.severity,
              }))
            );
          } else if (msg.type === 'workspace:file-changed' && typeof msg.workspace === 'string') {
            const wsName = String(msg.workspace);
            fetch(`/api/workspaces/${encodeURIComponent(wsName)}`)
              .then((r) => (r.ok ? r.json() : null))
              .then((data) => {
                if (!data || !Array.isArray(data.files)) return;
                setWorkspaces((prev) =>
                  prev.map((w) => {
                    const safe = w.name.replace(/[^a-zA-Z0-9-_]/g, '-');
                    if (safe !== wsName) return w;
                    const nextFiles = (data.files as Array<{ path: string; content: string; binaryBase64?: string; updatedAt?: number }>).map((f) => ({
                      path: f.path,
                      content: f.content || '',
                      savedContent: f.content || '',
                      binaryBase64: f.binaryBase64,
                      language: detectLanguage(f.path),
                      updatedAt: f.updatedAt || Date.now(),
                    }));
                    return { ...w, files: nextFiles, updatedAt: Date.now() };
                  })
                );
              })
              .catch(() => {});
          }
        } catch {
          // ignore malformed event
        }
      };
      ws.onclose = () => {
        if (!closed) retryTimer = window.setTimeout(connect, 2500);
      };
    };
    connect();
    return () => {
      closed = true;
      if (retryTimer) window.clearTimeout(retryTimer);
      ws?.close();
    };
  }, []);

  // Load inline Git blame for active file when enabled
  React.useEffect(() => {
    if (!blameEnabled || !safeWsName || !activeTab || isSpecialTab(activeTab)) {
      setBlameLines([]);
      return;
    }
    fetch(`/api/git/${encodeURIComponent(safeWsName)}/blame?path=${encodeURIComponent(activeTab)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        setBlameLines(Array.isArray(data?.lines) ? data.lines : []);
      })
      .catch(() => setBlameLines([]));
  }, [blameEnabled, safeWsName, activeTab]);

  React.useEffect(() => {
    refreshGitStatus();
  }, [refreshGitStatus]);

  const handleSaveReleaseConfig = React.useCallback(
    async (next: {
      autoCheckUpdates: boolean;
      autoDownloadUpdates: boolean;
      includePrereleases: boolean;
    }) => {
      const res = await fetch('/api/config', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...next, releaseRepo }),
      });
      if (res.ok) {
        const saved = await res.json();
        const autoCheck = Boolean(saved.autoCheckUpdates);
        const autoDownload = saved.autoDownloadUpdates !== false;
        const allowPre = Boolean(saved.includePrereleases);
        setAutoCheckUpdates(autoCheck);
        setAutoDownloadUpdates(autoDownload);
        setIncludePrereleases(allowPre);
        getHeliumDesktop()?.setUpdatePrefs?.({
          autoCheckUpdates: autoCheck,
          autoDownloadUpdates: autoDownload,
          includePrereleases: allowPre,
        }).catch(() => {});
      }
    },
    [releaseRepo]
  );

  const handleManualUpdateCheck = React.useCallback(async () => {
    const desktop = getHeliumDesktop();
    try {
      const res = await fetch('/api/releases');
      if (res.ok) {
        const data = await res.json();
        const list = Array.isArray(data?.releases) ? data.releases : [];
        const latest = includePrereleases
          ? list[0]
          : list.find((rel: { prerelease?: boolean }) => !rel.prerelease) || null;
        if (latest?.tagName && compareSemver(latest.tagName, currentVersion) > 0) {
          setUpdateTag(latest.tagName);
          showExtToast('info', `Update ${latest.tagName} is available.`);
        } else {
          setUpdateTag(null);
          showExtToast('info', `Helium v${currentVersion} is up to date.`);
        }
      }
    } catch {
      showExtToast('warn', 'Could not check for updates right now.');
    }
    if (desktop) {
      await desktop.checkForUpdates().catch(() => {});
    }
  }, [currentVersion, includePrereleases, showExtToast]);

  // Sync active workspace to server disk on switch (skip when joining a guest collab room)
  React.useEffect(() => {
    if (!activeWs) return;
    if (collabRoomRef.current && collabRoomRef.current.selfId !== collabRoomRef.current.hostId) return;
    activeWs.files.forEach((f) => syncFileToDisk(activeWs.name, f));
    setEmptyFolders([]);
  }, [activeWs?.id]);

  // Real-time collaboration WebSocket helpers
  const sendCollab = React.useCallback((payload: Record<string, unknown>) => {
    const ws = collabWsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }, []);

  const stopP2pHostBridge = React.useCallback(() => {
    if (p2pBridgeRef.current) {
      p2pBridgeRef.current.destroy();
      p2pBridgeRef.current = null;
    }
    setP2pPeerId(null);
    setP2pStatus('idle');
  }, []);

  const applyRoomSnapshot = React.useCallback((snapshot: CollabRoomSnapshot, isJoinOrCreate: boolean) => {
    setCollabRoom(snapshot);
    lastRoomCodeRef.current = snapshot.code;
    lastSelfIdRef.current = snapshot.selfId;

    // Hydrate Yjs CRDT documents for conflict-free simultaneous editing
    for (const rf of snapshot.files) {
      crdtRef.current.hydrate(rf.path, rf.content, rf.yjsState);
    }

    // Guest joining a room hydrates a live synced workspace mirror
    if (isJoinOrCreate && snapshot.selfId !== snapshot.hostId) {
      const now = Date.now();
      const wsId = `ws-collab-${snapshot.code}`;
      const syncedWs: ProjectWorkspace = {
        id: wsId,
        name: snapshot.workspaceName,
        template: 'custom',
        lastOpened: now,
        files: snapshot.files.map((f) => ({
          path: f.path,
          content: f.content,
          savedContent: f.content,
          binaryBase64: f.binaryBase64,
          updatedAt: f.updatedAt || now,
        })),
      };
      setWorkspaces((prev) => [syncedWs, ...prev.filter((w) => w.id !== wsId)]);
      setActiveWsId(wsId);
      const firstFile = snapshot.files[0]?.path;
      if (firstFile) {
        setOpenTabs([firstFile]);
        setActiveTab(firstFile);
      }
      setSidebarView('collab');
      setSidebarOpen(true);
    } else if (!isJoinOrCreate) {
      // On resync or snapshot restore, replace workspace files cleanly to match authoritative room state
      setWorkspaces((prev) =>
        prev.map((w) => {
          const isMatch = w.id === `ws-collab-${snapshot.code}` || w.id === activeWsId || w.name === snapshot.workspaceName;
          if (!isMatch) return w;
          const byPath = new Map(w.files.map((f) => [f.path, f]));
          const nextFiles = w.files.filter((f) => Boolean(f.binaryBase64) && !snapshot.files.some((sf) => sf.path === f.path));
          for (const rf of snapshot.files) {
            const existing = byPath.get(rf.path);
            nextFiles.push({
              path: rf.path,
              content: rf.content,
              savedContent: existing?.savedContent ?? rf.content,
              binaryBase64: rf.binaryBase64,
              updatedAt: rf.updatedAt,
            });
          }
          return { ...w, files: nextFiles };
        })
      );
    }
  }, [activeWsId]);

  const handleCollabMessage = React.useCallback((raw: string) => {
    let msg: Record<string, unknown>;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }
    const type = String(msg.type || '');

    if (type === 'room:state' && msg.room) {
      const snap = msg.room as CollabRoomSnapshot;
      const isFresh = !msg.isResync;
      applyRoomSnapshot(snap, isFresh);
      setCollabError(null);
      return;
    }

    if (type === 'room:error') {
      setKnockingState(null);
      setCollabError(String(msg.error || 'Collaboration error.'));
      return;
    }

    if (type === 'room:knocking') {
      setKnockingState({ code: String(msg.code || ''), name: String(msg.name || collabNameRef.current) });
      setCollabError(null);
      return;
    }

    if (type === 'room:knockApproved' && msg.room) {
      setKnockingState(null);
      applyRoomSnapshot(msg.room as CollabRoomSnapshot, true);
      setCollabError(null);
      return;
    }

    if (type === 'knock:updated' && Array.isArray(msg.knocking)) {
      const knocking = msg.knocking as CollabKnockRequest[];
      setCollabRoom((prev) => (prev ? { ...prev, knocking } : prev));
      return;
    }

    if (type === 'room:left') {
      crdtRef.current.clear();
      setCollabRoom(null);
      setKnockingState(null);
      setWatchingId(null);
      setHiddenCursorIds([]);
      setUnreadChat(0);
      lastRoomCodeRef.current = null;
      activeP2pTargetRef.current = '';
      stopP2pHostBridge();
      return;
    }

    if (type === 'room:kicked' || type === 'room:closed') {
      crdtRef.current.clear();
      setCollabError(String(msg.reason || 'Collaboration session ended.'));
      setCollabRoom(null);
      setKnockingState(null);
      setWatchingId(null);
      setHiddenCursorIds([]);
      lastRoomCodeRef.current = null;
      activeP2pTargetRef.current = '';
      stopP2pHostBridge();
      intentionalCloseRef.current = true;
      collabWsRef.current?.close();
      collabWsRef.current = null;
      collabWsUrlRef.current = '';
      activeCollabServerRef.current = collabServerUrlRef.current;
      setActiveCollabServer(collabServerUrlRef.current);
      setCollabConn('idle');
      return;
    }

    if (type === 'member:joined' && msg.member) {
      const m = msg.member as CollabMember;
      setCollabRoom((prev) => {
        if (!prev) return prev;
        if (prev.members.some((x) => x.id === m.id)) return prev;
        return { ...prev, members: [...prev.members, m] };
      });
      return;
    }

    if (type === 'member:left') {
      const leftId = String(msg.memberId || '');
      setCollabRoom((prev) =>
        prev ? { ...prev, members: prev.members.filter((m) => m.id !== leftId) } : prev
      );
      if (watchingIdRef.current === leftId) setWatchingId(null);
      setHiddenCursorIds((ids) => ids.filter((x) => x !== leftId));
      return;
    }

    if (type === 'member:updated' && msg.member) {
      const m = msg.member as CollabMember;
      const hostId = typeof msg.hostId === 'string' ? msg.hostId : undefined;
      setCollabRoom((prev) =>
        prev
          ? {
              ...prev,
              hostId: hostId || prev.hostId,
              members: prev.members.map((x) => (x.id === m.id ? m : x)),
            }
          : prev
      );
      return;
    }

    if (type === 'settings:updated' && msg.settings) {
      setCollabRoom((prev) =>
        prev
          ? {
              ...prev,
              settings: msg.settings as CollabRoomSettings,
              hasPassword: typeof msg.hasPassword === 'boolean' ? msg.hasPassword : prev.hasPassword,
            }
          : prev
      );
      return;
    }

    if (type === 'snapshot:created' && msg.snapshot) {
      const snapMeta = msg.snapshot as CollabSnapshotMeta;
      setCollabRoom((prev) => {
        if (!prev) return prev;
        const filtered = (prev.snapshots || []).filter((s) => s.id !== snapMeta.id);
        return { ...prev, snapshots: [snapMeta, ...filtered].slice(0, 30) };
      });
      return;
    }

    if (type === 'snapshot:list' && Array.isArray(msg.snapshots)) {
      const list = msg.snapshots as CollabSnapshotMeta[];
      setCollabRoom((prev) => (prev ? { ...prev, snapshots: list } : prev));
      return;
    }

    if (type === 'snapshot:data' && Array.isArray(msg.files)) {
      const snapLabel = String(msg.label || 'Snapshot');
      const snapFiles = msg.files as Array<{ path: string; content: string }>;
      const activeRoomFiles = collabRoomRef.current?.files || [];
      const activeTarget = activeTab && !isSpecialTab(activeTab) ? activeTab : snapFiles[0]?.path;
      const snapFile = snapFiles.find((f) => f.path === activeTarget) || snapFiles[0];
      if (!snapFile) return;
      const currentFile = activeRoomFiles.find((f) => f.path === snapFile.path);
      const tabId = `${DIFF_PREFIX}snap:${String(msg.snapshotId || Date.now())}:${snapFile.path}`;
      setDiffTabs((prev) => ({
        ...prev,
        [tabId]: {
          path: snapFile.path,
          original: snapFile.content,
          modified: currentFile?.content ?? '',
          label: `Snapshot: ${snapLabel} ↔ Current`,
        },
      }));
      setOpenTabs((prev) => (prev.includes(tabId) ? prev : [...prev, tabId]));
      setActiveTab(tabId);
      return;
    }

    if (type === 'room:bannedUpdated' && Array.isArray(msg.banned)) {
      const banned = msg.banned as CollabBanEntry[];
      setCollabRoom((prev) => (prev ? { ...prev, banned } : prev));
      return;
    }

    if (type === 'share:queueUpdated' && Array.isArray(msg.pendingShares)) {
      const pendingShares = msg.pendingShares as CollabPendingShare[];
      setCollabRoom((prev) => (prev ? { ...prev, pendingShares } : prev));
      return;
    }

    if (type === 'cursor:updated') {
      const memberId = String(msg.memberId || '');
      const activeFile = typeof msg.activeFile === 'string' ? msg.activeFile : null;
      const cur = (msg.cursor || null) as CollabMember['cursor'];
      setCollabRoom((prev) =>
        prev
          ? {
              ...prev,
              members: prev.members.map((m) =>
                m.id === memberId ? { ...m, activeFile, cursor: cur } : m
              ),
            }
          : prev
      );
      // Independent windows: only auto-switch if the local user explicitly turned on Camera/Watch mode for this teammate
      if (watchingIdRef.current === memberId && activeFile) {
        setOpenTabs((tabs) => (tabs.includes(activeFile) ? tabs : [...tabs, activeFile]));
        setActiveTab(activeFile);
        if (cur?.line) {
          setJumpToLine({ line: cur.line, token: Date.now() });
        }
      }
      return;
    }

    if (type === 'follow:target') {
      const targetFile = String(msg.file || '');
      const targetLine = typeof msg.line === 'number' ? msg.line : 1;
      if (targetFile) {
        setOpenTabs((tabs) => (tabs.includes(targetFile) ? tabs : [...tabs, targetFile]));
        setActiveTab(targetFile);
        setJumpToLine({ line: targetLine, token: Date.now() });
      }
      return;
    }

    if (type === 'file:yjsUpdated') {
      const rel = String(msg.path || '');
      const updateB64 = typeof msg.update === 'string' ? msg.update : '';
      const fallbackContent = typeof msg.content === 'string' ? msg.content : '';
      const version = typeof msg.version === 'number' ? msg.version : 1;
      const updatedBy = String(msg.updatedBy || '');
      const updatedAt = typeof msg.updatedAt === 'number' ? msg.updatedAt : Date.now();
      if (!rel || !updateB64) return;
      const remoteRes = crdtRef.current.applyRemoteUpdate(rel, updateB64, fallbackContent);
      const merged = remoteRes?.content ?? fallbackContent;
      if (remoteRes?.patch) {
        setExternalEditPatch({ path: rel, patch: remoteRes.patch, token: Date.now() + Math.random() });
      }

      setWorkspaces((prev) =>
        prev.map((w) => {
          const roomCode = collabRoomRef.current?.code;
          const isMatch =
            w.id === `ws-collab-${roomCode}` || w.name === collabRoomRef.current?.workspaceName;
          if (!isMatch) return w;
          const exists = w.files.some((f) => f.path === rel);
          return {
            ...w,
            files: exists
              ? w.files.map((f) => (f.path === rel ? { ...f, content: merged, updatedAt } : f))
              : [...w.files, { path: rel, content: merged, savedContent: merged, updatedAt }],
          };
        })
      );
      setCollabRoom((prev) => {
        if (!prev) return prev;
        const exists = prev.files.some((f) => f.path === rel);
        return {
          ...prev,
          files: exists
            ? prev.files.map((f) => (f.path === rel ? { ...f, content: merged, version, updatedBy, updatedAt } : f))
            : [...prev.files, { path: rel, content: merged, version, lockedBy: null, updatedBy, updatedAt }],
        };
      });
      return;
    }

    if (type === 'file:updated') {
      const rel = String(msg.path || '');
      const content = typeof msg.content === 'string' ? msg.content : '';
      const version = typeof msg.version === 'number' ? msg.version : 1;
      const updatedBy = String(msg.updatedBy || '');
      const updatedAt = typeof msg.updatedAt === 'number' ? msg.updatedAt : Date.now();
      if (!rel) return;
      crdtRef.current.resetToText(rel, content);

      setWorkspaces((prev) =>
        prev.map((w) => {
          const roomCode = collabRoomRef.current?.code;
          const isMatch =
            w.id === `ws-collab-${roomCode}` || w.name === collabRoomRef.current?.workspaceName;
          if (!isMatch) return w;
          const exists = w.files.some((f) => f.path === rel);
          return {
            ...w,
            files: exists
              ? w.files.map((f) => (f.path === rel ? { ...f, content, updatedAt } : f))
              : [...w.files, { path: rel, content, savedContent: content, updatedAt }],
          };
        })
      );
      setCollabRoom((prev) => {
        if (!prev) return prev;
        const exists = prev.files.some((f) => f.path === rel);
        return {
          ...prev,
          files: exists
            ? prev.files.map((f) => (f.path === rel ? { ...f, content, version, updatedBy, updatedAt } : f))
            : [...prev.files, { path: rel, content, version, lockedBy: null, updatedBy, updatedAt }],
        };
      });
      return;
    }

    if (type === 'file:created' && msg.file) {
      const f = msg.file as CollabRoomSnapshot['files'][number];
      crdtRef.current.hydrate(f.path, f.content, f.yjsState);
      setCollabRoom((prev) => {
        if (!prev || prev.files.some((x) => x.path === f.path)) return prev;
        return { ...prev, files: [...prev.files, f] };
      });
      setWorkspaces((prev) =>
        prev.map((w) => {
          const roomCode = collabRoomRef.current?.code;
          const isMatch =
            w.id === `ws-collab-${roomCode}` || w.name === collabRoomRef.current?.workspaceName;
          if (!isMatch || w.files.some((x) => x.path === f.path)) return w;
          return {
            ...w,
            files: [
              ...w.files,
              {
                path: f.path,
                content: f.content,
                savedContent: f.content,
                binaryBase64: f.binaryBase64,
                updatedAt: f.updatedAt,
              },
            ],
          };
        })
      );
      return;
    }

    if (type === 'file:deleted') {
      const rel = String(msg.path || '');
      if (!rel) return;
      crdtRef.current.remove(rel);
      setCollabRoom((prev) =>
        prev ? { ...prev, files: prev.files.filter((f) => f.path !== rel) } : prev
      );
      setWorkspaces((prev) =>
        prev.map((w) => {
          const roomCode = collabRoomRef.current?.code;
          const isMatch =
            w.id === `ws-collab-${roomCode}` || w.name === collabRoomRef.current?.workspaceName;
          if (!isMatch) return w;
          return { ...w, files: w.files.filter((f) => f.path !== rel) };
        })
      );
      setOpenTabs((tabs) => tabs.filter((t) => t !== rel));
      setActiveTab((cur) => (cur === rel ? '' : cur));
      return;
    }

    if (type === 'file:renamed') {
      const oldPath = String(msg.oldPath || '');
      const newPath = String(msg.newPath || '');
      if (!oldPath || !newPath) return;
      crdtRef.current.rename(oldPath, newPath);
      setCollabRoom((prev) =>
        prev
          ? {
              ...prev,
              files: prev.files.map((f) => (f.path === oldPath ? { ...f, path: newPath } : f)),
              comments: (prev.comments || []).map((c) => (c.file === oldPath ? { ...c, file: newPath } : c)),
            }
          : prev
      );
      setWorkspaces((prev) =>
        prev.map((w) => {
          const roomCode = collabRoomRef.current?.code;
          const isMatch =
            w.id === `ws-collab-${roomCode}` || w.name === collabRoomRef.current?.workspaceName;
          if (!isMatch) return w;
          return { ...w, files: w.files.map((f) => (f.path === oldPath ? { ...f, path: newPath } : f)) };
        })
      );
      setOpenTabs((tabs) => tabs.map((t) => (t === oldPath ? newPath : t)));
      setActiveTab((cur) => (cur === oldPath ? newPath : cur));
      return;
    }

    if (type === 'file:lockChanged') {
      const rel = String(msg.path || '');
      const lockedBy = typeof msg.lockedBy === 'string' ? msg.lockedBy : null;
      setCollabRoom((prev) =>
        prev ? { ...prev, files: prev.files.map((f) => (f.path === rel ? { ...f, lockedBy } : f)) } : prev
      );
      return;
    }

    if (type === 'file:saved') {
      const rel = String(msg.path || '');
      const by = String(msg.by || '');
      setWorkspaces((prev) =>
        prev.map((w) => {
          const roomCode = collabRoomRef.current?.code;
          const isMatch =
            w.id === `ws-collab-${roomCode}` || w.name === collabRoomRef.current?.workspaceName;
          if (!isMatch) return w;
          return { ...w, files: w.files.map((f) => (f.path === rel ? { ...f, savedContent: f.content } : f)) };
        })
      );
      if (rel && by) {
        setLogs((prev) => [
          ...prev.slice(-199),
          { id: `${Date.now()}-save`, time: nowTime(), level: 'info', text: `${by} saved ${rel}` },
        ]);
      }
      return;
    }

    if (type === 'comment:created' && msg.comment) {
      const cm = msg.comment as CollabLineComment;
      setCollabRoom((prev) => {
        if (!prev || (prev.comments || []).some((x) => x.id === cm.id)) return prev;
        return { ...prev, comments: [...(prev.comments || []), cm] };
      });
      return;
    }

    if (type === 'comment:updated' && msg.comment) {
      const cm = msg.comment as CollabLineComment;
      setCollabRoom((prev) =>
        prev
          ? { ...prev, comments: (prev.comments || []).map((x) => (x.id === cm.id ? cm : x)) }
          : prev
      );
      return;
    }

    if (type === 'comment:deleted') {
      const id = String(msg.commentId || '');
      setCollabRoom((prev) =>
        prev ? { ...prev, comments: (prev.comments || []).filter((x) => x.id !== id) } : prev
      );
      return;
    }

    if (type === 'audit:entry' && msg.entry) {
      const entry = msg.entry as CollabAuditEntry;
      setCollabRoom((prev) => {
        if (!prev || (prev.auditLog || []).some((a) => a.id === entry.id)) return prev;
        return { ...prev, auditLog: [entry, ...(prev.auditLog || [])].slice(0, 200) };
      });
      return;
    }

    if (type === 'terminal:output') {
      const senderName = String(msg.senderName || 'host');
      const kind: 'cmd' | 'out' | 'err' | 'ok' =
        msg.kind === 'cmd' || msg.kind === 'err' || msg.kind === 'ok' ? msg.kind : 'out';
      const text = String(msg.text || '');
      if (!text) return;
      setTerminalLines((prev) => [
        ...prev.slice(-180),
        { kind, text: kind === 'cmd' ? `[${senderName}] ${text}` : text },
      ]);
      return;
    }

    if (type === 'chat:message' && msg.message) {
      const entry = msg.message as CollabChatMessage;
      setCollabRoom((prev) => {
        if (!prev || prev.chat.some((c) => c.id === entry.id)) return prev;
        return { ...prev, chat: [...prev.chat.slice(-199), entry] };
      });
      if (entry.kind === 'chat' && entry.senderId !== collabRoomRef.current?.selfId) {
        if (!(sidebarOpenRef.current && sidebarViewRef.current === 'collab')) {
          setUnreadChat((n) => n + 1);
        }
      }
    }
  }, [applyRoomSnapshot, stopP2pHostBridge]);

  const ensureCollabSocket = React.useCallback(
    (onOpenAction?: (ws: CollabSocketLike) => void, serverOverride?: string, p2pOverride?: string) => {
      intentionalCloseRef.current = false;
      if (reconnectTimerRef.current) {
        window.clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }

      const desiredP2p =
        p2pOverride !== undefined ? p2pOverride.trim() : activeP2pTargetRef.current;
      activeP2pTargetRef.current = desiredP2p;

      const desiredServer =
        desiredP2p
          ? ''
          : serverOverride !== undefined
            ? serverOverride
              ? normalizeCollabWsUrl(serverOverride)
              : ''
            : activeCollabServerRef.current;

      const targetKey = desiredP2p
        ? `p2p:${desiredP2p}`
        : desiredServer ||
          (typeof window !== 'undefined'
            ? `${window.location.protocol === 'https:' ? 'wss:' : 'ws:'}//${window.location.host}/ws/collab`
            : getCollabWsUrl(''));

      activeCollabServerRef.current = desiredServer;
      setActiveCollabServer(desiredServer);

      const existing = collabWsRef.current;
      if (existing && collabWsUrlRef.current === targetKey) {
        if (existing.readyState === 1) {
          onOpenAction?.(existing);
          return;
        }
        if (existing.readyState === 0) {
          if (onOpenAction) openCallbacksRef.current.push(onOpenAction);
          return;
        }
      } else if (existing) {
        collabWsRef.current = null;
        collabWsUrlRef.current = '';
        openCallbacksRef.current = [];
        try {
          existing.close();
        } catch {
          // ignore
        }
      }

      setCollabConn(reconnectAttemptRef.current > 0 ? 'reconnecting' : 'connecting');
      openCallbacksRef.current = onOpenAction ? [onOpenAction] : [];

      const ws: CollabSocketLike = desiredP2p
        ? new P2pGuestSocket(desiredP2p, (diag) => {
            if (collabWsRef.current === ws) setCollabError(diag);
          })
        : new WebSocket(targetKey);

      collabWsRef.current = ws;
      collabWsUrlRef.current = targetKey;

      ws.onopen = () => {
        if (collabWsRef.current !== ws) return;
        reconnectAttemptRef.current = 0;
        setCollabConn('connected');
        const cbs = openCallbacksRef.current.splice(0);
        if (cbs.length > 0) {
          cbs.forEach((cb) => cb(ws));
        } else if (lastRoomCodeRef.current) {
          ws.send(
            JSON.stringify({
              type: 'room:join',
              code: lastRoomCodeRef.current,
              name: collabNameRef.current,
              clientKey: collabClientKey,
              cursorColor: cursorPrefsRef.current.color,
              cursorStyle: cursorPrefsRef.current.style,
              preferredId: lastSelfIdRef.current,
            })
          );
        }
      };

      ws.onmessage = (ev: { data: unknown }) => {
        if (collabWsRef.current !== ws) return;
        if (typeof ev.data === 'string') handleCollabMessage(ev.data);
      };

      ws.onclose = () => {
        if (collabWsRef.current !== ws) return;
        collabWsRef.current = null;
        collabWsUrlRef.current = '';
        openCallbacksRef.current = [];
        if (intentionalCloseRef.current || !lastRoomCodeRef.current) {
          setCollabConn('idle');
          return;
        }
        setCollabConn('reconnecting');
        const delay = Math.min(5000, 800 * Math.pow(1.6, reconnectAttemptRef.current));
        reconnectAttemptRef.current += 1;
        reconnectTimerRef.current = window.setTimeout(() => {
          ensureCollabSocket();
        }, delay);
      };

      ws.onerror = () => {
        if (collabWsRef.current !== ws) return;
        if (!desiredP2p) {
          setCollabError('WebSocket connection error — retrying...');
        }
      };
    },
    [handleCollabMessage, collabClientKey]
  );

  const handleChangeCollabServerUrl = React.useCallback((raw: string) => {
    const saved = saveCollabServerUrl(raw);
    setCollabServerUrl(saved);
    collabServerUrlRef.current = saved;
    if (!collabRoomRef.current) {
      activeCollabServerRef.current = saved;
      setActiveCollabServer(saved);
      if (collabWsRef.current) {
        intentionalCloseRef.current = true;
        collabWsRef.current.close();
        collabWsRef.current = null;
        collabWsUrlRef.current = '';
        setCollabConn('idle');
      }
    }
  }, []);

  React.useEffect(() => {
    return () => {
      intentionalCloseRef.current = true;
      if (reconnectTimerRef.current) window.clearTimeout(reconnectTimerRef.current);
      collabWsRef.current?.close();
      stopP2pHostBridge();
    };
  }, [stopP2pHostBridge]);

  const handleHostSession = React.useCallback(
    (defaultRole: 'editor' | 'viewer') => {
      if (!activeWs) return;
      setCollabError(null);
      activeP2pTargetRef.current = '';
      const syncedFiles = activeWs.files
        .filter((f) => !f.binaryBase64 || f.binaryBase64.length <= 1_400_000)
        .map((f) =>
          f.binaryBase64
            ? { path: f.path, content: '', binaryBase64: f.binaryBase64 }
            : { path: f.path, content: f.content }
        );

      // Start Worldwide P2P host bridge automatically when not using a custom Relay server
      stopP2pHostBridge();
      if (!collabServerUrlRef.current) {
        const bridge = new P2pHostBridge(getCollabWsUrl(''), (state, id) => {
          setP2pStatus(state);
          setP2pPeerId(id);
        });
        p2pBridgeRef.current = bridge;
        bridge.start().catch(() => {});
      }

      ensureCollabSocket(
        (ws) => {
          ws.send(
            JSON.stringify({
              type: 'room:create',
              workspaceName: activeWs.name,
              name: collabNameRef.current,
              clientKey: collabClientKey,
              cursorColor: cursorPrefsRef.current.color,
              cursorStyle: cursorPrefsRef.current.style,
              defaultRole,
              activeFile: activeTab && !isSpecialTab(activeTab) ? activeTab : null,
              files: syncedFiles,
            })
          );
        },
        collabServerUrlRef.current,
        ''
      );
    },
    [activeWs, activeTab, ensureCollabSocket, collabClientKey, stopP2pHostBridge]
  );

  const handleJoinSession = React.useCallback(
    (
      code: string,
      password?: string,
      inviteToken?: string,
      serverOverride?: string,
      p2pOverride?: string
    ) => {
      const clean = code.trim().toUpperCase();
      if (!clean) return;
      setCollabError(null);
      setKnockingState(null);
      stopP2pHostBridge();
      const targetServer = serverOverride !== undefined ? serverOverride : collabServerUrlRef.current;
      const targetP2p = p2pOverride || '';
      ensureCollabSocket(
        (ws) => {
          ws.send(
            JSON.stringify({
              type: 'room:join',
              code: clean,
              name: collabNameRef.current,
              clientKey: collabClientKey,
              cursorColor: cursorPrefsRef.current.color,
              cursorStyle: cursorPrefsRef.current.style,
              ...(password ? { password } : {}),
              ...(inviteToken ? { inviteToken } : {}),
            })
          );
        },
        targetServer,
        targetP2p
      );
    },
    [ensureCollabSocket, collabClientKey, stopP2pHostBridge]
  );

  const handleReopenSession = React.useCallback(
    (code: string) => {
      const clean = code.trim().toUpperCase();
      if (!clean) return;
      setCollabError(null);
      activeP2pTargetRef.current = '';
      stopP2pHostBridge();
      if (!collabServerUrlRef.current) {
        const bridge = new P2pHostBridge(getCollabWsUrl(''), (state, id) => {
          setP2pStatus(state);
          setP2pPeerId(id);
        });
        p2pBridgeRef.current = bridge;
        bridge.start().catch(() => {});
      }
      ensureCollabSocket(
        (ws) => {
          ws.send(
            JSON.stringify({
              type: 'room:reopen',
              code: clean,
              name: collabNameRef.current,
              clientKey: collabClientKey,
              cursorColor: cursorPrefsRef.current.color,
              cursorStyle: cursorPrefsRef.current.style,
            })
          );
        },
        collabServerUrlRef.current,
        ''
      );
    },
    [ensureCollabSocket, collabClientKey, stopP2pHostBridge]
  );

  const handleLeaveSession = React.useCallback(() => {
    intentionalCloseRef.current = true;
    sendCollab({ type: 'room:leave' });
    crdtRef.current.clear();
    setCollabRoom(null);
    setWatchingId(null);
    setHiddenCursorIds([]);
    setUnreadChat(0);
    lastRoomCodeRef.current = null;
    activeP2pTargetRef.current = '';
    stopP2pHostBridge();
    collabWsRef.current?.close();
    collabWsRef.current = null;
    collabWsUrlRef.current = '';
    activeCollabServerRef.current = collabServerUrlRef.current;
    setActiveCollabServer(collabServerUrlRef.current);
    setCollabConn('idle');
  }, [sendCollab, stopP2pHostBridge]);

  const handleEndSession = React.useCallback(() => {
    intentionalCloseRef.current = true;
    sendCollab({ type: 'room:close' });
    crdtRef.current.clear();
    setCollabRoom(null);
    setWatchingId(null);
    setHiddenCursorIds([]);
    setUnreadChat(0);
    lastRoomCodeRef.current = null;
    activeP2pTargetRef.current = '';
    stopP2pHostBridge();
    collabWsRef.current?.close();
    collabWsRef.current = null;
    collabWsUrlRef.current = '';
    activeCollabServerRef.current = collabServerUrlRef.current;
    setActiveCollabServer(collabServerUrlRef.current);
    setCollabConn('idle');
  }, [sendCollab, stopP2pHostBridge]);

  // Auto-join collaboration room from URL query or live desktop helium:// deep link (no reload)
  React.useEffect(() => {
    const urlCode = getUrlCollabCode();
    const urlToken = getUrlCollabToken();
    const urlServer = getUrlCollabServer();
    const urlP2p = getUrlCollabP2p();
    if (urlCode) {
      setSidebarView('collab');
      setSidebarOpen(true);
      handleJoinSession(
        urlCode,
        undefined,
        urlToken || undefined,
        urlServer || undefined,
        urlP2p || undefined
      );
    }
    const desktop = getHeliumDesktop();
    if (!desktop?.onDeepLink) return;
    return desktop.onDeepLink((rawUrl) => {
      const code = extractRoomCode(rawUrl);
      if (!code) return;
      const token = extractInviteToken(rawUrl);
      const server = extractInviteServer(rawUrl);
      const p2p = extractInviteP2p(rawUrl);
      setSidebarView('collab');
      setSidebarOpen(true);
      handleJoinSession(
        code,
        undefined,
        token || undefined,
        server || undefined,
        p2p || undefined
      );
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleChangeCollabName = React.useCallback((nextName: string) => {
    setCollabName(nextName);
    saveCollabName(nextName);
    if (collabRoomRef.current) {
      sendCollab({ type: 'member:rename', name: nextName });
    }
  }, [sendCollab]);

  const handleChangeCursorPrefs = React.useCallback((nextPrefs: LocalCursorPrefs) => {
    setCursorPrefs(nextPrefs);
    saveCollabCursorPrefs(nextPrefs);
    if (collabRoomRef.current) {
      sendCollab({ type: 'member:setCursor', color: nextPrefs.color, style: nextPrefs.style });
    }
  }, [sendCollab]);

  const emitCollabEdit = React.useCallback((filePath: string, content: string) => {
    if (!collabRoomRef.current) return;
    editPendingRef.current[filePath] = content;
    const now = Date.now();
    const last = editThrottleRef.current[filePath] || 0;
    const flush = () => {
      const latest = editPendingRef.current[filePath];
      if (latest !== undefined) {
        delete editPendingRef.current[filePath];
        editThrottleRef.current[filePath] = Date.now();
        const delta = crdtRef.current.applyLocalText(filePath, latest, '');
        if (delta) {
          sendCollab({ type: 'file:yjsUpdate', path: filePath, update: delta });
        }
      }
      delete editTimerRef.current[filePath];
    };
    if (now - last >= 16) {
      if (editTimerRef.current[filePath]) {
        window.clearTimeout(editTimerRef.current[filePath]);
        delete editTimerRef.current[filePath];
      }
      flush();
    } else if (!editTimerRef.current[filePath]) {
      editTimerRef.current[filePath] = window.setTimeout(flush, 20);
    }
  }, [sendCollab]);

  const emitCollabCursor = React.useCallback((
    filePath: string,
    pos: {
      line: number;
      column: number;
      selStartLine?: number;
      selStartCol?: number;
      selEndLine?: number;
      selEndCol?: number;
    }
  ) => {
    if (!collabRoomRef.current) return;
    const now = Date.now();
    if (now - cursorThrottleRef.current < 65) return;
    cursorThrottleRef.current = now;
    sendCollab({ type: 'cursor:move', file: filePath, ...pos });
  }, [sendCollab]);

  const appendLog = React.useCallback(
    (level: OutputLogEntry['level'], text: string, file?: string, line?: number) => {
      setLogs((prev) => [
        ...prev.slice(-199),
        { id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, time: nowTime(), level, text, file, line },
      ]);
    },
    []
  );

  const openSpecialTab = React.useCallback((key: keyof typeof SPECIAL_TABS) => {
    const tabId = SPECIAL_TABS[key];
    setOpenTabs((prev) => (prev.includes(tabId) ? prev : [...prev, tabId]));
    setActiveTab(tabId);
  }, []);

  const openPreviewTab = React.useCallback((path: string) => {
    const tabId = `${PREVIEW_PREFIX}${path}`;
    setOpenTabs((prev) => (prev.includes(tabId) ? prev : [...prev, tabId]));
    setActiveTab(tabId);
  }, []);

  const openFileTab = React.useCallback(
    (path: string) => {
      if (isImageFile(path)) {
        openPreviewTab(path);
        return;
      }
      if (detectLanguage(path) === 'binary') {
        openSpecialTab('inspector');
        return;
      }
      setOpenTabs((prev) => (prev.includes(path) ? prev : [...prev, path]));
      setActiveTab(path);
    },
    [openPreviewTab, openSpecialTab]
  );

  React.useEffect(() => {
    openFileTabRef.current = openFileTab;
  }, [openFileTab]);

  const openGitDiff = React.useCallback(
    async (relPath: string, staged: boolean) => {
      if (!safeWsName) return;
      try {
        const res = await fetch(
          `/api/git/${encodeURIComponent(safeWsName)}/diff?path=${encodeURIComponent(relPath)}&staged=${staged ? '1' : '0'}`
        );
        if (!res.ok) return;
        const data = (await res.json()) as DiffTabData;
        const tabId = `${DIFF_PREFIX}${staged ? 'staged:' : ''}${relPath}`;
        setDiffTabs((prev) => ({ ...prev, [tabId]: data }));
        setOpenTabs((prev) => (prev.includes(tabId) ? prev : [...prev, tabId]));
        setActiveTab(tabId);
      } catch {
        appendLog('error', `Failed to load Git diff for ${relPath}`);
      }
    },
    [safeWsName, appendLog]
  );

  const closeTab = React.useCallback(
    (tabId: string) => {
      setOpenTabs((prev) => {
        const idx = prev.indexOf(tabId);
        if (idx === -1) return prev;
        const next = prev.filter((t) => t !== tabId);
        if (activeTab === tabId) {
          setActiveTab(next[Math.min(idx, next.length - 1)] ?? '');
        }
        return next;
      });
      if (splitPath === tabId) setSplitPath(null);
    },
    [activeTab, splitPath]
  );

  const handleReorderTab = (sourceId: string, targetId: string) => {
    if (!sourceId || sourceId === targetId) return;
    setOpenTabs((prev) => {
      const from = prev.indexOf(sourceId);
      const to = prev.indexOf(targetId);
      if (from === -1 || to === -1) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(from, 1);
      copy.splice(to, 0, moved);
      return copy;
    });
  };

  const updateActiveWs = React.useCallback(
    (updater: (ws: ProjectWorkspace) => ProjectWorkspace) => {
      if (!activeWs) return;
      setWorkspaces((prev) => prev.map((w) => (w.id === activeWs.id ? updater(w) : w)));
    },
    [activeWs]
  );

  const handleCreateBlankWorkspace = React.useCallback(
    (customName?: string) => {
      const idx = workspaces.length + 1;
      const base = (customName || `project-${idx}`)
        .toLowerCase()
        .replace(/[^a-z0-9-_]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 32) || `project-${idx}`;
      const ws: ProjectWorkspace = {
        id: `ws-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        name: base,
        template: 'custom',
        files: [],
        lastOpened: Date.now(),
      };
      setWorkspaces((prev) => [ws, ...prev]);
      setActiveWsId(ws.id);
      setSidebarView('explorer');
      setSidebarOpen(true);
      setDiagnostics([]);
      setVmResult(null);
      setArtifacts({});
      setSplitPath(null);
      setOpenTabs([]);
      setActiveTab('');
      setNewEntryMode('file');
      setNewEntryName('');
      appendLog('ok', `Created blank project "${ws.name}".`);
    },
    [workspaces.length, appendLog]
  );

  const handleCreateFromTemplate = React.useCallback(
    (template: TemplateId, customName?: string) => {
      const ws = createWorkspaceFromTemplate(template, customName);
      setWorkspaces((prev) => [ws, ...prev]);
      setActiveWsId(ws.id);
      setSidebarView('explorer');
      setSidebarOpen(true);
      setDiagnostics([]);
      setVmResult(null);
      setArtifacts({});
      setSplitPath(null);
      ws.files.forEach((f) => syncFileToDisk(ws.name, f));
      const starter = ws.files.find((f) => f.path === 'app.json')?.path ?? ws.files[0]?.path;
      setOpenTabs(starter ? [starter] : []);
      setActiveTab(starter || '');
      appendLog('ok', `Created "${ws.name}" (${template}) on disk.`);
    },
    [appendLog]
  );

  const handleOpenWorkspace = React.useCallback(
    (id: string) => {
      const target = workspaces.find((w) => w.id === id);
      if (!target) return;
      setActiveWsId(id);
      setSidebarView('explorer');
      setSidebarOpen(true);
      setDiagnostics([]);
      setSplitPath(null);
      const starter =
        target.files.find((f) => f.path === 'README.md')?.path ??
        target.files.find((f) => f.path === 'package.json')?.path ??
        target.files.find((f) => f.path === 'app.json')?.path ??
        target.files.find((f) => !f.binaryBase64)?.path ??
        '';
      setOpenTabs(starter ? [starter] : []);
      setActiveTab(starter);
    },
    [workspaces]
  );

  const handleCloseWorkspace = React.useCallback(() => {
    setActiveWsId('');
    setOpenTabs((prev) => prev.filter((t) => isSpecialTab(t)));
    setActiveTab((prev) => (isSpecialTab(prev) ? prev : ''));
    setSplitPath(null);
    setDiagnostics([]);
    setEmptyFolders([]);
    setNewEntryMode(null);
  }, []);

  const handleRenameWorkspace = React.useCallback(
    (id: string, rawName: string) => {
      const cleanName =
        rawName
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9-_]+/g, '-')
          .replace(/^-+|-+$/g, '')
          .slice(0, 32) || '';
      if (!cleanName) return;
      const target = workspaces.find((w) => w.id === id);
      if (!target || target.name === cleanName) return;
      setWorkspaces((prev) =>
        prev.map((w) => (w.id === id ? { ...w, name: cleanName, lastOpened: Date.now() } : w))
      );
      fetch(`/api/workspaces/${encodeURIComponent(target.name)}`, { method: 'DELETE' }).catch(() => {});
      target.files.forEach((f) => syncFileToDisk(cleanName, f));
      appendLog('info', `Renamed project "${target.name}" → "${cleanName}".`);
    },
    [workspaces, appendLog]
  );

  const handleDeleteWorkspace = (id: string) => {
    const target = workspaces.find((w) => w.id === id);
    if (!target) return;
    setPendingConfirm({
      title: 'Delete Project',
      message: `Permanently delete project "${target.name}"?`,
      detail: `${target.files.length} file${target.files.length === 1 ? '' : 's'} in this workspace will be removed.`,
      confirmLabel: 'Delete Project',
      danger: true,
      onConfirm: () => {
        setPendingConfirm(null);
        fetch(`/api/workspaces/${encodeURIComponent(target.name)}`, { method: 'DELETE' }).catch(() => {});
        setWorkspaces((prev) => {
          const next = prev.filter((w) => w.id !== id);
          if (activeWsId === id) {
            setActiveWsId(next[0]?.id || '');
            setActiveTab('');
            setOpenTabs([]);
            setSplitPath(null);
          }
          return next;
        });
      },
    });
  };

  const handleFileChange = (path: string, content: string) => {
    updateActiveWs((ws) => ({
      ...ws,
      files: ws.files.map((f) => (f.path === path ? { ...f, content, updatedAt: Date.now() } : f)),
    }));
    emitCollabEdit(path, content);
  };

  const formatOnSave = React.useCallback(
    (raw: string): string => {
      let next = raw;
      if (settings.trimTrailingWhitespace) {
        next = next
          .split('\n')
          .map((line) => line.replace(/[ \t]+$/g, ''))
          .join('\n');
      }
      if (settings.insertFinalNewline && next.length > 0 && !next.endsWith('\n')) {
        next = `${next}\n`;
      }
      return next;
    },
    [settings.trimTrailingWhitespace, settings.insertFinalNewline]
  );

  const handleSaveFile = React.useCallback(
    (path?: string) => {
      const target = path ?? activeTab;
      if (!target || !activeWs || isSpecialTab(target)) return;
      const fileObj = activeWs.files.find((f) => f.path === target);
      if (!fileObj) return;
      const finalContent = fileObj.binaryBase64 ? fileObj.content : formatOnSave(fileObj.content);
      const saved: WorkspaceFile = { ...fileObj, content: finalContent, savedContent: finalContent };
      updateActiveWs((ws) => ({
        ...ws,
        files: ws.files.map((f) => (f.path === target ? saved : f)),
      }));
      syncFileToDisk(activeWs.name, saved);
      if (collabRoomRef.current) sendCollab({ type: 'file:save', path: target });
      appendLog('info', `Saved ${target}`);
      setTimeout(refreshGitStatus, 180);
    },
    [activeTab, activeWs, updateActiveWs, appendLog, formatOnSave, refreshGitStatus, sendCollab]
  );

  const handleSaveAll = React.useCallback(() => {
    if (!activeWs) return;
    updateActiveWs((ws) => ({
      ...ws,
      files: ws.files.map((f) => {
        const finalContent = f.binaryBase64 ? f.content : formatOnSave(f.content);
        const next = { ...f, content: finalContent, savedContent: finalContent };
        syncFileToDisk(ws.name, next);
        return next;
      }),
    }));
    appendLog('info', 'Saved all files to disk.');
    setTimeout(refreshGitStatus, 180);
  }, [activeWs, updateActiveWs, appendLog, formatOnSave, refreshGitStatus]);

  const handleOpenSettingsJson = React.useCallback(() => {
    const json = JSON.stringify(settings, null, 2);
    const filePath = '.helium/settings.json';
    if (activeWs) {
      const entry: WorkspaceFile = { path: filePath, content: json, savedContent: json, updatedAt: Date.now() };
      updateActiveWs((ws) => ({
        ...ws,
        files: ws.files.some((f) => f.path === filePath)
          ? ws.files.map((f) => (f.path === filePath ? entry : f))
          : [...ws.files, entry],
      }));
      syncFileToDisk(activeWs.name, entry);
      openFileTab(filePath);
      return;
    }
    const now = Date.now();
    const ws: ProjectWorkspace = {
      id: `ws-settings-${now}`,
      name: 'helium-settings',
      template: 'custom',
      lastOpened: now,
      files: [{ path: 'settings.json', content: json, savedContent: json, updatedAt: now }],
    };
    setWorkspaces((prev) => [ws, ...prev]);
    setActiveWsId(ws.id);
    syncFileToDisk(ws.name, ws.files[0]);
    setOpenTabs(['settings.json']);
    setActiveTab('settings.json');
  }, [activeWs, settings, updateActiveWs, openFileTab]);

  // Auto-save dirty active file when enabled
  React.useEffect(() => {
    if (settings.autoSave !== 'afterDelay' || !activeWs || !activeTab || isSpecialTab(activeTab)) return;
    const f = activeWs.files.find((x) => x.path === activeTab);
    if (!f || f.binaryBase64 || f.content === f.savedContent) return;
    const timer = window.setTimeout(() => handleSaveFile(f.path), Math.max(300, settings.autoSaveDelay));
    return () => window.clearTimeout(timer);
  }, [settings.autoSave, settings.autoSaveDelay, activeWs, activeTab, handleSaveFile]);

  const handleCreateEntry = (rawPath: string, kind: 'file' | 'folder') => {
    const clean = rawPath.trim().replace(/^\/+/, '').replace(/\/+$/, '');
    if (!clean || !activeWs) return;
    if (kind === 'folder') {
      setEmptyFolders((prev) => (prev.includes(clean) ? prev : [...prev, clean]));
      fetch(`/api/workspaces/${encodeURIComponent(safeWsName)}/mkdir`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: clean }),
      }).catch(() => {});
      setNewEntryName('');
      setNewEntryMode(null);
      return;
    }
    if (activeWs.files.some((f) => f.path === clean)) {
      appendLog('warn', `File "${clean}" already exists.`);
      return;
    }
    const newFile: WorkspaceFile = { path: clean, content: '', savedContent: '', updatedAt: Date.now() };
    updateActiveWs((ws) => ({ ...ws, files: [...ws.files, newFile] }));
    syncFileToDisk(activeWs.name, newFile);
    if (collabRoomRef.current) sendCollab({ type: 'file:create', path: clean, content: '' });
    openFileTab(clean);
    setNewEntryName('');
    setNewEntryMode(null);
    setTimeout(refreshGitStatus, 180);
  };

  const handleRenamePath = (oldPath: string, newPath: string) => {
    if (!activeWs) return;
    const clean = newPath.trim().replace(/^\/+/, '');
    if (!clean || clean === oldPath) return;
    updateActiveWs((ws) => ({
      ...ws,
      files: ws.files.map((f) => (f.path === oldPath ? { ...f, path: clean, updatedAt: Date.now() } : f)),
    }));
    setOpenTabs((prev) => prev.map((t) => (t === oldPath ? clean : t)));
    if (activeTab === oldPath) setActiveTab(clean);
    if (splitPath === oldPath) setSplitPath(clean);
    fetch(`/api/workspaces/${encodeURIComponent(safeWsName)}/rename`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ oldPath, newPath: clean }),
    }).catch(() => {});
    if (collabRoomRef.current) sendCollab({ type: 'file:rename', oldPath, newPath: clean });
    appendLog('info', `Renamed ${oldPath} → ${clean}`);
    setTimeout(refreshGitStatus, 180);
  };

  const handleDuplicateFile = (path: string) => {
    if (!activeWs) return;
    const src = activeWs.files.find((f) => f.path === path);
    if (!src) return;
    const dot = path.lastIndexOf('.');
    const candidate = dot > path.lastIndexOf('/') ? `${path.slice(0, dot)}-copy${path.slice(dot)}` : `${path}-copy`;
    const copy: WorkspaceFile = { ...src, path: candidate, updatedAt: Date.now() };
    updateActiveWs((ws) => ({ ...ws, files: [...ws.files, copy] }));
    syncFileToDisk(activeWs.name, copy);
    if (collabRoomRef.current && !copy.binaryBase64) sendCollab({ type: 'file:create', path: candidate, content: copy.content });
    openFileTab(candidate);
  };

  const handleDeleteFile = (path: string) => {
    if (!activeWs) return;
    const fileName = path.split('/').pop() || path;
    setPendingConfirm({
      title: 'Delete File',
      message: `Are you sure you want to delete "${fileName}"?`,
      detail: path !== fileName ? `Path: ${path}` : 'This file will be permanently removed from the workspace.',
      confirmLabel: 'Delete File',
      danger: true,
      onConfirm: () => {
        setPendingConfirm(null);
        updateActiveWs((ws) => ({ ...ws, files: ws.files.filter((f) => f.path !== path) }));
        deleteFileFromDisk(activeWs.name, path);
        if (collabRoomRef.current) sendCollab({ type: 'file:delete', path });
        closeTab(path);
        setArtifacts((prev) => {
          const copy = { ...prev };
          delete copy[path];
          return copy;
        });
        setTimeout(refreshGitStatus, 180);
      },
    });
  };

  const handleRenameFolder = (oldDir: string, newDir: string) => {
    if (!activeWs) return;
    const cleanOld = oldDir.replace(/^\/+|\/+$/g, '');
    const cleanNew = newDir.replace(/^\/+|\/+$/g, '');
    if (!cleanOld || !cleanNew || cleanOld === cleanNew) return;
    const prefix = `${cleanOld}/`;
    const affected = activeWs.files.filter((f) => f.path.startsWith(prefix));
    updateActiveWs((ws) => ({
      ...ws,
      files: ws.files.map((f) =>
        f.path.startsWith(prefix) ? { ...f, path: `${cleanNew}/${f.path.slice(prefix.length)}`, updatedAt: Date.now() } : f
      ),
    }));
    setEmptyFolders((prev) =>
      prev.map((ef) => (ef === cleanOld ? cleanNew : ef.startsWith(prefix) ? `${cleanNew}/${ef.slice(prefix.length)}` : ef))
    );
    setOpenTabs((prev) => prev.map((t) => (t.startsWith(prefix) ? `${cleanNew}/${t.slice(prefix.length)}` : t)));
    if (activeTab.startsWith(prefix)) setActiveTab(`${cleanNew}/${activeTab.slice(prefix.length)}`);
    if (splitPath && splitPath.startsWith(prefix)) setSplitPath(`${cleanNew}/${splitPath.slice(prefix.length)}`);
    affected.forEach((f) => {
      fetch(`/api/workspaces/${encodeURIComponent(safeWsName)}/rename`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ oldPath: f.path, newPath: `${cleanNew}/${f.path.slice(prefix.length)}` }),
      }).catch(() => {});
    });
    appendLog('info', `Renamed folder ${cleanOld} → ${cleanNew}`);
    setTimeout(refreshGitStatus, 180);
  };

  const handleDeleteFolder = (dirPath: string) => {
    if (!activeWs) return;
    const cleanDir = dirPath.replace(/^\/+|\/+$/g, '');
    if (!cleanDir) return;
    const prefix = `${cleanDir}/`;
    const toRemove = activeWs.files.filter((f) => f.path.startsWith(prefix));
    setPendingConfirm({
      title: 'Delete Folder',
      message: `Delete folder "${cleanDir}"${toRemove.length > 0 ? ` and all ${toRemove.length} file${toRemove.length === 1 ? '' : 's'} inside it` : ''}?`,
      detail: 'All nested files and subfolders inside this directory will be deleted permanently.',
      confirmLabel: 'Delete Folder',
      danger: true,
      onConfirm: () => {
        setPendingConfirm(null);
        updateActiveWs((ws) => ({
          ...ws,
          files: ws.files.filter((f) => !f.path.startsWith(prefix)),
        }));
        setEmptyFolders((prev) => prev.filter((ef) => ef !== cleanDir && !ef.startsWith(prefix)));
        for (const f of toRemove) {
          deleteFileFromDisk(activeWs.name, f.path);
          if (collabRoomRef.current) sendCollab({ type: 'file:delete', path: f.path });
          closeTab(f.path);
        }
        appendLog('info', `Removed folder ${cleanDir}`);
        setTimeout(refreshGitStatus, 180);
      },
    });
  };

  const handleSaveBinaryToWorkspace = (path: string, bytes: Uint8Array, mime: string) => {
    if (!activeWs) return;
    const entry: WorkspaceFile = {
      path,
      content: '',
      savedContent: '',
      binaryBase64: bytesToBase64(bytes),
      mime,
      updatedAt: Date.now(),
    };
    updateActiveWs((ws) => ({
      ...ws,
      files: ws.files.some((f) => f.path === path)
        ? ws.files.map((f) => (f.path === path ? entry : f))
        : [...ws.files, entry],
    }));
    syncFileToDisk(activeWs.name, entry);
    setArtifacts((prev) => ({ ...prev, [path]: bytes }));
    appendLog('ok', `Wrote ${path} (${formatBytes(bytes.length)}).`);
  };

  const runBuildErf = React.useCallback((): { ok: boolean; bytes?: Uint8Array } => {
    if (!activeWs) return { ok: false };
    const t0 = performance.now();
    setPanelOpen(true);
    setPanelTab('output');
    const appJson = activeWs.files.find((f) => f.path === 'app.json');
    if (!appJson) {
      setDiagnostics([{ severity: 'error', file: 'app.json', line: 1, column: 1, message: 'Missing app.json' }]);
      appendLog('error', 'Build failed: missing app.json');
      setLastBuildStatus({ ok: false, label: 'Build failed', durationMs: Math.round(performance.now() - t0) });
      return { ok: false };
    }
    appendLog('info', `> reverie-pack build --app ${activeWs.name} --out app.erf`);
    const res = buildErfFromJson(appJson.content, 'app.json');
    const durationMs = Math.max(1, Math.round(performance.now() - t0));
    setDiagnostics(res.diagnostics);
    for (const d of res.diagnostics) {
      appendLog(d.severity === 'error' ? 'error' : d.severity === 'warning' ? 'warn' : 'info', `${d.file}:${d.line}:${d.column} — ${d.message}`, d.file, d.line);
    }
    if (!res.ok || !res.bytes || !res.summary) {
      setLastBuildStatus({ ok: false, label: 'Build failed', durationMs });
      return { ok: false };
    }
    handleSaveBinaryToWorkspace('app.erf', res.bytes, 'application/octet-stream');
    appendLog('ok', `Built app.erf (${res.summary.instructionCount} inst, ${formatBytes(res.summary.totalBytes)}) in ${durationMs}ms.`);
    setLastBuildStatus({ ok: true, label: 'app.erf', durationMs });
    return { ok: true, bytes: res.bytes };
  }, [activeWs, appendLog]);

  const runPackIrf = React.useCallback((): { ok: boolean; bytes?: Uint8Array } => {
    if (!activeWs) return { ok: false };
    const t0 = performance.now();
    setPanelOpen(true);
    setPanelTab('output');
    const manifest = activeWs.files.find((f) => f.path === 'manifest.json');
    if (!manifest) {
      setDiagnostics([{ severity: 'error', file: 'manifest.json', line: 1, column: 1, message: 'Missing manifest.json' }]);
      appendLog('error', 'Pack failed: missing manifest.json');
      setLastBuildStatus({ ok: false, label: 'Pack failed', durationMs: Math.round(performance.now() - t0) });
      return { ok: false };
    }
    let erfBytes: Uint8Array | undefined = artifacts['app.erf'];
    if (!erfBytes && manifest.content.includes('app.erf') && activeWs.files.some((f) => f.path === 'app.json')) {
      const built = runBuildErf();
      if (!built.ok || !built.bytes) return { ok: false };
      erfBytes = built.bytes;
    }
    appendLog('info', `> reverie-pack pack --app ${activeWs.name} --out ${activeWs.name}.irf`);
    const enc = new TextEncoder();
    const res = buildIrfFromManifest(
      manifest.content,
      (relPath) => {
        if (relPath === 'app.erf' && erfBytes) return erfBytes;
        if (artifacts[relPath]) return artifacts[relPath];
        const f = activeWs.files.find((file) => file.path === relPath);
        if (!f) return null;
        return f.binaryBase64 ? base64ToBytes(f.binaryBase64) : enc.encode(f.content);
      },
      'manifest.json'
    );
    const durationMs = Math.max(1, Math.round(performance.now() - t0));
    setDiagnostics(res.diagnostics);
    for (const d of res.diagnostics) {
      appendLog(d.severity === 'error' ? 'error' : 'warn', `${d.file}:${d.line}:${d.column} — ${d.message}`, d.file, d.line);
    }
    if (!res.ok || !res.bytes || !res.summary) {
      setLastBuildStatus({ ok: false, label: 'Pack failed', durationMs });
      return { ok: false };
    }
    const outName = `${activeWs.name}.irf`;
    handleSaveBinaryToWorkspace(outName, res.bytes, 'application/octet-stream');
    appendLog('ok', `Packed ${outName} (${res.summary.fileCount} files, ${formatBytes(res.summary.totalBytes)}) in ${durationMs}ms.`);
    setLastBuildStatus({ ok: true, label: outName, durationMs });
    return { ok: true, bytes: res.bytes };
  }, [activeWs, artifacts, appendLog, runBuildErf]);

  const runVerify = React.useCallback(
    (targetName?: string) => {
      setPanelOpen(true);
      setPanelTab('output');
      const keys = targetName ? [targetName] : Object.keys(artifacts);
      if (keys.length === 0) {
        const built = runPackIrf();
        if (!built.ok || !built.bytes) return;
        const check = verifyReverieHeader(built.bytes);
        appendLog(check.valid ? 'ok' : 'error', `verify ${activeWs?.name}.irf: ${check.valid ? 'PASS' : 'FAIL'} · CRC ${check.header ? toHex(check.header.crc32) : '—'}`);
        return;
      }
      for (const name of keys) {
        const bytes = artifacts[name];
        if (!bytes) continue;
        const check = verifyReverieHeader(bytes);
        appendLog(
          check.valid ? 'ok' : 'error',
          `verify ${name}: ${check.valid ? 'PASS' : 'FAIL'} · ${check.header?.magic} v${check.header?.version} · CRC ${check.header ? toHex(check.header.crc32) : '—'}`
        );
        if (check.header?.magic === 'RVIF') {
          const parsed = parseIrf(bytes);
          if (parsed.parsed) appendLog('info', `  ${parsed.parsed.name} v${parsed.parsed.version} · ${parsed.parsed.files.length} files`);
        }
      }
    },
    [artifacts, appendLog, runPackIrf, activeWs?.name]
  );

  const runVm = React.useCallback(() => {
    setPanelOpen(true);
    setPanelTab('vm');
    let erfBytes: Uint8Array | undefined = artifacts['app.erf'];
    if (!erfBytes) {
      const built = runBuildErf();
      if (!built.ok || !built.bytes) return;
      erfBytes = built.bytes;
    }
    const parsed = parseErf(erfBytes);
    if (!parsed.parsed || parsed.errors.length > 0) {
      setVmResult({
        ok: false,
        halted: false,
        steps: 0,
        output: [],
        syscalls: [],
        stack: [],
        error: parsed.errors.join('; ') || 'Invalid .erf',
        trace: [],
      });
      return;
    }
    const res = runErfInVm(parsed.parsed, grantedCaps);
    setVmResult(res);
    appendLog(res.ok ? 'ok' : 'error', res.ok ? `VM exited cleanly (${res.steps} steps).` : `VM error: ${res.error}`);
  }, [artifacts, grantedCaps, runBuildErf, appendLog]);

  const cycleTheme = React.useCallback(() => {
    const allIds = [...BUILT_IN_THEMES.map((t) => t.id), ...extensionThemes.map((t) => t.id)];
    const idx = allIds.indexOf(settings.theme);
    const next = allIds[(idx + 1) % allIds.length] || 'helium-dark';
    updateSetting('theme', next);
    const label =
      BUILT_IN_THEMES.find((t) => t.id === next)?.label ||
      extensionThemes.find((t) => t.id === next)?.label ||
      next;
    appendLog('info', `Theme switched to ${label}`);
  }, [extensionThemes, settings.theme, updateSetting, appendLog]);

  const importFolderAsProject = React.useCallback(
    (folderName: string, importedFiles: WorkspaceFile[]) => {
      if (importedFiles.length === 0) {
        appendLog('warn', 'Selected folder had no readable files.');
        return;
      }
      const cleanName =
        folderName
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9-_]+/g, '-')
          .replace(/^-+|-+$/g, '')
          .slice(0, 32) || `project-${workspaces.length + 1}`;
      const ws: ProjectWorkspace = {
        id: `ws-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        name: cleanName,
        template: 'custom',
        files: importedFiles,
        lastOpened: Date.now(),
      };
      setWorkspaces((prev) => [ws, ...prev]);
      setActiveWsId(ws.id);
      setSidebarView('explorer');
      setSidebarOpen(true);
      setDiagnostics([]);
      setSplitPath(null);
      ws.files.forEach((f) => syncFileToDisk(ws.name, f));
      const starter =
        ws.files.find((f) => /^readme\.md$/i.test(f.path))?.path ??
        ws.files.find((f) => f.path === 'package.json')?.path ??
        ws.files.find((f) => f.path === 'index.html')?.path ??
        ws.files.find((f) => !f.binaryBase64)?.path ??
        '';
      setOpenTabs(starter ? [starter] : []);
      setActiveTab(starter);
      appendLog('ok', `Opened folder "${ws.name}" (${ws.files.length} files).`);
      setTimeout(refreshGitStatus, 250);
    },
    [workspaces.length, appendLog, refreshGitStatus]
  );

  const handleOpenFolderFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const rawFiles = Array.from(fileList);
    const firstRel = (rawFiles[0] as File & { webkitRelativePath?: string }).webkitRelativePath || '';
    const rootFolderName = firstRel.includes('/') ? firstRel.split('/')[0] : `folder-${workspaces.length + 1}`;
    const collected: WorkspaceFile[] = [];
    const now = Date.now();

    for (const file of rawFiles) {
      if (collected.length >= 250) break;
      const relRaw = (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name;
      const rel = relRaw.includes('/') ? relRaw.split('/').slice(1).join('/') : relRaw;
      if (!rel || /(^|\/)(node_modules|\.git|\.next|dist-server|build)(\/|$)/.test(rel) || rel.endsWith('.DS_Store')) {
        continue;
      }
      const isBin = /\.(erf|irf|wpd|res|ico|png|jpg|jpeg|webp|gif|bmp|wav|mp3|pdf|zip|woff2?|ttf|wasm)$/i.test(file.name);
      if (isBin) {
        if (file.size > 1_048_576) continue;
        const buf = await file.arrayBuffer();
        collected.push({
          path: rel,
          content: '',
          savedContent: '',
          binaryBase64: bytesToBase64(new Uint8Array(buf)),
          mime: file.type || 'application/octet-stream',
          updatedAt: now,
        });
      } else {
        if (file.size > 2_000_000) continue;
        const text = await file.text();
        collected.push({ path: rel, content: text, savedContent: text, updatedAt: now });
      }
    }

    importFolderAsProject(rootFolderName, collected);
  };

  const handleOpenFolderPicker = React.useCallback(async () => {
    const picker = (window as unknown as { showDirectoryPicker?: (opts?: { mode?: string }) => Promise<FileSystemDirectoryHandle> }).showDirectoryPicker;
    if (typeof picker === 'function') {
      try {
        const dirHandle = await picker({ mode: 'read' });
        const collected: WorkspaceFile[] = [];
        const now = Date.now();
        const walkDir = async (handle: FileSystemDirectoryHandle, prefix: string) => {
          if (collected.length >= 250) return;
          const entries = (handle as FileSystemDirectoryHandle & {
            values: () => AsyncIterable<FileSystemHandle>;
          }).values();
          for await (const entry of entries) {
            if (collected.length >= 250) break;
            if (entry.kind === 'directory') {
              if (entry.name === 'node_modules' || entry.name === '.git' || entry.name === '.next') continue;
              await walkDir(entry as FileSystemDirectoryHandle, prefix ? `${prefix}/${entry.name}` : entry.name);
            } else if (entry.kind === 'file') {
              if (entry.name === '.DS_Store') continue;
              const file = await (entry as FileSystemFileHandle).getFile();
              const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
              const isBin = /\.(erf|irf|wpd|res|ico|png|jpg|jpeg|webp|gif|bmp|wav|mp3|pdf|zip|woff2?|ttf|wasm)$/i.test(file.name);
              if (isBin) {
                if (file.size > 1_048_576) continue;
                const buf = await file.arrayBuffer();
                collected.push({
                  path: rel,
                  content: '',
                  savedContent: '',
                  binaryBase64: bytesToBase64(new Uint8Array(buf)),
                  mime: file.type || 'application/octet-stream',
                  updatedAt: now,
                });
              } else {
                if (file.size > 2_000_000) continue;
                const text = await file.text();
                collected.push({ path: rel, content: text, savedContent: text, updatedAt: now });
              }
            }
          }
        };
        await walkDir(dirHandle, '');
        importFolderAsProject(dirHandle.name, collected);
        return;
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        // Fall through to webkitdirectory input in iframes / restricted contexts
      }
    }
    folderInputRef.current?.click();
  }, [importFolderAsProject]);

  const handleImportFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    let targetWs = activeWs;
    if (!targetWs) {
      const idx = workspaces.length + 1;
      const ws: ProjectWorkspace = {
        id: `ws-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        name: `project-${idx}`,
        template: 'custom',
        files: [],
        lastOpened: Date.now(),
      };
      setWorkspaces((prev) => [ws, ...prev]);
      setActiveWsId(ws.id);
      targetWs = ws;
    }
    const targetName = targetWs.name;
    const targetId = targetWs.id;
    const importedEntries: WorkspaceFile[] = [];
    for (const file of Array.from(fileList)) {
      if (/\.(erf|irf|wpd|res|ico|png|jpg|jpeg|webp|gif|bmp|wav)$/i.test(file.name)) {
        const bytes = new Uint8Array(await file.arrayBuffer());
        const entry: WorkspaceFile = {
          path: file.name,
          content: '',
          savedContent: '',
          binaryBase64: bytesToBase64(bytes),
          mime: file.type || 'application/octet-stream',
          updatedAt: Date.now(),
        };
        importedEntries.push(entry);
        syncFileToDisk(targetName, entry);
      } else {
        const text = await file.text();
        const entry: WorkspaceFile = { path: file.name, content: text, savedContent: text, updatedAt: Date.now() };
        importedEntries.push(entry);
        syncFileToDisk(targetName, entry);
      }
    }
    if (importedEntries.length > 0) {
      setWorkspaces((prev) =>
        prev.map((ws) => {
          if (ws.id !== targetId) return ws;
          const map = new Map(ws.files.map((f) => [f.path, f]));
          for (const e of importedEntries) map.set(e.path, e);
          return { ...ws, files: Array.from(map.values()) };
        })
      );
      const firstOpenable = importedEntries.find((e) => !e.binaryBase64);
      if (firstOpenable) openFileTab(firstOpenable.path);
      appendLog('ok', `Imported ${importedEntries.length} file${importedEntries.length === 1 ? '' : 's'} into "${targetName}".`);
    }
    setTimeout(refreshGitStatus, 200);
  };

  const handleExportProjectZip = (targetWsId?: string) => {
    const ws = targetWsId ? workspaces.find((w) => w.id === targetWsId) ?? activeWs : activeWs;
    if (!ws) return;
    const enc = new TextEncoder();
    const entries = ws.files.map((f) => ({
      path: `${ws.name}/${f.path}`,
      data: f.binaryBase64 ? base64ToBytes(f.binaryBase64) : enc.encode(f.content),
    }));
    const zip = buildZipArchive(entries);
    downloadBytes(zip, `${ws.name}.zip`, 'application/zip');
    appendLog('ok', `Exported ${ws.name}.zip (${formatBytes(zip.length)}).`);
  };

  const handleStopTerminalCommand = React.useCallback(() => {
    const id = activeTermRunIdRef.current;
    if (!id) return;
    fetch('/api/terminal/kill', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id }),
    }).catch(() => {});
  }, []);

  const handleTerminalCommand = async (raw: string) => {
    const push = (kind: 'cmd' | 'out' | 'err' | 'ok', text: string) => {
      setTerminalLines((prev) => [...prev.slice(-220), { kind, text }]);
      const room = collabRoomRef.current;
      if (room && room.selfId === room.hostId && room.settings.terminalBroadcast) {
        sendCollab({ type: 'terminal:broadcast', kind, text });
      }
    };
    push('cmd', `${safeWsName || 'helium'}:${terminalCwd}$ ${raw}`);
    const parts = raw.split(/\s+/);
    const bin = parts[0];
    if (bin === 'clear') return setTerminalLines([]);
    if (bin === 'help') {
      return push(
        'out',
        'Built-in: clear | theme | git | reverie-pack new/build/pack/verify/run\nLocal tools: node, npm, npx, bun, git, tsc, cd, ls, cat, pwd, echo, grep, find, wc, head, tail, python3, cargo, go'
      );
    }
    if (bin === 'theme') { cycleTheme(); return push('ok', 'Cycled color theme.'); }
    if (bin === 'git' && parts.length === 1) {
      refreshGitStatus();
      setSidebarView('scm');
      setSidebarOpen(true);
      return push('ok', `Branch: ${gitStatus.branch || 'not initialized'} (${gitStatus.changes.length} changes)`);
    }
    if (bin === 'reverie-pack') {
      const sub = parts[1];
      if (sub === 'new') {
        const name = parts[2] || 'my-app';
        const idx = parts.indexOf('--template');
        const tpl = (idx >= 0 ? parts[idx + 1] : 'basic') as TemplateId;
        handleCreateFromTemplate(['basic', 'canvas', 'browser'].includes(tpl) ? tpl : 'basic', name);
        return push('ok', `Created "${name}" (${tpl}).`);
      }
      if (sub === 'build') return push(runBuildErf().ok ? 'ok' : 'err', 'Build finished.');
      if (sub === 'pack') return push(runPackIrf().ok ? 'ok' : 'err', 'Pack finished.');
      if (sub === 'verify') { runVerify(parts[2]); return push('ok', 'Verified.'); }
      if (sub === 'run') { runVm(); return push('ok', 'Ran VM.'); }
    }
    if (bin === 'cat' && parts[1]) {
      const f = activeWs?.files.find((x) => x.path === parts[1]);
      if (f) return push('out', f.binaryBase64 ? `(binary ${parts[1]})` : f.content);
    }
    const runId = `term-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    activeTermRunIdRef.current = runId;
    setTerminalRunning(true);
    try {
      const res = await fetch('/api/terminal/stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: runId,
          command: raw,
          workspace: safeWsName || undefined,
          cwd: terminalCwd,
        }),
      });
      if (!res.ok || !res.body) {
        push('err', `Failed to run: ${raw}`);
        return;
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = '';
      let sawOutput = false;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const blocks = buf.split('\n\n');
        buf = blocks.pop() || '';
        for (const block of blocks) {
          const evMatch = /^event:\s*(\S+)/m.exec(block);
          const dataMatch = /^data:\s*(.+)$/m.exec(block);
          if (!evMatch || !dataMatch) continue;
          const evName = evMatch[1];
          try {
            const payload = JSON.parse(dataMatch[1]) as { text?: string; cwd?: string; ok?: boolean };
            if (evName === 'stdout' && payload.text) {
              sawOutput = true;
              push('out', payload.text.replace(/\n$/, ''));
            } else if (evName === 'stderr' && payload.text) {
              sawOutput = true;
              push('err', payload.text.replace(/\n$/, ''));
            } else if (evName === 'cwd' && payload.cwd) {
              setTerminalCwd(payload.cwd);
            } else if (evName === 'exit') {
              if (payload.cwd) setTerminalCwd(payload.cwd);
              if (!sawOutput) push(payload.ok ? 'ok' : 'err', payload.ok ? '(done)' : 'Command failed.');
            }
          } catch {
            // ignore chunk parse error
          }
        }
      }
      if (bin === 'git') setTimeout(refreshGitStatus, 200);
    } catch {
      push('err', `Failed to run: ${raw}`);
    } finally {
      if (activeTermRunIdRef.current === runId) activeTermRunIdRef.current = null;
      setTerminalRunning(false);
    }
  };

  // Drag-and-drop recursive import of files and whole folders into the active workspace
  const handleDropEntries = React.useCallback(
    (entries: Array<{ path: string; content: string; binaryBase64?: string }>, targetDir: string) => {
      if (!activeWs || entries.length === 0) return;
      const now = Date.now();
      const normalized = entries.map((en) => {
        const fullPath = targetDir ? `${targetDir}/${en.path}` : en.path;
        return {
          path: fullPath.replace(/\/+/g, '/').replace(/^\/+/, ''),
          content: en.content,
          savedContent: en.content,
          binaryBase64: en.binaryBase64,
          updatedAt: now,
        } as WorkspaceFile;
      });
      updateActiveWs((ws) => {
        const map = new Map(ws.files.map((f) => [f.path, f]));
        for (const nf of normalized) map.set(nf.path, nf);
        return { ...ws, files: Array.from(map.values()) };
      });
      normalized.forEach((nf) => syncFileToDisk(activeWs.name, nf));
      if (collabRoomRef.current) {
        sendCollab({
          type: 'file:addBatch',
          files: normalized.map((nf) =>
            nf.binaryBase64 ? { path: nf.path, content: '', binaryBase64: nf.binaryBase64 } : { path: nf.path, content: nf.content }
          ),
        });
      }
      appendLog('ok', `Imported ${normalized.length} item${normalized.length === 1 ? '' : 's'} into workspace.`);
      setTimeout(refreshGitStatus, 200);
    },
    [activeWs, updateActiveWs, sendCollab, appendLog, refreshGitStatus]
  );

  // Merge conflict one-click resolver
  const handleResolveConflict = React.useCallback(
    async (filePath: string, mode: 'current' | 'incoming' | 'both') => {
      if (!safeWsName || !activeWs) return;
      try {
        const res = await fetch(`/api/git/${encodeURIComponent(safeWsName)}/resolve`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ path: filePath, mode }),
        });
        const data = (await res.json()) as { ok?: boolean; content?: string; error?: string };
        if (!res.ok || typeof data.content !== 'string') {
          appendLog('error', data.error || 'Conflict resolution failed.');
          return;
        }
        updateActiveWs((ws) => ({
          ...ws,
          files: ws.files.map((f) =>
            f.path === filePath ? { ...f, content: data.content!, savedContent: data.content!, updatedAt: Date.now() } : f
          ),
        }));
        if (collabRoomRef.current) emitCollabEdit(filePath, data.content);
        appendLog('ok', `Resolved conflicts in ${filePath} (${mode}).`);
        refreshGitStatus();
      } catch {
        appendLog('error', 'Failed to resolve merge conflict.');
      }
    },
    [safeWsName, activeWs, updateActiveWs, emitCollabEdit, appendLog, refreshGitStatus]
  );

  // Inline diagnostic Quick-Fix actions
  const handleApplyQuickFix = React.useCallback(
    (filePath: string, kind: 'format-json' | 'jump-problem' | 'add-manifest-keys') => {
      const target = activeWs?.files.find((f) => f.path === filePath);
      if (!target) return;
      if (kind === 'jump-problem') {
        const first = diagnostics.find((d) => d.file === filePath) || diagnostics[0];
        if (first) {
          openFileTab(first.file);
          setJumpToLine({ line: first.line, token: Date.now() });
        }
        return;
      }
      if (kind === 'format-json') {
        try {
          const pretty = JSON.stringify(JSON.parse(target.content), null, 2);
          handleFileChange(filePath, pretty);
          appendLog('ok', `Formatted ${filePath}.`);
        } catch {
          appendLog('warn', `Cannot format ${filePath}: fix JSON syntax first.`);
        }
        return;
      }
      if (kind === 'add-manifest-keys') {
        try {
          const parsed = JSON.parse(target.content) as Record<string, unknown>;
          if (!parsed.name) parsed.name = activeWs?.name || 'my-app';
          if (!parsed.version) parsed.version = '1.0.0';
          if (!parsed.entry) parsed.entry = 'app.erf';
          handleFileChange(filePath, JSON.stringify(parsed, null, 2));
          appendLog('ok', `Added missing manifest keys to ${filePath}.`);
        } catch {
          appendLog('warn', `Cannot update ${filePath}: fix JSON syntax first.`);
        }
      }
    },
    [activeWs, diagnostics, openFileTab, appendLog]
  );

  // Global customizable keyboard shortcuts + Yjs undo/redo when collaborating
  React.useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (
        mod &&
        !e.altKey &&
        collabRoomRef.current &&
        activeTab &&
        !isSpecialTab(activeTab) &&
        (e.key.toLowerCase() === 'z' || e.key.toLowerCase() === 'y')
      ) {
        const isRedo = e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey);
        const res = isRedo ? crdtRef.current.redo(activeTab) : crdtRef.current.undo(activeTab);
        if (res) {
          e.preventDefault();
          updateActiveWs((ws) => ({
            ...ws,
            files: ws.files.map((f) => (f.path === activeTab ? { ...f, content: res.content, updatedAt: Date.now() } : f)),
          }));
          if (res.update) sendCollab({ type: 'file:yjsUpdate', path: activeTab, update: res.update });
          return;
        }
      }
      if (matchesCombo(e, keybindings['palette.commands'])) { e.preventDefault(); setPaletteMode('commands'); }
      else if (matchesCombo(e, keybindings['palette.files'])) { e.preventDefault(); setPaletteMode('files'); }
      else if (matchesCombo(e, keybindings['file.saveAll'])) { e.preventDefault(); handleSaveAll(); }
      else if (matchesCombo(e, keybindings['file.save'])) { e.preventDefault(); handleSaveFile(); }
      else if (matchesCombo(e, keybindings['tab.close'])) { e.preventDefault(); if (activeTab) closeTab(activeTab); }
      else if (matchesCombo(e, keybindings['editor.split'])) {
        e.preventDefault();
        if (activeTab && !isSpecialTab(activeTab)) {
          setSplitPath((prev) => (prev === activeTab ? null : activeTab));
        }
      }
      else if (matchesCombo(e, keybindings['panel.toggle'])) { e.preventDefault(); setPanelOpen((v) => !v); }
      else if (matchesCombo(e, keybindings['sidebar.toggle'])) { e.preventDefault(); setSidebarOpen((v) => !v); }
      else if (matchesCombo(e, keybindings['settings.open'])) { e.preventDefault(); openSpecialTab('settings'); }
      else if (matchesCombo(e, keybindings['keybindings.open'])) { e.preventDefault(); openSpecialTab('keybindings'); }
      else if (matchesCombo(e, keybindings['build.erf'])) { e.preventDefault(); runBuildErf(); }
      else if (matchesCombo(e, keybindings['pack.irf'])) { e.preventDefault(); runPackIrf(); }
      else if (matchesCombo(e, keybindings['mcp.open'])) { e.preventDefault(); openSpecialTab('mcp'); }
      else if (matchesCombo(e, keybindings['collab.open'])) { e.preventDefault(); setSidebarView('collab'); setSidebarOpen(true); }
      else if (matchesCombo(e, keybindings['git.open'])) { e.preventDefault(); setSidebarView('scm'); setSidebarOpen(true); }
      else if (matchesCombo(e, keybindings['theme.cycle'])) { e.preventDefault(); cycleTheme(); }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [keybindings, activeTab, closeTab, handleSaveAll, handleSaveFile, openSpecialTab, runBuildErf, runPackIrf, cycleTheme, updateActiveWs, sendCollab]);

  const inspectableArtifacts: InspectableArtifact[] = React.useMemo(() => {
    const map = new Map<string, Uint8Array>();
    Object.entries(artifacts).forEach(([k, v]) => map.set(k, v));
    activeWs?.files.forEach((f) => {
      if (f.binaryBase64 && !map.has(f.path)) map.set(f.path, base64ToBytes(f.binaryBase64));
    });
    return Array.from(map.entries()).map(([name, bytes]) => ({ name, bytes }));
  }, [artifacts, activeWs]);

  const gitStatusMap = React.useMemo(() => {
    const map: Record<string, string> = {};
    for (const c of gitStatus.changes) map[c.path] = c.status;
    return map;
  }, [gitStatus.changes]);

  const paletteItems: PaletteItem[] = React.useMemo(() => {
    if (paletteMode === 'files') {
      return (activeWs?.files || []).map((f) => ({
        id: f.path,
        label: f.path,
        hint: languageLabel(detectLanguage(f.path)),
        action: () => openFileTab(f.path),
      }));
    }
    const items: PaletteItem[] = [
      { id: 'open-folder', label: 'File: Open Folder...', action: () => handleOpenFolderPicker() },
      { id: 'new-project', label: 'Helium: New Blank Project', action: () => handleCreateBlankWorkspace() },
      { id: 'close-folder', label: 'File: Close Folder', action: () => handleCloseWorkspace() },
      { id: 'welcome', label: 'Helium: Open Welcome & Setup', action: () => openSpecialTab('home') },
      { id: 'new-basic', label: 'Cyrin SDK: New Basic App', action: () => handleCreateFromTemplate('basic') },
      { id: 'new-canvas', label: 'Cyrin SDK: New Canvas App', action: () => handleCreateFromTemplate('canvas') },
      { id: 'new-browser', label: 'Cyrin SDK: New Browser App', action: () => handleCreateFromTemplate('browser') },
      { id: 'split', label: 'View: Split Editor Right', hint: keybindings['editor.split'], action: () => { if (activeTab && !isSpecialTab(activeTab)) setSplitPath(activeTab); } },
      { id: 'theme-cycle', label: 'Preferences: Cycle Color Theme', hint: keybindings['theme.cycle'], action: cycleTheme },
      ...BUILT_IN_THEMES.map((t) => ({
        id: `theme-${t.id}`,
        label: `Color Theme: ${t.label}`,
        action: () => updateSetting('theme', t.id),
      })),
      ...extensionThemes.map((t) => ({
        id: `theme-${t.id}`,
        label: `Color Theme: ${t.label} (Extension)`,
        action: () => updateSetting('theme', t.id),
      })),
      { id: 'git', label: 'View: Show Source Control (Git)', hint: keybindings['git.open'], action: () => { setSidebarView('scm'); setSidebarOpen(true); } },
      { id: 'collab', label: 'Collaboration: Open Live Session Panel', hint: keybindings['collab.open'], action: () => { setSidebarView('collab'); setSidebarOpen(true); } },
      { id: 'extensions', label: 'View: Show Extensions (Open VSX)', action: () => { setSidebarView('extensions'); setSidebarOpen(true); } },
      { id: 'mcp', label: 'Helium: MCP Servers (Local Host & Connections)', hint: keybindings['mcp.open'], action: () => openSpecialTab('mcp') },
      { id: 'keybindings', label: 'Preferences: Open Keyboard Shortcuts', hint: keybindings['keybindings.open'], action: () => openSpecialTab('keybindings') },
      { id: 'settings', label: 'Preferences: Open Settings', hint: keybindings['settings.open'], action: () => openSpecialTab('settings') },
      { id: 'settings-json', label: 'Preferences: Open Settings (JSON)', action: handleOpenSettingsJson },
      { id: 'build', label: 'Helium: Build .erf', hint: keybindings['build.erf'], action: runBuildErf },
      { id: 'pack', label: 'Helium: Pack .irf', hint: keybindings['pack.irf'], action: runPackIrf },
      { id: 'verify', label: 'Helium: Verify Packages', action: () => runVerify() },
      { id: 'run-vm', label: 'Helium: Run app.erf in VM', action: runVm },
      { id: 'img', label: 'Helium: Image & Audio Studio', action: () => openSpecialTab('images') },
      { id: 'insp', label: 'Helium: Binary Inspector', action: () => openSpecialTab('inspector') },
      { id: 'sdk', label: 'Helium: Open SDK Reference', action: () => openSpecialTab('sdk') },
      { id: 'releases', label: 'Helium: Check for Updates', action: () => openSpecialTab('releases') },
      { id: 'ext', label: 'Helium: Desktop & VS Code Extension Kit', action: () => openSpecialTab('extension') },
      { id: 'zip', label: 'File: Export Workspace .zip', action: handleExportProjectZip },
      { id: 'save-all', label: 'File: Save All', hint: keybindings['file.saveAll'], action: handleSaveAll },
      {
        id: 'ext-format-doc',
        label: 'Format Document (Installed Extension)',
        action: async () => {
          if (!activeFileObj || activeFileObj.binaryBase64) return;
          const res = await fetch('/api/extensions/runtime/format', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ path: activeFileObj.path, content: activeFileObj.content }),
          });
          const data = await res.json();
          if (data.formatted && typeof data.content === 'string') {
            handleFileChange(activeFileObj.path, data.content);
            appendLog('ok', `Formatted ${activeFileObj.path} (${data.providerExtId || 'extension'})`);
          } else {
            appendLog('info', 'No active extension formatter matched this file.');
          }
        },
      },
    ];

    // Expose installed extension commands in Command Palette and execute them live
    for (const cmd of extensionCommands.slice(0, 80)) {
      items.push({
        id: `ext-cmd-${cmd.extensionId}-${cmd.command}`,
        label: cmd.category ? `${cmd.category}: ${cmd.title}` : cmd.title,
        hint: cmd.extensionId.split('.')[1] || 'Extension',
        action: () => {
          handleRunExtensionCommand(cmd.extensionId, cmd.command, cmd.title);
        },
      });
    }

    // Expose connected external MCP server tools directly inside Command Palette
    for (const srv of mcpServers) {
      if (srv.status !== 'connected' || !Array.isArray(srv.tools)) continue;
      for (const tool of srv.tools) {
        items.push({
          id: `mcp-tool-${srv.id}-${tool.name}`,
          label: `MCP (${srv.name}): ${tool.name}`,
          hint: 'Run Tool',
          action: () => {
            setPanelOpen(true);
            setPanelTab('output');
            appendLog('info', `> MCP ${srv.name}.${tool.name}({})`);
            fetch(`/api/mcp/servers/${encodeURIComponent(srv.id)}/call`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ name: tool.name, arguments: {} }),
            })
              .then((r) => r.json())
              .then((data) => {
                appendLog('ok', JSON.stringify(data.response || data));
              })
              .catch(() => appendLog('error', `MCP tool call failed: ${tool.name}`));
          },
        });
      }
    }

    return items;
  }, [
    paletteMode,
    activeWs,
    activeTab,
    openFileTab,
    handleCreateFromTemplate,
    keybindings,
    cycleTheme,
    extensionThemes,
    extensionCommands,
    extMetaMap,
    handleOpenExtensionDetail,
    updateSetting,
    openSpecialTab,
    handleOpenSettingsJson,
    runBuildErf,
    runPackIrf,
    runVerify,
    runVm,
    handleSaveAll,
    mcpServers,
    appendLog,
  ]);

  const menus: Record<string, Array<{ label: string; hint?: string; action: () => void }>> = {
    File: [
      { label: 'Open Folder...', action: () => handleOpenFolderPicker() },
      { label: 'New Project', action: () => handleCreateBlankWorkspace() },
      { label: 'Close Folder', action: () => handleCloseWorkspace() },
      { label: 'Import Files...', action: () => importInputRef.current?.click() },
      { label: 'Save', hint: keybindings['file.save'], action: () => handleSaveFile() },
      { label: 'Save All', hint: keybindings['file.saveAll'], action: handleSaveAll },
      { label: 'Export Workspace .zip', action: () => handleExportProjectZip() },
      { label: 'Cyrin SDK: New Basic App', action: () => handleCreateFromTemplate('basic') },
      { label: 'Cyrin SDK: New Canvas App', action: () => handleCreateFromTemplate('canvas') },
      { label: 'Cyrin SDK: New Browser App', action: () => handleCreateFromTemplate('browser') },
    ],
    Edit: [
      { label: 'Find', hint: 'Ctrl+F', action: () => setFindToken({ mode: 'find', token: Date.now() }) },
      { label: 'Replace', hint: 'Ctrl+H', action: () => setFindToken({ mode: 'replace', token: Date.now() }) },
      { label: 'Toggle Word Wrap', action: () => updateSetting('wordWrap', !settings.wordWrap) },
    ],
    View: [
      { label: 'Command Palette...', hint: keybindings['palette.commands'], action: () => setPaletteMode('commands') },
      { label: 'Explorer', action: () => { setSidebarView('explorer'); setSidebarOpen(true); } },
      { label: 'Search', action: () => { setSidebarView('search'); setSidebarOpen(true); } },
      { label: 'Source Control (Git)', hint: keybindings['git.open'], action: () => { setSidebarView('scm'); setSidebarOpen(true); } },
      { label: 'Live Collaboration', hint: keybindings['collab.open'], action: () => { setSidebarView('collab'); setSidebarOpen(true); } },
      { label: 'Extensions', action: () => { setSidebarView('extensions'); setSidebarOpen(true); } },
      { label: 'Split Editor Right', hint: keybindings['editor.split'], action: () => { if (activeTab && !isSpecialTab(activeTab)) setSplitPath((p) => (p === activeTab ? null : activeTab)); } },
      { label: 'MCP Servers', hint: keybindings['mcp.open'], action: () => openSpecialTab('mcp') },
      { label: 'Toggle Primary Side Bar', hint: keybindings['sidebar.toggle'], action: () => setSidebarOpen((v) => !v) },
      { label: 'Toggle Panel', hint: keybindings['panel.toggle'], action: () => setPanelOpen((v) => !v) },
      { label: 'Cycle Color Theme', hint: keybindings['theme.cycle'], action: cycleTheme },
      { label: 'Keyboard Shortcuts', hint: keybindings['keybindings.open'], action: () => openSpecialTab('keybindings') },
      { label: 'Settings...', hint: keybindings['settings.open'], action: () => openSpecialTab('settings') },
    ],
    Run: [
      { label: 'Build .erf', hint: keybindings['build.erf'], action: runBuildErf },
      { label: 'Pack .irf', hint: keybindings['pack.irf'], action: runPackIrf },
      { label: 'Verify Packages', action: () => runVerify() },
      { label: 'Run app.erf in VM', action: runVm },
    ],
    Terminal: [
      { label: 'Open Terminal', hint: keybindings['panel.toggle'], action: () => { setPanelOpen(true); setPanelTab('terminal'); } },
      { label: 'Open Output', action: () => { setPanelOpen(true); setPanelTab('output'); } },
      { label: 'Open Problems', action: () => { setPanelOpen(true); setPanelTab('problems'); } },
    ],
    Help: [
      { label: 'MCP Servers & Permissions', action: () => openSpecialTab('mcp') },
      { label: 'Check for Updates', action: () => openSpecialTab('releases') },
      { label: 'Keyboard Shortcuts', action: () => openSpecialTab('keybindings') },
      { label: 'Cyrin SDK Documentation', action: () => openSpecialTab('sdk') },
      { label: 'Desktop & VS Code Kit', action: () => openSpecialTab('extension') },
    ],
  };

  const activeFileObj = activeWs?.files.find((f) => f.path === activeTab) ?? null;
  const splitFileObj = splitPath ? activeWs?.files.find((f) => f.path === splitPath) ?? null : null;
  const previewPath = activeTab.startsWith(PREVIEW_PREFIX) ? activeTab.slice(PREVIEW_PREFIX.length) : null;
  const previewFileObj = previewPath ? activeWs?.files.find((f) => f.path === previewPath) ?? null : null;
  const diffTabObj = activeTab.startsWith(DIFF_PREFIX) ? diffTabs[activeTab] ?? null : null;

  const activeLang = activeFileObj ? detectLanguage(activeFileObj.path) : null;
  const errorCount = diagnostics.filter((d) => d.severity === 'error').length;
  const warnCount = diagnostics.filter((d) => d.severity === 'warning').length;
  const activeThemeLabel =
    BUILT_IN_THEMES.find((t) => t.id === settings.theme)?.label ||
    extensionThemes.find((t) => t.id === settings.theme)?.label ||
    'Dark Modern';

  const remoteCursors: RemoteCursorDisplay[] = React.useMemo(() => {
    if (!collabRoom || !showAllCursors) return [];
    return collabRoom.members
      .filter((m) => m.id !== collabRoom.selfId && m.cursor && !hiddenCursorIds.includes(m.id))
      .map((m) => ({
        id: m.id,
        name: m.name,
        color: m.color,
        cursorStyle: m.cursorStyle || 'line',
        cursor: m.cursor!,
      }));
  }, [collabRoom, showAllCursors, hiddenCursorIds]);

  const collabLockedFiles: Record<string, string | null> = React.useMemo(() => {
    const map: Record<string, string | null> = {};
    if (!collabRoom) return map;
    for (const f of collabRoom.files) map[f.path] = f.lockedBy;
    return map;
  }, [collabRoom]);

  const selfCollabMember = collabRoom?.members.find((m) => m.id === collabRoom.selfId) ?? null;
  const watchedMember = watchingId ? collabRoom?.members.find((m) => m.id === watchingId) ?? null : null;
  const isFileReadOnly = (filePath: string): { readOnly: boolean; label?: string } => {
    if (!collabRoom || !selfCollabMember) return { readOnly: false };
    if (selfCollabMember.role === 'host') return { readOnly: false };
    if (selfCollabMember.editBanned) return { readOnly: true, label: 'Editing banned by host' };
    if (selfCollabMember.role === 'viewer') return { readOnly: true, label: 'Viewer mode (read-only)' };
    if (selfCollabMember.permissions && !selfCollabMember.permissions.canEdit) {
      return { readOnly: true, label: 'Edit permission disabled' };
    }
    const folderAccess = resolveFolderAccess(
      filePath,
      collabRoom.settings.folderRules,
      selfCollabMember.folderOverrides
    );
    if (folderAccess === 'hidden') return { readOnly: true, label: 'Restricted folder' };
    if (folderAccess === 'readonly') return { readOnly: true, label: 'Read-only folder' };
    const locker = collabLockedFiles[filePath];
    if (locker && locker !== selfCollabMember.id) return { readOnly: true, label: 'Locked by host' };
    return { readOnly: false };
  };

  // Sync live Discord-style presence payload to local /api/presence bridge endpoint
  React.useEffect(() => {
    const fileName = activeTab && !isSpecialTab(activeTab) ? activeTab.split('/').pop() || activeTab : null;
    const actionLabel =
      activityPrefs.status === 'reviewing'
        ? 'Reviewing'
        : activityPrefs.status === 'debugging'
          ? 'Debugging'
          : activityPrefs.status === 'idle'
            ? 'Idle'
            : 'Editing';
    const details = activityPrefs.showFile && fileName
      ? `${actionLabel} ${fileName}`
      : activityPrefs.customNote || 'In Helium workspace';
    const online = collabRoom?.members.length || 1;
    const state = activityPrefs.showWorkspace && activeWs ? `Workspace: ${activeWs.name}` : '';
    const timer = window.setTimeout(() => {
      fetch('/api/presence', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          enabled: activityPrefs.enabled,
          status: activityPrefs.status,
          details,
          state,
          startTimestamp: activityPrefs.showElapsed ? sessionStartedAt : undefined,
          partySize: online,
          partyMax: online,
          discordClientId: activityPrefs.discordClientId,
        }),
      }).catch(() => {});
    }, 350);
    return () => window.clearTimeout(timer);
  }, [activityPrefs, activeTab, activeWs, collabRoom?.members.length, sessionStartedAt]);

  const startResize = (e: React.MouseEvent) => {
    e.preventDefault();
    const startY = e.clientY;
    const startH = panelHeight;
    const onMove = (ev: MouseEvent) => setPanelHeight(Math.max(120, Math.min(window.innerHeight - 220, startH + (startY - ev.clientY))));
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const tabTitle = (id: string) => {
    if (id === SPECIAL_TABS.home) return 'Welcome';
    if (id === SPECIAL_TABS.images) return 'Image Studio';
    if (id === SPECIAL_TABS.inspector) return 'Binary Inspector';
    if (id === SPECIAL_TABS.sdk) return 'SDK Docs';
    if (id === SPECIAL_TABS.extension) return 'Desktop & Extension Kit';
    if (id === SPECIAL_TABS.releases) return 'Updates';
    if (id === SPECIAL_TABS.settings) return 'Settings';
    if (id === SPECIAL_TABS.keybindings) return 'Keyboard Shortcuts';
    if (id === SPECIAL_TABS.mcp) return 'MCP';
    if (id.startsWith(PREVIEW_PREFIX)) {
      const p = id.slice(PREVIEW_PREFIX.length);
      return `${p.split('/').pop() || p} (Preview)`;
    }
    if (id.startsWith(DIFF_PREFIX)) {
      const p = diffTabs[id]?.path || id.slice(DIFF_PREFIX.length);
      return `${p.split('/').pop() || p} (Diff)`;
    }
    if (id.startsWith(EXT_PREFIX)) {
      const extId = id.slice(EXT_PREFIX.length);
      return extMetaMap[extId]?.displayName || extId;
    }
    if (id.startsWith(EXT_PANEL_PREFIX)) {
      return extWebviewPanels[id]?.title || 'Extension View';
    }
    return id.split('/').pop() || id;
  };

  return (
    <div
      data-helium-custom-cursor={cursorPrefs.applyToApp ? 'true' : undefined}
      className="h-screen w-screen flex flex-col bg-[#1F1F1F] text-[#CCCCCC] overflow-hidden select-none"
      onClick={() => openMenu && setOpenMenu(null)}
    >
      {showSplash && <SplashScreen onDone={() => setShowSplash(false)} />}
      <input ref={importInputRef} type="file" multiple className="hidden" onChange={(e) => { handleImportFiles(e.target.files); e.target.value = ''; }} />
      <input
        ref={folderInputRef}
        type="file"
        multiple
        className="hidden"
        {...({ webkitdirectory: '', directory: '' } as React.InputHTMLAttributes<HTMLInputElement>)}
        onChange={(e) => {
          handleOpenFolderFiles(e.target.files);
          e.target.value = '';
        }}
      />

      {/* 35px Title Bar */}
      <header className="h-[35px] shrink-0 px-2 flex items-center justify-between gap-4 bg-[#181818] border-b border-[#2B2B2B] z-40">
        <div className="flex items-center gap-1 min-w-0">
          <button
            type="button"
            onClick={() => openSpecialTab('home')}
            className="flex items-center gap-1.5 px-1.5 py-0.5 mr-1 hover:bg-[#2A2D2E] rounded cursor-pointer shrink-0"
            title="Helium"
          >
            <HeliumLogo className="w-[20px] h-[20px] shrink-0" />
            <span className="text-[12px] font-medium text-white hidden sm:inline">Helium</span>
          </button>

          <nav className="hidden md:flex items-center">
            {Object.entries(menus).map(([label, items]) => (
              <div key={label} className="relative" onClick={(e) => e.stopPropagation()}>
                <button
                  type="button"
                  onClick={() => setOpenMenu((m) => (m === label ? null : label))}
                  className={`px-2 py-1 text-[12px] rounded cursor-pointer whitespace-nowrap ${
                    openMenu === label ? 'bg-[#313131] text-white' : 'text-[#CCCCCC] hover:bg-[#2A2D2E]'
                  }`}
                >
                  {label}
                </button>
                {openMenu === label && (
                  <div className="absolute left-0 top-full mt-0.5 min-w-[230px] py-1 bg-[#252526] border border-[#3C3C3C] shadow-[0_8px_24px_rgba(0,0,0,0.5)] z-50">
                    {items.map((item) => (
                      <button
                        key={item.label}
                        type="button"
                        onClick={() => {
                          setOpenMenu(null);
                          item.action();
                        }}
                        className="w-full px-3 py-1.5 flex items-center justify-between gap-4 text-[12px] text-[#CCCCCC] hover:bg-[#04395E] hover:text-white text-left cursor-pointer"
                      >
                        <span className="whitespace-nowrap">{item.label}</span>
                        {item.hint && <span className="text-[11px] text-[#9D9D9D] font-mono">{item.hint}</span>}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </nav>
        </div>

        <button
          type="button"
          onClick={() => setPaletteMode('files')}
          className="hidden sm:flex items-center justify-center gap-2 w-full max-w-[380px] h-[22px] rounded-[6px] bg-[#242424] hover:bg-[#2A2D2E] border border-[#3C3C3C] text-[12px] text-[#9D9D9D] cursor-pointer px-3"
        >
          <Search className="w-3 h-3 shrink-0" />
          <span className="truncate">{activeWs ? activeWs.name : 'Helium'}</span>
        </button>

        <div className="flex items-center gap-1 shrink-0">
          <button type="button" onClick={() => setSidebarOpen((v) => !v)} title="Toggle Primary Side Bar" className={`p-1 rounded hover:bg-[#2A2D2E] cursor-pointer ${sidebarOpen ? 'text-[#CCCCCC]' : 'text-[#6E7681]'}`}>
            <PanelLeft className="w-4 h-4" />
          </button>
          <button type="button" onClick={() => setPanelOpen((v) => !v)} title="Toggle Panel" className={`p-1 rounded hover:bg-[#2A2D2E] cursor-pointer ${panelOpen ? 'text-[#CCCCCC]' : 'text-[#6E7681]'}`}>
            <PanelBottom className="w-4 h-4" />
          </button>
          <button type="button" onClick={() => openSpecialTab('settings')} title="Settings" className={`p-1 rounded hover:bg-[#2A2D2E] cursor-pointer ${activeTab === SPECIAL_TABS.settings ? 'text-white' : 'text-[#CCCCCC]'}`}>
            <Settings className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Main Workbench */}
      <div className="flex-1 flex overflow-hidden">
        {/* 48px Activity Bar */}
        <aside
          className={`w-[48px] shrink-0 bg-[#181818] flex flex-col items-center py-1 ${
            settings.activityBarPosition === 'right'
              ? 'order-3 border-l border-[#2B2B2B]'
              : 'order-1 border-r border-[#2B2B2B]'
          }`}
        >
          <ActivityIcon icon={<Files className="w-[21px] h-[21px]" strokeWidth={1.6} />} title="Explorer" active={sidebarOpen && sidebarView === 'explorer'} onClick={() => { if (sidebarView === 'explorer' && sidebarOpen) setSidebarOpen(false); else { setSidebarView('explorer'); setSidebarOpen(true); } }} />
          <ActivityIcon icon={<Search className="w-[21px] h-[21px]" strokeWidth={1.6} />} title="Search" active={sidebarOpen && sidebarView === 'search'} onClick={() => { if (sidebarView === 'search' && sidebarOpen) setSidebarOpen(false); else { setSidebarView('search'); setSidebarOpen(true); } }} />
          <ActivityIcon
            icon={<GitBranch className="w-[21px] h-[21px]" strokeWidth={1.6} />}
            badge={gitStatus.changes.length > 0 ? gitStatus.changes.length : undefined}
            title="Source Control (Git)"
            active={sidebarOpen && sidebarView === 'scm'}
            onClick={() => { if (sidebarView === 'scm' && sidebarOpen) setSidebarOpen(false); else { setSidebarView('scm'); setSidebarOpen(true); refreshGitStatus(); } }}
          />
          <ActivityIcon icon={<Package className="w-[21px] h-[21px]" strokeWidth={1.6} />} title="Packages & SDK" active={sidebarOpen && sidebarView === 'packages'} onClick={() => { if (sidebarView === 'packages' && sidebarOpen) setSidebarOpen(false); else { setSidebarView('packages'); setSidebarOpen(true); } }} />
          <ActivityIcon icon={<Play className="w-[21px] h-[21px]" strokeWidth={1.6} />} title="Run & VM" active={sidebarOpen && sidebarView === 'run'} onClick={() => { if (sidebarView === 'run' && sidebarOpen) setSidebarOpen(false); else { setSidebarView('run'); setSidebarOpen(true); } }} />
          <ActivityIcon icon={<ImageIcon className="w-[21px] h-[21px]" strokeWidth={1.6} />} title="Image & Audio Studio" active={activeTab === SPECIAL_TABS.images} onClick={() => openSpecialTab('images')} />
          <ActivityIcon icon={<Blocks className="w-[21px] h-[21px]" strokeWidth={1.6} />} title={`Extensions (${installedExtCount} installed)`} active={sidebarOpen && sidebarView === 'extensions'} onClick={() => { if (sidebarView === 'extensions' && sidebarOpen) setSidebarOpen(false); else { setSidebarView('extensions'); setSidebarOpen(true); } }} />
          <ActivityIcon icon={<Plug className="w-[21px] h-[21px]" strokeWidth={1.6} />} title="MCP Servers" active={activeTab === SPECIAL_TABS.mcp} onClick={() => openSpecialTab('mcp')} />
          <ActivityIcon
            icon={<Users className="w-[21px] h-[21px]" strokeWidth={1.6} />}
            badge={collabRoom ? (unreadChat > 0 ? unreadChat : collabRoom.members.length) : undefined}
            title={collabRoom ? `Collaboration (${collabRoom.code} · ${collabRoom.members.length} online)` : 'Live Collaboration'}
            active={sidebarOpen && sidebarView === 'collab'}
            onClick={() => {
              if (sidebarView === 'collab' && sidebarOpen) setSidebarOpen(false);
              else { setSidebarView('collab'); setSidebarOpen(true); setUnreadChat(0); }
            }}
          />
          <ActivityIcon icon={<Tag className="w-[21px] h-[21px]" strokeWidth={1.6} />} title="Updates" active={activeTab === SPECIAL_TABS.releases} onClick={() => openSpecialTab('releases')} />

          {/* Dynamic Activity Bar icons contributed by installed extensions (e.g. Cline) */}
          {extensionViewContainers
            .filter((vc) => vc.location === 'activitybar')
            .slice(0, 6)
            .map((vc) => {
              const extId = vc.extensionId;
              const label = vc.title || extMetaMap[extId]?.displayName || extId;
              const iconSrc = vc.iconDataUrl || extMetaMap[extId]?.iconUrl;
              const isActiveView = sidebarOpen && sidebarView === 'extView' && activeExtContainerId === vc.id;
              return (
                <ActivityIcon
                  key={`${extId}-${vc.id}`}
                  icon={
                    iconSrc ? (
                      <img
                        src={iconSrc}
                        alt={label}
                        className={`w-[21px] h-[21px] object-contain ${
                          iconSrc.startsWith('data:image/svg+xml') ? 'brightness-0 invert' : ''
                        } ${isActiveView ? 'opacity-100' : 'opacity-75'}`}
                      />
                    ) : (
                      <span className="w-5 h-5 rounded-sm bg-[#2D2D30] border border-[#454545] text-[10px] font-semibold text-[#E6E6E6] flex items-center justify-center uppercase">
                        {label.slice(0, 2)}
                      </span>
                    )
                  }
                  title={label}
                  active={isActiveView}
                  onClick={() => {
                    if (isActiveView) {
                      setSidebarOpen(false);
                    } else {
                      const hasViews = extensionViews.some((v) => v.extensionId === extId && v.containerId === vc.id);
                      if (hasViews) {
                        setActiveExtContainerId(vc.id);
                        setSidebarView('extView');
                        setSidebarOpen(true);
                      } else {
                        const meta = extMetaMap[extId];
                        if (meta) handleOpenExtensionDetail(meta);
                      }
                    }
                  }}
                />
              );
            })}

          <div className="mt-auto flex flex-col items-center">
            <ActivityIcon icon={<Keyboard className="w-[20px] h-[20px]" strokeWidth={1.6} />} title="Keyboard Shortcuts" active={activeTab === SPECIAL_TABS.keybindings} onClick={() => openSpecialTab('keybindings')} />
            <ActivityIcon icon={<Settings className="w-[21px] h-[21px]" strokeWidth={1.6} />} title="Settings" active={activeTab === SPECIAL_TABS.settings} onClick={() => openSpecialTab('settings')} />
          </div>
        </aside>

        {/* Primary Side Bar */}
        {sidebarOpen && (
          <aside className={`order-2 shrink-0 bg-[#181818] border-r border-[#2B2B2B] flex flex-col overflow-hidden ${sidebarView === 'extView' ? 'w-[350px]' : 'w-[252px]'}`}>
            {sidebarView === 'explorer' && (
              <ExplorerSidebar
                workspaces={workspaces}
                activeWs={activeWs}
                emptyFolders={emptyFolders}
                activeTab={activeTab}
                openEditors={openTabs.map((id) => {
                  const file = activeWs?.files.find((f) => f.path === id);
                  const dirty = Boolean(file && !file.binaryBase64 && file.content !== file.savedContent);
                  const isSpec = isSpecialTab(id);
                  const slash = id.lastIndexOf('/');
                  return {
                    id,
                    label: isSpec ? tabTitle(id) : slash >= 0 ? id.slice(slash + 1) : id,
                    subLabel: !isSpec && slash > 0 ? id.slice(0, slash) : undefined,
                    dirty,
                    isSpecial: isSpec,
                  };
                })}
                gitStatuses={gitStatusMap}
                newEntryMode={newEntryMode}
                newEntryName={newEntryName}
                onSetNewEntryMode={setNewEntryMode}
                onSetNewEntryName={setNewEntryName}
                onCreateEntry={handleCreateEntry}
                onOpenFile={openFileTab}
                onOpenToSide={(p) => {
                  if (!openTabs.includes(p)) setOpenTabs((prev) => [...prev, p]);
                  setSplitPath(p);
                }}
                onPreviewFile={openPreviewTab}
                onCloseTab={closeTab}
                onCloseAllTabs={() => {
                  setOpenTabs([]);
                  setActiveTab('');
                  setSplitPath(null);
                }}
                onSaveAll={handleSaveAll}
                onRenamePath={handleRenamePath}
                onRenameFolder={handleRenameFolder}
                onDuplicateFile={handleDuplicateFile}
                onDeleteFile={handleDeleteFile}
                onDeleteFolder={handleDeleteFolder}
                onDropEntries={handleDropEntries}
                onCreateProject={(customName) => handleCreateBlankWorkspace(customName)}
                onOpenWorkspace={handleOpenWorkspace}
                onCloseWorkspace={handleCloseWorkspace}
                onRenameWorkspace={handleRenameWorkspace}
                onDeleteWorkspace={handleDeleteWorkspace}
                onOpenFolder={handleOpenFolderPicker}
                onImportFiles={() => importInputRef.current?.click()}
                onExportZip={handleExportProjectZip}
                onOpenWelcome={() => openSpecialTab('home')}
                onOpenPackages={() => {
                  setSidebarView('packages');
                  setSidebarOpen(true);
                }}
              />
            )}

            {sidebarView === 'search' && (
              <SearchSidebar
                workspace={activeWs}
                onJumpToMatch={(path, line) => {
                  openFileTab(path);
                  setJumpToLine({ line, token: Date.now() });
                }}
              />
            )}

            {sidebarView === 'scm' && (
              <SourceControlSidebar
                workspaceName={activeWs?.name || null}
                status={gitStatus}
                blameEnabled={blameEnabled}
                onToggleBlame={() => setBlameEnabled((v) => !v)}
                onRefresh={refreshGitStatus}
                onOpenDiff={openGitDiff}
                onNotify={appendLog}
              />
            )}

            {sidebarView === 'collab' && (
              <CollabSidebar
                room={collabRoom}
                connState={collabConn}
                displayName={collabName}
                onChangeDisplayName={handleChangeCollabName}
                cursorPrefs={cursorPrefs}
                onChangeCursorPrefs={handleChangeCursorPrefs}
                showAllCursors={showAllCursors}
                onToggleShowAllCursors={setShowAllCursors}
                hiddenCursorIds={hiddenCursorIds}
                onToggleMemberCursor={(memberId) =>
                  setHiddenCursorIds((prev) =>
                    prev.includes(memberId) ? prev.filter((id) => id !== memberId) : [...prev, memberId]
                  )
                }
                error={collabError}
                onClearError={() => setCollabError(null)}
                workspaceName={activeWs?.name || null}
                watchingId={watchingId}
                unreadChat={unreadChat}
                onClearUnreadChat={() => setUnreadChat(0)}
                lockedFiles={collabLockedFiles}
                workspaceFiles={(activeWs?.files || []).filter((f) => !f.binaryBase64).map((f) => f.path)}
                onHostSession={handleHostSession}
                onJoinSession={handleJoinSession}
                collabServerUrl={collabRoom ? activeCollabServer : collabServerUrl}
                onChangeCollabServerUrl={handleChangeCollabServerUrl}
                p2pPeerId={p2pPeerId}
                p2pStatus={p2pStatus}
                onLeaveSession={handleLeaveSession}
                onEndSession={handleEndSession}
                onWatchMember={(id) => {
                  setWatchingId(id);
                  if (id && collabRoom) {
                    const m = collabRoom.members.find((x) => x.id === id);
                    if (m?.activeFile) {
                      openFileTab(m.activeFile);
                      if (m.cursor?.line) setJumpToLine({ line: m.cursor.line, token: Date.now() });
                    }
                  }
                }}
                onSummonAll={() => {
                  if (activeFileObj) {
                    sendCollab({ type: 'follow:ping', file: activeFileObj.path, line: cursor.line });
                  }
                }}
                onSetMemberRole={(memberId, role) => sendCollab({ type: 'member:setRole', memberId, role })}
                onToggleBanEdit={(memberId) => sendCollab({ type: 'member:toggleBanEdit', memberId })}
                onSetMemberPermissions={(memberId, permissions) =>
                  sendCollab({ type: 'member:setPermissions', memberId, permissions })
                }
                onTransferHost={(memberId) => sendCollab({ type: 'member:transferHost', memberId })}
                onKickMember={(memberId) => sendCollab({ type: 'member:kick', memberId })}
                onBanMember={(memberId) => sendCollab({ type: 'member:ban', memberId })}
                onUnbanClient={(clientKey) => sendCollab({ type: 'member:unban', clientKey })}
                onToggleFileLock={(filePath) => sendCollab({ type: 'file:toggleLock', path: filePath })}
                onUpdateSettings={(patch) => sendCollab({ type: 'room:setSettings', ...patch })}
                onCreateSnapshot={(label) => sendCollab({ type: 'snapshot:create', label })}
                onRestoreSnapshot={(snapshotId) => sendCollab({ type: 'snapshot:restore', snapshotId })}
                onDeleteSnapshot={(snapshotId) => sendCollab({ type: 'snapshot:delete', snapshotId })}
                onRequestSnapshotDiff={(snapshotId) => sendCollab({ type: 'snapshot:get', snapshotId })}
                onRestoreSnapshotFile={(snapshotId, path) =>
                  sendCollab({ type: 'snapshot:restoreFile', snapshotId, path })
                }
                onSendChat={(text) => sendCollab({ type: 'chat:send', text })}
                onJumpToFile={(filePath, line) => {
                  openFileTab(filePath);
                  if (line) setJumpToLine({ line, token: Date.now() });
                }}
                activeFile={activeTab && !isSpecialTab(activeTab) ? activeTab : null}
                activityPrefs={activityPrefs}
                onChangeActivityPrefs={(next) => {
                  setActivityPrefs(next);
                  saveActivityPrefs(next);
                }}
                sessionStartedAt={sessionStartedAt}
                onAddFilesToSession={(files) => {
                  sendCollab({ type: 'file:addBatch', files });
                }}
                onShareFile={(file) => {
                  sendCollab({ type: 'share:submit', path: file.path, content: file.content });
                }}
                onAcceptShare={(shareId, targetFolder) => {
                  sendCollab({ type: 'share:accept', shareId, targetFolder });
                }}
                onRejectShare={(shareId) => {
                  sendCollab({ type: 'share:reject', shareId });
                }}
                onPreviewShareDiff={(share, targetFolder) => {
                  const baseName = share.path.split('/').pop() || share.path;
                  const finalPath = targetFolder ? `${targetFolder}/${baseName}` : share.path;
                  const existing = activeWs?.files.find((f) => f.path === finalPath)?.content || '';
                  const tabId = `${DIFF_PREFIX}share:${share.id}`;
                  setDiffTabs((prev) => ({
                    ...prev,
                    [tabId]: {
                      path: finalPath,
                      original: existing,
                      modified: share.content,
                      label: `Current ↔ Shared by ${share.senderName}`,
                    },
                  }));
                  setOpenTabs((prev) => (prev.includes(tabId) ? prev : [...prev, tabId]));
                  setActiveTab(tabId);
                }}
                onSetMemberFolderOverride={(memberId, folder, level) => {
                  sendCollab({ type: 'member:setFolderOverride', memberId, folder, level });
                }}
                onReopenSession={handleReopenSession}
                activeLine={cursor.line}
                onAddComment={(file, line, text) => {
                  sendCollab({ type: 'comment:add', file, line, text });
                }}
                onReplyComment={(commentId, text) => {
                  sendCollab({ type: 'comment:reply', commentId, text });
                }}
                onResolveComment={(commentId, resolved) => {
                  sendCollab({ type: 'comment:resolve', commentId, resolved });
                }}
                onDeleteComment={(commentId) => {
                  sendCollab({ type: 'comment:delete', commentId });
                }}
                knockingState={knockingState}
                onCancelKnock={() => {
                  setKnockingState(null);
                  intentionalCloseRef.current = true;
                  collabWsRef.current?.close();
                  collabWsRef.current = null;
                  collabWsUrlRef.current = '';
                  activeCollabServerRef.current = collabServerUrlRef.current;
                  setActiveCollabServer(collabServerUrlRef.current);
                  setCollabConn('idle');
                }}
                onApproveKnock={(knockId) => sendCollab({ type: 'knock:approve', knockId })}
                onDenyKnock={(knockId) => sendCollab({ type: 'knock:deny', knockId })}
                mcpCursorColor={mcpCursorColor}
                onChangeMcpCursorColor={handleChangeMcpCursorColor}
              />
            )}

            {sidebarView === 'packages' && (
              <div className="flex flex-col h-full overflow-y-auto">
                <div className="px-4 h-[35px] flex items-center text-[11px] font-medium tracking-wide text-[#BBBBBB] shrink-0">
                  PACKAGES &amp; SDK
                </div>
                <div className="p-3 space-y-2 border-b border-[#2B2B2B]">
                  <div className="text-[11px] text-[#9D9D9D] font-medium">CYRIN OS TEMPLATES</div>
                  <p className="text-[11px] text-[#7E8796] leading-snug">
                    Optional starter projects kept separate from your main workspace.
                  </p>
                  <div className="space-y-1.5 pt-1">
                    {APP_TEMPLATES.map((tpl) => (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() => handleCreateFromTemplate(tpl.id)}
                        className="w-full p-2 text-left bg-[#222222] hover:bg-[#2A2D2E] border border-[#2B2B2B] cursor-pointer transition-colors"
                      >
                        <div className="text-xs font-medium text-[#E6E6E6]">{tpl.title} App</div>
                        <div className="text-[10.5px] text-[#8A8A8A] mt-0.5 leading-snug">{tpl.tagline}</div>
                      </button>
                    ))}
                  </div>
                </div>
                <div className="p-3 space-y-2 border-b border-[#2B2B2B]">
                  <div className="text-[11px] text-[#9D9D9D] font-medium">BUILD &amp; PACK</div>
                  <button type="button" onClick={runBuildErf} className="w-full py-1.5 px-3 bg-[#0078D4] hover:bg-[#1F8AD2] text-white text-xs font-medium cursor-pointer flex items-center justify-center gap-1.5">
                    <Hammer className="w-3.5 h-3.5" />
                    Build .erf
                  </button>
                  <button type="button" onClick={runPackIrf} className="w-full py-1.5 px-3 bg-[#313131] hover:bg-[#3E3E42] text-[#CCCCCC] text-xs cursor-pointer flex items-center justify-center gap-1.5">
                    <Package className="w-3.5 h-3.5 text-[#89D185]" />
                    Pack .irf
                  </button>
                  <button type="button" onClick={() => runVerify()} className="w-full py-1.5 px-3 bg-[#313131] hover:bg-[#3E3E42] text-[#CCCCCC] text-xs cursor-pointer flex items-center justify-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 text-[#3794FF]" />
                    Verify Artifacts
                  </button>
                  <div className="grid grid-cols-2 gap-1.5 pt-1">
                    <button
                      type="button"
                      onClick={() => openSpecialTab('sdk')}
                      className="py-1 px-2 bg-[#252526] hover:bg-[#3E3E42] border border-[#3C3C3C] text-[11px] text-[#CCCCCC] cursor-pointer"
                    >
                      SDK Docs
                    </button>
                    <button
                      type="button"
                      onClick={() => openSpecialTab('inspector')}
                      className="py-1 px-2 bg-[#252526] hover:bg-[#3E3E42] border border-[#3C3C3C] text-[11px] text-[#CCCCCC] cursor-pointer"
                    >
                      Inspector
                    </button>
                  </div>
                </div>
                <div className="px-3 pt-3 pb-3 space-y-1.5 flex-1">
                  <div className="text-[11px] text-[#9D9D9D] font-medium mb-1">BUILT BINARIES</div>
                  {inspectableArtifacts.length === 0 ? (
                    <p className="text-xs text-[#8A8A8A]">No binaries built yet.</p>
                  ) : (
                    inspectableArtifacts.map((a) => (
                      <button
                        key={a.name}
                        type="button"
                        onClick={() => openSpecialTab('inspector')}
                        className="w-full px-2 py-1.5 flex items-center justify-between text-xs font-mono hover:bg-[#2A2D2E] cursor-pointer"
                      >
                        <span className="truncate text-[#89D185]">{a.name}</span>
                        <span className="text-[#9D9D9D] tabular-nums">{formatBytes(a.bytes.length)}</span>
                      </button>
                    ))
                  )}
                </div>
              </div>
            )}

            {sidebarView === 'run' && (
              <div className="flex flex-col h-full">
                <div className="px-4 h-[35px] flex items-center text-[11px] font-medium tracking-wide text-[#BBBBBB]">
                  RUN &amp; VM
                </div>
                <div className="p-3 space-y-3">
                  <button type="button" onClick={runVm} className="w-full py-1.5 px-3 bg-[#0078D4] hover:bg-[#1F8AD2] text-white text-xs font-medium cursor-pointer flex items-center justify-center gap-1.5">
                    <Play className="w-3.5 h-3.5" />
                    Run app.erf in VM
                  </button>
                  <div className="space-y-1.5 pt-2 border-t border-[#2B2B2B]">
                    <div className="text-[11px] text-[#9D9D9D]">GRANTED CAPABILITIES</div>
                    {CAPABILITIES.map((c) => (
                      <label key={c.bit} className="flex items-center gap-2 text-xs text-[#CCCCCC] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={(grantedCaps & c.mask) !== 0}
                          onChange={() => setGrantedCaps((p) => p ^ c.mask)}
                          className="accent-[#0078D4]"
                        />
                        {c.label}
                      </label>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {sidebarView === 'extensions' && (
              <ExtensionsSidebar
                onInstalledChange={setInstalledExtCount}
                onAssetsChange={refreshExtensionAssets}
                onOpenExtension={handleOpenExtensionDetail}
                onOpenInstalledView={(extId) => handleOpenExtensionView(extId)}
              />
            )}

            {sidebarView === 'extView' && activeExtContainerId && (() => {
              const vc = extensionViewContainers.find((c) => c.id === activeExtContainerId);
              const containerViews = vc
                ? extensionViews.filter((v) => v.extensionId === vc.extensionId && v.containerId === activeExtContainerId)
                : extensionViews.filter((v) => v.containerId === activeExtContainerId);
              const preferredId = activeExtViewByContainer[activeExtContainerId];
              const view =
                (preferredId ? containerViews.find((v) => v.id === preferredId) : undefined) ||
                containerViews[0];
              if (!vc || !view) {
                return (
                  <div className="p-4 text-xs text-[#8A8A8A]">
                    Select an extension view from the Activity Bar.
                  </div>
                );
              }
              const cmds = extensionCommands.filter((c) => c.extensionId === vc.extensionId);
              return (
                <ExtensionWebviewFrame
                  extId={vc.extensionId}
                  targetKind="view"
                  targetId={view.id}
                  title={vc.title || view.name || vc.extensionId}
                  commands={cmds}
                  views={containerViews.map((v) => ({ id: v.id, name: v.name || v.id }))}
                  onSelectView={(viewId) =>
                    setActiveExtViewByContainer((prev) => ({ ...prev, [activeExtContainerId]: viewId }))
                  }
                  onRunCommand={(cmd) => handleRunExtensionCommand(vc.extensionId, cmd)}
                  onPopOutToTab={() => {
                    const tabId = `${EXT_PANEL_PREFIX}view:${vc.extensionId}:${view.id}`;
                    setExtWebviewPanels((prev) => ({
                      ...prev,
                      [tabId]: {
                        extId: vc.extensionId,
                        targetKind: 'view',
                        targetId: view.id,
                        title: vc.title || view.name || vc.extensionId,
                      },
                    }));
                    setOpenTabs((prev) => (prev.includes(tabId) ? prev : [...prev, tabId]));
                    setActiveTab(tabId);
                  }}
                />
              );
            })()}
          </aside>
        )}

        {/* Editor Group + Bottom Panel */}
        <main className="order-2 flex-1 flex flex-col min-w-0 overflow-hidden bg-[#1F1F1F]">
          {/* 35px Tab Bar with drag-to-reorder */}
          <div className="h-[35px] shrink-0 bg-[#181818] border-b border-[#2B2B2B] flex items-center justify-between overflow-hidden">
            <div className="flex items-center h-full overflow-x-auto min-w-0">
              {openTabs.map((tabId) => {
                const active = activeTab === tabId;
                const fObj = activeWs?.files.find((f) => f.path === tabId);
                const dirty = fObj && !fObj.binaryBase64 && fObj.content !== fObj.savedContent;
                return (
                  <div
                    key={tabId}
                    draggable
                    onDragStart={() => setDragTabId(tabId)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={() => {
                      if (dragTabId) handleReorderTab(dragTabId, tabId);
                      setDragTabId(null);
                    }}
                    onDragEnd={() => setDragTabId(null)}
                    onMouseDown={(e) => { if (e.button === 1) { e.preventDefault(); closeTab(tabId); } }}
                    className={`group h-full pl-3 pr-2 flex items-center gap-2 border-r border-[#2B2B2B] text-[13px] shrink-0 cursor-pointer ${
                      active
                        ? 'bg-[#1F1F1F] text-white shadow-[inset_0_1px_0_0_#0078D4]'
                        : 'bg-[#181818] text-[#9D9D9D] hover:bg-[#1F1F1F]/60'
                    }`}
                  >
                    <button type="button" onClick={() => setActiveTab(tabId)} className="flex items-center gap-1.5 cursor-pointer whitespace-nowrap">
                      {tabId === SPECIAL_TABS.home && <HeliumLogo className="w-4 h-4 shrink-0" />}
                      {tabId === SPECIAL_TABS.images && <ImageIcon className="w-3.5 h-3.5 text-[#C586C0]" />}
                      {tabId === SPECIAL_TABS.inspector && <ShieldCheck className="w-3.5 h-3.5 text-[#89D185]" />}
                      {tabId === SPECIAL_TABS.sdk && <BookOpen className="w-3.5 h-3.5 text-[#519ABA]" />}
                      {tabId === SPECIAL_TABS.extension && <Blocks className="w-3.5 h-3.5 text-[#3794FF]" />}
                      {tabId === SPECIAL_TABS.releases && <Tag className="w-3.5 h-3.5 text-[#89D185]" />}
                      {tabId === SPECIAL_TABS.settings && <Settings className="w-3.5 h-3.5 text-[#CCCCCC]" />}
                      {tabId === SPECIAL_TABS.keybindings && <Keyboard className="w-3.5 h-3.5 text-[#CCCCCC]" />}
                      {tabId === SPECIAL_TABS.mcp && <Plug className="w-3.5 h-3.5 text-[#3794FF]" />}
                      {tabId.startsWith(PREVIEW_PREFIX) && <Eye className="w-3.5 h-3.5 text-[#C586C0]" />}
                      {tabId.startsWith(DIFF_PREFIX) && <GitBranch className="w-3.5 h-3.5 text-[#E2C08D]" />}
                      {tabId.startsWith(EXT_PREFIX) && <Blocks className="w-3.5 h-3.5 text-[#3794FF]" />}
                      {fObj && fileIcon(fObj.path)}
                      <span>{tabTitle(tabId)}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => closeTab(tabId)}
                      title="Close"
                      className="w-5 h-5 flex items-center justify-center rounded hover:bg-[#313131] cursor-pointer"
                    >
                      {dirty ? <span className="w-2 h-2 rounded-full bg-white group-hover:hidden" /> : null}
                      <X className={`w-3.5 h-3.5 ${dirty ? 'hidden group-hover:block' : 'opacity-0 group-hover:opacity-100'}`} />
                    </button>
                  </div>
                );
              })}
            </div>

            {/* Right Tab Actions */}
            <div className="flex items-center gap-0.5 px-2 shrink-0">
              {activeFileObj && isPreviewableDoc(activeFileObj.path) && (
                <button
                  type="button"
                  onClick={() => openPreviewTab(activeFileObj.path)}
                  title="Open Preview"
                  className="p-1.5 rounded hover:bg-[#2A2D2E] text-[#CCCCCC] cursor-pointer"
                >
                  <Eye className="w-3.5 h-3.5" />
                </button>
              )}
              {activeFileObj && (
                <button
                  type="button"
                  onClick={() => setSplitPath((p) => (p === activeFileObj.path ? null : activeFileObj.path))}
                  title="Split Editor Right"
                  className={`p-1.5 rounded hover:bg-[#2A2D2E] cursor-pointer ${splitPath ? 'text-[#3794FF]' : 'text-[#CCCCCC]'}`}
                >
                  <Columns2 className="w-3.5 h-3.5" />
                </button>
              )}
              <button type="button" onClick={runVm} title="Run app.erf in VM" className="p-1.5 rounded hover:bg-[#2A2D2E] text-[#89D185] cursor-pointer">
                <Play className="w-3.5 h-3.5" />
              </button>
              <button type="button" onClick={runBuildErf} title="Build .erf" className="p-1.5 rounded hover:bg-[#2A2D2E] text-[#CCCCCC] cursor-pointer">
                <Hammer className="w-3.5 h-3.5" />
              </button>
              <button type="button" onClick={() => handleSaveFile()} title="Save" className="p-1.5 rounded hover:bg-[#2A2D2E] text-[#CCCCCC] cursor-pointer">
                <Save className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Active Camera Switcher Bar (when watching a teammate's screen) */}
          {collabRoom && watchedMember && (
            <div className="h-[28px] shrink-0 px-3 bg-[#1E2A3A] border-b border-[#0078D4]/50 flex items-center justify-between gap-3 text-[11px] text-[#E6E6E6]">
              <div className="flex items-center gap-2 min-w-0">
                <Camera className="w-3.5 h-3.5 text-[#3794FF] shrink-0" />
                <span className="truncate">
                  Watching <span className="font-semibold text-white">{watchedMember.name}</span>
                  {watchedMember.activeFile ? (
                    <span className="text-[#9CDCFE] font-mono ml-1.5">
                      {watchedMember.activeFile}
                      {watchedMember.cursor?.line ? `:${watchedMember.cursor.line}` : ''}
                    </span>
                  ) : (
                    <span className="text-[#9D9D9D] ml-1.5">idle</span>
                  )}
                </span>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {collabRoom.members
                  .filter((m) => m.id !== collabRoom.selfId)
                  .slice(0, 5)
                  .map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        setWatchingId(m.id);
                        if (m.activeFile) {
                          openFileTab(m.activeFile);
                          if (m.cursor?.line) setJumpToLine({ line: m.cursor.line, token: Date.now() });
                        }
                      }}
                      className={`px-1.5 py-0.5 rounded text-[10px] cursor-pointer truncate max-w-[90px] ${
                        m.id === watchedMember.id
                          ? 'bg-[#0078D4] text-white font-medium'
                          : 'bg-[#2A2D2E] text-[#CCCCCC] hover:bg-[#383B3D]'
                      }`}
                      title={`Switch camera to ${m.name}`}
                    >
                      {m.name}
                    </button>
                  ))}
                <button
                  type="button"
                  onClick={() => setWatchingId(null)}
                  className="ml-1 px-2 py-0.5 rounded bg-[#313131] hover:bg-[#3E3E42] text-white text-[10px] cursor-pointer"
                >
                  Free View
                </button>
              </div>
            </div>
          )}

          {/* Active Editor Viewport (with optional split pane) */}
          <div className="flex-1 min-h-0 flex overflow-hidden select-text">
            <div className="flex-1 min-w-0 h-full overflow-hidden">
              <ErrorBoundary compact resetKey={activeTab}>
              {activeTab === SPECIAL_TABS.home ? (
                <WelcomeView
                  workspaces={workspaces}
                  activeWorkspaceId={activeWs?.id ?? null}
                  onCreateBlankWorkspace={() => handleCreateBlankWorkspace()}
                  onOpenFolder={handleOpenFolderPicker}
                  onOpenWorkspace={handleOpenWorkspace}
                  onDeleteWorkspace={handleDeleteWorkspace}
                  onImportFiles={() => importInputRef.current?.click()}
                  onOpenCollab={() => {
                    setSidebarView('collab');
                    setSidebarOpen(true);
                  }}
                  onOpenExtensions={() => {
                    setSidebarView('extensions');
                    setSidebarOpen(true);
                  }}
                  onOpenMcp={() => openSpecialTab('mcp')}
                  onOpenPackages={() => {
                    setSidebarView('packages');
                    setSidebarOpen(true);
                  }}
                  onOpenImageStudio={() => openSpecialTab('images')}
                  onOpenReleases={() => openSpecialTab('releases')}
                  onOpenSettings={() => openSpecialTab('settings')}
                />
              ) : activeTab === SPECIAL_TABS.images ? (
                <ImageStudio
                  hasWorkspace={Boolean(activeWs)}
                  onSaveBinaryToWorkspace={handleSaveBinaryToWorkspace}
                  onLog={(lvl, msg) => appendLog(lvl, msg)}
                />
              ) : activeTab === SPECIAL_TABS.inspector ? (
                <BinaryInspector artifacts={inspectableArtifacts} onLog={(lvl, msg) => appendLog(lvl, msg)} />
              ) : activeTab === SPECIAL_TABS.sdk ? (
                <SdkDrawer
                  hasActiveEditor={Boolean(activeWs?.files.some((f) => !f.binaryBase64 && openTabs.includes(f.path)))}
                  onInsertSnippet={(snippet) => {
                    const target =
                      activeWs?.files.find((f) => f.path === activeTab && !f.binaryBase64)?.path ||
                      openTabs.find((t) => activeWs?.files.some((f) => f.path === t && !f.binaryBase64));
                    if (target) {
                      setActiveTab(target);
                      setExternalInsert({ text: `\n${snippet}\n`, token: Date.now() });
                    }
                  }}
                />
              ) : activeTab === SPECIAL_TABS.releases ? (
                <ReleasesView
                  currentVersion={currentVersion}
                  autoCheckUpdates={autoCheckUpdates}
                  autoDownloadUpdates={autoDownloadUpdates}
                  includePrereleases={includePrereleases}
                  desktopUpdateState={desktopUpdateState}
                  onSaveConfig={handleSaveReleaseConfig}
                  onUpdateFound={setUpdateTag}
                />
              ) : activeTab === SPECIAL_TABS.extension ? (
                <ExtensionKitView />
              ) : activeTab === SPECIAL_TABS.settings ? (
                <SettingsView
                  settings={settings}
                  extensionThemes={extensionThemes}
                  activityPrefs={activityPrefs}
                  onChangeActivityPrefs={(next) => {
                    setActivityPrefs(next);
                    saveActivityPrefs(next);
                  }}
                  activeFile={activeTab && !isSpecialTab(activeTab) ? activeTab : null}
                  workspaceName={activeWs?.name || null}
                  sessionStartedAt={sessionStartedAt}
                  onlineCount={collabRoom?.members.length || 1}
                  currentVersion={currentVersion}
                  autoCheckUpdates={autoCheckUpdates}
                  autoDownloadUpdates={autoDownloadUpdates}
                  includePrereleases={includePrereleases}
                  desktopUpdateState={desktopUpdateState}
                  updateTag={updateTag}
                  onSaveUpdatePrefs={handleSaveReleaseConfig}
                  onCheckUpdates={handleManualUpdateCheck}
                  onDownloadUpdate={() => {
                    getHeliumDesktop()?.downloadUpdate().catch(() => {});
                  }}
                  onRestartAndInstall={() => {
                    getHeliumDesktop()?.quitAndInstall().catch(() => {});
                  }}
                  onChange={updateSetting}
                  onResetAll={() =>
                    setPendingConfirm({
                      title: 'Reset All Settings',
                      message: 'Reset all editor and workbench settings back to defaults?',
                      detail: 'Your workspaces and files will not be affected.',
                      confirmLabel: 'Reset Settings',
                      danger: true,
                      onConfirm: () => {
                        setPendingConfirm(null);
                        setSettings({ ...DEFAULT_SETTINGS });
                      },
                    })
                  }
                  onOpenJson={handleOpenSettingsJson}
                  onOpenMcp={() => openSpecialTab('mcp')}
                  onOpenReleases={() => openSpecialTab('releases')}
                  onOpenKeybindings={() => openSpecialTab('keybindings')}
                />
              ) : activeTab === SPECIAL_TABS.keybindings ? (
                <KeybindingsView
                  bindings={keybindings}
                  onUpdate={(id, combo) => setKeybindings((prev) => ({ ...prev, [id]: combo }))}
                  onResetAll={() => setKeybindings(getDefaultKeybindings())}
                />
              ) : activeTab === SPECIAL_TABS.mcp ? (
                <McpView
                  onServersChange={setMcpServers}
                  liveApprovals={mcpApprovals}
                  onApprovalsChange={setMcpApprovals}
                  mcpCursorColor={mcpCursorColor}
                  onChangeMcpCursorColor={handleChangeMcpCursorColor}
                />
              ) : activeTab.startsWith(EXT_PANEL_PREFIX) && extWebviewPanels[activeTab] ? (
                <ExtensionWebviewFrame
                  extId={extWebviewPanels[activeTab].extId}
                  targetKind={extWebviewPanels[activeTab].targetKind}
                  targetId={extWebviewPanels[activeTab].targetId}
                  title={extWebviewPanels[activeTab].title}
                  commands={extensionCommands.filter((c) => c.extensionId === extWebviewPanels[activeTab].extId)}
                  onRunCommand={(cmd) => handleRunExtensionCommand(extWebviewPanels[activeTab].extId, cmd)}
                />
              ) : activeTab.startsWith(EXT_PREFIX) && extMetaMap[activeTab.slice(EXT_PREFIX.length)] ? (
                <ExtensionDetailView
                  extension={extMetaMap[activeTab.slice(EXT_PREFIX.length)]}
                  extensionSettings={extensionSettings}
                  onUpdateSetting={handleUpdateExtensionSetting}
                  onRunCommand={(cmd) => handleRunExtensionCommand(cmd.extensionId, cmd.command, cmd.title)}
                  onApplyTheme={(themeId) => {
                    updateSetting('theme', themeId);
                    appendLog('ok', `Applied extension theme ${themeId}`);
                  }}
                  onOpenView={(_viewId, containerId) => {
                    const extId = activeTab.slice(EXT_PREFIX.length);
                    handleOpenExtensionView(extId, containerId);
                  }}
                  onToggleEnabled={async (id, enabled) => {
                    await fetch(`/api/extensions/installed/${encodeURIComponent(id)}`, {
                      method: 'PATCH',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ enabled }),
                    });
                    refreshExtensionAssets();
                  }}
                  onReloadAssets={async (id) => {
                    await fetch(`/api/extensions/installed/${encodeURIComponent(id)}/load-assets`, {
                      method: 'POST',
                    });
                    refreshExtensionAssets();
                  }}
                  onUninstall={async (id) => {
                    await fetch(`/api/extensions/installed/${encodeURIComponent(id)}`, {
                      method: 'DELETE',
                    });
                    closeTab(activeTab);
                    refreshExtensionAssets();
                  }}
                  onClose={() => closeTab(activeTab)}
                />
              ) : previewFileObj ? (
                <FilePreview file={previewFileObj} />
              ) : diffTabObj ? (
                <MonacoDiffView
                  path={diffTabObj.path}
                  original={diffTabObj.original}
                  modified={diffTabObj.modified}
                  label={diffTabObj.label}
                  settings={settings}
                />
              ) : activeFileObj ? (
                <MonacoCodeEditor
                  workspaceName={activeWs?.name || 'workspace'}
                  path={activeFileObj.path}
                  content={activeFileObj.content}
                  diagnostics={diagnostics}
                  jumpToLine={jumpToLine}
                  findToken={findToken}
                  externalInsert={externalInsert}
                  externalEditPatch={externalEditPatch}
                  settings={settings}
                  extensionThemes={extensionThemes}
                  extensionSnippets={extensionSnippets}
                  extensionLanguages={extensionLanguages}
                  remoteCursors={remoteCursors}
                  cursorSpringSmoothing={cursorPrefs.springSmoothing !== false}
                  cursorIdleFadeSec={cursorPrefs.idleFadeSec ?? 10}
                  lineComments={collabRoom?.comments || []}
                  localCursorColor={cursorPrefs.color}
                  localCursorStyle={cursorPrefs.style}
                  mcpLiveCursor={mcpLiveCursor}
                  mcpCursorColor={mcpCursorColor}
                  blameLines={blameEnabled ? blameLines : []}
                  readOnly={isFileReadOnly(activeFileObj.path).readOnly}
                  readOnlyLabel={isFileReadOnly(activeFileObj.path).label}
                  onChange={(val) => handleFileChange(activeFileObj.path, val)}
                  onSave={() => handleSaveFile(activeFileObj.path)}
                  onResolveConflict={(mode) => handleResolveConflict(activeFileObj.path, mode)}
                  onApplyQuickFix={(kind) => handleApplyQuickFix(activeFileObj.path, kind)}
                  onCursorChange={(line, col) => setCursor({ line, col })}
                  onSelectionChange={(pos) => emitCollabCursor(activeFileObj.path, pos)}
                />
              ) : (
                <div className="h-full w-full flex flex-col items-center justify-center bg-[#1F1F1F] select-none px-6">
                  <HeliumLogo className="w-28 h-28 opacity-[0.14] grayscale mb-7" />
                  <div className="space-y-2 text-[12px] text-[#8A8A8A] min-w-[280px]">
                    <ShortcutHint label="Show All Commands" shortcut={keybindings['palette.commands']} onClick={() => setPaletteMode('commands')} />
                    <ShortcutHint label="Go to File" shortcut={keybindings['palette.files']} onClick={() => setPaletteMode('files')} />
                    <ShortcutHint label="Open Settings" shortcut={keybindings['settings.open']} onClick={() => openSpecialTab('settings')} />
                    <ShortcutHint label="Source Control" shortcut={keybindings['git.open']} onClick={() => { setSidebarView('scm'); setSidebarOpen(true); }} />
                    <ShortcutHint label="Live Collaboration" shortcut={keybindings['collab.open']} onClick={() => { setSidebarView('collab'); setSidebarOpen(true); }} />
                    <ShortcutHint label="MCP Servers" shortcut={keybindings['mcp.open']} onClick={() => openSpecialTab('mcp')} />
                  </div>
                </div>
              )}
              </ErrorBoundary>
            </div>

            {/* Optional Secondary Split Editor Pane */}
            {splitFileObj && (
              <div className="flex-1 min-w-0 h-full border-l border-[#2B2B2B] flex flex-col overflow-hidden">
                <div className="h-[24px] shrink-0 px-3 flex items-center justify-between bg-[#181818] border-b border-[#2B2B2B] text-[11px] text-[#CCCCCC]">
                  <span className="truncate font-mono">{splitFileObj.path}</span>
                  <button
                    type="button"
                    onClick={() => setSplitPath(null)}
                    title="Close split pane"
                    className="p-0.5 hover:bg-[#313131] rounded cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
                <div className="flex-1 min-h-0">
                  <MonacoCodeEditor
                    workspaceName={activeWs?.name || 'workspace'}
                    path={splitFileObj.path}
                    content={splitFileObj.content}
                    diagnostics={diagnostics}
                    externalEditPatch={externalEditPatch}
                    settings={settings}
                    extensionThemes={extensionThemes}
                    extensionSnippets={extensionSnippets}
                    extensionLanguages={extensionLanguages}
                    remoteCursors={remoteCursors}
                    cursorSpringSmoothing={cursorPrefs.springSmoothing !== false}
                    cursorIdleFadeSec={cursorPrefs.idleFadeSec ?? 10}
                    lineComments={collabRoom?.comments || []}
                    localCursorColor={cursorPrefs.color}
                    localCursorStyle={cursorPrefs.style}
                    mcpLiveCursor={mcpLiveCursor}
                    mcpCursorColor={mcpCursorColor}
                    readOnly={isFileReadOnly(splitFileObj.path).readOnly}
                    readOnlyLabel={isFileReadOnly(splitFileObj.path).label}
                    onChange={(val) => handleFileChange(splitFileObj.path, val)}
                    onSave={() => handleSaveFile(splitFileObj.path)}
                    onResolveConflict={(mode) => handleResolveConflict(splitFileObj.path, mode)}
                    onApplyQuickFix={(kind) => handleApplyQuickFix(splitFileObj.path, kind)}
                    onSelectionChange={(pos) => emitCollabCursor(splitFileObj.path, pos)}
                  />
                </div>
              </div>
            )}
          </div>

          {panelOpen && (
            <>
              <div onMouseDown={startResize} className="h-[3px] shrink-0 bg-transparent hover:bg-[#0078D4] cursor-row-resize transition-colors" />
              <BottomPanel
                activeTab={panelTab}
                onSelectTab={setPanelTab}
                height={panelHeight}
                onClose={() => setPanelOpen(false)}
                logs={logs}
                onClearLogs={() => setLogs([])}
                diagnostics={diagnostics}
                onJumpToDiagnostic={(file, line) => {
                  openFileTab(file);
                  setJumpToLine({ line, token: Date.now() });
                }}
                lastBuildStatus={lastBuildStatus}
                vmResult={vmResult}
                onRunVm={runVm}
                terminalLines={terminalLines}
                onRunTerminalCommand={handleTerminalCommand}
                onStopTerminalCommand={handleStopTerminalCommand}
                terminalRunning={terminalRunning}
                terminalCwd={terminalCwd}
                terminalWorkspace={safeWsName || undefined}
                workspaceFiles={(activeWs?.files || []).map((f) => f.path)}
                terminalFontSize={settings.terminalFontSize}
                terminalCursorBlink={settings.terminalCursorBlink}
                terminalBroadcasting={Boolean(collabRoom?.settings.terminalBroadcast)}
              />
            </>
          )}
        </main>
      </div>

      {/* 22px Status Bar */}
      {settings.showStatusBar && (
        <footer className="h-[22px] shrink-0 bg-[#181818] border-t border-[#2B2B2B] flex items-center justify-between text-[11px] text-[#CCCCCC] tabular-nums">
          <div className="flex items-center h-full min-w-0">
            <button
              type="button"
              onClick={() => openSpecialTab('home')}
              className="h-full px-2.5 bg-[#0078D4] hover:bg-[#1F8AD2] text-white font-medium flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              Helium
            </button>
            {gitStatus.isRepo && (
              <button
                type="button"
                onClick={() => { setSidebarView('scm'); setSidebarOpen(true); }}
                className="h-full px-2 hover:bg-[#2A2D2E] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <GitBranch className="w-3 h-3" />
                {gitStatus.branch}
              </button>
            )}
            <button
              type="button"
              onClick={() => { setPanelOpen(true); setPanelTab('problems'); }}
              className="h-full px-2.5 hover:bg-[#2A2D2E] flex items-center gap-2 cursor-pointer whitespace-nowrap"
            >
              <span className="inline-flex items-center gap-1">
                <AlertCircle className="w-3 h-3 text-[#CCCCCC]" />
                {errorCount}
              </span>
              <span className="inline-flex items-center gap-1">
                <AlertTriangle className="w-3 h-3 text-[#CCCCCC]" />
                {warnCount}
              </span>
            </button>
            <button
              type="button"
              onClick={() => openSpecialTab('mcp')}
              title="Open Local MCP Server (/mcp)"
              className="h-full px-2 hover:bg-[#2A2D2E] inline-flex items-center gap-1 text-[#9CDCFE] cursor-pointer whitespace-nowrap"
            >
              <Plug className="w-3 h-3" />
              MCP
            </button>
            <button
              type="button"
              onClick={() => { setSidebarView('collab'); setSidebarOpen(true); setUnreadChat(0); }}
              title="Open Live Collaboration"
              className={`h-full px-2 hover:bg-[#2A2D2E] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                collabRoom ? 'text-[#89D185]' : 'text-[#9D9D9D]'
              }`}
            >
              <Users className="w-3 h-3" />
              {collabRoom ? `${collabRoom.code} · ${collabRoom.members.length}` : 'Live'}
            </button>
            {lastBuildStatus && (
              <button
                type="button"
                onClick={() => { setPanelOpen(true); setPanelTab('output'); }}
                className={`h-full px-2 hover:bg-[#2A2D2E] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                  lastBuildStatus.ok ? 'text-[#89D185]' : 'text-[#F14C4C]'
                }`}
              >
                {lastBuildStatus.ok ? <CheckCircle2 className="w-3 h-3" /> : <AlertCircle className="w-3 h-3" />}
                {lastBuildStatus.label}
              </button>
            )}
          </div>
          <div className="flex items-center h-full shrink-0 pr-2 gap-3 text-[#CCCCCC]">
            <button
              type="button"
              onClick={cycleTheme}
              title="Cycle Color Theme"
              className="h-full px-1.5 hover:bg-[#2A2D2E] inline-flex items-center gap-1 text-[#9D9D9D] hover:text-white cursor-pointer whitespace-nowrap"
            >
              <Palette className="w-3 h-3" />
              <span className="hidden md:inline">{activeThemeLabel}</span>
            </button>
            <button
              type="button"
              onClick={() => openSpecialTab('releases')}
              className={`h-full px-1.5 hover:bg-[#2A2D2E] cursor-pointer whitespace-nowrap ${
                updateTag || desktopUpdateState?.status === 'downloading' || desktopUpdateState?.status === 'downloaded'
                  ? 'text-[#3794FF] font-medium'
                  : 'text-[#9D9D9D]'
              }`}
            >
              {desktopUpdateState?.status === 'downloading'
                ? `Updating ${desktopUpdateState.percent}%`
                : desktopUpdateState?.status === 'downloaded'
                  ? `Restart to update (${updateTag || 'new'})`
                  : updateTag
                    ? `Update ${updateTag}`
                    : `v${currentVersion}`}
            </button>
            {activeFileObj && (
              <>
                <span>Ln {cursor.line}, Col {cursor.col}</span>
                <span className="hidden sm:inline">Spaces: {settings.tabSize}</span>
                <span className="hidden sm:inline">UTF-8</span>
                <span className="hidden sm:inline">{settings.eol}</span>
                <span>{languageLabel(activeLang || 'text')}</span>
              </>
            )}
          </div>
        </footer>
      )}

      {paletteMode && (
        <CommandPalette mode={paletteMode} items={paletteItems} onClose={() => setPaletteMode(null)} />
      )}

      <ConfirmDialog
        open={Boolean(pendingConfirm)}
        title={pendingConfirm?.title || 'Confirm'}
        message={pendingConfirm?.message || ''}
        detail={pendingConfirm?.detail}
        confirmLabel={pendingConfirm?.confirmLabel || 'Delete'}
        danger={pendingConfirm?.danger ?? true}
        onCancel={() => setPendingConfirm(null)}
        onConfirm={() => pendingConfirm?.onConfirm()}
      />

      {extToast && (
        <div
          role="status"
          className="fixed bottom-8 right-4 z-[90] max-w-sm bg-[#252526] border border-[#3C3C3C] shadow-xl px-3.5 py-2.5 flex items-center gap-3 text-xs text-[#CCCCCC]"
        >
          <span
            className={`w-1.5 h-1.5 shrink-0 ${
              extToast.level === 'error'
                ? 'bg-[#F48771]'
                : extToast.level === 'warn'
                  ? 'bg-[#CCA700]'
                  : 'bg-[#3794FF]'
            }`}
          />
          <span className="flex-1 min-w-0 break-words leading-snug">{extToast.message}</span>
          {extToast.url && (
            <a
              href={extToast.url}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => setExtToast(null)}
              className="px-2 py-1 bg-[#0078D4] hover:bg-[#1F8AD2] text-white text-[11px] font-medium whitespace-nowrap shrink-0"
            >
              Open
            </a>
          )}
          <button
            type="button"
            onClick={() => setExtToast(null)}
            aria-label="Dismiss notification"
            className="text-[#9D9D9D] hover:text-white cursor-pointer px-1"
          >
            ×
          </button>
        </div>
      )}
    </div>
  );
}

const ShortcutHint: React.FC<{ label: string; shortcut: string; onClick: () => void }> = ({
  label,
  shortcut,
  onClick,
}) => (
  <button
    type="button"
    onClick={onClick}
    className="w-full flex items-center justify-between gap-8 px-2 py-1 rounded hover:bg-[#2A2D2E] text-left cursor-pointer group"
  >
    <span className="text-[#8A8A8A] group-hover:text-[#CCCCCC]">{label}</span>
    <span className="px-1.5 py-0.5 bg-[#2A2D2E] border border-[#3C3C3C] rounded-[3px] text-[11px] font-mono text-[#BBBBBB]">
      {shortcut}
    </span>
  </button>
);

const ActivityIcon: React.FC<{
  icon: React.ReactNode;
  title: string;
  active: boolean;
  badge?: number;
  onClick: () => void;
}> = ({ icon, title, active, badge, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    title={title}
    aria-label={title}
    className={`relative w-[48px] h-[44px] flex items-center justify-center cursor-pointer transition-colors ${
      active
        ? 'text-white shadow-[inset_2px_0_0_0_#FFFFFF]'
        : 'text-[#858585] hover:text-white'
    }`}
  >
    {icon}
    {badge !== undefined && badge > 0 && (
      <span className="absolute right-1.5 bottom-1.5 min-w-[15px] h-[15px] px-1 rounded-full bg-[#0078D4] text-white text-[9px] font-semibold flex items-center justify-center tabular-nums">
        {badge > 99 ? '99+' : badge}
      </span>
    )}
  </button>
);
